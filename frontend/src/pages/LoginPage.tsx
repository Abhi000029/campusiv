import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
} from "lucide-react";
import { authApi } from "../api/auth";
import { ApiError } from "../api/client";
import { AuthLayout } from "../components/AuthLayout";
import { Button } from "../components/Button";
import { InputField } from "../components/InputField";
import { useAuth } from "../hooks/useAuth";
import { useToast } from "../hooks/useToast";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^\+?[1-9]\d{9,14}$/;

type LoginMode = "otp" | "password";
type OtpChannel = "email" | "phone";

export function LoginPage() {
  const location = useLocation();
  const initialMode: LoginMode =
    (location.state as { mode?: LoginMode } | null)?.mode === "password"
      ? "password"
      : "otp";

  const [mode, setMode] = useState<LoginMode>(initialMode);
  const [otpChannel, setOtpChannel] = useState<OtpChannel>("email");

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [errorMsg, setErrorMsg] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const navigate = useNavigate();
  const { setPendingFromChallenge, setAuthenticatedUser } = useAuth();
  const { showToast } = useToast();

  const validateIdentifier = (raw: string, forceKind?: OtpChannel): string | null => {
    const trimmed = raw.trim();
    if (!trimmed) {
      if (forceKind === "phone") return "Please enter your registered phone number.";
      if (forceKind === "email") return "Please enter your registered email address.";
      return "Please enter your email address or phone number.";
    }
    const looksLikeEmail = forceKind === "email" || (!forceKind && trimmed.includes("@"));
    if (looksLikeEmail) {
      return EMAIL_REGEX.test(trimmed)
        ? null
        : "Enter a valid email address (e.g. you@college.edu).";
    }
    const compact = trimmed.replace(/[\s\-()]/g, "");
    return PHONE_REGEX.test(compact)
      ? null
      : "Enter a valid phone number (e.g. +919876543210).";
  };

  const normalizeIdentifier = (raw: string): string => {
    const trimmed = raw.trim();
    return trimmed.includes("@") ? trimmed.toLowerCase() : trimmed.replace(/[\s\-()]/g, "");
  };

  const handleOtpSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const validationError = validateIdentifier(identifier, otpChannel);
    if (validationError) {
      setErrorMsg(validationError);
      return;
    }

    const cleaned = normalizeIdentifier(identifier);
    setErrorMsg("");
    setIsSubmitting(true);
    try {
      const response = await authApi.login(cleaned);
      setPendingFromChallenge(response.data, "login", cleaned);
      showToast(response.message, "success");
      navigate("/verify-otp");
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMsg(error.message);
        showToast(error.message, "error");
      } else {
        showToast("Unable to send OTP right now. Please try again.", "error");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePasswordSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const validationError = validateIdentifier(identifier);
    if (validationError) {
      setErrorMsg(validationError);
      return;
    }
    if (!password) {
      setErrorMsg("Please enter your password.");
      return;
    }

    const cleaned = normalizeIdentifier(identifier);
    setErrorMsg("");
    setIsSubmitting(true);
    try {
      const response = await authApi.loginWithPassword(cleaned, password);
      setAuthenticatedUser(response.data.user);
      showToast(`Welcome back, ${response.data.user.full_name.split(" ")[0]}!`, "success");
      navigate("/dashboard", { replace: true });
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMsg(error.message);
        showToast(error.message, "error");
      } else {
        showToast("Sign in failed. Please try again.", "error");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Sign in with a 6-digit OTP (email or phone) or your account password."
      footer={
        <>
          New to CampusIV?{" "}
          <Link
            to="/register"
            className="font-semibold text-brand-blue hover:text-brand-blue-hover"
          >
            Create an account
          </Link>
        </>
      }
    >
      <div className="space-y-5">
        {/* Login Method Switcher */}
        <div
          role="tablist"
          aria-label="Sign in method"
          className="grid grid-cols-2 rounded-xl bg-surface p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "otp"}
            onClick={() => {
              setMode("otp");
              setErrorMsg("");
            }}
            className={[
              "inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-all",
              mode === "otp"
                ? "bg-white text-navy shadow-sm"
                : "text-slate-500 hover:text-navy",
            ].join(" ")}
          >
            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
            <span>OTP Login</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "password"}
            onClick={() => {
              setMode("password");
              setErrorMsg("");
            }}
            className={[
              "inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-all",
              mode === "password"
                ? "bg-white text-navy shadow-sm"
                : "text-slate-500 hover:text-navy",
            ].join(" ")}
          >
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Password</span>
          </button>
        </div>

        {mode === "otp" ? (
          <form onSubmit={handleOtpSubmit} className="space-y-4" noValidate>
            {/* Email / Phone toggle */}
            <div className="flex items-center gap-2 text-xs font-semibold">
              <button
                type="button"
                onClick={() => {
                  setOtpChannel("email");
                  setIdentifier("");
                  setErrorMsg("");
                }}
                className={[
                  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 transition-colors",
                  otpChannel === "email"
                    ? "border-brand-blue bg-blue-50 text-brand-blue"
                    : "border-slate-200 text-slate-500 hover:border-slate-300",
                ].join(" ")}
              >
                <Mail className="h-3.5 w-3.5" /> Email
              </button>
              <button
                type="button"
                onClick={() => {
                  setOtpChannel("phone");
                  setIdentifier("");
                  setErrorMsg("");
                }}
                className={[
                  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 transition-colors",
                  otpChannel === "phone"
                    ? "border-brand-blue bg-blue-50 text-brand-blue"
                    : "border-slate-200 text-slate-500 hover:border-slate-300",
                ].join(" ")}
              >
                <Phone className="h-3.5 w-3.5" /> Phone OTP
              </button>
            </div>

            <InputField
              id="login-otp-identifier"
              label={otpChannel === "email" ? "Email Address" : "Phone Number"}
              type={otpChannel === "email" ? "email" : "tel"}
              autoComplete={otpChannel === "email" ? "email" : "tel"}
              placeholder={otpChannel === "email" ? "you@college.edu" : "+919876543210"}
              value={identifier}
              onChange={(e) => {
                setIdentifier(e.target.value);
                if (errorMsg) setErrorMsg("");
              }}
              error={errorMsg}
              leftIcon={
                otpChannel === "email" ? (
                  <Mail className="h-4 w-4" />
                ) : (
                  <Phone className="h-4 w-4" />
                )
              }
              hint={
                otpChannel === "phone"
                  ? "Include country code (e.g. +919876543210). Dev SMS OTP prints in the backend log."
                  : undefined
              }
              autoFocus
              required
            />

            <Button type="submit" isLoading={isSubmitting}>
              <span>{otpChannel === "phone" ? "Send SMS OTP" : "Send Email OTP"}</span>
              {!isSubmitting && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
            </Button>

            <div className="flex items-center gap-2.5 rounded-xl bg-surface px-3.5 py-3 text-xs text-slate-500">
              <ShieldCheck className="h-4 w-4 shrink-0 text-brand-teal" aria-hidden="true" />
              <span>Single-use 6-digit verification code valid for 5 minutes.</span>
            </div>
          </form>
        ) : (
          <form onSubmit={handlePasswordSubmit} className="space-y-4" noValidate>
            <InputField
              id="login-pw-identifier"
              label="Email or Phone Number"
              type="text"
              autoComplete="username"
              placeholder="you@college.edu or +919876543210"
              value={identifier}
              onChange={(e) => {
                setIdentifier(e.target.value);
                if (errorMsg) setErrorMsg("");
              }}
              leftIcon={<Mail className="h-4 w-4" />}
              autoFocus
              required
            />

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="login-password"
                  className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
                >
                  Password
                </label>
                <Link
                  to="/forgot-password"
                  className="text-xs font-semibold text-brand-blue hover:text-brand-blue-hover"
                >
                  Forgot password?
                </Link>
              </div>
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errorMsg) setErrorMsg("");
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pl-10 pr-10 text-sm text-navy placeholder:text-slate-400 hover:border-slate-300 focus:border-brand-blue focus:bg-white"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-navy"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {errorMsg && (
              <p role="alert" className="text-xs font-medium text-rose-600">
                {errorMsg}
              </p>
            )}

            <Button type="submit" isLoading={isSubmitting}>
              <span>Sign in</span>
              {!isSubmitting && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
            </Button>

            <p className="text-center text-xs text-slate-400">
              Haven&apos;t created a password yet? Use{" "}
              <button
                type="button"
                onClick={() => {
                  setMode("otp");
                  setErrorMsg("");
                }}
                className="font-semibold text-brand-blue hover:underline"
              >
                OTP Login
              </button>{" "}
              first.
            </p>
          </form>
        )}
      </div>
    </AuthLayout>
  );
}
