import { useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, Lock, X } from "lucide-react";
import { authApi } from "../api/auth";
import { ApiError } from "../api/client";
import { useAuth } from "../hooks/useAuth";
import { useToast } from "../hooks/useToast";
import { Button } from "./Button";
import { InputField } from "./InputField";

interface PasswordSecurityModalProps {
  open: boolean;
  onClose: () => void;
}

export function PasswordSecurityModal({ open, onClose }: PasswordSecurityModalProps) {
  const { user, setAuthenticatedUser } = useAuth();
  const { showToast } = useToast();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const hasPassword = Boolean(user?.has_password);

  const checks = {
    length: newPassword.length >= 8,
    letter: /[A-Za-z]/.test(newPassword),
    number: /\d/.test(newPassword),
    match: confirmPassword.length > 0 && newPassword === confirmPassword,
  };

  const resetAndClose = () => {
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setErrorMsg("");
    onClose();
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (hasPassword && !currentPassword) {
      setErrorMsg("Enter your current password.");
      return;
    }
    if (!checks.length || !checks.letter || !checks.number || !checks.match) {
      setErrorMsg("Meet all password requirements and confirm both fields match.");
      return;
    }

    setErrorMsg("");
    setIsSaving(true);
    try {
      const response = await authApi.setPassword(
        newPassword,
        hasPassword ? currentPassword : undefined
      );
      setAuthenticatedUser(response.data);
      showToast(response.message, "success");
      resetAndClose();
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMsg(error.message);
        showToast(error.message, "error");
      } else {
        showToast("Could not update password.", "error");
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pw-modal-title"
        >
          <motion.div
            className="fixed inset-0 bg-navy/60 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={resetAndClose}
          />
          <motion.div
            className="relative z-10 w-full max-w-md rounded-card bg-white p-6 shadow-card"
            initial={{ opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.98 }}
            transition={{ duration: 0.2 }}
          >
            <button
              type="button"
              onClick={resetAndClose}
              aria-label="Close password dialog"
              className="absolute right-4 top-4 rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-navy"
            >
              <X className="h-5 w-5" />
            </button>

            <h2 id="pw-modal-title" className="font-display text-lg font-bold text-navy">
              {hasPassword ? "Change Password" : "Set Account Password"}
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Sign in with email or phone + password anytime alongside OTP login.
            </p>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
              {hasPassword && (
                <InputField
                  id="modal-current-password"
                  label="Current Password"
                  type="password"
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => {
                    setCurrentPassword(e.target.value);
                    if (errorMsg) setErrorMsg("");
                  }}
                  leftIcon={<Lock className="h-4 w-4" />}
                  required
                />
              )}

              <InputField
                id="modal-new-password"
                label="New Password"
                type="password"
                autoComplete="new-password"
                placeholder="At least 8 characters"
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  if (errorMsg) setErrorMsg("");
                }}
                leftIcon={<Lock className="h-4 w-4" />}
                required
              />

              <InputField
                id="modal-confirm-password"
                label="Confirm New Password"
                type="password"
                autoComplete="new-password"
                placeholder="Re-enter password"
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

              <div className="flex gap-2.5 pt-1">
                <Button type="button" variant="secondary" onClick={resetAndClose}>
                  Cancel
                </Button>
                <Button type="submit" isLoading={isSaving}>
                  Save Password
                </Button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
