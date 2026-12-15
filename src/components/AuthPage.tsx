import { useEffect, useState } from "react";
import { ArrowRight, Eye, EyeOff, FileText, LockKeyhole, Mail, ShieldCheck } from "lucide-react";
import type { FormEvent } from "react";
import { apiRequest, type Session } from "../lib/api";

type Props = {
  onAuthenticated: (session: Session) => Promise<void>;
  notice?: string;
  page: "login" | "register" | "forgot" | "verify";
  onNavigate: (path: string) => void;
};

export default function AuthPage({ onAuthenticated, notice, page, onNavigate }: Props) {
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [challengeToken, setChallengeToken] = useState("");
  const [verificationCode, setVerificationCode] = useState("");
  const [resetToken, setResetToken] = useState(() => new URLSearchParams(window.location.search).get("passwordResetToken") ?? "");
  const [recoveryMode, setRecoveryMode] = useState<"request" | "confirm" | null>(() =>
    new URLSearchParams(window.location.search).has("passwordResetToken") ? "confirm" : page === "forgot" ? "request" : null,
  );
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [pendingEmail, setPendingEmail] = useState("");
  const isRegister = page === "register";
  const isVerify = page === "verify";
  const isForgot = page === "forgot" || recoveryMode === "request";

  useEffect(() => {
    if (!resetToken) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("passwordResetToken");
    window.history.replaceState(null, "", url);
  }, [resetToken]);

  function backToSignIn() {
    setRecoveryMode(null);
    setResetToken("");
    setConfirmPassword("");
    setPassword("");
    setStatus("");
    setError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setStatus("");
    setSubmitting(true);
    try {
      if (challengeToken) {
        const session = await apiRequest<Session>("/auth/mfa/verify", {
          method: "POST",
          body: JSON.stringify({ challengeToken, code: verificationCode, rememberMe }),
        });
        await onAuthenticated(session);
        return;
      }
      if (page === "register") {
        if (password !== confirmPassword) {
          setError("The passwords do not match.");
          return;
        }
        await apiRequest<{ verificationRequired: boolean }>("/auth/register", {
          method: "POST",
          body: JSON.stringify({ fullName, businessName, email, phone, password, termsAccepted }),
        });
        setPendingEmail(email);
        setStatus("Your workspace is ready. Verify your email to activate it and continue.");
        return;
      }
      if (page === "verify") {
        const token = new URLSearchParams(window.location.search).get("token") ?? "";
        const session = await apiRequest<Session>("/auth/email-verification/confirm", {
          method: "POST",
          body: JSON.stringify({ token }),
        });
        await onAuthenticated(session);
        return;
      }
      if (isForgot) {
        await apiRequest<{ accepted: boolean }>("/auth/password-reset/request", {
          method: "POST",
          body: JSON.stringify({ email }),
        });
        setStatus("If an active account uses that email, a password reset link has been sent.");
        return;
      }
      if (resetToken) {
        if (password !== confirmPassword) {
          setError("The passwords do not match.");
          return;
        }
        await apiRequest<{ reset: boolean }>("/auth/password-reset/confirm", {
          method: "POST",
          body: JSON.stringify({ token: resetToken, password }),
        });
        backToSignIn();
        setStatus("Your password has been reset. Sign in with your new password.");
        return;
      }
      const session = await apiRequest<Session | { mfaRequired: true; challengeToken: string }>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password, rememberMe }),
      });
      if ("mfaRequired" in session) {
        setChallengeToken(session.challengeToken);
        setVerificationCode("");
        return;
      }
      await onAuthenticated(session);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to sign in.");
    } finally {
      setSubmitting(false);
    }
  }

  async function resendVerification(targetEmail = pendingEmail || email) {
    setError("");
    setStatus("");
    setSubmitting(true);
    try {
      await apiRequest<{ accepted: boolean }>("/auth/email-verification/resend", {
        method: "POST",
        body: JSON.stringify({ email: targetEmail }),
      });
      setPendingEmail(targetEmail);
      setStatus("If that account needs verification, a new link has been sent.");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not resend the verification email.");
    } finally {
      setSubmitting(false);
    }
  }

  const heading = challengeToken ? "Verify your identity"
    : isRegister ? "Create your workspace"
      : isVerify ? "Verify your email"
        : resetToken ? "Reset your password"
          : isForgot ? "Recover your password" : "Sign in";
  const subheading = challengeToken ? "Enter your authenticator or recovery code."
    : isRegister ? "Create your secure business workspace in a few steps."
      : isVerify ? "Confirm your email address to activate your business workspace."
        : resetToken ? "Choose a new password for your account."
          : isForgot ? "Enter your account email and we’ll send a secure reset link."
            : "Use the account created for you by your administrator.";

  return (
    <main className="auth-page">
      <div className="auth-decoration auth-decoration-one" />
      <div className="auth-decoration auth-decoration-two" />
      <section className="auth-card">
        <button type="button" className="auth-home-link" onClick={() => onNavigate("/")}>← Back to Smart Invoice</button>
        <div className="auth-app-brand">
          <span className="auth-brand-mark"><FileText size={19} /></span>
          <span>Smart Invoice <strong>Pro</strong></span>
        </div>
        <div className="auth-card-heading">
          <span className="auth-card-icon">{challengeToken ? <ShieldCheck size={18} /> : <LockKeyhole size={18} />}</span>
          <div>
            <h1>{heading}</h1>
            <p>{subheading}</p>
          </div>
        </div>
        {(notice || status) && <p className="auth-notice" role="status">{notice || status}</p>}
        {pendingEmail && isRegister ? <div className="auth-pending-verification"><strong>Check your inbox</strong><p>We sent a verification link to <b>{pendingEmail}</b>. The link expires in 24 hours.</p><button className="text-button" type="button" disabled={submitting} onClick={() => void resendVerification()}>{submitting ? "Sending…" : "Resend verification email"}</button></div> : <form onSubmit={submit} className="auth-form">
          {challengeToken ? (
            <label className="field">
              <span>Verification code</span>
              <input autoFocus required autoComplete="one-time-code" inputMode="text" maxLength={20} value={verificationCode} onChange={(event) => setVerificationCode(event.target.value)} placeholder="000000" />
            </label>
          ) : isVerify ? (
            <p className="auth-verification-hint">The verification link is valid for one use and expires after 24 hours.</p>
          ) : <>
            {!resetToken && <label className="field">
              <span>Email address</span>
              <div className="auth-input-wrap"><Mail size={15} /><input autoFocus type="email" autoComplete="username" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@business.com" /></div>
            </label>}
            {isRegister && <>
              <label className="field"><span>Your full name</span><input autoComplete="name" required minLength={2} maxLength={160} value={fullName} onChange={(event) => setFullName(event.target.value)} placeholder="Jane Mwangi" /></label>
              <label className="field"><span>Business name</span><input autoComplete="organization" required minLength={2} maxLength={160} value={businessName} onChange={(event) => setBusinessName(event.target.value)} placeholder="Your business" /></label>
              <label className="field"><span>Phone number</span><input autoComplete="tel" type="tel" maxLength={40} value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="+254 700 000 000" /></label>
            </>}
            {(resetToken || (page !== "forgot" && recoveryMode !== "request")) && <label className="field">
              <span>{resetToken ? "New password" : "Password"}</span>
              <div className="auth-input-wrap">
                <LockKeyhole size={15} />
                <input type={showPassword ? "text" : "password"} autoComplete={resetToken || isRegister ? "new-password" : "current-password"} required minLength={resetToken ? 4 : isRegister ? 12 : undefined} maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} placeholder={resetToken ? "Choose a new password" : isRegister ? "At least 12 characters" : "Your password"} />
                <button type="button" className="password-visibility" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword((value) => !value)}>{showPassword ? <EyeOff size={15} /> : <Eye size={15} />}</button>
              </div>
            </label>}
            {(resetToken || isRegister) && <label className="field">
              <span>Confirm password</span>
              <div className="auth-input-wrap"><LockKeyhole size={15} /><input type="password" autoComplete="new-password" required minLength={isRegister ? 12 : 4} maxLength={128} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} placeholder="Enter your password again" /></div>
            </label>}
            {isRegister && <label className="auth-terms-option"><input type="checkbox" required checked={termsAccepted} onChange={(event) => setTermsAccepted(event.target.checked)} /><span>I agree to the <a href="/terms" target="_blank" rel="noreferrer">Terms of Service</a> and <a href="/privacy" target="_blank" rel="noreferrer">Privacy Policy</a>.</span></label>}
            {!resetToken && page === "login" && recoveryMode === null && <div className="auth-form-options">
              <label className="auth-remember-option">
                <input type="checkbox" checked={rememberMe} onChange={(event) => setRememberMe(event.target.checked)} />
                <span>Remember me</span>
              </label>
              <button type="button" className="auth-forgot-link" onClick={() => onNavigate("/forgot-password")}>Forgot password?</button>
            </div>}
          </>}
          {error && <p className="auth-error" role="alert">{error}</p>}
          {error.includes("Verify your email address") && <button className="auth-resend-link" type="button" disabled={submitting} onClick={() => void resendVerification()}>{submitting ? "Sending…" : "Resend verification email"}</button>}
          <button type="submit" className="button button-primary auth-submit" disabled={submitting}>
            {submitting ? "Please wait…" : challengeToken ? "Verify and sign in" : isRegister ? "Create workspace" : isVerify ? "Verify email and continue" : resetToken ? "Reset password" : recoveryMode === "request" ? "Send reset link" : "Sign in to workspace"}<ArrowRight size={16} />
          </button>
        </form>}
        {(challengeToken || recoveryMode || isForgot || isVerify) && <button className="text-button auth-back" onClick={() => { setChallengeToken(""); backToSignIn(); onNavigate("/login"); }}>Back to sign in</button>}
        {!challengeToken && !isVerify && !isRegister && !isForgot && !resetToken && <p className="auth-switch-prompt">New to Smart Invoice? <button onClick={() => onNavigate("/register")}>Create a workspace</button></p>}
        {!challengeToken && !isVerify && isRegister && !pendingEmail && <p className="auth-switch-prompt">Already have an account? <button onClick={() => onNavigate("/login")}>Sign in</button></p>}
        {!challengeToken && <p className="auth-admin-note"><ShieldCheck size={14} /> Secure access for your business workspace</p>}
      </section>
    </main>
  );
}
