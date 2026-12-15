import { createHash, randomBytes, randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { config } from "./config.js";
import { pool, inTransaction } from "./db.js";
import { loginSchema, registerSchema, resetBusinessUserPasswordSchema } from "./domain.js";
import { authMailer } from "./email.js";
import { HttpError } from "./errors.js";
import { createTotpSecret, createTotpUri, decryptMfaSecret, encryptMfaSecret, verifyTotp } from "./mfa.js";
import { writeAudit } from "./audit.js";

const router = Router();
const loginAttempts = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: { code: "LOGIN_RATE_LIMIT", message: "Too many sign-in attempts. Try again later." } },
});
const mfaAttempts = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 8,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: { code: "MFA_RATE_LIMIT", message: "Too many verification attempts. Try again later." } },
});
const passwordResetAttempts = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: { code: "PASSWORD_RESET_RATE_LIMIT", message: "Too many password recovery requests. Try again later." } },
});
const registrationAttempts = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: { code: "REGISTRATION_RATE_LIMIT", message: "Too many registration attempts. Try again later." } },
});
const emailVerificationAttempts = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 8,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: { code: "EMAIL_VERIFICATION_RATE_LIMIT", message: "Too many verification attempts. Try again later." } },
});
const tenantSelectionSchema = z.object({ tenantId: z.string().uuid() });
const businessSchema = z.object({
  businessName: z.string().trim().min(2).max(160),
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  phone: z.string().trim().max(40).optional().default(""),
  address: z.string().trim().max(500).optional().default(""),
  kraPin: z.string().trim().max(24).optional().default(""),
});
const emailAddressSchema = z.object({
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
});
const termsVersion = "2026-12-15";

router.get("/plans", async (_request, response) => {
  const [rows] = await pool.execute(
    `SELECT code, name, monthly_price_cents AS monthlyPriceCents,
            invoice_limit AS invoiceLimit, user_limit AS userLimit, features
     FROM subscription_plans WHERE active = TRUE
     ORDER BY monthly_price_cents IS NULL, monthly_price_cents`,
  );
  response.json({
    data: rows.map((row) => ({
      ...row,
      monthlyPriceCents: row.monthlyPriceCents === null ? null : Number(row.monthlyPriceCents),
      invoiceLimit: row.invoiceLimit === null ? null : Number(row.invoiceLimit),
      userLimit: row.userLimit === null ? null : Number(row.userLimit),
      features: typeof row.features === "string" ? JSON.parse(row.features) : row.features,
    })),
  });
});

function consumeRecoveryCode(connection, userId, recoveryCode) {
  const normalizedCode = recoveryCode.replaceAll("-", "").toUpperCase();
  return connection.execute(
    `UPDATE mfa_recovery_codes SET used_at = UTC_TIMESTAMP(3)
     WHERE user_id = ? AND code_hash = ? AND used_at IS NULL`,
    [userId, createHash("sha256").update(normalizedCode).digest()],
  );
}

async function verifyMfaCode(connection, userId, encryptedSecret, code) {
  const secret = decryptMfaSecret(encryptedSecret);
  if (/^\d{6}$/.test(code) && verifyTotp(secret, code)) return { valid: true, recovery: false };
  if (!/^[A-Za-z0-9-]{8,20}$/.test(code)) return { valid: false, recovery: false };
  const [result] = await consumeRecoveryCode(connection, userId, code);
  return { valid: result.affectedRows === 1, recovery: true };
}

function hashToken(token) {
  return createHash("sha256").update(token).digest();
}

