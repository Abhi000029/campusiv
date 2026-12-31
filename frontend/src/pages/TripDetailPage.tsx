import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  FileText,
  IndianRupee,
  MapPin,
  Plus,
  Send,
  ShieldCheck,
  Trash2,
  Users,
  XCircle,
} from "lucide-react";
import { phase3Api } from "../api/phase3";
import { phase6Api, type TripBudgetSummary } from "../api/phase6";
import { ApiError } from "../api/client";
import { AppShell } from "../components/AppShell";
import { Button } from "../components/Button";
import { InputField } from "../components/InputField";
import { Spinner } from "../components/Spinner";
import { useAuth } from "../hooks/useAuth";
import { useToast } from "../hooks/useToast";
import type { ConsentStatus, TripDetail, TripStatus } from "../types/phase3";

const STATUS_BADGE: Record<TripStatus, { label: string; cls: string }> = {
  draft: { label: "Draft", cls: "bg-white/15 text-slate-200" },
  pending_approval: { label: "Pending Approval", cls: "bg-amber-400/20 text-amber-200" },
  approved: { label: "Approved", cls: "bg-brand-teal/25 text-teal-200" },
  rejected: { label: "Rejected", cls: "bg-rose-400/20 text-rose-200" },
  completed: { label: "Completed", cls: "bg-blue-400/25 text-blue-100" },
};

const CONSENT_BADGE: Record<ConsentStatus, { label: string; cls: string }> = {
  pending: { label: "Pending", cls: "bg-slate-100 text-slate-600" },
  submitted: { label: "Submitted", cls: "bg-amber-50 text-amber-700" },
  verified: { label: "Verified", cls: "bg-brand-teal-soft text-teal-800" },
};

