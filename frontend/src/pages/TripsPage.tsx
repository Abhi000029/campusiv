import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  KeyRound,
  MapPin,
  Plus,
  Users,
  X,
} from "lucide-react";
import { phase2Api } from "../api/phase2";
import { phase3Api } from "../api/phase3";
import { ApiError } from "../api/client";
import { AppShell } from "../components/AppShell";
import { Button } from "../components/Button";
import { InputField } from "../components/InputField";
import { Spinner } from "../components/Spinner";
import { useAuth } from "../hooks/useAuth";
import { useToast } from "../hooks/useToast";
import type { Itinerary } from "../types/phase2";
import type { TripStatus, TripSummary } from "../types/phase3";

const STATUS_BADGE: Record<TripStatus, { label: string; cls: string }> = {
  draft: { label: "Draft", cls: "bg-slate-100 text-slate-600" },
  pending_approval: { label: "Pending Approval", cls: "bg-amber-50 text-amber-700" },
  approved: { label: "Approved", cls: "bg-brand-teal-soft text-teal-800" },
  rejected: { label: "Rejected", cls: "bg-rose-50 text-rose-700" },
  completed: { label: "Completed", cls: "bg-blue-50 text-brand-blue" },
};

export function TripsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const isCoordinator = user?.role === "coordinator";
  const [scope, setScope] = useState<"mine" | "approvals">("mine");
  const [trips, setTrips] = useState<TripSummary[]>([]);
  const [itineraries, setItineraries] = useState<Itinerary[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Modals
  const [showCreate, setShowCreate] = useState(false);
  const [showJoin, setShowJoin] = useState(false);
  const [joinCode, setJoinCode] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [form, setForm] = useState({
    title: "",
    destination_city: "Bengaluru",
    start_date: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
    end_date: new Date(Date.now() + 16 * 86400000).toISOString().slice(0, 10),
    max_students: 45,
    itinerary_id: "",
    notes: "",
  });

  const loadTrips = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await phase3Api.listTrips(scope);
      setTrips(res.data);
    } catch {
      showToast("Failed to load trips.", "error");
    } finally {
      setIsLoading(false);
    }
  }, [scope, showToast]);

  useEffect(() => {
    void loadTrips();
  }, [loadTrips]);

  useEffect(() => {
    void phase2Api
      .listItineraries()
      .then((res) => setItineraries(res.data))
      .catch(() => {});
  }, []);

  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      showToast(`Copied join code ${code}`, "success");
    } catch {
      showToast(`Join code: ${code}`, "info");
    }
  };

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsSubmitting(true);
    try {
      const res = await phase3Api.createTrip({
        title: form.title.trim(),
        destination_city: form.destination_city.trim(),
        start_date: form.start_date,
        end_date: form.end_date,
        max_students: form.max_students,
        notes: form.notes.trim(),
        itinerary_id: form.itinerary_id ? Number(form.itinerary_id) : null,
      });
      showToast(res.message, "success");
      setShowCreate(false);
      navigate(`/trips/${res.data.id}`);
    } catch (error) {
      showToast(
        error instanceof ApiError ? error.message : "Could not create trip.",
        "error"
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleJoin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!joinCode.trim()) return;
    setIsSubmitting(true);
    try {
      const res = await phase3Api.joinTrip(joinCode.trim());
      showToast(res.message, "success");
      setShowJoin(false);
      setJoinCode("");
      navigate(`/trips/${res.data.id}`);
    } catch (error) {
      showToast(
        error instanceof ApiError ? error.message : "Could not join trip.",
        "error"
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Header */}
        <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-navy sm:text-3xl">
              Group &amp; Trip Management
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Create Industrial Visit groups, share join codes, track student consents, and manage approvals.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Button variant="secondary" fullWidth={false} onClick={() => setShowJoin(true)}>
              <KeyRound className="h-4 w-4" aria-hidden="true" />
              <span>Join with Code</span>
            </Button>
            <Button fullWidth={false} onClick={() => setShowCreate(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Create Trip</span>
            </Button>
          </div>
        </section>

        {/* Coordinator Scope Tabs */}
        {isCoordinator && (
          <div className="inline-flex rounded-xl bg-white p-1 shadow-soft border border-slate-200/80">
            <button
              type="button"
              onClick={() => setScope("mine")}
              className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
                scope === "mine" ? "bg-navy text-white" : "text-slate-600 hover:text-navy"
              }`}
            >
              My Trips
            </button>
            <button
              type="button"
              onClick={() => setScope("approvals")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
                scope === "approvals" ? "bg-navy text-white" : "text-slate-600 hover:text-navy"
              }`}
            >
              <ClipboardCheck className="h-3.5 w-3.5" />
              Approvals Queue
            </button>
          </div>
        )}

        {/* Trips Grid */}
        {isLoading ? (
          <div className="flex items-center justify-center py-16 text-brand-blue">
            <Spinner size="lg" />
          </div>
        ) : trips.length === 0 ? (
          <div className="rounded-card border border-dashed border-slate-300 bg-white p-12 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-brand-blue">
              <Users className="h-6 w-6" />
            </div>
            <h2 className="mt-4 font-display text-base font-bold text-navy">
              {scope === "approvals" ? "No trips pending approval" : "No trips yet"}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {scope === "approvals"
                ? "Submitted trips awaiting faculty review will appear here."
                : "Create a new group trip or join one with your cohort's 8-character code."}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {trips.map((trip) => {
              const badge = STATUS_BADGE[trip.status];
              const pctFull = Math.min(
                100,
                Math.round((trip.member_count / Math.max(1, trip.max_students)) * 100)
              );
              const pctConsent = Math.min(
                100,
                Math.round((trip.consents_verified / Math.max(1, trip.member_count)) * 100)
              );
              return (
                <article
                  key={trip.id}
                  className="flex flex-col justify-between rounded-card border border-slate-200/80 bg-white p-5 shadow-soft transition-shadow hover:shadow-card"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge.cls}`}>
                        {badge.label}
                      </span>
                      <button
                        type="button"
                        onClick={() => copyCode(trip.join_code)}
                        className="inline-flex items-center gap-1 rounded-lg bg-surface px-2.5 py-1 font-mono text-[11px] font-bold tracking-wider text-navy hover:bg-blue-50 hover:text-brand-blue"
                        title="Copy join code"
                      >
                        <span>{trip.join_code}</span>
                        <Copy className="h-3 w-3" />
                      </button>
                    </div>

                    <h2 className="mt-3 font-display text-lg font-bold text-navy">
                      {trip.title}
                    </h2>
                    <div className="mt-1.5 flex flex-wrap gap-3 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5 text-brand-teal" />
                        {trip.destination_city}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5 text-brand-blue" />
                        {trip.start_date} → {trip.end_date}
                      </span>
                    </div>

                    {/* Progress Bars */}
                    <div className="mt-4 grid grid-cols-2 gap-3 text-[11px]">
                      <div>
                        <div className="mb-1 flex justify-between text-slate-500">
                          <span className="inline-flex items-center gap-1">
                            <Users className="h-3 w-3" /> Roster
                          </span>
                          <span className="font-semibold text-navy">
                            {trip.member_count}/{trip.max_students}
                          </span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-brand-blue"
                            style={{ width: `${pctFull}%` }}
                          />
                        </div>
                      </div>
                      <div>
                        <div className="mb-1 flex justify-between text-slate-500">
                          <span className="inline-flex items-center gap-1">
                            <CheckCircle2 className="h-3 w-3" /> Verified
                          </span>
                          <span className="font-semibold text-navy">
                            {trip.consents_verified}/{trip.member_count}
                          </span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-brand-teal"
                            style={{ width: `${pctConsent}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3.5">
                    <span className="text-xs text-slate-400">
                      Lead: <strong className="text-slate-600">{trip.created_by_name}</strong>
                    </span>
                    <Link
                      to={`/trips/${trip.id}`}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-brand-blue hover:text-brand-blue-hover"
                    >
                      Manage Trip <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Create Trip Modal */}
      <AnimatePresence>
        {showCreate && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
            <motion.div
              className="fixed inset-0 bg-navy/60 backdrop-blur-sm"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowCreate(false)}
            />
            <motion.div
              className="relative z-10 max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-card bg-white p-6 shadow-card"
              initial={{ opacity: 0, y: 16, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.98 }}
            >
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                aria-label="Close"
                className="absolute right-4 top-4 rounded-xl p-2 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
              <h2 className="font-display text-xl font-bold text-navy">Create New Trip</h2>
              <p className="mt-1 text-xs text-slate-500">
                A unique 8-character join code will be generated automatically.
              </p>

              <form onSubmit={handleCreate} className="mt-5 space-y-4">
                <InputField
                  id="trip-title"
                  label="Trip Title"
                  placeholder="e.g. Bengaluru AIML 2027 IV"
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  required
                />
                <div className="grid grid-cols-2 gap-3">
                  <InputField
                    id="trip-city"
                    label="Destination City"
                    value={form.destination_city}
                    onChange={(e) => setForm((f) => ({ ...f, destination_city: e.target.value }))}
                    required
                  />
                  <InputField
                    id="trip-max"
                    label="Max Students"
                    type="number"
                    min={5}
                    max={200}
                    value={form.max_students}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, max_students: Number(e.target.value) || 40 }))
                    }
                    required
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <InputField
                    id="trip-start"
                    label="Start Date"
                    type="date"
                    value={form.start_date}
                    onChange={(e) => setForm((f) => ({ ...f, start_date: e.target.value }))}
                    required
                  />
                  <InputField
                    id="trip-end"
                    label="End Date"
                    type="date"
                    value={form.end_date}
                    onChange={(e) => setForm((f) => ({ ...f, end_date: e.target.value }))}
                    required
                  />
                </div>

                {itineraries.length > 0 && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="trip-itinerary"
                      className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
                    >
                      Link Saved Itinerary (Optional)
                    </label>
                    <select
                      id="trip-itinerary"
                      value={form.itinerary_id}
                      onChange={(e) => {
                        const val = e.target.value;
                        const match = itineraries.find((i) => String(i.id) === val);
                        setForm((f) => ({
                          ...f,
                          itinerary_id: val,
                          ...(match ? { destination_city: match.destination_city } : {}),
                        }));
                      }}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-navy focus:border-brand-blue focus:bg-white"
                    >
                      <option value="">None</option>
                      {itineraries.map((it) => (
                        <option key={it.id} value={String(it.id)}>
                          {it.title} ({it.destination_city})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label
                    htmlFor="trip-notes"
                    className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
                  >
                    Coordinator / Cohort Notes
                  </label>
                  <textarea
                    id="trip-notes"
                    rows={2}
                    placeholder="Meeting point, attire instructions, deadline for consent submission..."
                    value={form.notes}
                    onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-navy focus:border-brand-blue focus:bg-white"
                  />
                </div>

                <div className="flex gap-2.5 pt-2">
                  <Button type="button" variant="secondary" onClick={() => setShowCreate(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" isLoading={isSubmitting}>
                    Create Trip
                  </Button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Join Trip Modal */}
      <AnimatePresence>
        {showJoin && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
            <motion.div
              className="fixed inset-0 bg-navy/60 backdrop-blur-sm"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowJoin(false)}
            />
            <motion.div
              className="relative z-10 w-full max-w-sm rounded-card bg-white p-6 shadow-card"
              initial={{ opacity: 0, y: 16, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.98 }}
            >
              <button
                type="button"
                onClick={() => setShowJoin(false)}
                aria-label="Close"
                className="absolute right-4 top-4 rounded-xl p-2 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
              <h2 className="font-display text-lg font-bold text-navy">Join a Trip</h2>
              <p className="mt-1 text-xs text-slate-500">
                Enter the 8-character code shared by your trip lead or coordinator.
              </p>
              <form onSubmit={handleJoin} className="mt-4 space-y-4">
                <InputField
                  id="join-code-input"
                  label="Join Code"
                  placeholder="AB3K9M2P"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  className="font-mono text-center tracking-widest uppercase"
                  autoFocus
                  required
                />
                <Button type="submit" isLoading={isSubmitting}>
                  Join Trip
                </Button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </AppShell>
  );
}