function setSessionCookie(response, token, expiresAt) {
  response.cookie(config.cookieName, token, {
    httpOnly: true,
    secure: config.isProduction,
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

function clearSessionCookie(response) {
  response.clearCookie(config.cookieName, {
    httpOnly: true,
    secure: config.isProduction,
    sameSite: "lax",
    path: "/",
  });
}

async function createSession(connection, userId, tenantId, rememberMe = false) {
  const token = randomBytes(32).toString("base64url");
  const ttlHours = rememberMe ? 30 * 24 : config.sessionTtlHours;
  const expiresAt = new Date(Date.now() + ttlHours * 60 * 60 * 1000);
  await connection.execute(
    "INSERT INTO sessions (id, user_id, active_tenant_id, token_hash, expires_at) VALUES (?, ?, ?, ?, ?)",
    [randomUUID(), userId, tenantId, hashToken(token), expiresAt],
  );
  return { token, expiresAt };
}

async function getMemberships(userId) {
  const [rows] = await pool.execute(
    `SELECT t.id, t.name, t.currency, m.role
     FROM memberships m
     INNER JOIN tenants t ON t.id = m.tenant_id
     WHERE m.user_id = ? AND m.active = TRUE
     ORDER BY t.created_at ASC`,
    [userId],
  );
  return rows;
}

router.post("/register", registrationAttempts, async (request, response) => {
  if (!authMailer.configured) {
    throw new HttpError(503, "EMAIL_VERIFICATION_UNAVAILABLE", "Registration is temporarily unavailable because verification email is not configured.");
  }
  const input = registerSchema.parse(request.body);
  const userId = randomUUID();
  const tenantId = randomUUID();
  const token = randomBytes(32).toString("base64url");
  const passwordHash = await bcrypt.hash(input.password, 12);
  try {
    await inTransaction(async (connection) => {
      const [existingUsers] = await connection.execute(
        "SELECT id FROM users WHERE email = ? LIMIT 1 FOR UPDATE",
        [input.email],
      );
      if (existingUsers.length) throw new HttpError(409, "EMAIL_IN_USE", "An account with that email already exists.");
      await connection.execute(
        `INSERT INTO users
         (id, email, full_name, password_hash, terms_accepted_at, terms_version)
         VALUES (?, ?, ?, ?, UTC_TIMESTAMP(3), ?)`,
        [userId, input.email, input.fullName, passwordHash, termsVersion],
      );
      await connection.execute(
        "INSERT INTO tenants (id, name, email, phone) VALUES (?, ?, ?, ?)",
        [tenantId, input.businessName, input.email, input.phone || null],
      );
      await connection.execute(
        "INSERT INTO memberships (tenant_id, user_id, role) VALUES (?, ?, 'owner')",
        [tenantId, userId],
      );
      await connection.execute(
        "INSERT INTO branches (id, tenant_id, name, phone, is_default) VALUES (?, ?, 'Main branch', ?, TRUE)",
        [randomUUID(), tenantId, input.phone || null],
      );
      const [subscription] = await connection.execute(
        `INSERT INTO subscriptions (id, tenant_id, plan_id, status, trial_ends_at)
         SELECT ?, ?, id, 'trialing', DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 14 DAY)
         FROM subscription_plans WHERE code = 'starter'`,
        [randomUUID(), tenantId],
      );
      if (subscription.affectedRows !== 1) {
        throw new HttpError(503, "STARTER_PLAN_UNAVAILABLE", "New workspaces are temporarily unavailable. Please try again later.");
      }
      await connection.execute(
        `INSERT INTO email_verification_tokens (id, user_id, token_hash, expires_at)
         VALUES (?, ?, ?, DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 24 HOUR))`,
        [randomUUID(), userId, hashToken(token)],
      );
    });
  } catch (error) {
    if (error?.code === "ER_DUP_ENTRY") {
      throw new HttpError(409, "EMAIL_IN_USE", "An account with that email already exists.");
    }
    throw error;
  }

  const verificationUrl = new URL("/verify-email", config.appOrigin);
  verificationUrl.searchParams.set("token", token);
  try {
    await authMailer.sendEmailVerification({
      to: input.email,
      fullName: input.fullName,
      verificationUrl: verificationUrl.toString(),
    });
  } catch (error) {
    console.error("Email verification delivery failed:", error);
    throw new HttpError(503, "EMAIL_VERIFICATION_DELIVERY_FAILED", "Your account is saved but not active yet. Use Resend verification email to try again.");
  }
  response.status(202).json({ data: { verificationRequired: true } });
});

router.post("/email-verification/resend", emailVerificationAttempts, async (request, response) => {
  if (!authMailer.configured) {
    throw new HttpError(503, "EMAIL_VERIFICATION_UNAVAILABLE", "Verification email is not configured. Contact support for assistance.");
  }
  const { email } = emailAddressSchema.parse(request.body);
  const [rows] = await pool.execute(
    `SELECT id, email, full_name FROM users
     WHERE email = ? AND email_verified_at IS NULL AND disabled_at IS NULL LIMIT 1`,
    [email],
  );
  const user = rows[0];
  if (user) {
    const token = randomBytes(32).toString("base64url");
    await inTransaction(async (connection) => {
      await connection.execute(
        `UPDATE email_verification_tokens SET consumed_at = UTC_TIMESTAMP(3)
         WHERE user_id = ? AND consumed_at IS NULL`,
        [user.id],
      );
      await connection.execute(
        `INSERT INTO email_verification_tokens (id, user_id, token_hash, expires_at)
         VALUES (?, ?, ?, DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 24 HOUR))`,
        [randomUUID(), user.id, hashToken(token)],
      );
    });
    const verificationUrl = new URL("/verify-email", config.appOrigin);
    verificationUrl.searchParams.set("token", token);
    try {
      await authMailer.sendEmailVerification({
        to: user.email,
        fullName: user.full_name,
        verificationUrl: verificationUrl.toString(),
      });
    } catch (error) {
      console.error("Email verification delivery failed:", error);
      throw new HttpError(503, "EMAIL_VERIFICATION_DELIVERY_FAILED", "We could not send the verification email. Please try again later.");
    }
  }
  response.status(202).json({ data: { accepted: true } });
});

router.post("/email-verification/confirm", emailVerificationAttempts, async (request, response) => {
  const { token } = z.object({
    token: z.string().regex(/^[A-Za-z0-9_-]{40,60}$/),
  }).parse(request.body);
  const session = await inTransaction(async (connection) => {
    const [rows] = await connection.execute(
      `SELECT v.id AS verification_id, u.id AS user_id, u.email, u.full_name
       FROM email_verification_tokens v
       INNER JOIN users u ON u.id = v.user_id
       WHERE v.token_hash = ? AND v.expires_at > UTC_TIMESTAMP(3)
         AND v.consumed_at IS NULL AND u.disabled_at IS NULL
       FOR UPDATE`,
      [hashToken(token)],
    );
    const verifiedUser = rows[0];
    if (!verifiedUser) {
      throw new HttpError(400, "EMAIL_VERIFICATION_TOKEN_INVALID", "This verification link is invalid or has expired. Request a new one and try again.");
    }
    await connection.execute(
      "UPDATE users SET email_verified_at = COALESCE(email_verified_at, UTC_TIMESTAMP(3)) WHERE id = ?",
      [verifiedUser.user_id],
    );
    await connection.execute(
      "UPDATE email_verification_tokens SET consumed_at = UTC_TIMESTAMP(3) WHERE id = ?",
      [verifiedUser.verification_id],
    );
    const memberships = await getMemberships(verifiedUser.user_id);
    if (memberships.length === 0) {
      throw new HttpError(403, "NO_BUSINESS_ACCESS", "This account does not belong to an active business.");
    }
    const created = await createSession(connection, verifiedUser.user_id, memberships[0].id);
    await writeAudit(connection, {
      tenantId: memberships[0].id,
      userId: verifiedUser.user_id,
      action: "account.email_verified",
      entityType: "user",
      entityId: verifiedUser.user_id,
    });
    return {
      ...created,
      user: { id: verifiedUser.user_id, email: verifiedUser.email, fullName: verifiedUser.full_name },
      memberships,
    };
  });
  setSessionCookie(response, session.token, session.expiresAt);
  response.json({
    data: {
      user: session.user,
      tenants: session.memberships.map(({ id, name, currency, role }) => ({ id, name, currency, role })),
      activeTenantId: session.memberships[0].id,
    },
  });
});

router.post("/password-reset/request", passwordResetAttempts, async (request, response) => {
  if (!authMailer.configured) {
    throw new HttpError(503, "PASSWORD_RESET_EMAIL_UNAVAILABLE", "Password recovery email is not configured. Contact your business administrator.");
  }
  const { email } = z.object({
    email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  }).parse(request.body);
  const [rows] = await pool.execute(
    `SELECT id, email, full_name
     FROM users WHERE email = ? AND disabled_at IS NULL LIMIT 1`,
    [email],
  );
  const user = rows[0];
  if (user) {
    const token = randomBytes(32).toString("base64url");
    await inTransaction(async (connection) => {
      await connection.execute(
        `UPDATE password_reset_tokens SET consumed_at = UTC_TIMESTAMP(3)
         WHERE user_id = ? AND consumed_at IS NULL`,
        [user.id],
      );
      await connection.execute(
        `INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at)
         VALUES (?, ?, ?, DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 30 MINUTE))`,
        [randomUUID(), user.id, hashToken(token)],
      );
    });
    const resetUrl = new URL("/", config.appOrigin);
    resetUrl.searchParams.set("passwordResetToken", token);
    try {
      await authMailer.sendPasswordReset({ to: user.email, fullName: user.full_name, resetUrl: resetUrl.toString() });
    } catch (error) {
      console.error("Password reset email delivery failed:", error);
      throw new HttpError(503, "PASSWORD_RESET_DELIVERY_FAILED", "We could not send the recovery email. Please try again later.");
    }
  }
  response.status(202).json({ data: { accepted: true } });
});

router.post("/password-reset/confirm", passwordResetAttempts, async (request, response) => {
  const { token, password } = z.object({
    token: z.string().regex(/^[A-Za-z0-9_-]{40,60}$/),
    ...resetBusinessUserPasswordSchema.shape,
  }).parse(request.body);
  const passwordHash = await bcrypt.hash(password, 12);
  await inTransaction(async (connection) => {
    const [rows] = await connection.execute(
      `SELECT id, user_id FROM password_reset_tokens
       WHERE token_hash = ? AND expires_at > UTC_TIMESTAMP(3) AND consumed_at IS NULL
       FOR UPDATE`,
      [hashToken(token)],
    );
    const reset = rows[0];
    if (!reset) throw new HttpError(400, "PASSWORD_RESET_TOKEN_INVALID", "This password reset link is invalid or has expired.");
    const [users] = await connection.execute(
      "SELECT id FROM users WHERE id = ? AND disabled_at IS NULL FOR UPDATE",
      [reset.user_id],
    );
    if (!users.length) throw new HttpError(400, "PASSWORD_RESET_TOKEN_INVALID", "This password reset link is invalid or has expired.");
    await connection.execute(
      `UPDATE users SET password_hash = ?, email_verified_at = COALESCE(email_verified_at, UTC_TIMESTAMP(3))
       WHERE id = ?`,
      [passwordHash, reset.user_id],
    );
    await connection.execute(
      "UPDATE password_reset_tokens SET consumed_at = UTC_TIMESTAMP(3) WHERE user_id = ? AND consumed_at IS NULL",
      [reset.user_id],
    );
    await connection.execute("DELETE FROM sessions WHERE user_id = ?", [reset.user_id]);
    await connection.execute("DELETE FROM mfa_challenges WHERE user_id = ?", [reset.user_id]);
  });
  response.json({ data: { reset: true } });
});

router.post("/login", loginAttempts, async (request, response) => {
  const input = loginSchema.parse(request.body);
  const [rows] = await pool.execute(
    `SELECT id, email, full_name, password_hash, email_verified_at, mfa_enabled, mfa_secret_enc
     FROM users WHERE email = ? AND disabled_at IS NULL LIMIT 1`,
    [input.email],
  );
  const user = rows[0];
  const validPassword = user ? await bcrypt.compare(input.password, user.password_hash) : false;
  if (!validPassword) throw new HttpError(401, "INVALID_CREDENTIALS", "Email or password is incorrect.");
  if (!user.email_verified_at) {
    throw new HttpError(403, "EMAIL_NOT_VERIFIED", "Verify your email address before signing in. Use Resend verification email to receive a new link.");
  }
  if (user.mfa_enabled) {
    const challengeToken = randomBytes(32).toString("base64url");
    await pool.execute(
      `INSERT INTO mfa_challenges (id, user_id, token_hash, expires_at)
       VALUES (?, ?, ?, DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 10 MINUTE))`,
      [randomUUID(), user.id, hashToken(challengeToken)],
    );
    response.status(202).json({ data: { mfaRequired: true, challengeToken } });
    return;
  }

  const memberships = await getMemberships(user.id);
  if (memberships.length === 0) throw new HttpError(403, "NO_BUSINESS_ACCESS", "This account does not belong to an active business.");
  const session = await inTransaction((connection) => createSession(connection, user.id, memberships[0].id, input.rememberMe));
  setSessionCookie(response, session.token, session.expiresAt);
  response.json({
    data: {
      user: { id: user.id, email: user.email, fullName: user.full_name },
      tenants: memberships.map(({ id, name, currency, role }) => ({ id, name, currency, role })),
      activeTenantId: memberships[0].id,
    },
  });
});

router.post("/mfa/verify", mfaAttempts, async (request, response) => {
  const input = z.object({
    challengeToken: z.string().regex(/^[A-Za-z0-9_-]{40,60}$/),
    code: z.string().trim().min(6).max(20),
    rememberMe: z.boolean().optional().default(false),
  }).parse(request.body);
  const session = await inTransaction(async (connection) => {
    const [rows] = await connection.execute(
      `SELECT c.id AS challenge_id, u.id AS user_id, u.email, u.full_name,
              u.mfa_enabled, u.mfa_secret_enc
       FROM mfa_challenges c INNER JOIN users u ON u.id = c.user_id
       WHERE c.token_hash = ? AND c.expires_at > UTC_TIMESTAMP(3)
         AND c.consumed_at IS NULL AND u.disabled_at IS NULL FOR UPDATE`,
      [hashToken(input.challengeToken)],
    );
    const user = rows[0];
    if (!user || !user.mfa_enabled || !user.mfa_secret_enc) throw new HttpError(401, "MFA_CHALLENGE_INVALID", "This sign-in challenge is invalid or has expired.");
    const verification = await verifyMfaCode(connection, user.user_id, user.mfa_secret_enc, input.code);
    if (!verification.valid) throw new HttpError(401, "MFA_CODE_INVALID", "The verification code is incorrect or has already been used.");
    await connection.execute("UPDATE mfa_challenges SET consumed_at = UTC_TIMESTAMP(3) WHERE id = ?", [user.challenge_id]);
    const memberships = await getMemberships(user.user_id);
    if (memberships.length === 0) throw new HttpError(403, "NO_BUSINESS_ACCESS", "This account does not belong to an active business.");
    const created = await createSession(connection, user.user_id, memberships[0].id, input.rememberMe);
    return { ...created, user: { id: user.user_id, email: user.email, fullName: user.full_name }, memberships };
  });
  setSessionCookie(response, session.token, session.expiresAt);
  response.json({
    data: {
      user: session.user,
      tenants: session.memberships.map(({ id, name, currency, role }) => ({ id, name, currency, role })),
      activeTenantId: session.memberships[0].id,
    },
  });
});

router.post("/mfa/setup", async (request, response) => {
  if (!request.auth) throw new HttpError(401, "AUTH_REQUIRED", "Sign in before configuring MFA.");
  const { password } = z.object({ password: z.string().min(1).max(128) }).parse(request.body);
  const [rows] = await pool.execute("SELECT password_hash, mfa_enabled FROM users WHERE id = ? LIMIT 1", [request.auth.userId]);
  const user = rows[0];
  if (!user || !await bcrypt.compare(password, user.password_hash)) throw new HttpError(401, "INVALID_CREDENTIALS", "Your password is incorrect.");
  if (user.mfa_enabled) throw new HttpError(409, "MFA_ALREADY_ENABLED", "Multi-factor authentication is already enabled.");
  const secret = createTotpSecret();
  await pool.execute(
    "UPDATE users SET mfa_secret_enc = ? WHERE id = ?",
    [encryptMfaSecret(secret), request.auth.userId],
  );
  response.json({ data: { secret, otpauthUri: createTotpUri(secret, request.auth.email) } });
});

router.get("/mfa/status", async (request, response) => {
  if (!request.auth) throw new HttpError(401, "AUTH_REQUIRED", "Sign in before checking MFA settings.");
  const [rows] = await pool.execute("SELECT mfa_enabled FROM users WHERE id = ? LIMIT 1", [request.auth.userId]);
  if (!rows[0]) throw new HttpError(404, "USER_NOT_FOUND", "Your user account could not be found.");
  response.json({ data: { enabled: Boolean(rows[0].mfa_enabled) } });
});

router.post("/mfa/enable", async (request, response) => {
  if (!request.auth) throw new HttpError(401, "AUTH_REQUIRED", "Sign in before configuring MFA.");
  const { code } = z.object({ code: z.string().regex(/^\d{6}$/) }).parse(request.body);
  const [rows] = await pool.execute("SELECT mfa_secret_enc, mfa_enabled FROM users WHERE id = ? LIMIT 1", [request.auth.userId]);
  const user = rows[0];
  if (!user?.mfa_secret_enc) throw new HttpError(409, "MFA_SETUP_REQUIRED", "Start MFA setup before confirming a verification code.");
  if (user.mfa_enabled) throw new HttpError(409, "MFA_ALREADY_ENABLED", "Multi-factor authentication is already enabled.");
  if (!verifyTotp(decryptMfaSecret(user.mfa_secret_enc), code)) {
    throw new HttpError(400, "MFA_CODE_INVALID", "The verification code is incorrect.");
  }
  const recoveryCodes = Array.from({ length: 8 }, () => {
    const raw = randomBytes(8).toString("hex").toUpperCase();
    return `${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
  });
  await inTransaction(async (connection) => {
    await connection.execute("UPDATE users SET mfa_enabled = TRUE WHERE id = ?", [request.auth.userId]);
    for (const recoveryCode of recoveryCodes) {
      await connection.execute(
        "INSERT INTO mfa_recovery_codes (id, user_id, code_hash) VALUES (?, ?, ?)",
        [randomUUID(), request.auth.userId, createHash("sha256").update(recoveryCode.replaceAll("-", "")).digest()],
      );
    }
  });
  response.json({ data: { enabled: true, recoveryCodes } });
});

router.post("/mfa/disable", async (request, response) => {
  if (!request.auth) throw new HttpError(401, "AUTH_REQUIRED", "Sign in before changing MFA settings.");
  const { password, code } = z.object({
    password: z.string().min(1).max(128),
    code: z.string().trim().min(6).max(20),
  }).parse(request.body);
  await inTransaction(async (connection) => {
    const [rows] = await connection.execute("SELECT password_hash, mfa_enabled, mfa_secret_enc FROM users WHERE id = ? FOR UPDATE", [request.auth.userId]);
    const user = rows[0];
    if (!user || !await bcrypt.compare(password, user.password_hash)) throw new HttpError(401, "INVALID_CREDENTIALS", "Your password is incorrect.");
    if (!user.mfa_enabled || !user.mfa_secret_enc) throw new HttpError(409, "MFA_NOT_ENABLED", "Multi-factor authentication is not enabled.");
    const verification = await verifyMfaCode(connection, request.auth.userId, user.mfa_secret_enc, code);
    if (!verification.valid) throw new HttpError(401, "MFA_CODE_INVALID", "The verification code is incorrect.");
    await connection.execute("UPDATE users SET mfa_enabled = FALSE, mfa_secret_enc = NULL WHERE id = ?", [request.auth.userId]);
    await connection.execute("DELETE FROM mfa_recovery_codes WHERE user_id = ?", [request.auth.userId]);
  });
  response.json({ data: { enabled: false } });
});

router.post("/logout", async (request, response) => {
  const token = request.cookies?.[config.cookieName];
  if (token) await pool.execute("DELETE FROM sessions WHERE token_hash = ?", [hashToken(token)]);
  clearSessionCookie(response);
  response.status(204).end();
});

router.get("/me", async (request, response) => {
  if (!request.auth) {
    response.json({ data: null });
    return;
  }
  const memberships = await getMemberships(request.auth.userId);
  response.json({
    data: {
      user: { id: request.auth.userId, email: request.auth.email, fullName: request.auth.fullName },
      tenants: memberships.map(({ id, name, currency, role }) => ({ id, name, currency, role })),
      activeTenantId: request.auth.tenantId,
    },
  });
});

router.post("/tenant", async (request, response) => {
  if (!request.auth) throw new HttpError(401, "AUTH_REQUIRED", "Sign in to choose a business.");
  const { tenantId } = tenantSelectionSchema.parse(request.body);
  const [memberships] = await pool.execute(
    "SELECT 1 FROM memberships WHERE user_id = ? AND tenant_id = ? AND active = TRUE LIMIT 1",
    [request.auth.userId, tenantId],
  );
  if (!memberships.length) throw new HttpError(403, "TENANT_ACCESS_DENIED", "You do not belong to that business.");
  await pool.execute("UPDATE sessions SET active_tenant_id = ? WHERE id = ?", [tenantId, request.auth.sessionId]);
  response.json({ data: { activeTenantId: tenantId } });
});

router.post("/businesses", async (request, response) => {
  if (!request.auth) throw new HttpError(401, "AUTH_REQUIRED", "Sign in to create another business.");
  const input = businessSchema.parse(request.body);
  const tenantId = randomUUID();
  await inTransaction(async (connection) => {
    await connection.execute(
      "INSERT INTO tenants (id, name, email, phone, address, kra_pin) VALUES (?, ?, ?, ?, ?, ?)",
      [tenantId, input.businessName, input.email, input.phone || null, input.address || null, input.kraPin || null],
    );
    await connection.execute(
      "INSERT INTO memberships (tenant_id, user_id, role) VALUES (?, ?, 'owner')",
      [tenantId, request.auth.userId],
    );
    await connection.execute(
      "INSERT INTO branches (id, tenant_id, name, address, phone, is_default) VALUES (?, ?, 'Main branch', ?, ?, TRUE)",
      [randomUUID(), tenantId, input.address || null, input.phone || null],
    );
    await connection.execute(
      `INSERT INTO subscriptions (id, tenant_id, plan_id, status, trial_ends_at)
       SELECT ?, ?, id, 'trialing', DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 14 DAY)
       FROM subscription_plans WHERE code = 'starter'`,
      [randomUUID(), tenantId],
    );
    await connection.execute(
      "UPDATE sessions SET active_tenant_id = ? WHERE id = ?",
      [tenantId, request.auth.sessionId],
    );
  });
  response.status(201).json({
    data: { id: tenantId, name: input.businessName, currency: "KES", role: "owner" },
  });
});

export function createAuthMiddleware() {
  return async function authenticate(request, _response, next) {
    try {
      const token = request.cookies?.[config.cookieName];
      if (!token || !/^[A-Za-z0-9_-]{40,60}$/.test(token)) {
        next();
        return;
      }
      const [rows] = await pool.execute(
        `SELECT s.id AS session_id, s.user_id, s.active_tenant_id, u.email, u.full_name
         FROM sessions s
         INNER JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ? AND s.expires_at > UTC_TIMESTAMP(3) AND u.disabled_at IS NULL
         LIMIT 1`,
        [hashToken(token)],
      );
      if (rows.length === 0) {
        next();
        return;
      }
      const session = rows[0];
      request.auth = {
        sessionId: session.session_id,
        userId: session.user_id,
        tenantId: session.active_tenant_id,
        email: session.email,
        fullName: session.full_name,
      };
      next();
    } catch (error) {
      next(error);
    }
  };
}

export const authRouter = router;
