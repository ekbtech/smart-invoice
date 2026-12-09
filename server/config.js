import "dotenv/config";
import { z } from "zod";

const configSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  APP_ORIGIN: z.string().url().default("http://localhost:5173"),
  SESSION_COOKIE_NAME: z.string().regex(/^[A-Za-z0-9_-]+$/).default("sip_session"),
  SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(168).default(12),
  APP_ENCRYPTION_KEY: z.string().regex(
    /^[a-fA-F0-9]{64}$/,
    "Set a unique 32-byte key encoded as 64 hexadecimal characters.",
  ),
  PLATFORM_ADMIN_EMAILS: z.string().default(""),
  DB_HOST: z.string().default("127.0.0.1"),
  DB_PORT: z.coerce.number().int().min(1).max(65535).default(3306),
  DB_NAME: z.string().regex(/^[A-Za-z0-9_]+$/).default("smart_invoice_pro"),
  DB_USER: z.string().default("sip_app"),
  DB_PASSWORD: z.string().min(1).default("change-this-local-password"),
  SMTP_HOST: z.string().trim().default(""),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_SECURE: z.enum(["true", "false"]).default("false"),
  SMTP_USER: z.string().default(""),
  SMTP_PASSWORD: z.string().default(""),
  SMTP_FROM_EMAIL: z.union([z.string().trim().email().max(254), z.literal("")]).default(""),
  SMTP_FROM_NAME: z.string().trim().min(1).max(160).default("Smart Invoice Pro"),
}).superRefine((value, context) => {
  if (value.NODE_ENV === "production" && value.DB_PASSWORD === "change-this-local-password") {
    context.addIssue({ code: "custom", path: ["DB_PASSWORD"], message: "Set a unique database password in production." });
  }
  if (Boolean(value.SMTP_USER) !== Boolean(value.SMTP_PASSWORD)) {
    context.addIssue({ code: "custom", path: ["SMTP_USER"], message: "Set both SMTP_USER and SMTP_PASSWORD, or leave both empty." });
  }
});

const parsed = configSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("Invalid server configuration:", parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const config = {
  nodeEnv: parsed.data.NODE_ENV,
  isProduction: parsed.data.NODE_ENV === "production",
  port: parsed.data.API_PORT,
  appOrigin: parsed.data.APP_ORIGIN,
  cookieName: parsed.data.SESSION_COOKIE_NAME,
  sessionTtlHours: parsed.data.SESSION_TTL_HOURS,
  encryptionKey: Buffer.from(parsed.data.APP_ENCRYPTION_KEY, "hex"),
  platformAdminEmails: parsed.data.PLATFORM_ADMIN_EMAILS.split(",").map((email) => email.trim().toLowerCase()).filter(Boolean),
  smtp: {
    host: parsed.data.SMTP_HOST,
    port: parsed.data.SMTP_PORT,
    secure: parsed.data.SMTP_SECURE === "true",
    user: parsed.data.SMTP_USER,
    password: parsed.data.SMTP_PASSWORD,
    fromEmail: parsed.data.SMTP_FROM_EMAIL,
    fromName: parsed.data.SMTP_FROM_NAME,
  },
  database: {
    host: parsed.data.DB_HOST,
    port: parsed.data.DB_PORT,
    database: parsed.data.DB_NAME,
    user: parsed.data.DB_USER,
    password: parsed.data.DB_PASSWORD,
  },
};
