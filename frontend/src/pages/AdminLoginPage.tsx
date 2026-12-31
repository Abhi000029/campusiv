import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Lock, ShieldCheck } from "lucide-react";
import { authApi } from "../api/auth";
import { ApiError } from "../api/client";
import { BrandLogo } from "../components/BrandLogo";
import { Button } from "../components/Button";
import { InputField } from "../components/InputField";
import { useAuth } from "../hooks/useAuth";
import { useToast } from "../hooks/useToast";

export function AdminLoginPage() {
  const { setAuthenticatedUser } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg("");
    setLoading(true);
    try {
      const res = await authApi.loginWithPassword(identifier.trim(), password);
      setAuthenticatedUser(res.data.user);
      showToast(`Signed in to Admin Console as ${res.data.user.full_name}.`, "success");
      navigate("/admin", { replace: true });
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : "Invalid credentials. Use an authorized Admin or Coordinator account."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-navy px-4 py-10 text-white">
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -right-24 -top-24 h-96 w-96 rounded-full bg-brand-blue/25 blur-3xl" />
        <div className="absolute -bottom-24 -left-24 h-96 w-96 rounded-full bg-brand-teal/20 blur-3xl" />
      </div>

      <div className="relative z-10 w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center">
          <BrandLogo size="md" theme="light" />
          <span className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-teal-400/30 bg-brand-teal/15 px-3 py-1 text-xs font-semibold text-teal-200">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Dedicated Admin Console
          </span>
          <h1 className="mt-3 font-display text-2xl font-bold tracking-tight">
            Admin Sign In
          </h1>
          <p className="mt-1 text-sm text-slate-300">
            Authorized coordinators and platform administrators only.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-card border border-white/10 bg-white p-6 text-navy shadow-card sm:p-7"
        >
          {errorMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {errorMsg}
            </div>
          )}

          <InputField
            id="admin-id"
            label="Admin Email or Phone"
            placeholder="admin@college.edu"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            required
          />

          <InputField
            id="admin-password"
            label="Password"
            type="password"
            placeholder="Enter your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />

          <Button type="submit" isLoading={loading}>
            <Lock className="h-4 w-4" aria-hidden="true" />
            <span>Enter Admin Console</span>
          </Button>

          <p className="text-center text-[11px] text-slate-500">
            Prefer OTP sign-in? Sign in on the{" "}
            <Link to="/login" className="font-semibold text-brand-blue hover:underline">
              regular login page
            </Link>{" "}
            and navigate to <code className="rounded bg-slate-100 px-1">/admin</code>.
          </p>
        </form>

        <div className="text-center">
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Return to Student App
          </Link>
        </div>
      </div>
    </div>
  );
}
