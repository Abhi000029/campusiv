import { AnimatePresence, motion } from "framer-motion";
import {
  BadgeCheck,
  Calendar,
  CheckCircle2,
  Clock,
  Globe,
  IndianRupee,
  Mail,
  MapPin,
  Phone,
  Plus,
  ShieldAlert,
  Users,
  X,
} from "lucide-react";
import type { Company } from "../types/phase2";
import { Button } from "./Button";

interface CompanyDetailModalProps {
  company: Company | null;
  matchPercent?: number;
  isSelected?: boolean;
  onClose: () => void;
  onPlanWithCompany: (company: Company) => void;
}

export function CompanyDetailModal({
  company,
  matchPercent,
  isSelected = false,
  onClose,
  onPlanWithCompany,
}: CompanyDetailModalProps) {
  return (
    <AnimatePresence>
      {company && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="company-modal-title"
        >
          <motion.div
            className="fixed inset-0 bg-navy/60 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.div
            className="relative z-10 max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-card bg-white p-6 shadow-card sm:p-8"
            initial={{ opacity: 0, y: 18, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
            transition={{ duration: 0.22 }}
          >
            <button
              type="button"
              onClick={onClose}
              aria-label="Close company details"
              className="absolute right-4 top-4 rounded-xl p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-navy"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="pr-10">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-brand-teal-soft px-2.5 py-0.5 text-xs font-semibold text-teal-800">
                  <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Verified Partner
                </span>
                <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-brand-blue">
                  {company.industry}
                </span>
                {typeof matchPercent === "number" && (
                  <span className="rounded-full bg-navy px-2.5 py-0.5 text-xs font-semibold text-teal-200">
                    {matchPercent}% Match
                  </span>
                )}
              </div>

              <h2
                id="company-modal-title"
                className="mt-3 font-display text-2xl font-bold text-navy"
              >
                {company.name}
              </h2>
              <p className="mt-1 inline-flex items-start gap-1.5 text-sm text-slate-500">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand-teal" aria-hidden="true" />
                <span>
                  {company.address ? `${company.address}` : `${company.city}, ${company.state}`}
                </span>
              </p>
              {company.location_url && (
                <a
                  href={company.location_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-brand-blue hover:underline"
                >
                  Open Location in Google Maps ↗
                </a>
              )}
            </div>

            <p className="mt-4 text-sm leading-relaxed text-slate-600">
              {company.description}
            </p>

            {/* Quick Facts */}
            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl bg-surface p-3">
                <p className="flex items-center gap-1 text-[11px] font-semibold uppercase text-slate-400">
                  <Clock className="h-3.5 w-3.5" /> Duration
                </p>
                <p className="mt-1 text-sm font-bold text-navy">
                  {company.visit_duration_hours} hrs
                </p>
              </div>
              <div className="rounded-xl bg-surface p-3">
                <p className="flex items-center gap-1 text-[11px] font-semibold uppercase text-slate-400">
                  <Users className="h-3.5 w-3.5" /> Batch Size
                </p>
                <p className="mt-1 text-sm font-bold text-navy">
                  {company.capacity_min}–{company.capacity_max}
                </p>
              </div>
              <div className="rounded-xl bg-surface p-3">
                <p className="flex items-center gap-1 text-[11px] font-semibold uppercase text-slate-400">
                  <IndianRupee className="h-3.5 w-3.5" /> Fee / Student
                </p>
                <p className="mt-1 text-sm font-bold text-navy">
                  {company.fee_per_student_inr === 0
                    ? "Free"
                    : `₹${company.fee_per_student_inr}`}
                </p>
              </div>
              <div className="rounded-xl bg-surface p-3">
                <p className="flex items-center gap-1 text-[11px] font-semibold uppercase text-slate-400">
                  <Calendar className="h-3.5 w-3.5" /> Best Months
                </p>
                <p className="mt-1 text-sm font-bold text-navy">
                  {company.best_months}
                </p>
              </div>
            </div>

            {/* Department Tags */}
            <div className="mt-5">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Suitable Departments
              </h3>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {company.department_tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </div>

            {/* Visit Highlights */}
            <div className="mt-5">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Visit Highlights
              </h3>
              <ul className="mt-2 space-y-2">
                {company.highlights.map((item) => (
                  <li key={item} className="flex items-start gap-2 text-sm text-slate-700">
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-brand-teal"
                      aria-hidden="true"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Safety Notes */}
            <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-900">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
              <div>
                <p className="font-semibold">Safety &amp; Entry Requirements</p>
                <p className="mt-0.5 leading-relaxed">{company.safety_notes}</p>
              </div>
            </div>

            {/* Footer */}
            <div className="mt-6 flex flex-col gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <Mail className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  {company.contact_email}
                </span>
                {company.contact_phone && (
                  <a
                    href={`tel:${company.contact_phone.replace(/\s+/g, "")}`}
                    className="inline-flex items-center gap-1 font-medium text-navy hover:text-brand-blue"
                  >
                    <Phone className="h-3.5 w-3.5 text-brand-teal" aria-hidden="true" />
                    {company.contact_phone}
                  </a>
                )}
                {company.website && (
                  <a
                    href={company.website}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-brand-blue hover:underline"
                  >
                    <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                    Website
                  </a>
                )}
              </div>
              <div className="flex shrink-0 gap-2.5">
                <Button variant="secondary" fullWidth={false} onClick={onClose}>
                  Close
                </Button>
                <Button fullWidth={false} onClick={() => onPlanWithCompany(company)}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>{isSelected ? "Open in Planner" : "Add to AI Planner"}</span>
                </Button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
