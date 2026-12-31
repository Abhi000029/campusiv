import { useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowRight,
  BedDouble,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  ExternalLink,
  MapPin,
  Navigation,
  Sparkles,
  Users,
} from "lucide-react";
import { phase5Api } from "../api/phase5";
import { phase6Api, type AutoPlanSummary, type TripMode } from "../api/phase6";
import { ApiError } from "../api/client";
import { AppShell } from "../components/AppShell";
import { Button } from "../components/Button";
import { InputField } from "../components/InputField";
import { RouteMap } from "../components/RouteMap";
import { Spinner } from "../components/Spinner";
import { useAuth } from "../hooks/useAuth";
import { useToast } from "../hooks/useToast";

const CITIES = [
  "Bengaluru",
  "Pune",
  "Chennai",
  "Hyderabad",
  "Mumbai",
  "Coimbatore",
  "Noida",
  "Ahmedabad",
];

const TRIP_MODES: Array<{ value: TripMode; title: string; desc: string }> = [
  {
    value: "iv_plus_trip",
    title: "IV + Tourist Trip",
    desc: "Merge companies with nearby landmarks & sightseeing",
  },
  {
    value: "iv_only",
    title: "IV Only",
    desc: "Pure industrial visits, hotel stay & HR drafts",
  },
  {
    value: "trip_only",
    title: "Trip Only",
    desc: "College sightseeing trip — zero company requests",
  },
];

