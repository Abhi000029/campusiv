import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  RefreshCw,
} from "lucide-react";
import { authApi } from "../api/auth";
import { ApiError } from "../api/client";
import { AuthLayout } from "../components/AuthLayout";
import { Button } from "../components/Button";
import { InputField } from "../components/InputField";
import { OtpInput } from "../components/OtpInput";
import { formatMmSs, useCountdown } from "../hooks/useCountdown";
import { useToast } from "../hooks/useToast";

export function ForgotPasswordPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [step, setStep] = useState<"request" | "reset">("request");
  const [identifier, setIdentifier] = useState("");
  const [channel, setChannel] = useState("email");
  const [destination, setDestination] = useState("");

  const [otp, setOtp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [expiresAtMs, setExpiresAtMs] = useState<number | null>(null);
  const [resendAtMs, setResendAtMs] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [shakeKey, setShakeKey] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isResending, setIsResending] = useState(false);

  const expiresIn = useCountdown(expiresAtMs);
  const resendIn = useCountdown(resendAtMs);

  const normalizedId = identifier.trim().includes("@")
    ? identifier.trim().toLowerCase()
    : identifier.trim().replace(/[\s\-()]/g, "");

  const handleRequestOtp = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!normalizedId) {
      setErrorMsg("Enter your registered email address or phone number.");
      return;
    }

    setErrorMsg("");
    setIsSubmitting(true);
    try {
      const response = await authApi.forgotPassword(normalizedId);
      const data = response.data;
      const now = Date.now();
      setChannel(data.channel);
      setDestination(data.destination || data.email);
      setExpiresAtMs(now + data.expires_in_seconds * 1000);
      setResendAtMs(now + data.resend_cooldown_seconds * 1000);
      setStep("reset");
      showToast(response.message, "success");
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMsg(error.message);
        showToast(error.message, "error");
      } else {
        showToast("Could not send reset code. Please try again.", "error");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResend = async () => {
    if (resendIn > 0 || isResending) return;
    setIsResending(true);
    setErrorMsg("");
    try {
      const response = await authApi.resendOtp(normalizedId, "reset_password");
      const now = Date.now();
      setExpiresAtMs(now + response.data.expires_in_seconds * 1000);
      setResendAtMs(now + response.data.resend_cooldown_seconds * 1000);
      setOtp("");
      showToast("A new reset code has been sent.", "success");
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMsg(error.message);
        showToast(error.message, "error");
      }
    } finally {
      setIsResending(false);
    }
  };

  const checks = {
    length: newPassword.length >= 8,
    letter: /[A-Za-z]/.test(newPassword),
    number: /\d/.test(newPassword),
    match: confirmPassword.length > 0 && newPassword === confirmPassword,
  };

  const handleResetSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (otp.length !== 6) {
      setErrorMsg("Enter all 6 digits of your reset code.");
      setShakeKey((k) => k + 1);
      return;
    }
    if (!checks.length || !checks.letter || !checks.number || !checks.match) {
      setErrorMsg("Please meet all password requirements and confirm both fields match.");
      return;
    }

    setErrorMsg("");
    setIsSubmitting(true);
    try {
      const response = await authApi.resetPassword(normalizedId, otp, newPassword);
      showToast(response.message, "success");
      navigate("/login", { replace: true, state: { mode: "password" } });
    } catch (error) {
      setShakeKey((k) => k + 1);
      if (error instanceof ApiError) {
        setErrorMsg(error.message);
        showToast(error.message, "error");
      } else {
        showToast("Could not reset password. Please try again.", "error");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title={step === "request" ? "Reset your password" : "Set a new password"}
      subtitle={
        step === "request"
          ? "Enter your email or phone number and we'll send a 6-digit verification code."
          : `Enter the code sent via ${channel.toUpperCase()} to ${destination}`
      }
      footer={
        <Link
          to="/login"
          state={{ mode: "password" }}
          className="inline-flex items-center gap-1.5 font-semibold text-slate-600 hover:text-navy"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Sign in
        </Link>
      }
    >
      {step === "request" ? (
        <form onSubmit={handleRequestOtp} className="space-y-4" noValidate>
          <InputField
            id="forgot-identifier"
            label="Email or Phone Number"
            type="text"
            autoComplete="username"
            placeholder="you@college.edu or +919876543210"
            value={identifier}
            onChange={(e) => {
              setIdentifier(e.target.value);
              if (errorMsg) setErrorMsg("");
            }}
            error={errorMsg}
            leftIcon={<Mail className="h-4 w-4" />}
            autoFocus
            required
          />

          <Button type="submit" isLoading={isSubmitting}>
            <span>Send Reset Code</span>
            {!isSubmitting && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
          </Button>
        </form>
      ) : (
        <form onSubmit={handleResetSubmit} className="space-y-4" noValidate>
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Expires in {formatMmSs(expiresIn)}</span>
            <button
              type="button"
              disabled={resendIn > 0 || isResending}
              onClick={handleResend}
              className="inline-flex items-center gap-1 font-semibold text-brand-blue disabled:text-slate-400"
            >
              <RefreshCw className={`h-3 w-3 ${isResending ? "animate-spin" : ""}`} />
              {resendIn > 0 ? `Resend (${resendIn}s)` : "Resend OTP"}
            </button>
          </div>

          <OtpInput
            value={otp}
            onChange={setOtp}
            disabled={isSubmitting}
            hasError={Boolean(errorMsg) && otp.length < 6}
            shakeKey={shakeKey}
          />

          <div className="space-y-1.5 pt-1">
            <label
              htmlFor="reset-new-password"
              className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
            >
              New Password
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="reset-new-password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                placeholder="At least 8 characters"
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  if (errorMsg) setErrorMsg("");
                }}
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pl-10 pr-10 text-sm text-navy focus:border-brand-blue focus:bg-white"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                aria-label={showPassword ? "Hide passwords" : "Show passwords"}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-navy"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <InputField
            id="reset-confirm-password"
            label="Confirm New Password"
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            placeholder="Re-enter your new password"
            value={confirmPassword}
            onChange={(e) => {
              setConfirmPassword(e.target.value);
              if (errorMsg) setErrorMsg("");
            }}
            leftIcon={<Lock className="h-4 w-4" />}
            required
          />

          <ul className="grid grid-cols-2 gap-1.5 rounded-xl bg-surface p-3 text-[11px]">
            {[
              { ok: checks.length, label: "8+ characters" },
              { ok: checks.letter, label: "Contains a letter" },
              { ok: checks.number, label: "Contains a number" },
              { ok: checks.match, label: "Passwords match" },
            ].map((rule) => (
              <li
                key={rule.label}
                className={`flex items-center gap-1.5 font-medium ${
                  rule.ok ? "text-teal-700" : "text-slate-400"
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>{rule.label}</span>
              </li>
            ))}
          </ul>

          {errorMsg && (
            <p role="alert" className="text-xs font-medium text-rose-600">
              {errorMsg}
            </p>
          )}

          <Button type="submit" isLoading={isSubmitting}>
            Reset Password
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
