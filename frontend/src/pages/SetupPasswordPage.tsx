import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { CheckCircle2, Eye, EyeOff, Lock } from "lucide-react";
import { authApi } from "../api/auth";
import { ApiError } from "../api/client";
import { AuthLayout } from "../components/AuthLayout";
import { Button } from "../components/Button";
import { useAuth } from "../hooks/useAuth";
import { useToast } from "../hooks/useToast";

export function SetupPasswordPage() {
  const { user, setAuthenticatedUser } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const checks = {
    length: newPassword.length >= 8,
    letter: /[A-Za-z]/.test(newPassword),
    number: /\d/.test(newPassword),
    match: confirmPassword.length > 0 && newPassword === confirmPassword,
  };
  const allValid = checks.length && checks.letter && checks.number && checks.match;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!allValid) {
      setErrorMsg("Please meet all password requirements and confirm both fields match.");
      return;
    }

    setErrorMsg("");
    setIsSaving(true);
    try {
      const response = await authApi.setPassword(newPassword);
      setAuthenticatedUser(response.data);
      showToast("Password saved! You can use it on your next login.", "success");
      navigate("/dashboard", { replace: true });
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMsg(error.message);
        showToast(error.message, "error");
      } else {
        showToast("Could not save password. Please try again.", "error");
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <AuthLayout
      title="Set up a password"
      subtitle={`Hi ${user?.full_name.split(" ")[0] || "there"} — create an optional password for faster sign-in next time.`}
      footer={
        <button
          type="button"
          onClick={() => navigate("/dashboard", { replace: true })}
          className="font-semibold text-slate-500 hover:text-navy"
        >
          Skip for now (keep using OTP) →
        </button>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="space-y-1.5">
          <label
            htmlFor="setup-new-password"
            className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
          >
            New Password
          </label>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="setup-new-password"
              type={showPasswords ? "text" : "password"}
              autoComplete="new-password"
              placeholder="At least 8 characters"
              value={newPassword}
              onChange={(e) => {
                setNewPassword(e.target.value);
                if (errorMsg) setErrorMsg("");
              }}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pl-10 pr-10 text-sm text-navy placeholder:text-slate-400 focus:border-brand-blue focus:bg-white"
              autoFocus
              required
            />
            <button
              type="button"
              onClick={() => setShowPasswords((s) => !s)}
              aria-label={showPasswords ? "Hide passwords" : "Show passwords"}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-navy"
            >
              {showPasswords ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="setup-confirm-password"
            className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
          >
            Confirm Password
          </label>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="setup-confirm-password"
              type={showPasswords ? "text" : "password"}
              autoComplete="new-password"
              placeholder="Re-enter your password"
              value={confirmPassword}
              onChange={(e) => {
                setConfirmPassword(e.target.value);
                if (errorMsg) setErrorMsg("");
              }}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pl-10 pr-3.5 text-sm text-navy placeholder:text-slate-400 focus:border-brand-blue focus:bg-white"
              required
            />
          </div>
        </div>

        {/* Strength Checklist */}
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

        <Button type="submit" isLoading={isSaving} disabled={!allValid}>
          Save Password &amp; Continue
        </Button>
      </form>
    </AuthLayout>
  );
}
