import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  BookmarkCheck,
  Building2,
  ClipboardCheck,
  Compass,
  Map,
  MapPin,
  ShieldCheck,
  Sparkles,
  Users,
  Wand2,
} from "lucide-react";
import { phase2Api } from "../api/phase2";
import { AppShell } from "../components/AppShell";
import { Button } from "../components/Button";
import { PasswordSecurityModal } from "../components/PasswordSecurityModal";
import { useAuth } from "../hooks/useAuth";
import type { RecommendedCompany } from "../types/phase2";

export function DashboardPage() {
  const { user } = useAuth();
  const prefersReducedMotion = useReducedMotion();

  const [recommendations, setRecommendations] = useState<RecommendedCompany[]>([]);
  const [itineraryCount, setItineraryCount] = useState<number>(0);
  const [showPasswordModal, setShowPasswordModal] = useState<boolean>(false);

  useEffect(() => {
    void phase2Api
      .getRecommendations("", undefined, 3)
      .then((res) => setRecommendations(res.data))
      .catch(() => {});
    void phase2Api
      .listItineraries()
      .then((res) => setItineraryCount(res.data.length))
      .catch(() => {});
  }, []);

  if (!user) return null;

  const firstName = user.full_name.split(" ")[0];
  const roleLabel = user.role === "coordinator" ? "Coordinator" : "Student";

  return (
    <AppShell>
      <div className="space-y-8">
        {/* Welcome Banner */}
        <motion.section
          className="relative overflow-hidden rounded-card bg-navy p-6 text-white shadow-card sm:p-10"
          initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
          animate={prefersReducedMotion ? undefined : { opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden"
          >
            <div className="absolute -right-16 -top-16 h-72 w-72 rounded-full bg-brand-blue/30 blur-3xl" />
            <div className="absolute -bottom-16 left-1/3 h-64 w-64 rounded-full bg-brand-teal/20 blur-3xl" />
            <div className="bg-brand-grid absolute inset-0 opacity-60" />
          </div>

          <div className="relative z-10 flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <div className="space-y-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-teal-200">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Full AI Suite Active · Auto-Plan, Map &amp; Docs
              </span>
              <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">
                Welcome, {firstName}
              </h1>
              <p className="max-w-xl text-sm leading-relaxed text-slate-300">
                Discover verified Industrial Visit partners for{" "}
                <strong className="text-white">{user.college}</strong> and build AI-generated
                itineraries tailored to {user.department}.
              </p>
              <div className="flex flex-wrap gap-3 pt-2">
                <Link to="/gemini">
                  <Button
                    fullWidth={false}
                    className="!bg-brand-blue !text-white hover:!bg-brand-blue-hover"
                  >
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                    <span>Gemini Studio</span>
                  </Button>
                </Link>
                <Link to="/auto-plan">
                  <Button
                    fullWidth={false}
                    className="!bg-brand-teal !text-navy hover:!opacity-90"
                  >
                    <Wand2 className="h-4 w-4" aria-hidden="true" />
                    <span>Auto-Plan Whole Trip</span>
                  </Button>
                </Link>
                <Link to="/companies">
                  <Button fullWidth={false}>
                    <Building2 className="h-4 w-4" aria-hidden="true" />
                    <span>Explore Companies</span>
                  </Button>
                </Link>
                <Link to="/map">
                  <Button
                    variant="secondary"
                    fullWidth={false}
                    className="!border-white/20 !bg-white/10 !text-white hover:!bg-white/20"
                  >
                    <Map className="h-4 w-4" aria-hidden="true" />
                    <span>Live Map</span>
                  </Button>
                </Link>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 text-xs">
              <span className="rounded-lg bg-white/10 px-3 py-1.5 font-medium text-slate-200">
                {user.department}
              </span>
              <span className="rounded-lg bg-white/10 px-3 py-1.5 font-medium text-slate-200">
                {user.year}
              </span>
              <span className="inline-flex items-center gap-1 rounded-lg bg-brand-teal/20 px-3 py-1.5 font-medium text-teal-200">
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                {roleLabel}
              </span>
            </div>
          </div>
        </motion.section>

        {/* Quick Stats / Module Navigation */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Link
            to="/auto-plan"
            className="group rounded-card border border-teal-200 bg-gradient-to-br from-brand-teal-soft/50 to-white p-5 shadow-soft transition-all hover:border-brand-teal hover:shadow-card"
          >
            <div className="flex items-center justify-between">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-teal text-navy">
                <Wand2 className="h-5 w-5" aria-hidden="true" />
              </div>
              <span className="rounded-full bg-navy px-2.5 py-0.5 text-[11px] font-semibold text-teal-200">
                1-Click AI
              </span>
            </div>
            <h2 className="mt-4 font-display text-sm font-bold text-navy group-hover:text-brand-blue">
              Auto-Plan Whole Trip
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Picks companies, nearest hotel, itinerary, trip code &amp; drafts in one shot.
            </p>
          </Link>

          <Link
            to="/map"
            className="group rounded-card border border-slate-200/80 bg-white p-5 shadow-soft transition-all hover:border-brand-blue/40 hover:shadow-card"
          >
            <div className="flex items-center justify-between">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-brand-blue">
                <Map className="h-5 w-5" aria-hidden="true" />
              </div>
              <span className="rounded-full bg-brand-teal-soft px-2.5 py-0.5 text-[11px] font-semibold text-teal-800">
                Interactive
              </span>
            </div>
            <h2 className="mt-4 font-display text-sm font-bold text-navy group-hover:text-brand-blue">
              Interactive IV Map
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Explore companies, hotels &amp; closest distance pairs on Leaflet.
            </p>
          </Link>

          <Link
            to="/decisions"
            className="group rounded-card border border-slate-200/80 bg-white p-5 shadow-soft transition-all hover:border-brand-blue/40 hover:shadow-card"
          >
            <div className="flex items-center justify-between">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-brand-blue">
                <ClipboardCheck className="h-5 w-5" aria-hidden="true" />
              </div>
              <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700">
                HR Magic-Link
              </span>
            </div>
            <h2 className="mt-4 font-display text-sm font-bold text-navy group-hover:text-brand-blue">
              Company IV Decisions
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Read-only status tracker — only company HR can approve via Magic-Link.
            </p>
          </Link>

          <Link
            to={user.is_admin || user.role === "coordinator" ? "/admin" : "/itineraries"}
            className="group rounded-card border border-slate-200/80 bg-white p-5 shadow-soft transition-all hover:border-brand-blue/40 hover:shadow-card"
          >
            <div className="flex items-center justify-between">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-brand-blue">
                {user.is_admin || user.role === "coordinator" ? (
                  <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <BookmarkCheck className="h-5 w-5" aria-hidden="true" />
                )}
              </div>
              <span className="rounded-full bg-surface-muted px-2.5 py-0.5 text-[11px] font-bold text-navy">
                {user.is_admin || user.role === "coordinator"
                  ? "Admin"
                  : `${itineraryCount} Saved`}
              </span>
            </div>
            <h2 className="mt-4 font-display text-sm font-bold text-navy group-hover:text-brand-blue">
              {user.is_admin || user.role === "coordinator"
                ? "Admin Verification Panel"
                : "Saved Itineraries"}
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              {user.is_admin || user.role === "coordinator"
                ? "Approve partner listings & monitor live platform analytics."
                : "View, print, export, or AI live re-plan saved trip schedules."}
            </p>
          </Link>
        </section>

        {/* Secondary Module Row */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Link
            to="/companies"
            className="group rounded-card border border-slate-200/80 bg-white p-5 shadow-soft transition-all hover:border-brand-blue/40 hover:shadow-card"
          >
            <div className="flex items-center justify-between">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-brand-blue">
                <Building2 className="h-5 w-5" aria-hidden="true" />
              </div>
              <span className="rounded-full bg-brand-teal-soft px-2.5 py-0.5 text-[11px] font-semibold text-teal-800">
                Live
              </span>
            </div>
            <h2 className="mt-4 font-display text-sm font-bold text-navy group-hover:text-brand-blue">
              Company Discovery
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              16 verified industry partners across 8 major cities.
            </p>
          </Link>

          <Link
            to="/planner"
            className="group rounded-card border border-slate-200/80 bg-white p-5 shadow-soft transition-all hover:border-brand-blue/40 hover:shadow-card"
          >
            <div className="flex items-center justify-between">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-brand-blue">
                <Sparkles className="h-5 w-5" aria-hidden="true" />
              </div>
              <span className="rounded-full bg-brand-teal-soft px-2.5 py-0.5 text-[11px] font-semibold text-teal-800">
                Live
              </span>
            </div>
            <h2 className="mt-4 font-display text-sm font-bold text-navy group-hover:text-brand-blue">
              AI Itinerary Builder
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Generate day-by-day plans with Gemini and safety checklists.
            </p>
          </Link>

          <Link
            to="/itineraries"
            className="group rounded-card border border-slate-200/80 bg-white p-5 shadow-soft transition-all hover:border-brand-blue/40 hover:shadow-card"
          >
            <div className="flex items-center justify-between">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-brand-blue">
                <BookmarkCheck className="h-5 w-5" aria-hidden="true" />
              </div>
              <span className="rounded-full bg-surface-muted px-2.5 py-0.5 text-[11px] font-bold text-navy">
                {itineraryCount} Saved
              </span>
            </div>
            <h2 className="mt-4 font-display text-sm font-bold text-navy group-hover:text-brand-blue">
              Saved Itineraries
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              View, live re-plan, print, or export your generated schedules.
            </p>
          </Link>

          <Link
            to="/trips"
            className="group rounded-card border border-slate-200/80 bg-white p-5 shadow-soft transition-all hover:border-brand-blue/40 hover:shadow-card"
          >
            <div className="flex items-center justify-between">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-brand-blue">
                <Users className="h-5 w-5" aria-hidden="true" />
              </div>
              <span className="rounded-full bg-brand-teal-soft px-2.5 py-0.5 text-[11px] font-semibold text-teal-800">
                PDFs &amp; Budget
              </span>
            </div>
            <h2 className="mt-4 font-display text-sm font-bold text-navy group-hover:text-brand-blue">
              Group &amp; Trip Management
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Rosters, expense ledger, payment tracking &amp; official letterhead PDFs.
            </p>
          </Link>
        </section>

        {/* Top Recommendations Preview */}
        {recommendations.length > 0 && (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-navy">
                <Compass className="h-5 w-5 text-brand-teal" aria-hidden="true" />
                Top Matches for {user.department}
              </h2>
              <Link
                to="/companies"
                className="inline-flex items-center gap-1 text-xs font-semibold text-brand-blue hover:text-brand-blue-hover"
              >
                View all <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {recommendations.map((rec) => (
                <article
                  key={rec.company.id}
                  className="rounded-card border border-slate-200/80 bg-white p-5 shadow-soft"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-brand-teal-soft px-2.5 py-0.5 text-[11px] font-bold text-teal-800">
                      {rec.match_percent}% match
                    </span>
                    <span className="text-xs text-slate-400">{rec.company.city}</span>
                  </div>
                  <h3 className="mt-3 font-display text-sm font-bold text-navy">
                    {rec.company.name}
                  </h3>
                  <p className="mt-1 text-xs text-slate-500">{rec.reason}</p>
                </article>
              ))}
            </div>
          </section>
        )}

        {/* Account Quick Strip */}
        <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Link
            to="/hotels"
            className="rounded-card border border-slate-200/80 bg-white p-5 shadow-soft transition-all hover:border-brand-teal/50 hover:shadow-card"
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-teal">
              Group Stays
            </p>
            <h3 className="mt-1 font-display text-sm font-bold text-navy">
              Hotels with Websites &amp; Phone Numbers
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Browse 16 student-group hotels across 8 cities with direct contact links.
            </p>
          </Link>
          <Link
            to="/companies/register"
            className="rounded-card border border-slate-200/80 bg-white p-5 shadow-soft transition-all hover:border-brand-blue/40 hover:shadow-card"
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-blue">
              For Partners
            </p>
            <h3 className="mt-1 font-display text-sm font-bold text-navy">
              Register a Company
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              List a company website, phone, batch capacity, and highlights for colleges.
            </p>
          </Link>
          <Link
            to="/profile"
            className="rounded-card border border-slate-200/80 bg-white p-5 shadow-soft transition-all hover:border-brand-blue/40 hover:shadow-card"
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
              Student Details
            </p>
            <h3 className="mt-1 font-display text-sm font-bold text-navy">
              Fill Manual Details &amp; Preferences
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Update roll number, emergency contact, preferred city, and ML interests.
            </p>
          </Link>
        </section>

        {/* Compact Account Profile Card */}
        <section className="rounded-card border border-slate-200/80 bg-white p-6 shadow-soft">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="font-display text-base font-semibold text-navy">
              Account &amp; Sign-In Security
            </h2>
            <Button
              variant="secondary"
              fullWidth={false}
              onClick={() => setShowPasswordModal(true)}
              className="!px-3.5 !py-2 !text-xs"
            >
              {user.has_password ? "Change Password" : "Set Password"}
            </Button>
          </div>
          <dl className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl bg-surface p-3.5">
              <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                Full Name
              </dt>
              <dd className="mt-1 font-medium text-navy">{user.full_name}</dd>
            </div>
            <div className="rounded-xl bg-surface p-3.5">
              <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                Email
              </dt>
              <dd className="mt-1 truncate font-medium text-navy">{user.email}</dd>
            </div>
            <div className="rounded-xl bg-surface p-3.5">
              <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                Phone
              </dt>
              <dd className="mt-1 font-medium text-navy">{user.phone}</dd>
            </div>
            <div className="rounded-xl bg-surface p-3.5">
              <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                Password Login
              </dt>
              <dd className="mt-1 font-semibold text-navy">
                {user.has_password ? (
                  <span className="text-teal-700">Enabled</span>
                ) : (
                  <span className="text-amber-600">Not set yet</span>
                )}
              </dd>
            </div>
          </dl>
        </section>
      </div>

      <PasswordSecurityModal
        open={showPasswordModal}
        onClose={() => setShowPasswordModal(false)}
      />
    </AppShell>
  );
}
