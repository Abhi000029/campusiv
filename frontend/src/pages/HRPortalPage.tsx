import { useEffect, useState, type FormEvent } from "react";
import { useParams } from "react-router-dom";
import {
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  GraduationCap,
  ShieldCheck,
  Users,
  XCircle,
} from "lucide-react";
import { ApiError } from "../api/client";
import { phase5Api } from "../api/phase5";
import { BrandLogo } from "../components/BrandLogo";
import { Button } from "../components/Button";
import { InputField } from "../components/InputField";
import { Spinner } from "../components/Spinner";
import type { HRPortalSummary, IVDecisionStatus } from "../types/phase5";

const DECISION_OPTIONS: Array<{
  value: IVDecisionStatus;
  label: string;
  sub: string;
  activeCls: string;
  icon: typeof CheckCircle2;
}> = [
  {
    value: "accepted",
    label: "Accept IV Request",
    sub: "Confirm slot & share entry rules",
    activeCls: "border-brand-teal bg-brand-teal-soft/70 text-teal-900 ring-2 ring-brand-teal/30",
    icon: CheckCircle2,
  },
  {
    value: "pending",
    label: "Propose Alternate Date",
    sub: "Keep pending & suggest another slot",
    activeCls: "border-amber-400 bg-amber-50 text-amber-900 ring-2 ring-amber-300/40",
    icon: Clock,
  },
  {
    value: "rejected",
    label: "Decline Request",
    sub: "Unable to host this batch",
    activeCls: "border-rose-400 bg-rose-50 text-rose-900 ring-2 ring-rose-300/40",
    icon: XCircle,
  },
];

