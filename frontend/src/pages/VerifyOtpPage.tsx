import { useEffect, useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { ArrowLeft, Clock, MailCheck, RefreshCw, Smartphone } from "lucide-react";
import { authApi } from "../api/auth";
import { ApiError } from "../api/client";
import { AuthLayout } from "../components/AuthLayout";
import { Button } from "../components/Button";
import { OtpInput } from "../components/OtpInput";
import { useAuth } from "../hooks/useAuth";
import { formatMmSs, useCountdown } from "../hooks/useCountdown";
import { useToast } from "../hooks/useToast";

export function VerifyOtpPage() {
  const {
    pendingOtp,
    setPendingFromChallenge,
    setAuthenticatedUser,
    clearPendingOtp,
  } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [otp, setOtp] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [shakeKey, setShakeKey] = useState(0);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isResending, setIsResending] = useState(false);

  const expiresIn = useCountdown(pendingOtp?.expiresAtMs ?? null);
  const resendIn = useCountdown(pendingOtp?.resendAvailableAtMs ?? null);

  useEffect(() => {
    if (errorMsg && otp.length < 6) {
      setErrorMsg("");
    }
  }, [otp, errorMsg]);

  if (!pendingOtp) {
    return <Navigate to="/login" replace />;
  }

  const isExpired = expiresIn === 0;
  const isSms = pendingOtp.channel === "sms";
  const displayDestination = pendingOtp.destination || pendingOtp.email;
  const lookupIdentifier = pendingOtp.identifier || pendingOtp.email;

  const handleVerify = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (otp.length !== 6) {
      setErrorMsg("Please enter all 6 digits of your verification code.");
      setShakeKey((k) => k + 1);
      return;
    }
    if (isExpired) {
      setErrorMsg("This code has expired. Please request a new OTP.");
      setShakeKey((k) => k + 1);
      return;
    }

    setErrorMsg("");
    setIsVerifying(true);
    try {
      const response = await authApi.verifyOtp(lookupIdentifier, otp);
      const authedUser = response.data.user;
      setAuthenticatedUser(authedUser);
      if (!authedUser.has_password) {
        showToast("Verified! You can optionally set a password for faster login.", "success");
        navigate("/setup-password", { replace: true });
      } else {
        showToast(`Welcome to CampusIV, ${authedUser.full_name}!`, "success");
        navigate("/dashboard", { replace: true });
      }
    } catch (error) {
      setShakeKey((k) => k + 1);
      if (error instanceof ApiError) {
        setErrorMsg(error.message);
        showToast(error.message, "error");
        if (error.code === "OTP_MAX_ATTEMPTS_EXCEEDED" || error.code === "OTP_EXPIRED") {
          setOtp("");
        }
      } else {
        setErrorMsg("Verification failed. Please try again.");
        showToast("Verification failed. Please try again.", "error");
      }
    } finally {
      setIsVerifying(false);
    }
  };

  const handleResend = async () => {
    if (resendIn > 0 || isResending) return;
    setIsResending(true);
    setErrorMsg("");
    try {
      const response = await authApi.resendOtp(lookupIdentifier, pendingOtp.purpose);
      setPendingFromChallenge(response.data, pendingOtp.purpose, lookupIdentifier);
      setOtp("");
      showToast("A fresh verification code has been sent.", "success");
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMsg(error.message);
        showToast(error.message, "error");
      } else {
        showToast("Could not resend code. Please try again.", "error");
      }
    } finally {
      setIsResending(false);
    }
  };

  return (
    <AuthLayout
      title={isSms ? "Verify your phone" : "Verify your email"}
      subtitle={`We sent a 6-digit code to ${displayDestination}`}
      footer={
        <Link
          to={pendingOtp.purpose === "register" ? "/register" : "/login"}
          onClick={clearPendingOtp}
          className="inline-flex items-center gap-1.5 font-semibold text-slate-600 hover:text-navy"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Use a different {isSms ? "number" : "email"}
        </Link>
      }
    >
      <form onSubmit={handleVerify} className="space-y-5" noValidate>
        <div className="flex items-center justify-between rounded-xl bg-surface px-3.5 py-2.5 text-xs">
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-600">
            {isSms ? (
              <Smartphone className="h-4 w-4 text-brand-teal" aria-hidden="true" />
            ) : (
              <MailCheck className="h-4 w-4 text-brand-teal" aria-hidden="true" />
            )}
            Via {pendingOtp.channel.toUpperCase()}
          </span>
          <span
            className={`inline-flex items-center gap-1 font-semibold tabular-nums ${
              isExpired ? "text-rose-600" : "text-navy"
            }`}
          >
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            {isExpired ? "Code expired" : `Expires in ${formatMmSs(expiresIn)}`}
          </span>
        </div>

        <div className="space-y-2">
          <OtpInput
            value={otp}
            onChange={setOtp}
            disabled={isVerifying}
            hasError={Boolean(errorMsg)}
            shakeKey={shakeKey}
          />
          {errorMsg && (
            <p role="alert" className="text-center text-xs font-medium text-rose-600">
              {errorMsg}
            </p>
          )}
        </div>

        <Button type="submit" isLoading={isVerifying} disabled={otp.length !== 6}>
          Verify &amp; Continue
        </Button>

        <div className="text-center">
          <button
            type="button"
            disabled={resendIn > 0 || isResending}
            onClick={handleResend}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-blue transition-colors hover:text-brand-blue-hover disabled:cursor-not-allowed disabled:text-slate-400"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isResending ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            {resendIn > 0 ? `Resend code in ${resendIn}s` : "Resend verification code"}
          </button>
        </div>

        <p className="text-center text-[11px] text-slate-400">
          {isSms
            ? "In local development mode without an SMS provider configured, check the backend terminal log for your SMS OTP."
            : "Check your inbox (and Spam/Promotions folder) for your 6-digit verification code."}
        </p>
      </form>
    </AuthLayout>
  );
}
