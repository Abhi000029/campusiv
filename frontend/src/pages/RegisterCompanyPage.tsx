import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Building2, CheckCircle2, Globe, Mail, Phone } from "lucide-react";
import { phase4Api } from "../api/phase4";
import { ApiError } from "../api/client";
import { AppShell } from "../components/AppShell";
import { Button } from "../components/Button";
import { InputField } from "../components/InputField";
import { useToast } from "../hooks/useToast";

export function RegisterCompanyPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [submitting, setSubmitting] = useState(false);

  const [form, setForm] = useState({
    name: "",
    city: "",
    state: "",
    address: "",
    industry: "",
    department_tags: "",
    description: "",
    visit_duration_hours: 3,
    capacity_min: 15,
    capacity_max: 60,
    fee_per_student_inr: 0,
    best_months: "Aug - Mar",
    contact_email: "",
    contact_phone: "",
    website: "",
    highlights: "",
    safety_notes: "College ID card and closed-toe shoes mandatory.",
  });

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await phase4Api.registerCompany(form);
      showToast(res.message, "success");
      navigate(`/companies?q=${encodeURIComponent(res.data.name)}`);
    } catch (err) {
      showToast(
        err instanceof ApiError ? err.message : "Could not register company.",
        "error"
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-3xl space-y-6">
        <Link
          to="/companies"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-navy"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Companies
        </Link>

        <section className="rounded-card bg-navy p-6 text-white shadow-card sm:p-8">
          <div className="flex items-center gap-2 text-xs font-semibold text-teal-200">
            <Building2 className="h-4 w-4" />
            <span>Partner Registration</span>
          </div>
          <h1 className="mt-2 font-display text-2xl font-bold sm:text-3xl">
            Register Your Company for Industrial Visits
          </h1>
          <p className="mt-1.5 text-sm text-slate-300">
            List your plant, tech hub, or lab so colleges across India can discover your facility,
            contact your team directly, and include you in AI-planned trips.
          </p>
        </section>

        <form
          onSubmit={handleSubmit}
          className="space-y-5 rounded-card border border-slate-200/80 bg-white p-6 shadow-soft sm:p-8"
        >
          <h2 className="font-display text-base font-bold text-navy">Company Information</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <InputField
              id="rc-name"
              label="Company Name"
              placeholder="e.g. Apex Robotics India"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              required
            />
            <InputField
              id="rc-industry"
              label="Industry"
              placeholder="e.g. Robotics & AI, Automotive"
              value={form.industry}
              onChange={(e) => setForm((f) => ({ ...f, industry: e.target.value }))}
              required
            />
            <InputField
              id="rc-city"
              label="City"
              placeholder="Bengaluru"
              value={form.city}
              onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
              required
            />
            <InputField
              id="rc-state"
              label="State"
              placeholder="Karnataka"
              value={form.state}
              onChange={(e) => setForm((f) => ({ ...f, state: e.target.value }))}
              required
            />
          </div>

          <InputField
            id="rc-address"
            label="Campus / Plant Address (auto-linked to Google Maps)"
            placeholder="e.g. Plot No. 44, Electronic City Phase 1, Bengaluru 560100"
            value={form.address}
            onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
          />

          <InputField
            id="rc-depts"
            label="Suitable Departments (comma-separated)"
            placeholder="AIML, Computer Science, Electronics, Mechanical"
            value={form.department_tags}
            onChange={(e) => setForm((f) => ({ ...f, department_tags: e.target.value }))}
            required
          />

          <div className="space-y-1.5">
            <label htmlFor="rc-desc" className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Company Overview
            </label>
            <textarea
              id="rc-desc"
              rows={3}
              required
              minLength={10}
              placeholder="Describe what students will learn and observe during the visit..."
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-navy focus:border-brand-blue focus:bg-white"
            />
          </div>

          <h2 className="border-t border-slate-100 pt-5 font-display text-base font-bold text-navy">
            Website &amp; Contact Details
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <InputField
              id="rc-website"
              label="Website URL"
              placeholder="https://company.com"
              leftIcon={<Globe className="h-4 w-4" />}
              value={form.website}
              onChange={(e) => setForm((f) => ({ ...f, website: e.target.value }))}
            />
            <InputField
              id="rc-phone"
              label="Contact Phone"
              placeholder="+91 80 4120 0000"
              leftIcon={<Phone className="h-4 w-4" />}
              value={form.contact_phone}
              onChange={(e) => setForm((f) => ({ ...f, contact_phone: e.target.value }))}
              required
            />
            <InputField
              id="rc-email"
              label="Contact Email"
              type="email"
              placeholder="visits@company.com"
              leftIcon={<Mail className="h-4 w-4" />}
              value={form.contact_email}
              onChange={(e) => setForm((f) => ({ ...f, contact_email: e.target.value }))}
              required
            />
          </div>

          <h2 className="border-t border-slate-100 pt-5 font-display text-base font-bold text-navy">
            Visit Logistics
          </h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <InputField
              id="rc-duration"
              label="Duration (hrs)"
              type="number"
              min={1}
              max={10}
              value={form.visit_duration_hours}
              onChange={(e) =>
                setForm((f) => ({ ...f, visit_duration_hours: Number(e.target.value) || 3 }))
              }
            />
            <InputField
              id="rc-cap-min"
              label="Min Batch"
              type="number"
              min={5}
              value={form.capacity_min}
              onChange={(e) =>
                setForm((f) => ({ ...f, capacity_min: Number(e.target.value) || 15 }))
              }
            />
            <InputField
              id="rc-cap-max"
              label="Max Batch"
              type="number"
              min={5}
              value={form.capacity_max}
              onChange={(e) =>
                setForm((f) => ({ ...f, capacity_max: Number(e.target.value) || 60 }))
              }
            />
            <InputField
              id="rc-fee"
              label="Fee / Student (₹)"
              type="number"
              min={0}
              value={form.fee_per_student_inr}
              onChange={(e) =>
                setForm((f) => ({ ...f, fee_per_student_inr: Number(e.target.value) || 0 }))
              }
            />
          </div>

          <InputField
            id="rc-highlights"
            label="Visit Highlights (separate with semicolons ;)"
            placeholder="Assembly line tour; R&D demo; Engineer Q&A"
            value={form.highlights}
            onChange={(e) => setForm((f) => ({ ...f, highlights: e.target.value }))}
            required
          />

          <InputField
            id="rc-safety"
            label="Safety & Dress Code Notes"
            value={form.safety_notes}
            onChange={(e) => setForm((f) => ({ ...f, safety_notes: e.target.value }))}
          />

          <Button type="submit" isLoading={submitting}>
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            <span>Publish Company Listing</span>
          </Button>
        </form>
      </div>
    </AppShell>
  );
}
