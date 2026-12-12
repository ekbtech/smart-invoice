import { useEffect, useState } from "react";
import { ArrowRight, Eye, EyeOff, FileText, LockKeyhole, Mail, ShieldCheck } from "lucide-react";
import type { FormEvent } from "react";
import { apiRequest, type Session } from "../lib/api";

type Props = {
  onAuthenticated: (session: Session) => Promise<void>;
  notice?: string;
};

export default function AuthPage({ onAuthenticated, notice }: Props) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [challengeToken, setChallengeToken] = useState("");
  const [verificationCode, setVerificationCode] = useState("");
  const [resetToken, setResetToken] = useState(() => new URLSearchParams(window.location.search).get("passwordResetToken") ?? "");
  const [recoveryMode, setRecoveryMode] = useState<"request" | "confirm" | null>(() =>
    new URLSearchParams(window.location.search).has("passwordResetToken") ? "confirm" : null,
  );
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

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
      if (recoveryMode === "request") {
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

  return (
    <main className="auth-page">
      <div className="auth-decoration auth-decoration-one" />
      <div className="auth-decoration auth-decoration-two" />
      <section className="auth-card">
        <div className="auth-app-brand">
          <span className="auth-brand-mark"><FileText size={19} /></span>
          <span>Smart Invoice <strong>Pro</strong></span>
        </div>
        <div className="auth-card-heading">
          <span className="auth-card-icon">{challengeToken ? <ShieldCheck size={18} /> : <LockKeyhole size={18} />}</span>
          <div>
            <h1>{challengeToken ? "Verify your identity" : resetToken ? "Reset your password" : recoveryMode === "request" ? "Recover your password" : "Sign in"}</h1>
            <p>{challengeToken ? "Enter your authenticator or recovery code." : resetToken ? "Choose a new password for your account." : recoveryMode === "request" ? "Enter your account email and we’ll send a secure reset link." : "Use the account created for you by your administrator."}</p>
          </div>
        </div>
        {(notice || status) && <p className="auth-notice" role="status">{notice || status}</p>}
        <form onSubmit={submit} className="auth-form">
          {challengeToken ? (
            <label className="field">
              <span>Verification code</span>
              <input autoFocus required autoComplete="one-time-code" inputMode="text" maxLength={20} value={verificationCode} onChange={(event) => setVerificationCode(event.target.value)} placeholder="000000" />
            </label>
          ) : <>
            {!resetToken && <label className="field">
              <span>Email address</span>
              <div className="auth-input-wrap"><Mail size={15} /><input autoFocus type="email" autoComplete="username" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@business.com" /></div>
            </label>}
            {(resetToken || recoveryMode !== "request") && <label className="field">
              <span>{resetToken ? "New password" : "Password"}</span>
              <div className="auth-input-wrap">
                <LockKeyhole size={15} />
                <input type={showPassword ? "text" : "password"} autoComplete={resetToken ? "new-password" : "current-password"} required minLength={resetToken ? 4 : undefined} maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} placeholder={resetToken ? "Choose a new password" : "Your password"} />
                <button type="button" className="password-visibility" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword((value) => !value)}>{showPassword ? <EyeOff size={15} /> : <Eye size={15} />}</button>
              </div>
            </label>}
            {resetToken && <label className="field">
              <span>Confirm new password</span>
              <div className="auth-input-wrap"><LockKeyhole size={15} /><input type="password" autoComplete="new-password" required minLength={4} maxLength={128} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} placeholder="Enter the new password again" /></div>
            </label>}
            {!resetToken && recoveryMode === null && <div className="auth-form-options">
              <label className="auth-remember-option">
                <input type="checkbox" checked={rememberMe} onChange={(event) => setRememberMe(event.target.checked)} />
                <span>Remember me</span>
              </label>
              <button type="button" className="auth-forgot-link" onClick={() => { setRecoveryMode("request"); setStatus(""); setError(""); }}>Forgot password?</button>
            </div>}
          </>}
          {error && <p className="auth-error" role="alert">{error}</p>}
          <button type="submit" className="button button-primary auth-submit" disabled={submitting}>
            {submitting ? "Please wait…" : challengeToken ? "Verify and sign in" : resetToken ? "Reset password" : recoveryMode === "request" ? "Send reset link" : "Sign in to workspace"}<ArrowRight size={16} />
          </button>
        </form>
        {(challengeToken || recoveryMode) && <button className="text-button auth-back" onClick={() => { setChallengeToken(""); backToSignIn(); }}>Back to sign in</button>}
        {!challengeToken && <p className="auth-admin-note"><ShieldCheck size={14} /> Secure access for your business workspace</p>}
      </section>
    </main>
  );
}