export function TripDetailPage() {
  const { tripId } = useParams();
  const numericId = Number(tripId);
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [trip, setTrip] = useState<TripDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [emergencyContact, setEmergencyContact] = useState("");
  const [consentNote, setConsentNote] = useState("");
  const [approvalNote, setApprovalNote] = useState("");
  const [busyAction, setBusyAction] = useState("");
  const [budget, setBudget] = useState<TripBudgetSummary | null>(null);
  const [expenseForm, setExpenseForm] = useState({
    title: "",
    category: "transport" as "transport" | "hotel" | "meals" | "tickets" | "misc",
    amount_inr: "",
    paid_by: "",
    note: "",
  });

  const loadBudget = useCallback(async () => {
    try {
      const res = await phase6Api.listExpenses(numericId);
      setBudget(res.data);
    } catch {
      // Non-blocking: budget panel stays empty if unavailable
    }
  }, [numericId]);

  const loadTrip = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await phase3Api.getTrip(numericId);
      setTrip(res.data);
      const mine = res.data.members.find((m) => m.user_id === user?.id);
      if (mine) {
        setEmergencyContact(mine.emergency_contact || user?.phone || "");
        setConsentNote(mine.consent_note || "");
      }
    } catch (error) {
      showToast(
        error instanceof ApiError ? error.message : "Could not load trip.",
        "error"
      );
      navigate("/trips", { replace: true });
    } finally {
      setIsLoading(false);
    }
  }, [numericId, navigate, showToast, user?.id, user?.phone]);

  useEffect(() => {
    if (!Number.isFinite(numericId)) {
      navigate("/trips", { replace: true });
      return;
    }
    void loadTrip();
    void loadBudget();
  }, [numericId, loadTrip, loadBudget, navigate]);

  const copyCode = async () => {
    if (!trip) return;
    try {
      await navigator.clipboard.writeText(trip.join_code);
      showToast(`Copied join code ${trip.join_code}`, "success");
    } catch {
      showToast(`Join code: ${trip.join_code}`, "info");
    }
  };

  const handleSaveConsent = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!trip) return;
    setBusyAction("consent");
    try {
      const res = await phase3Api.updateConsent(trip.id, emergencyContact, consentNote);
      setTrip(res.data);
      showToast(res.message, "success");
    } catch (error) {
      showToast(error instanceof ApiError ? error.message : "Failed to save consent.", "error");
    } finally {
      setBusyAction("");
    }
  };

  const handleVerify = async (memberId: number, status: "pending" | "verified") => {
    if (!trip) return;
    setBusyAction(`verify-${memberId}`);
    try {
      const res = await phase3Api.verifyMemberConsent(trip.id, memberId, status);
      setTrip(res.data);
      showToast(res.message, "success");
    } catch (error) {
      showToast(error instanceof ApiError ? error.message : "Failed to update status.", "error");
    } finally {
      setBusyAction("");
    }
  };

  const handleRemoveMember = async (memberId: number, name: string) => {
    if (!trip) return;
    if (!window.confirm(`Remove ${name} from this trip roster?`)) return;
    setBusyAction(`rm-${memberId}`);
    try {
      const res = await phase3Api.removeMember(trip.id, memberId);
      setTrip(res.data);
      showToast("Member removed.", "info");
    } catch (error) {
      showToast(error instanceof ApiError ? error.message : "Could not remove member.", "error");
    } finally {
      setBusyAction("");
    }
  };

  const handleSubmitApproval = async () => {
    if (!trip) return;
    setBusyAction("submit");
    try {
      const res = await phase3Api.submitForApproval(trip.id);
      setTrip(res.data);
      showToast(res.message, "success");
    } catch (error) {
      showToast(error instanceof ApiError ? error.message : "Could not submit trip.", "error");
    } finally {
      setBusyAction("");
    }
  };

  const handleReview = async (decision: "approved" | "rejected" | "completed") => {
    if (!trip) return;
    setBusyAction(`review-${decision}`);
    try {
      const res = await phase3Api.reviewTrip(trip.id, decision, approvalNote);
      setTrip(res.data);
      setApprovalNote("");
      showToast(res.message, "success");
    } catch (error) {
      showToast(error instanceof ApiError ? error.message : "Review failed.", "error");
    } finally {
      setBusyAction("");
    }
  };

  const handleDeleteTrip = async () => {
    if (!trip || !window.confirm("Delete this trip and its entire roster permanently?")) return;
    setBusyAction("delete");
    try {
      await phase3Api.deleteTrip(trip.id);
      showToast("Trip deleted.", "info");
      navigate("/trips", { replace: true });
    } catch (error) {
      showToast(error instanceof ApiError ? error.message : "Could not delete trip.", "error");
      setBusyAction("");
    }
  };

  const handlePaymentChange = async (
    memberId: number,
    paymentStatus: "pending" | "paid" | "refunded"
  ) => {
    if (!trip) return;
    setBusyAction(`pay-${memberId}`);
    try {
      const res = await phase6Api.updateMemberPayment(trip.id, memberId, paymentStatus);
      setTrip(res.data);
      void loadBudget();
      showToast(res.message, "success");
    } catch (error) {
      showToast(error instanceof ApiError ? error.message : "Could not update payment.", "error");
    } finally {
      setBusyAction("");
    }
  };

  const handleAddExpense = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!trip) return;
    const amount = Number(expenseForm.amount_inr);
    if (!expenseForm.title.trim() || !Number.isFinite(amount) || amount <= 0) {
      showToast("Enter a valid expense title and amount in INR.", "error");
      return;
    }
    setBusyAction("add-expense");
    try {
      await phase6Api.addExpense(trip.id, {
        title: expenseForm.title.trim(),
        category: expenseForm.category,
        amount_inr: Math.round(amount),
        paid_by: expenseForm.paid_by.trim(),
        note: expenseForm.note.trim(),
      });
      setExpenseForm({ title: "", category: "transport", amount_inr: "", paid_by: "", note: "" });
      showToast("Expense added to trip ledger.", "success");
      void loadBudget();
    } catch (error) {
      showToast(error instanceof ApiError ? error.message : "Could not add expense.", "error");
    } finally {
      setBusyAction("");
    }
  };

  const handleDeleteExpense = async (expenseId: number) => {
    if (!trip || !window.confirm("Remove this expense entry?")) return;
    setBusyAction(`del-exp-${expenseId}`);
    try {
      await phase6Api.deleteExpense(trip.id, expenseId);
      showToast("Expense removed.", "info");
      void loadBudget();
    } catch (error) {
      showToast(error instanceof ApiError ? error.message : "Could not remove expense.", "error");
    } finally {
      setBusyAction("");
    }
  };

  if (isLoading || !trip) {
    return (
      <AppShell>
        <div className="flex items-center justify-center py-24 text-brand-blue">
          <Spinner size="lg" />
        </div>
      </AppShell>
    );
  }

  const isCoordinator = user?.role === "coordinator";
  const isManager = trip.is_lead || isCoordinator;
  const isCreator = trip.created_by_id === user?.id;
  const badge = STATUS_BADGE[trip.status];

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <Link
            to="/trips"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-navy"
          >
            <ArrowLeft className="h-4 w-4" /> Back to Trips
          </Link>
          {isCreator && (
            <Button
              variant="secondary"
              fullWidth={false}
              isLoading={busyAction === "delete"}
              onClick={handleDeleteTrip}
              className="!border-rose-200 !px-3.5 !py-2 !text-xs !text-rose-600 hover:!bg-rose-50"
            >
              <Trash2 className="h-3.5 w-3.5" /> Delete Trip
            </Button>
          )}
        </div>

        {/* Hero Banner */}
        <section className="rounded-card bg-navy p-6 text-white shadow-card sm:p-8">
          <div className="flex flex-col gap-5 md:flex-row md:items-start md:justify-between">
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                <span className={`rounded-full px-3 py-1 ${badge.cls}`}>{badge.label}</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1 text-slate-200">
                  <MapPin className="h-3.5 w-3.5 text-brand-teal" />
                  {trip.destination_city}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1 text-slate-200">
                  <Calendar className="h-3.5 w-3.5" />
                  {trip.start_date} → {trip.end_date}
                </span>
              </div>

              <h1 className="font-display text-2xl font-bold sm:text-3xl">{trip.title}</h1>
              {trip.notes && <p className="max-w-2xl text-sm text-slate-300">{trip.notes}</p>}
              {trip.itinerary_title && (
                <p className="text-xs text-teal-200">
                  Linked Itinerary: <strong>{trip.itinerary_title}</strong>
                </p>
              )}
              {trip.approval_note && (
                <p className="rounded-xl bg-white/10 px-3 py-2 text-xs text-slate-200">
                  Coordinator note ({trip.approved_by_name}): {trip.approval_note}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-2.5 sm:items-end">
              <button
                type="button"
                onClick={copyCode}
                className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 font-mono text-sm font-bold tracking-widest text-white hover:bg-white/20"
              >
                <span className="text-[10px] font-sans font-semibold uppercase tracking-normal text-teal-200">
                  Join Code
                </span>
                <span>{trip.join_code}</span>
                <Copy className="h-4 w-4 text-teal-200" />
              </button>

              <div className="flex flex-wrap gap-2">
                {isManager && (trip.status === "draft" || trip.status === "rejected") && (
                  <Button
                    fullWidth={false}
                    isLoading={busyAction === "submit"}
                    onClick={handleSubmitApproval}
                    className="!bg-brand-teal !px-3.5 !py-2 !text-xs !text-navy hover:!opacity-90"
                  >
                    <Send className="h-3.5 w-3.5" /> Submit for Approval
                  </Button>
                )}
                <Link
                  to={`/trips/${trip.id}/documents`}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/20"
                >
                  <FileText className="h-3.5 w-3.5" /> Official PDFs
                </Link>
                {isManager && (
                  <a
                    href={phase3Api.rosterCsvUrl(trip.id)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/20"
                  >
                    <Download className="h-3.5 w-3.5" /> Export Roster CSV
                  </a>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Coordinator Approval Controls */}
        {isCoordinator && (
          <section className="rounded-card border border-blue-200 bg-blue-50/50 p-5 shadow-soft">
            <h2 className="flex items-center gap-2 font-display text-sm font-bold text-navy">
              <ClipboardCheck className="h-4 w-4 text-brand-blue" />
              Coordinator Review Panel
            </h2>
            <div className="mt-3 flex flex-col gap-3 md:flex-row md:items-end">
              <div className="flex-1">
                <InputField
                  id="coord-approval-note"
                  label="Review Note (Optional)"
                  placeholder="e.g. Approved subject to parent consent forms before Friday."
                  value={approvalNote}
                  onChange={(e) => setApprovalNote(e.target.value)}
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  fullWidth={false}
                  isLoading={busyAction === "review-approved"}
                  onClick={() => handleReview("approved")}
                  className="!bg-brand-teal !px-4 !py-2.5 !text-xs !text-navy"
                >
                  <CheckCircle2 className="h-4 w-4" /> Approve
                </Button>
                <Button
                  variant="secondary"
                  fullWidth={false}
                  isLoading={busyAction === "review-rejected"}
                  onClick={() => handleReview("rejected")}
                  className="!border-rose-200 !px-4 !py-2.5 !text-xs !text-rose-600 hover:!bg-rose-50"
                >
                  <XCircle className="h-4 w-4" /> Reject
                </Button>
                <Button
                  variant="secondary"
                  fullWidth={false}
                  isLoading={busyAction === "review-completed"}
                  onClick={() => handleReview("completed")}
                  className="!px-4 !py-2.5 !text-xs"
                >
                  Mark Completed
                </Button>
              </div>
            </div>
          </section>
        )}

        {/* Member Consent Form */}
        {trip.is_member && (
          <section className="rounded-card border border-slate-200/80 bg-white p-5 shadow-soft sm:p-6">
            <h2 className="flex items-center gap-2 font-display text-base font-bold text-navy">
              <ShieldCheck className="h-4 w-4 text-brand-teal" />
              My Consent &amp; Emergency Contact
            </h2>
            <form
              onSubmit={handleSaveConsent}
              className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-12 md:items-end"
            >
              <div className="md:col-span-4">
                <InputField
                  id="consent-emergency"
                  label="Emergency Contact Number"
                  placeholder="+9198XXXXXXXX"
                  value={emergencyContact}
                  onChange={(e) => setEmergencyContact(e.target.value)}
                  required
                />
              </div>
              <div className="md:col-span-5">
                <InputField
                  id="consent-note"
                  label="Consent / Medical Note (Optional)"
                  placeholder="Parent permission confirmed, food allergies, etc."
                  value={consentNote}
                  onChange={(e) => setConsentNote(e.target.value)}
                />
              </div>
              <div className="md:col-span-3">
                <Button type="submit" isLoading={busyAction === "consent"}>
                  Save Consent
                </Button>
              </div>
            </form>
          </section>
        )}

        {/* Roster Table */}
        <section className="rounded-card border border-slate-200/80 bg-white p-5 shadow-soft sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-display text-base font-bold text-navy">
              <Users className="h-4 w-4 text-brand-blue" />
              Cohort Roster ({trip.member_count}/{trip.max_students})
            </h2>
            <span className="text-xs font-medium text-slate-500">
              {trip.consents_verified} verified · {trip.consents_submitted} submitted
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  <th className="pb-2.5 pr-4">Participant</th>
                  <th className="pb-2.5 pr-4">Dept / Year</th>
                  <th className="pb-2.5 pr-4">Emergency Contact</th>
                  <th className="pb-2.5 pr-4">Consent</th>
                  <th className="pb-2.5 pr-4">Payment</th>
                  {isManager && <th className="pb-2.5 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {trip.members.map((m) => {
                  const cb = CONSENT_BADGE[m.consent_status];
                  const payStatus = m.payment_status || "pending";
                  const payCls =
                    payStatus === "paid"
                      ? "bg-brand-teal-soft text-teal-800"
                      : payStatus === "refunded"
                      ? "bg-blue-50 text-brand-blue"
                      : "bg-amber-50 text-amber-700";
                  return (
                    <tr key={m.id} className="align-top">
                      <td className="py-3 pr-4">
                        <p className="font-semibold text-navy">
                          {m.full_name}{" "}
                          {m.member_role === "lead" && (
                            <span className="ml-1 rounded bg-navy px-1.5 py-0.5 text-[10px] font-bold uppercase text-teal-200">
                              Lead
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-slate-500">{m.email}</p>
                      </td>
                      <td className="py-3 pr-4 text-xs text-slate-600">
                        <p className="font-medium text-navy">{m.department}</p>
                        <p>{m.year}</p>
                      </td>
                      <td className="py-3 pr-4 text-xs text-slate-600">
                        <p className="font-medium text-navy">{m.emergency_contact || "—"}</p>
                        {m.consent_note && <p className="mt-0.5 text-slate-400">{m.consent_note}</p>}
                      </td>
                      <td className="py-3 pr-4">
                        <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${cb.cls}`}>
                          {cb.label}
                        </span>
                      </td>
                      <td className="py-3 pr-4">
                        {isManager ? (
                          <select
                            aria-label={`Payment status for ${m.full_name}`}
                            disabled={busyAction === `pay-${m.id}`}
                            value={payStatus}
                            onChange={(e) =>
                              void handlePaymentChange(
                                m.id,
                                e.target.value as "pending" | "paid" | "refunded"
                              )
                            }
                            className={`rounded-full border border-transparent px-2 py-0.5 text-[11px] font-semibold capitalize focus:border-brand-blue focus:outline-none ${payCls}`}
                          >
                            <option value="pending">Pending</option>
                            <option value="paid">Paid</option>
                            <option value="refunded">Refunded</option>
                          </select>
                        ) : (
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize ${payCls}`}
                          >
                            {payStatus}
                          </span>
                        )}
                      </td>
                      {isManager && (
                        <td className="py-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            {m.consent_status !== "verified" ? (
                              <button
                                type="button"
                                disabled={busyAction === `verify-${m.id}`}
                                onClick={() => handleVerify(m.id, "verified")}
                                className="rounded-lg bg-brand-teal-soft px-2.5 py-1 text-xs font-semibold text-teal-800 hover:bg-teal-200"
                              >
                                Verify
                              </button>
                            ) : (
                              m.user_id !== trip.created_by_id && (
                                <button
                                  type="button"
                                  disabled={busyAction === `verify-${m.id}`}
                                  onClick={() => handleVerify(m.id, "pending")}
                                  className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-200"
                                >
                                  Reset
                                </button>
                              )
                            )}
                            {m.user_id !== trip.created_by_id && (
                              <button
                                type="button"
                                disabled={busyAction === `rm-${m.id}`}
                                onClick={() => handleRemoveMember(m.id, m.full_name)}
                                className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                aria-label={`Remove ${m.full_name}`}
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Budget & Expense Tracker */}
        <section className="rounded-card border border-slate-200/80 bg-white p-5 shadow-soft sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-display text-base font-bold text-navy">
              <IndianRupee className="h-4 w-4 text-brand-teal" />
              Budget &amp; Expense Ledger
            </h2>
            {budget && (
              <span className="text-xs font-medium text-slate-500">
                {budget.paid_members}/{budget.member_count} members paid
              </span>
            )}
          </div>

          <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl bg-surface p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                Total Logged
              </p>
              <p className="mt-1 font-display text-xl font-bold text-navy">
                ₹{(budget?.total_inr ?? 0).toLocaleString("en-IN")}
              </p>
            </div>
            <div className="rounded-xl bg-blue-50/70 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-brand-blue">
                Per-Student Split
              </p>
              <p className="mt-1 font-display text-xl font-bold text-brand-blue">
                ₹{(budget?.per_student_split_inr ?? 0).toLocaleString("en-IN")}
              </p>
            </div>
            <div className="rounded-xl bg-brand-teal-soft/60 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-teal-800">
                Paid Status
              </p>
              <p className="mt-1 font-display text-xl font-bold text-teal-900">
                {budget?.paid_members ?? 0} / {budget?.member_count ?? trip.member_count}
              </p>
            </div>
          </div>

          {isManager && (
            <form
              onSubmit={handleAddExpense}
              className="mb-5 grid grid-cols-1 gap-3 rounded-xl border border-slate-100 bg-surface/60 p-4 md:grid-cols-12 md:items-end"
            >
              <div className="md:col-span-4">
                <InputField
                  id="exp-title"
                  label="Expense Title"
                  placeholder="e.g. AC Sleeper Bus Advance"
                  value={expenseForm.title}
                  onChange={(e) => setExpenseForm((f) => ({ ...f, title: e.target.value }))}
                  required
                />
              </div>
              <div className="space-y-1.5 md:col-span-2">
                <label
                  htmlFor="exp-cat"
                  className="block text-xs font-semibold uppercase text-slate-600"
                >
                  Category
                </label>
                <select
                  id="exp-cat"
                  value={expenseForm.category}
                  onChange={(e) =>
                    setExpenseForm((f) => ({
                      ...f,
                      category: e.target.value as
                        | "transport"
                        | "hotel"
                        | "meals"
                        | "tickets"
                        | "misc",
                    }))
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-navy"
                >
                  <option value="transport">Transport</option>
                  <option value="hotel">Hotel</option>
                  <option value="meals">Meals</option>
                  <option value="tickets">Tickets</option>
                  <option value="misc">Misc</option>
                </select>
              </div>
              <div className="md:col-span-2">
                <InputField
                  id="exp-amount"
                  label="Amount (₹)"
                  type="number"
                  min={1}
                  placeholder="12000"
                  value={expenseForm.amount_inr}
                  onChange={(e) => setExpenseForm((f) => ({ ...f, amount_inr: e.target.value }))}
                  required
                />
              </div>
              <div className="md:col-span-2">
                <InputField
                  id="exp-paidby"
                  label="Paid By"
                  placeholder="Coordinator"
                  value={expenseForm.paid_by}
                  onChange={(e) => setExpenseForm((f) => ({ ...f, paid_by: e.target.value }))}
                />
              </div>
              <div className="md:col-span-2">
                <Button type="submit" isLoading={busyAction === "add-expense"}>
                  <Plus className="h-4 w-4" /> Add
                </Button>
              </div>
            </form>
          )}

          {!budget || budget.expenses.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-400">
              No expenses recorded yet. Add transport, hotel, or meal costs to calculate the exact
              per-student split.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[540px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                    <th className="pb-2 pr-4">Item</th>
                    <th className="pb-2 pr-4">Category</th>
                    <th className="pb-2 pr-4">Paid By</th>
                    <th className="pb-2 pr-4 text-right">Amount</th>
                    {isManager && <th className="pb-2 text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {budget.expenses.map((exp) => (
                    <tr key={exp.id}>
                      <td className="py-2.5 pr-4 font-medium text-navy">{exp.title}</td>
                      <td className="py-2.5 pr-4">
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold capitalize text-slate-600">
                          {exp.category}
                        </span>
                      </td>
                      <td className="py-2.5 pr-4 text-xs text-slate-500">{exp.paid_by || "—"}</td>
                      <td className="py-2.5 pr-4 text-right font-semibold text-navy">
                        ₹{exp.amount_inr.toLocaleString("en-IN")}
                      </td>
                      {isManager && (
                        <td className="py-2.5 text-right">
                          <button
                            type="button"
                            disabled={busyAction === `del-exp-${exp.id}`}
                            onClick={() => void handleDeleteExpense(exp.id)}
                            aria-label={`Delete ${exp.title}`}
                            className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
