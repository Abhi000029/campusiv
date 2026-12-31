import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Globe,
  Link2,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Plus,
  Send,
  ShieldCheck,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { phase2Api } from "../api/phase2";
import { phase5Api } from "../api/phase5";
import { ApiError } from "../api/client";
import { AppShell } from "../components/AppShell";
import { Button } from "../components/Button";
import { InputField } from "../components/InputField";
import { Spinner } from "../components/Spinner";
import { useAuth } from "../hooks/useAuth";
import { useToast } from "../hooks/useToast";
import type { Company } from "../types/phase2";
import type {
  IVDecisionListResponse,
  IVDecisionStatus,
  IVRequestItem,
  MagicLinkData,
} from "../types/phase5";

const STATUS_BADGE: Record<IVDecisionStatus, { label: string; cls: string }> = {
  pending: { label: "Pending", cls: "bg-amber-50 text-amber-700 border border-amber-200" },
  accepted: { label: "Accepted", cls: "bg-brand-teal-soft text-teal-800 border border-teal-200" },
  rejected: { label: "Rejected", cls: "bg-rose-50 text-rose-700 border border-rose-200" },
};

export function DecisionsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [filter, setFilter] = useState<"all" | IVDecisionStatus>("all");
  const [data, setData] = useState<IVDecisionListResponse>({
    items: [],
    pending_count: 0,
    accepted_count: 0,
    rejected_count: 0,
  });
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [showNew, setShowNew] = useState(false);
  const [creating, setCreating] = useState(false);
  const [magicTarget, setMagicTarget] = useState<IVRequestItem | null>(null);
  const [magicData, setMagicData] = useState<MagicLinkData | null>(null);
  const [magicLoading, setMagicLoading] = useState(false);

  const [form, setForm] = useState({
    company_id: "",
    student_count: 40,
    proposed_date: new Date(Date.now() + 21 * 86400000).toISOString().slice(0, 10),
    send_email: true,
    message: "",
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await phase5Api.listRequests(filter);
      setData(res.data);
    } catch {
      showToast("Could not load IV decision list.", "error");
    } finally {
      setLoading(false);
    }
  }, [filter, showToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    void phase2Api
      .listCompanies()
      .then((res) => {
        setCompanies(res.data.items);
        if (res.data.items.length > 0 && !form.company_id) {
          setForm((f) => ({ ...f, company_id: String(res.data.items[0].id) }));
        }
      })
      .catch(() => {});
  }, []);

  const handleCreate = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!form.company_id) return;
    setCreating(true);
    try {
      const res = await phase5Api.createRequest({
        company_id: Number(form.company_id),
        student_count: form.student_count,
        proposed_date: form.proposed_date,
        send_email: form.send_email,
        message: form.message.trim(),
      });
      showToast(res.message, "success");
      setShowNew(false);
      setForm((f) => ({ ...f, message: "" }));
      void loadData();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Could not send request.", "error");
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!window.confirm("Remove this company request from your Decision List?")) return;
    setBusyId(id);
    try {
      await phase5Api.deleteRequest(id);
      showToast("Request deleted.", "info");
      void loadData();
    } catch {
      showToast("Could not delete request.", "error");
    } finally {
      setBusyId(null);
    }
  };

  const handleOpenMagicLink = async (item: IVRequestItem) => {
    setMagicTarget(item);
    setMagicData(null);
    setMagicLoading(true);
    try {
      const res = await phase5Api.generateMagicLink(item.id);
      setMagicData(res.data);
      showToast(res.message, "success");
    } catch (err) {
      showToast(
        err instanceof ApiError ? err.message : "Could not generate HR approval link.",
        "error"
      );
      setMagicTarget(null);
    } finally {
      setMagicLoading(false);
    }
  };

  const handleCopyMagicLink = async () => {
    if (!magicData) return;
    try {
      await navigator.clipboard.writeText(magicData.magic_link_url);
      showToast("HR approval link copied to clipboard!", "success");
    } catch {
      showToast("Select and copy the link manually.", "info");
    }
  };

  const buildWhatsAppUrl = (companyName: string, phone: string) => {
    const text = `Hello Team ${companyName}, I am ${user?.full_name} from ${user?.college} (${user?.department}). We are requesting an Industrial Visit slot. Please confirm availability.`;
    const digits = phone.replace(/\D/g, "");
    const target = digits.length === 10 ? `91${digits}` : digits;
    return target
      ? `https://wa.me/${target}?text=${encodeURIComponent(text)}`
      : `https://wa.me/?text=${encodeURIComponent(text)}`;
  };

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Header */}
        <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-navy sm:text-3xl">
              Company IV Decision List
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Read-only status tracker. Only the <strong>company HR team</strong> can Accept,
              Propose an Alternate Date, or Reject via their secure Magic-Link approval portal.
            </p>
          </div>
          <Button fullWidth={false} onClick={() => setShowNew(true)}>
            <Plus className="h-4 w-4" />
            <span>New IV Request</span>
          </Button>
        </section>

        {/* Summary KPI Cards */}
        <section className="grid grid-cols-3 gap-3 sm:gap-4">
          <button
            type="button"
            onClick={() => setFilter("pending")}
            className="rounded-card border border-amber-200 bg-white p-4 text-left shadow-soft hover:shadow-card"
          >
            <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-700">
              <Clock className="h-4 w-4" /> Pending
            </p>
            <p className="mt-2 font-display text-2xl font-bold text-navy">{data.pending_count}</p>
          </button>
          <button
            type="button"
            onClick={() => setFilter("accepted")}
            className="rounded-card border border-teal-200 bg-white p-4 text-left shadow-soft hover:shadow-card"
          >
            <p className="flex items-center gap-1.5 text-xs font-semibold text-teal-700">
              <CheckCircle2 className="h-4 w-4" /> Accepted
            </p>
            <p className="mt-2 font-display text-2xl font-bold text-navy">{data.accepted_count}</p>
          </button>
          <button
            type="button"
            onClick={() => setFilter("rejected")}
            className="rounded-card border border-rose-200 bg-white p-4 text-left shadow-soft hover:shadow-card"
          >
            <p className="flex items-center gap-1.5 text-xs font-semibold text-rose-600">
              <XCircle className="h-4 w-4" /> Rejected
            </p>
            <p className="mt-2 font-display text-2xl font-bold text-navy">{data.rejected_count}</p>
          </button>
        </section>

        {/* Filter Pills */}
        <div className="flex flex-wrap gap-2">
          {(["all", "pending", "accepted", "rejected"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`rounded-full px-4 py-1.5 text-xs font-semibold capitalize transition-colors ${
                filter === tab
                  ? "bg-navy text-white"
                  : "border border-slate-200 bg-white text-slate-600 hover:text-navy"
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        {/* Request List */}
        {loading ? (
          <div className="flex items-center justify-center py-16 text-brand-blue">
            <Spinner size="lg" />
          </div>
        ) : data.items.length === 0 ? (
          <div className="rounded-card border border-dashed border-slate-300 bg-white p-12 text-center">
            <Mail className="mx-auto h-10 w-10 text-slate-300" />
            <p className="mt-3 font-display text-base font-bold text-navy">
              No {filter === "all" ? "" : filter} IV requests yet
            </p>
            <p className="mt-1 text-sm text-slate-500">
              Click <strong>New IV Request</strong> or ask IV Buddy Voice: &ldquo;Send email to Infosys for IV&rdquo;.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {data.items.map((item) => {
              const badge = STATUS_BADGE[item.status];
              return (
                <article
                  key={item.id}
                  className="rounded-card border border-slate-200/80 bg-white p-5 shadow-soft"
                >
                  <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${badge.cls}`}>
                          {badge.label}
                        </span>
                        {item.email_sent && (
                          <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-brand-blue">
                            Email Sent
                          </span>
                        )}
                        {item.hr_responded_at && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-teal-100 px-2.5 py-0.5 text-[11px] font-bold text-teal-900">
                            <ShieldCheck className="h-3 w-3" /> HR Responded
                          </span>
                        )}
                        <span className="text-xs text-slate-400">
                          {item.student_count} students · {item.proposed_date}
                        </span>
                      </div>
                      <h2 className="font-display text-lg font-bold text-navy">
                        {item.company_name}
                      </h2>
                      <p className="text-xs text-slate-500">
                        {item.company_city} · {item.company_email}
                      </p>
                      {item.proposed_alternate_date && (
                        <p className="text-xs font-semibold text-teal-800">
                          Confirmed / Alternate Date: {item.proposed_alternate_date}
                        </p>
                      )}
                      {item.hr_responder_name && (
                        <p className="text-[11px] text-slate-500">
                          Responded by: <strong className="text-navy">{item.hr_responder_name}</strong>
                          {item.hr_responder_email ? ` (${item.hr_responder_email})` : ""}
                        </p>
                      )}
                      {item.company_note && (
                        <p className="rounded-lg bg-surface px-3 py-1.5 text-xs text-slate-600">
                          Note: {item.company_note}
                        </p>
                      )}
                    </div>

                    {/* Company-Only Locked Decision Status */}
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-semibold text-slate-600"
                        title="Only the company HR team can update this status via their signed Magic-Link portal."
                      >
                        <Lock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                        {item.hr_responded_at
                          ? `Verified by Company HR`
                          : "Company HR Approval Required"}
                      </span>
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => void handleDelete(item.id)}
                        aria-label="Delete request"
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {/* Quick Outreach Links */}
                  <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3 text-xs">
                    <button
                      type="button"
                      onClick={() => void handleOpenMagicLink(item)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-brand-teal-soft px-3 py-1.5 font-semibold text-teal-900 hover:bg-teal-200/70"
                    >
                      <Link2 className="h-3.5 w-3.5" /> Share HR Magic Link
                    </button>
                    <a
                      href={buildWhatsAppUrl(item.company_name, item.company_phone)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 font-semibold text-emerald-700 hover:bg-emerald-100"
                    >
                      <MessageCircle className="h-3.5 w-3.5" /> WhatsApp
                    </a>
                    {item.company_phone && (
                      <a
                        href={`tel:${item.company_phone.replace(/\s+/g, "")}`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 font-semibold text-navy hover:bg-surface"
                      >
                        <Phone className="h-3.5 w-3.5 text-brand-teal" /> Call
                      </a>
                    )}
                    {item.company_website && (
                      <a
                        href={item.company_website}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 font-semibold text-brand-blue hover:bg-blue-50"
                      >
                        <Globe className="h-3.5 w-3.5" /> Website
                      </a>
                    )}
                    {item.company_location_url && (
                      <a
                        href={item.company_location_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 font-semibold text-slate-600 hover:bg-surface"
                      >
                        <MapPin className="h-3.5 w-3.5 text-brand-teal" /> Map
                      </a>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Create Request Modal */}
      <AnimatePresence>
        {showNew && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
            <motion.div
              className="fixed inset-0 bg-navy/60 backdrop-blur-sm"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowNew(false)}
            />
            <motion.div
              className="relative z-10 w-full max-w-lg rounded-card bg-white p-6 shadow-card"
              initial={{ opacity: 0, y: 16, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.98 }}
            >
              <button
                type="button"
                onClick={() => setShowNew(false)}
                className="absolute right-4 top-4 rounded-xl p-2 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
              <h2 className="font-display text-lg font-bold text-navy">New IV Request</h2>
              <p className="mt-1 text-xs text-slate-500">
                Adds the company as Pending and dispatches a live preview email via SMTP to your inbox in dev mode.
              </p>

              <form onSubmit={handleCreate} className="mt-4 space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="dec-comp" className="block text-xs font-semibold uppercase text-slate-600">
                    Company
                  </label>
                  <select
                    id="dec-comp"
                    value={form.company_id}
                    onChange={(e) => setForm((f) => ({ ...f, company_id: e.target.value }))}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-navy"
                  >
                    {companies.map((c) => (
                      <option key={c.id} value={String(c.id)}>
                        {c.name} ({c.city})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <InputField
                    id="dec-date"
                    label="Proposed Date"
                    type="date"
                    value={form.proposed_date}
                    onChange={(e) => setForm((f) => ({ ...f, proposed_date: e.target.value }))}
                  />
                  <InputField
                    id="dec-students"
                    label="Students"
                    type="number"
                    min={5}
                    max={250}
                    value={form.student_count}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, student_count: Number(e.target.value) || 40 }))
                    }
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="dec-msg" className="block text-xs font-semibold uppercase text-slate-600">
                    Custom Message (Optional — auto-drafted if blank)
                  </label>
                  <textarea
                    id="dec-msg"
                    rows={3}
                    value={form.message}
                    onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-navy"
                  />
                </div>

                <label className="flex items-center gap-2 text-xs font-medium text-navy">
                  <input
                    type="checkbox"
                    checked={form.send_email}
                    onChange={(e) => setForm((f) => ({ ...f, send_email: e.target.checked }))}
                    className="rounded border-slate-300 text-brand-blue"
                  />
                  Send outreach email via configured SMTP
                </label>

                <div className="flex gap-2.5">
                  <Button type="button" variant="secondary" onClick={() => setShowNew(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" isLoading={creating}>
                    <Send className="h-4 w-4" /> Create &amp; Send
                  </Button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Magic-Link HR Approval Modal */}
      <AnimatePresence>
        {magicTarget && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="magic-link-title"
          >
            <motion.div
              className="fixed inset-0 bg-navy/60 backdrop-blur-sm"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMagicTarget(null)}
            />
            <motion.div
              className="relative z-10 w-full max-w-lg rounded-card bg-white p-6 shadow-card"
              initial={{ opacity: 0, y: 16, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.98 }}
            >
              <button
                type="button"
                onClick={() => setMagicTarget(null)}
                aria-label="Close modal"
                className="absolute right-4 top-4 rounded-xl p-2 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>

              <h2
                id="magic-link-title"
                className="flex items-center gap-2 font-display text-lg font-bold text-navy"
              >
                <Link2 className="h-5 w-5 text-brand-teal" />
                One-Click HR Approval Link
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Share this signed link with <strong>{magicTarget.company_name}</strong> HR. They can
                Accept, Propose an Alternate Date, or Decline without creating an account — and your
                Decision List updates instantly.
              </p>

              {magicLoading || !magicData ? (
                <div className="flex items-center justify-center py-10 text-brand-blue">
                  <Spinner size="lg" />
                </div>
              ) : (
                <div className="mt-4 space-y-4">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      Signed Portal URL (Expires{" "}
                      {new Date(magicData.expires_at).toLocaleDateString("en-IN", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                      )
                    </p>
                    <input
                      type="text"
                      readOnly
                      value={magicData.magic_link_url}
                      onFocus={(e) => e.currentTarget.select()}
                      className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs text-navy"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <Button type="button" onClick={() => void handleCopyMagicLink()}>
                      <Copy className="h-4 w-4" /> Copy Link
                    </Button>
                    <a
                      href={magicData.magic_link_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-navy hover:bg-slate-50"
                    >
                      <ExternalLink className="h-4 w-4 text-brand-blue" /> Open Portal
                    </a>
                    <a
                      href={`https://wa.me/${
                        magicTarget.company_phone.replace(/\D/g, "").length === 10
                          ? `91${magicTarget.company_phone.replace(/\D/g, "")}`
                          : magicTarget.company_phone.replace(/\D/g, "")
                      }?text=${encodeURIComponent(
                        `Hello Team ${magicTarget.company_name}, here is our secure one-click link to review & respond to the Industrial Visit request from ${user?.college} (${magicTarget.student_count} students): ${magicData.magic_link_url}`
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                    >
                      <MessageCircle className="h-4 w-4" /> WhatsApp
                    </a>
                  </div>

                  <p className="text-[11px] text-slate-400">
                    For security, only the HMAC hash of this token is stored in PostgreSQL. Generating
                    a new link invalidates any previously shared link.
                  </p>
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </AppShell>
  );
}