export function AutoPlanPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();

  const [form, setForm] = useState({
    trip_mode: "iv_plus_trip" as TripMode,
    destination_city: user?.preferred_city || "Bengaluru",
    duration_days: 2,
    student_count: 40,
    budget_per_student_inr: 3500,
    start_date: new Date(Date.now() + 21 * 86400000).toISOString().slice(0, 10),
    dietary_preference: user?.dietary_preference || "",
    prompt: searchParams.get("q") || "",
    use_prompt_override: Boolean(searchParams.get("q")),
  });

  const [planning, setPlanning] = useState(false);
  const [result, setResult] = useState<AutoPlanSummary | null>(null);
  const [selectedHotelId, setSelectedHotelId] = useState<number | null>(null);
  const [bookingBusy, setBookingBusy] = useState(false);

  useEffect(() => {
    const q = searchParams.get("q");
    if (q) {
      setForm((f) => ({ ...f, prompt: q, use_prompt_override: true }));
    }
  }, [searchParams]);

  const handleAutoPlan = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setPlanning(true);
    try {
      const res = await phase6Api.autoPlan(form);
      setResult(res.data);
      setSelectedHotelId(res.data.selected_hotel?.id ?? null);
      showToast("AI Agent completed your full IV + Trip plan!", "success");
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Auto-plan failed.", "error");
    } finally {
      setPlanning(false);
    }
  };

  const handleRequestHotelBooking = async (hotelId: number, hotelName: string) => {
    if (!result) return;
    setBookingBusy(true);
    try {
      await phase5Api.createHotelBooking({
        hotel_id: hotelId,
        check_in_date: result.start_date,
        check_out_date: result.end_date,
        guest_count: form.student_count,
        special_requirements: `Mode: ${result.trip_mode}. Dietary: ${form.dietary_preference || "Standard"}`,
        send_email: true,
      });
      setSelectedHotelId(hotelId);
      showToast(`Hotel booking request sent for ${hotelName}! (dev mode routes to your inbox)`, "success");
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Could not send hotel request.", "error");
    } finally {
      setBookingBusy(false);
    }
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-5xl space-y-6">
        <section className="relative overflow-hidden rounded-card bg-navy p-6 text-white shadow-card sm:p-8">
          <div className="pointer-events-none absolute -right-12 -top-12 h-56 w-56 rounded-full bg-brand-blue/30 blur-3xl" />
          <div className="relative z-10">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-semibold text-teal-200">
              <Sparkles className="h-3.5 w-3.5" /> Autonomous AI IV + Trip Agent
            </span>
            <h1 className="mt-3 font-display text-2xl font-bold sm:text-3xl">
              Enter Once — AI Plans Everything
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-slate-300">
              Choose <strong>IV + Tourist Trip</strong>, <strong>IV Only</strong>, or{" "}
              <strong>Trip Only</strong>. CampusIV picks best-fit companies, pairs the nearest
              tourist places, builds your optimized bus route map, ranks the Top 3 hotels, drafts
              safe booking/HR requests, and creates your trip with join code.
            </p>
          </div>
        </section>

        <form
          onSubmit={handleAutoPlan}
          className="space-y-5 rounded-card border border-slate-200/80 bg-white p-6 shadow-soft"
        >
          {/* Trip Mode Selector */}
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Trip Mode
            </p>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {TRIP_MODES.map((m) => {
                const active = form.trip_mode === m.value;
                return (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, trip_mode: m.value }))}
                    className={`rounded-xl border p-3.5 text-left transition-all ${
                      active
                        ? "border-brand-blue bg-blue-50/80 ring-2 ring-brand-blue/20"
                        : "border-slate-200 bg-surface hover:border-slate-300"
                    }`}
                  >
                    <p className="font-display text-sm font-bold text-navy">{m.title}</p>
                    <p className="mt-0.5 text-[11px] text-slate-500">{m.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* One-Sentence Smart Prompt */}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="ap-prompt" className="text-xs font-semibold uppercase text-slate-600">
                Tell AI what you want (one sentence works!)
              </label>
              <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-brand-blue">
                <input
                  type="checkbox"
                  checked={form.use_prompt_override}
                  onChange={(e) => setForm((f) => ({ ...f, use_prompt_override: e.target.checked }))}
                  className="rounded border-slate-300 text-brand-blue"
                />
                Auto-extract days / place / students / mode from text
              </label>
            </div>
            <textarea
              id="ap-prompt"
              rows={2}
              placeholder="e.g. 3 days in Pune for 45 mechanical students under ₹4,000 with forts, EV plants, and vegetarian lunch"
              value={form.prompt}
              onChange={(e) => setForm((f) => ({ ...f, prompt: e.target.value }))}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-navy focus:border-brand-blue focus:bg-white"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5">
              <label htmlFor="ap-city" className="block text-xs font-semibold uppercase text-slate-600">
                City / Place
              </label>
              <select
                id="ap-city"
                value={form.destination_city}
                onChange={(e) => setForm((f) => ({ ...f, destination_city: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5 text-sm text-navy"
              >
                {CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <InputField
              id="ap-days"
              label="Days"
              type="number"
              min={1}
              max={7}
              value={form.duration_days}
              onChange={(e) => setForm((f) => ({ ...f, duration_days: Number(e.target.value) || 2 }))}
            />
            <InputField
              id="ap-students"
              label="Students"
              type="number"
              min={5}
              max={250}
              value={form.student_count}
              onChange={(e) => setForm((f) => ({ ...f, student_count: Number(e.target.value) || 40 }))}
            />
            <InputField
              id="ap-budget"
              label="Budget / Student (₹)"
              type="number"
              min={500}
              value={form.budget_per_student_inr}
              onChange={(e) =>
                setForm((f) => ({ ...f, budget_per_student_inr: Number(e.target.value) || 3500 }))
              }
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <InputField
              id="ap-start"
              label="Preferred Start Date"
              type="date"
              value={form.start_date}
              onChange={(e) => setForm((f) => ({ ...f, start_date: e.target.value }))}
            />
            <InputField
              id="ap-diet"
              label="Dietary Preference (Optional)"
              placeholder="Vegetarian / Jain / Standard"
              value={form.dietary_preference}
              onChange={(e) => setForm((f) => ({ ...f, dietary_preference: e.target.value }))}
            />
          </div>

          <Button type="submit" isLoading={planning}>
            <Sparkles className="h-4 w-4" />
            <span>{planning ? "AI Agent is planning everything..." : "Run AI Agent & Plan Everything"}</span>
          </Button>
        </form>

        {planning && (
          <div className="flex flex-col items-center justify-center gap-3 rounded-card border border-slate-200 bg-white p-10 text-center shadow-soft">
            <Spinner size="lg" />
            <p className="text-sm font-semibold text-navy">
              Picking companies, nearby tourist places, optimizing route, ranking top 3 hotels &amp;
              building itinerary...
            </p>
          </div>
        )}

        {result && !planning && (
          <div className="space-y-6">
            {/* Summary Banner + Agent Timeline */}
            <section className="space-y-4 rounded-card border border-teal-200 bg-white p-6 shadow-card">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-6 w-6 text-brand-teal" />
                  <div>
                    <h2 className="font-display text-xl font-bold text-navy">{result.trip_title}</h2>
                    <p className="text-xs text-slate-500">
                      {result.start_date} → {result.end_date} · Mode:{" "}
                      <strong className="uppercase">{result.trip_mode.replace(/_/g, " ")}</strong> ·
                      Est. ₹{result.estimated_total_per_student_inr}/student
                    </p>
                  </div>
                </div>
                <span className="rounded-full bg-navy px-3.5 py-1.5 font-mono text-xs font-bold text-teal-200">
                  Join Code: {result.join_code}
                </span>
              </div>

              <p className="rounded-xl bg-brand-teal-soft/50 px-4 py-2.5 text-xs font-medium text-teal-900">
                {result.message_note}
              </p>

              {/* Agent Execution Timeline */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {result.agent_steps.map((st) => (
                  <div
                    key={st.step}
                    className={`rounded-xl border p-3 text-xs ${
                      st.status === "skipped"
                        ? "border-slate-200 bg-slate-50 text-slate-500"
                        : "border-teal-100 bg-surface text-navy"
                    }`}
                  >
                    <p className="font-bold">
                      {st.status === "skipped" ? "–" : "✓"} Step {st.step}: {st.title}
                    </p>
                    <p className="mt-0.5 text-[11px] opacity-80">{st.detail}</p>
                  </div>
                ))}
              </div>
            </section>

            {/* Interactive Route Map + Leg-by-Leg Schedule */}
            {result.route_plan.stops.length > 0 && (
              <section className="space-y-4 rounded-card border border-slate-200/80 bg-white p-6 shadow-soft">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="flex items-center gap-2 font-display text-lg font-bold text-navy">
                      <Navigation className="h-5 w-5 text-brand-blue" />
                      Optimized Route Map
                    </h3>
                    <p className="text-xs text-slate-500">
                      {result.route_plan.stops.length} stops ·{" "}
                      <strong>{result.route_plan.total_distance_km} km</strong> total · approx.{" "}
                      <strong>{result.route_plan.total_drive_minutes} mins</strong> bus drive time
                    </p>
                  </div>
                  {result.route_plan.google_maps_directions_url && (
                    <a
                      href={result.route_plan.google_maps_directions_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl bg-brand-blue px-4 py-2 text-xs font-bold text-white shadow-soft hover:bg-brand-blue-hover"
                    >
                      <ExternalLink className="h-3.5 w-3.5" /> Open Full Route in Google Maps
                    </a>
                  )}
                </div>

                <RouteMap stops={result.route_plan.stops} heightClass="h-80" />

                <ol className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {result.route_plan.stops.map((s) => (
                    <li
                      key={`${s.kind}-${s.order}`}
                      className="flex items-start gap-3 rounded-xl border border-slate-100 bg-surface p-3 text-xs"
                    >
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-bold text-white ${
                          s.kind === "hotel"
                            ? "bg-brand-teal"
                            : s.kind === "company"
                            ? "bg-brand-blue"
                            : "bg-orange-600"
                        }`}
                      >
                        {s.order}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-bold text-navy">{s.name}</p>
                        <p className="text-[11px] text-slate-500">{s.note}</p>
                        {s.distance_from_prev_km > 0 && (
                          <p className="mt-0.5 text-[11px] font-semibold text-brand-blue">
                            +{s.distance_from_prev_km} km · ~{s.est_drive_minutes} min drive from
                            previous stop
                          </p>
                        )}
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
            )}

            {/* Companies + Nearby Tourist Places */}
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              {result.selected_companies.length > 0 && (
                <section className="space-y-3 rounded-card border border-slate-200/80 bg-white p-5 shadow-soft">
                  <h3 className="flex items-center gap-2 font-display text-base font-bold text-navy">
                    <Building2 className="h-4 w-4 text-brand-blue" />
                    Selected Companies ({result.selected_companies.length})
                  </h3>
                  <div className="space-y-2.5">
                    {result.selected_companies.map((c) => (
                      <div key={c.id} className="rounded-xl bg-surface p-3.5 text-xs">
                        <p className="text-sm font-bold text-navy">{c.name}</p>
                        <p className="text-slate-500">
                          {c.industry} · {c.visit_duration_hours}h · Fee ₹{c.fee_per_student_inr}
                        </p>
                        <p className="mt-1 text-slate-600">{c.highlights}</p>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {result.nearby_tourist_places.length > 0 && (
                <section className="space-y-3 rounded-card border border-orange-200 bg-white p-5 shadow-soft">
                  <h3 className="flex items-center gap-2 font-display text-base font-bold text-navy">
                    <Compass className="h-4 w-4 text-orange-600" />
                    Nearby Tourist Places ({result.nearby_tourist_places.length})
                  </h3>
                  <div className="space-y-2.5">
                    {result.nearby_tourist_places.map(({ place, distance_from_company_km }) => (
                      <div key={place.id} className="rounded-xl bg-orange-50/50 p-3.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm font-bold text-navy">{place.name}</p>
                          <span className="rounded-full bg-orange-100 px-2 py-0.5 text-[10px] font-bold text-orange-800">
                            {distance_from_company_km} km away
                          </span>
                        </div>
                        <p className="mt-0.5 text-slate-500">
                          {place.category.toUpperCase()} · {place.best_time} ·{" "}
                          {place.avg_duration_hours}h · Entry ₹{place.entry_fee_inr}
                        </p>
                        <p className="mt-1 text-slate-600">{place.description}</p>
                        {place.location_url && (
                          <a
                            href={place.location_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-1.5 inline-flex items-center gap-1 font-semibold text-orange-700 hover:underline"
                          >
                            <MapPin className="h-3 w-3" /> Open in Google Maps
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>

            {/* Top 3 Hotel Suggestions */}
            {result.hotel_suggestions.length > 0 && (
              <section className="space-y-3 rounded-card border border-slate-200/80 bg-white p-6 shadow-soft">
                <h3 className="flex items-center gap-2 font-display text-lg font-bold text-navy">
                  <BedDouble className="h-5 w-5 text-brand-teal" />
                  Top 3 Suggested Group Hotels
                </h3>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  {result.hotel_suggestions.map((sug) => {
                    const isPicked = selectedHotelId === sug.hotel.id;
                    return (
                      <article
                        key={sug.hotel.id}
                        className={`flex flex-col justify-between rounded-xl border p-4 ${
                          isPicked
                            ? "border-brand-teal bg-brand-teal-soft/35 ring-1 ring-brand-teal/40"
                            : "border-slate-200 bg-surface"
                        }`}
                      >
                        <div>
                          <span className="rounded-full bg-navy px-2.5 py-0.5 text-[10px] font-bold text-teal-200">
                            {sug.label}
                          </span>
                          <h4 className="mt-2 font-display text-sm font-bold text-navy">
                            {sug.hotel.name}
                          </h4>
                          <p className="mt-0.5 text-xs text-slate-500">
                            ★ {sug.hotel.star_rating} · ₹{sug.hotel.price_per_night_inr}/room/night
                            {sug.distance_km !== null ? ` · ${sug.distance_km} km` : ""}
                          </p>
                          <p className="mt-2 text-xs font-semibold text-navy">
                            {sug.rooms_needed} rooms · Est. ₹{sug.per_student_stay_inr}/student
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            Total: ₹{sug.estimated_total_inr.toLocaleString("en-IN")}
                          </p>
                        </div>
                        <div className="mt-3 space-y-1.5">
                          <Button
                            type="button"
                            isLoading={bookingBusy && isPicked}
                            variant={isPicked ? "primary" : "secondary"}
                            onClick={() => void handleRequestHotelBooking(sug.hotel.id, sug.hotel.name)}
                            className="!py-2 !text-xs"
                          >
                            {isPicked ? "Send / Confirm Booking" : "Pick & Send Request"}
                          </Button>
                          {sug.hotel.website && (
                            <a
                              href={sug.hotel.website}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="block text-center text-[11px] font-semibold text-brand-blue hover:underline"
                            >
                              Official Website ↗
                            </a>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Quick Action Links */}
            <div className="flex flex-wrap gap-2.5">
              <Link to={`/trips/${result.trip_id}`}>
                <Button fullWidth={false}>
                  <Users className="h-4 w-4" /> Open Trip &amp; Roster
                </Button>
              </Link>
              <Link to={`/trips/${result.trip_id}/documents`}>
                <Button variant="secondary" fullWidth={false}>
                  Official College PDFs
                </Button>
              </Link>
              {result.drafted_request_ids.length > 0 && (
                <Link to="/decisions">
                  <Button variant="secondary" fullWidth={false}>
                    <ClipboardCheck className="h-4 w-4" /> Share HR Magic Links ({result.drafted_request_ids.length})
                  </Button>
                </Link>
              )}
              <Link to="/itineraries">
                <Button variant="ghost" fullWidth={false}>
                  Open Itinerary <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