export function HRPortalPage() {
  const { token = "" } = useParams();

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [summary, setSummary] = useState<HRPortalSummary | null>(null);

  const [decision, setDecision] = useState<IVDecisionStatus>("accepted");
  const [alternateDate, setAlternateDate] = useState("");
  const [responderName, setResponderName] = useState("");
  const [responderEmail, setResponderEmail] = useState("");
  const [companyNote, setCompanyNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submittedMessage, setSubmittedMessage] = useState("");

  useEffect(() => {
    setLoading(true);
    setErrorMsg("");
    phase5Api
      .getHRRequest(token)
      .then((res) => {
        const d = res.data;
        setSummary(d);
        setDecision(d.status === "rejected" ? "rejected" : d.status === "pending" ? "accepted" : "accepted");
        setAlternateDate(d.proposed_alternate_date || d.proposed_date || "");
        setResponderName(d.hr_responder_name || "");
        setResponderEmail(d.hr_responder_email || "");
        setCompanyNote(d.company_note || "");
      })
      .catch((err) => {
        setErrorMsg(
          err instanceof ApiError
            ? err.message
            : "This approval link is invalid or expired. Please contact the college coordinator."
        );
      })
      .finally(() => setLoading(false));
  }, [token]);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg("");
    try {
      const res = await phase5Api.submitHRDecision(token, {
        status: decision,
        proposed_alternate_date: alternateDate.trim(),
        responder_name: responderName.trim(),
        responder_email: responderEmail.trim(),
        company_note: companyNote.trim(),
      });
      setSummary(res.data);
      setSubmittedMessage(res.message);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Could not record your response.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-surface px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-2xl space-y-6">
        {/* Top Minimal Brand Header */}
        <header className="flex items-center justify-between">
          <BrandLogo size="sm" theme="dark" />
          <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-200 bg-brand-teal-soft px-3 py-1 text-[11px] font-semibold text-teal-800">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Verified Magic-Link Portal
          </span>
        </header>

        {loading ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-card bg-white p-14 text-brand-blue shadow-soft">
            <Spinner size="lg" />
            <p className="text-sm text-slate-500">Loading Industrial Visit request...</p>
          </div>
        ) : !summary ? (
          <div className="rounded-card border border-rose-200 bg-white p-8 text-center shadow-soft">
            <XCircle className="mx-auto h-10 w-10 text-rose-500" />
            <h1 className="mt-3 font-display text-xl font-bold text-navy">
              Link Unavailable
            </h1>
            <p className="mt-2 text-sm text-slate-600">{errorMsg}</p>
          </div>
        ) : (
          <>
            {/* Request Context Card */}
            <section className="rounded-card bg-navy p-6 text-white shadow-card sm:p-7">
              <p className="text-xs font-semibold uppercase tracking-wide text-teal-200">
                Industrial Visit Approval Request
              </p>
              <h1 className="mt-1 font-display text-2xl font-bold">{summary.company_name}</h1>
              <p className="mt-0.5 text-xs text-slate-300">{summary.company_city}</p>

              <div className="mt-5 grid grid-cols-1 gap-3 rounded-xl bg-white/10 p-4 text-xs sm:grid-cols-2">
                <div className="flex items-start gap-2">
                  <GraduationCap className="mt-0.5 h-4 w-4 shrink-0 text-teal-300" />
                  <div>
                    <p className="text-slate-300">College &amp; Department</p>
                    <p className="font-semibold text-white">{summary.college_name}</p>
                    <p className="text-slate-200">{summary.department}</p>
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <Users className="mt-0.5 h-4 w-4 shrink-0 text-teal-300" />
                  <div>
                    <p className="text-slate-300">Cohort &amp; Coordinator</p>
                    <p className="font-semibold text-white">{summary.student_count} students</p>
                    <p className="text-slate-200">
                      {summary.coordinator_name} ({summary.coordinator_role})
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-teal-300" />
                  <div>
                    <p className="text-slate-300">Requested Date</p>
                    <p className="font-semibold text-white">{summary.proposed_date}</p>
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-300" />
                  <div>
                    <p className="text-slate-300">Current Status</p>
                    <p className="font-bold uppercase tracking-wide text-teal-200">
                      {summary.status}
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-4 rounded-xl bg-white/5 p-3.5 text-xs leading-relaxed text-slate-200">
                <p className="font-semibold text-white">{summary.subject}</p>
                <p className="mt-1.5 whitespace-pre-line">{summary.message}</p>
              </div>
            </section>

            {/* Confirmation Receipt */}
            {submittedMessage && (
              <div className="rounded-card border border-teal-200 bg-brand-teal-soft p-5 text-sm text-teal-900 shadow-soft">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" />
                  <div>
                    <p className="font-display font-bold">Response Recorded Successfully</p>
                    <p className="mt-0.5 text-xs">{submittedMessage}</p>
                    <p className="mt-1 text-[11px] text-teal-800/80">
                      You can still update your response below if your schedule changes before the
                      link expires.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Response Form */}
            <form
              onSubmit={handleSubmit}
              className="space-y-5 rounded-card border border-slate-200/80 bg-white p-6 shadow-soft sm:p-7"
            >
              <div>
                <h2 className="font-display text-lg font-bold text-navy">
                  Submit Your Decision
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  No account or login required. Your response updates {summary.college_name}&rsquo;s
                  Decision List immediately.
                </p>
              </div>

              {errorMsg && (
                <p className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                  {errorMsg}
                </p>
              )}

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {DECISION_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  const active = decision === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setDecision(opt.value)}
                      className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition-all ${
                        active
                          ? opt.activeCls
                          : "border-slate-200 bg-slate-50/70 text-slate-700 hover:border-slate-300"
                      }`}
                    >
                      <Icon className="h-5 w-5" aria-hidden="true" />
                      <span className="mt-2 font-display text-xs font-bold">{opt.label}</span>
                      <span className="mt-0.5 text-[11px] opacity-80">{opt.sub}</span>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <InputField
                  id="hr-date"
                  label={
                    decision === "accepted"
                      ? "Confirmed Visit Date"
                      : decision === "pending"
                      ? "Suggested Alternate Date"
                      : "Alternate Date (Optional)"
                  }
                  type="date"
                  value={alternateDate}
                  onChange={(e) => setAlternateDate(e.target.value)}
                />
                <InputField
                  id="hr-name"
                  label="Your Name (Optional)"
                  placeholder="e.g. Priya Sharma, HR Lead"
                  value={responderName}
                  onChange={(e) => setResponderName(e.target.value)}
                />
              </div>

              <InputField
                id="hr-email"
                label="Official Email (Optional)"
                type="email"
                placeholder="e.g. campus-visits@company.com"
                value={responderEmail}
                onChange={(e) => setResponderEmail(e.target.value)}
              />

              <div className="space-y-1.5">
                <label
                  htmlFor="hr-note"
                  className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
                >
                  Instructions / Note for College (Optional)
                </label>
                <textarea
                  id="hr-note"
                  rows={4}
                  maxLength={1000}
                  value={companyNote}
                  onChange={(e) => setCompanyNote(e.target.value)}
                  placeholder="e.g. Report at Gate 2 by 9:30 AM. Students must carry college ID cards and wear closed shoes. No photography on the shop floor."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-navy focus:border-brand-blue focus:outline-none focus:ring-2 focus:ring-brand-blue/20"
                />
              </div>

              <Button type="submit" isLoading={submitting}>
                {decision === "accepted"
                  ? "Confirm & Accept IV Visit"
                  : decision === "rejected"
                  ? "Submit Decline Response"
                  : "Send Alternate Date Proposal"}
              </Button>

              {summary.expires_at && (
                <p className="text-center text-[11px] text-slate-400">
                  Link valid until{" "}
                  {new Date(summary.expires_at).toLocaleDateString("en-IN", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })}{" "}
                  · Powered by CampusIV
                </p>
              )}
            </form>
          </>
        )}
      </div>
    </div>
  );
}
