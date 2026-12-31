import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, Lock, Save, User as UserIcon } from "lucide-react";
import { phase4Api } from "../api/phase4";
import { ApiError } from "../api/client";
import { AppShell } from "../components/AppShell";
import { Button } from "../components/Button";
import { InputField } from "../components/InputField";
import { PasswordSecurityModal } from "../components/PasswordSecurityModal";
import { useAuth } from "../hooks/useAuth";
import { useToast } from "../hooks/useToast";

const YEAR_OPTIONS = [
  "1st Year",
  "2nd Year",
  "3rd Year",
  "4th Year",
  "Postgraduate",
  "Faculty / Staff",
];

const DIET_OPTIONS = ["", "Vegetarian", "Non-Vegetarian", "Vegan", "Jain", "No Preference"];

export function StudentDetailsPage() {
  const { user, setAuthenticatedUser } = useAuth();
  const { showToast } = useToast();

  const [saving, setSaving] = useState(false);
  const [showPwModal, setShowPwModal] = useState(false);
  const [form, setForm] = useState({
    full_name: "",
    college: "",
    department: "",
    year: "3rd Year",
    roll_number: "",
    emergency_contact: "",
    preferred_city: "",
    interests: "",
    dietary_preference: "",
    bio: "",
  });

  useEffect(() => {
    if (!user) return;
    setForm({
      full_name: user.full_name || "",
      college: user.college || "",
      department: user.department || "",
      year: user.year || "3rd Year",
      roll_number: user.roll_number || "",
      emergency_contact: user.emergency_contact || "",
      preferred_city: user.preferred_city || "",
      interests: user.interests || "",
      dietary_preference: user.dietary_preference || "",
      bio: user.bio || "",
    });
  }, [user]);

  const filledFields = [
    form.full_name,
    form.college,
    form.department,
    form.year,
    form.roll_number,
    form.emergency_contact,
    form.preferred_city,
    form.interests,
  ].filter((v) => v.trim().length > 0).length;
  const completionPct = Math.round((filledFields / 8) * 100);

  const handleSave = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await phase4Api.updateProfile(form);
      setAuthenticatedUser(res.data);
      showToast(res.message, "success");
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Could not save profile.", "error");
    } finally {
      setSaving(false);
    }
  };

  if (!user) return null;

  return (
    <AppShell>
      <div className="mx-auto max-w-3xl space-y-6">
        <section className="rounded-card bg-navy p-6 text-white shadow-card sm:p-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-200">
                <UserIcon className="h-3.5 w-3.5" /> Student Details &amp; Preferences
              </span>
              <h1 className="mt-1.5 font-display text-2xl font-bold sm:text-3xl">
                {user.full_name}
              </h1>
              <p className="mt-1 text-xs text-slate-300">
                {user.email} · {user.phone}
              </p>
            </div>
            <div className="rounded-xl bg-white/10 px-4 py-3 text-right">
              <p className="text-[11px] font-semibold uppercase text-teal-200">
                Profile Completeness
              </p>
              <p className="font-display text-2xl font-bold">{completionPct}%</p>
            </div>
          </div>
          <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-white/15">
            <div
              className="h-full rounded-full bg-gradient-to-r from-brand-blue to-brand-teal transition-all"
              style={{ width: `${completionPct}%` }}
            />
          </div>
        </section>

        <form
          onSubmit={handleSave}
          className="space-y-5 rounded-card border border-slate-200/80 bg-white p-6 shadow-soft sm:p-8"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <InputField
              id="pf-name"
              label="Full Name"
              value={form.full_name}
              onChange={(e) => setForm((f) => ({ ...f, full_name: e.target.value }))}
              required
            />
            <InputField
              id="pf-roll"
              label="Roll Number / USN"
              placeholder="e.g. 1RV22AI045"
              value={form.roll_number}
              onChange={(e) => setForm((f) => ({ ...f, roll_number: e.target.value }))}
            />
            <InputField
              id="pf-college"
              label="College Name"
              value={form.college}
              onChange={(e) => setForm((f) => ({ ...f, college: e.target.value }))}
              required
            />
            <InputField
              id="pf-dept"
              label="Department"
              value={form.department}
              onChange={(e) => setForm((f) => ({ ...f, department: e.target.value }))}
              required
            />
            <div className="space-y-1.5">
              <label htmlFor="pf-year" className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Year of Study
              </label>
              <select
                id="pf-year"
                value={form.year}
                onChange={(e) => setForm((f) => ({ ...f, year: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-navy"
              >
                {YEAR_OPTIONS.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
            <InputField
              id="pf-emergency"
              label="Emergency Contact Number"
              placeholder="+91 98XXXXXXXX"
              value={form.emergency_contact}
              onChange={(e) => setForm((f) => ({ ...f, emergency_contact: e.target.value }))}
            />
            <InputField
              id="pf-city"
              label="Preferred IV City"
              placeholder="e.g. Bengaluru, Pune, Chennai"
              value={form.preferred_city}
              onChange={(e) => setForm((f) => ({ ...f, preferred_city: e.target.value }))}
            />
            <div className="space-y-1.5">
              <label htmlFor="pf-diet" className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Dietary Preference
              </label>
              <select
                id="pf-diet"
                value={form.dietary_preference}
                onChange={(e) => setForm((f) => ({ ...f, dietary_preference: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-navy"
              >
                {DIET_OPTIONS.map((d) => (
                  <option key={d || "none"} value={d}>
                    {d || "Select preference"}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <InputField
            id="pf-interests"
            label="Interests & Domains (helps AI & ML recommendations)"
            placeholder="robotics, cloud computing, EV batteries, biotechnology"
            value={form.interests}
            onChange={(e) => setForm((f) => ({ ...f, interests: e.target.value }))}
          />

          <div className="space-y-1.5">
            <label htmlFor="pf-bio" className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Short Bio / Notes
            </label>
            <textarea
              id="pf-bio"
              rows={2}
              placeholder="Any notes for trip leads or faculty coordinators..."
              value={form.bio}
              onChange={(e) => setForm((f) => ({ ...f, bio: e.target.value }))}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-navy"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5">
            <button
              type="button"
              onClick={() => setShowPwModal(true)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-blue hover:underline"
            >
              <Lock className="h-3.5 w-3.5" />
              {user.has_password ? "Change Account Password" : "Set Account Password"}
            </button>
            <Button type="submit" fullWidth={false} isLoading={saving}>
              {saving ? <CheckCircle2 className="h-4 w-4" /> : <Save className="h-4 w-4" />}
              <span>Save Student Details</span>
            </Button>
          </div>
        </form>
      </div>

      <PasswordSecurityModal open={showPwModal} onClose={() => setShowPwModal(false)} />
    </AppShell>
  );
}
