import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Building2,
  GraduationCap,
  Mail,
  Phone,
  User as UserIcon,
  Users,
} from "lucide-react";
import { authApi } from "../api/auth";
import { ApiError } from "../api/client";
import { AuthLayout } from "../components/AuthLayout";
import { Button } from "../components/Button";
import { InputField } from "../components/InputField";
import { useAuth } from "../hooks/useAuth";
import { useToast } from "../hooks/useToast";
import type { RegisterPayload, UserRole } from "../types/auth";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^\+?[1-9]\d{9,14}$/;

const YEAR_OPTIONS = [
  "1st Year",
  "2nd Year",
  "3rd Year",
  "4th Year",
  "Postgraduate",
  "Faculty / Staff",
];

type FormErrors = Partial<Record<keyof RegisterPayload, string>>;

export function RegisterPage() {
  const [form, setForm] = useState<RegisterPayload>({
    full_name: "",
    college: "",
    department: "",
    year: "3rd Year",
    email: "",
    phone: "",
    role: "student",
  });
  const [errors, setErrors] = useState<FormErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  const navigate = useNavigate();
  const { setPendingFromChallenge } = useAuth();
  const { showToast } = useToast();

  const updateField = <K extends keyof RegisterPayload>(
    key: K,
    value: RegisterPayload[K]
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) {
      setErrors((prev) => ({ ...prev, [key]: undefined }));
    }
  };

  const validate = (): FormErrors => {
    const nextErrors: FormErrors = {};
    const compactPhone = form.phone.replace(/[\s\-()]/g, "");

    if (form.full_name.trim().length < 2) {
      nextErrors.full_name = "Enter your full name.";
    }
    if (form.college.trim().length < 2) {
      nextErrors.college = "Enter your college or university name.";
    }
    if (form.department.trim().length < 2) {
      nextErrors.department = "Enter your academic department.";
    }
    if (!form.year.trim()) {
      nextErrors.year = "Select your year of study.";
    }
    if (!EMAIL_REGEX.test(form.email.trim())) {
      nextErrors.email = "Enter a valid email address.";
    }
    if (!PHONE_REGEX.test(compactPhone)) {
      nextErrors.phone = "Enter 10-15 digits (optional leading +, e.g. +919876543210).";
    }
    return nextErrors;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const validationErrors = validate();
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      showToast("Please review the highlighted fields.", "error");
      return;
    }

    setIsSubmitting(true);
    try {
      const payload: RegisterPayload = {
        ...form,
        full_name: form.full_name.trim(),
        college: form.college.trim(),
        department: form.department.trim(),
        email: form.email.trim().toLowerCase(),
        phone: form.phone.replace(/[\s\-()]/g, ""),
      };
      const response = await authApi.register(payload);
      setPendingFromChallenge(response.data, "register");
      showToast("Verification code sent to your email.", "success");
      navigate("/verify-otp");
    } catch (error) {
      if (error instanceof ApiError) {
        if (Array.isArray(error.details)) {
          const serverErrors: FormErrors = {};
          error.details.forEach((detail) => {
            if (detail.field && detail.message) {
              serverErrors[detail.field as keyof RegisterPayload] = detail.message;
            }
          });
          setErrors(serverErrors);
        }
        showToast(error.message, "error");
      } else {
        showToast("Registration failed. Please try again.", "error");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const roles: Array<{ value: UserRole; label: string; Icon: typeof GraduationCap }> = [
    { value: "student", label: "Student", Icon: GraduationCap },
    { value: "coordinator", label: "Coordinator", Icon: Users },
  ];

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Join your campus to discover companies and plan Industrial Visits."
      footer={
        <>
          Already registered?{" "}
          <Link
            to="/login"
            className="font-semibold text-brand-blue hover:text-brand-blue-hover"
          >
            Sign in with OTP
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {/* Role Segmented Selector */}
        <fieldset className="space-y-1.5">
          <legend className="text-xs font-semibold uppercase tracking-wide text-slate-600">
            I am registering as
          </legend>
          <div className="grid grid-cols-2 gap-2.5">
            {roles.map(({ value, label, Icon }) => {
              const active = form.role === value;
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => updateField("role", value)}
                  className={[
                    "flex items-center justify-center gap-2 rounded-xl border-2 px-3 py-2.5 text-sm font-semibold transition-all",
                    active
                      ? "border-brand-blue bg-blue-50/70 text-brand-blue"
                      : "border-slate-200 bg-slate-50/70 text-slate-600 hover:border-slate-300",
                  ].join(" ")}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  {label}
                </button>
              );
            })}
          </div>
        </fieldset>

        <InputField
          id="reg-name"
          label="Full Name"
          placeholder="Priya Sharma"
          autoComplete="name"
          value={form.full_name}
          onChange={(e) => updateField("full_name", e.target.value)}
          error={errors.full_name}
          leftIcon={<UserIcon className="h-4 w-4" />}
          required
        />

        <InputField
          id="reg-college"
          label="College Name"
          placeholder="NIT Trichy"
          autoComplete="organization"
          value={form.college}
          onChange={(e) => updateField("college", e.target.value)}
          error={errors.college}
          leftIcon={<Building2 className="h-4 w-4" />}
          required
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <InputField
            id="reg-dept"
            label="Department"
            placeholder="Computer Science"
            value={form.department}
            onChange={(e) => updateField("department", e.target.value)}
            error={errors.department}
            required
          />

          <div className="space-y-1.5">
            <label
              htmlFor="reg-year"
              className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
            >
              Year of Study
            </label>
            <select
              id="reg-year"
              value={form.year}
              onChange={(e) => updateField("year", e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-navy transition-colors hover:border-slate-300 focus:border-brand-blue focus:bg-white"
            >
              {YEAR_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
            {errors.year && (
              <p role="alert" className="text-xs font-medium text-rose-600">
                {errors.year}
              </p>
            )}
          </div>
        </div>

        <InputField
          id="reg-email"
          label="Email Address"
          type="email"
          autoComplete="email"
          placeholder="priya@college.edu"
          value={form.email}
          onChange={(e) => updateField("email", e.target.value)}
          error={errors.email}
          leftIcon={<Mail className="h-4 w-4" />}
          required
        />

        <InputField
          id="reg-phone"
          label="Phone Number"
          type="tel"
          autoComplete="tel"
          placeholder="+919876543210"
          value={form.phone}
          onChange={(e) => updateField("phone", e.target.value)}
          error={errors.phone}
          leftIcon={<Phone className="h-4 w-4" />}
          required
        />

        <div className="pt-1">
          <Button type="submit" isLoading={isSubmitting}>
            <span>Send Verification Code</span>
            {!isSubmitting && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
          </Button>
        </div>
      </form>
    </AuthLayout>
  );
}
