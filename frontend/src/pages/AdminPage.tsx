import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  BedDouble,
  Building2,
  CheckCircle2,
  Lock,
  Search,
  ShieldCheck,
  ShieldOff,
  Trash2,
  Users,
} from "lucide-react";
import {
  phase6Api,
  type AdminAnalytics,
  type AdminRequestAuditItem,
  type AdminTripItem,
  type AdminUserItem,
  type PendingQueue,
} from "../api/phase6";
import { ApiError } from "../api/client";
import { AdminShell, type AdminSection } from "../components/AdminShell";
import { Button } from "../components/Button";
import { Spinner } from "../components/Spinner";
import { useAuth } from "../hooks/useAuth";
import { useToast } from "../hooks/useToast";

export function AdminPage() {
  const { user, logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [section, setSection] = useState<AdminSection>("overview");
  const [analytics, setAnalytics] = useState<AdminAnalytics | null>(null);
  const [pending, setPending] = useState<PendingQueue>({ companies: [], hotels: [] });
  const [catalog, setCatalog] = useState<PendingQueue>({ companies: [], hotels: [] });
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [trips, setTrips] = useState<AdminTripItem[]>([]);
  const [audit, setAudit] = useState<AdminRequestAuditItem[]>([]);

  const [userQuery, setUserQuery] = useState("");
  const [catalogFilter, setCatalogFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [denied, setDenied] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [aRes, pRes, cRes, uRes, tRes, rRes] = await Promise.all([
        phase6Api.adminAnalytics(),
        phase6Api.adminPending(),
        phase6Api.adminCatalog(),
        phase6Api.adminUsers(),
        phase6Api.adminTrips(),
        phase6Api.adminRequestAudit(),
      ]);
      setAnalytics(aRes.data);
      setPending(pRes.data);
      setCatalog(cRes.data);
      setUsers(uRes.data);
      setTrips(tRes.data);
      setAudit(rRes.data);
      setDenied(false);
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        setDenied(true);
      } else {
        showToast("Could not load admin console data.", "error");
      }
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSearchUsers = async (query: string) => {
    setUserQuery(query);
    try {
      const res = await phase6Api.adminUsers(query);
      setUsers(res.data);
    } catch {
      showToast("User search failed.", "error");
    }
  };

  const act = async (fn: () => Promise<{ message: string }>) => {
    try {
      const res = await fn();
      showToast(res.message, "success");
      void loadAll();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Action failed.", "error");
    }
  };

  const pendingCount = pending.companies.length + pending.hotels.length;

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-navy text-white">
        <Spinner size="lg" />
        <p className="text-sm text-slate-300">Loading CampusIV Admin Console...</p>
      </div>
    );
  }

  if (denied) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-navy p-4">
        <div className="w-full max-w-md rounded-card bg-white p-8 text-center shadow-card">
          <Lock className="mx-auto h-11 w-11 text-rose-500" />
          <h1 className="mt-4 font-display text-xl font-bold text-navy">
            Admin Access Restricted
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Your current account (<strong>{user?.email}</strong>) is registered as{" "}
            <strong className="capitalize">{user?.role}</strong>. Sign in with a Coordinator or
            Admin account to access the CampusIV Admin Console.
          </p>
          <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
            <Link to="/dashboard" className="flex-1">
              <Button variant="secondary">Back to Student App</Button>
            </Link>
            <Button
              onClick={async () => {
                await logout();
                navigate("/admin/login", { replace: true });
              }}
            >
              Switch Account
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const totalIV =
    (analytics?.requests_pending ?? 0) +
    (analytics?.requests_accepted ?? 0) +
    (analytics?.requests_rejected ?? 0);
  const pct = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 100) : 0);

  const filteredCompanies = catalog.companies.filter((c) =>
    `${c.name} ${c.city} ${c.industry}`.toLowerCase().includes(catalogFilter.toLowerCase())
  );
  const filteredHotels = catalog.hotels.filter((h) =>
    `${h.name} ${h.city}`.toLowerCase().includes(catalogFilter.toLowerCase())
  );

  return (
    <AdminShell
      activeSection={section}
      onSelectSection={setSection}
      pendingCount={pendingCount}
    >
      {/* SECTION 1: Overview & Analytics */}
      {section === "overview" && analytics && (
        <div className="space-y-6">
          <div>
            <h1 className="font-display text-2xl font-bold text-navy">
              Platform Overview
            </h1>
            <p className="mt-0.5 text-sm text-slate-500">
              Live metrics from your Supabase PostgreSQL 17 database.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {[
              { label: "Total Users", value: analytics.total_users, cls: "text-navy" },
              { label: "Verified Companies", value: analytics.verified_companies, cls: "text-brand-blue" },
              { label: "Pending Companies", value: analytics.pending_companies, cls: "text-amber-600" },
              { label: "Verified Hotels", value: analytics.verified_hotels, cls: "text-teal-700" },
              { label: "Pending Hotels", value: analytics.pending_hotels, cls: "text-amber-600" },
              { label: "Saved Itineraries", value: analytics.total_itineraries, cls: "text-navy" },
              { label: "Group Trips", value: analytics.total_trips, cls: "text-brand-blue" },
              { label: "Hotel Bookings", value: analytics.total_hotel_bookings, cls: "text-navy" },
              { label: "IV Accepted (HR)", value: analytics.requests_accepted, cls: "text-teal-700" },
              { label: "IV Pending (HR)", value: analytics.requests_pending, cls: "text-amber-600" },
            ].map((k) => (
              <div
                key={k.label}
                className="rounded-card border border-slate-200 bg-white p-4 shadow-soft"
              >
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  {k.label}
                </p>
                <p className={`mt-1.5 font-display text-2xl font-bold ${k.cls}`}>{k.value}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <section className="rounded-card border border-slate-200 bg-white p-5 shadow-soft">
              <h2 className="font-display text-sm font-bold text-navy">
                Company HR Decision Pipeline ({totalIV} total)
              </h2>
              <div className="mt-4 space-y-3 text-xs">
                {[
                  { label: "Accepted by HR", val: analytics.requests_accepted, bar: "bg-brand-teal" },
                  { label: "Awaiting HR Response", val: analytics.requests_pending, bar: "bg-amber-400" },
                  { label: "Rejected by HR", val: analytics.requests_rejected, bar: "bg-rose-400" },
                ].map((row) => (
                  <div key={row.label} className="space-y-1">
                    <div className="flex justify-between font-semibold text-slate-600">
                      <span>{row.label}</span>
                      <span>
                        {row.val} ({pct(row.val, totalIV)}%)
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full ${row.bar}`}
                        style={{ width: `${pct(row.val, totalIV)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="flex flex-col justify-between rounded-card border border-slate-200 bg-white p-5 shadow-soft">
              <div>
                <h2 className="font-display text-sm font-bold text-navy">
                  Pending Action Summary
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  {pendingCount === 0
                    ? "Everything is clean! Zero partner listings awaiting review."
                    : `${pendingCount} partner listing(s) need admin verification before appearing publicly.`}
                </p>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button fullWidth={false} onClick={() => setSection("queue")}>
                  <ShieldCheck className="h-4 w-4" /> Open Queue ({pendingCount})
                </Button>
                <Button
                  variant="secondary"
                  fullWidth={false}
                  onClick={() => setSection("users")}
                >
                  <Users className="h-4 w-4" /> Manage Users
                </Button>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* SECTION 2: Verification Queue */}
      {section === "queue" && (
        <div className="space-y-6">
          <div>
            <h1 className="font-display text-2xl font-bold text-navy">
              Partner Verification Queue
            </h1>
            <p className="mt-0.5 text-sm text-slate-500">
              Review user-submitted companies and hotels before publishing them to the catalog.
            </p>
          </div>

          <section className="space-y-3 rounded-card border border-slate-200 bg-white p-5 shadow-soft">
            <h2 className="flex items-center gap-2 font-display text-base font-bold text-navy">
              <Building2 className="h-4 w-4 text-brand-blue" />
              Pending Companies ({pending.companies.length})
            </h2>
            {pending.companies.length === 0 ? (
              <p className="text-xs text-slate-500">All company submissions are reviewed.</p>
            ) : (
              pending.companies.map((c) => (
                <div
                  key={c.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-3.5"
                >
                  <div>
                    <p className="text-sm font-bold text-navy">{c.name}</p>
                    <p className="text-xs text-slate-500">
                      {c.city} · {c.industry} · {c.contact_email}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void act(() => phase6Api.verifyCompany(c.id))}
                      className="inline-flex items-center gap-1 rounded-lg bg-brand-teal-soft px-3 py-1.5 text-xs font-bold text-teal-800 hover:bg-teal-200"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Verify &amp; Publish
                    </button>
                    <button
                      type="button"
                      onClick={() => void act(() => phase6Api.rejectCompany(c.id))}
                      className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-600 hover:bg-rose-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Reject
                    </button>
                  </div>
                </div>
              ))
            )}
          </section>

          <section className="space-y-3 rounded-card border border-slate-200 bg-white p-5 shadow-soft">
            <h2 className="flex items-center gap-2 font-display text-base font-bold text-navy">
              <BedDouble className="h-4 w-4 text-brand-teal" />
              Pending Hotels ({pending.hotels.length})
            </h2>
            {pending.hotels.length === 0 ? (
              <p className="text-xs text-slate-500">All hotel submissions are reviewed.</p>
            ) : (
              pending.hotels.map((h) => (
                <div
                  key={h.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-3.5"
                >
                  <div>
                    <p className="text-sm font-bold text-navy">{h.name}</p>
                    <p className="text-xs text-slate-500">
                      {h.city} · ₹{h.price_per_night_inr}/night · {h.contact_email}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void act(() => phase6Api.verifyHotel(h.id))}
                      className="inline-flex items-center gap-1 rounded-lg bg-brand-teal-soft px-3 py-1.5 text-xs font-bold text-teal-800 hover:bg-teal-200"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Verify &amp; Publish
                    </button>
                    <button
                      type="button"
                      onClick={() => void act(() => phase6Api.rejectHotel(h.id))}
                      className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-600 hover:bg-rose-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Reject
                    </button>
                  </div>
                </div>
              ))
            )}
          </section>
        </div>
      )}

      {/* SECTION 3: Full Catalog Directory */}
      {section === "catalog" && (
        <div className="space-y-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h1 className="font-display text-2xl font-bold text-navy">
                Catalog Directory
              </h1>
              <p className="mt-0.5 text-sm text-slate-500">
                Manage all {catalog.companies.length} companies and {catalog.hotels.length} hotels.
              </p>
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Filter by name, city, industry..."
                value={catalogFilter}
                onChange={(e) => setCatalogFilter(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-navy"
              />
            </div>
          </div>

          <section className="rounded-card border border-slate-200 bg-white p-5 shadow-soft">
            <h2 className="mb-3 font-display text-sm font-bold text-navy">
              Companies ({filteredCompanies.length})
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 uppercase tracking-wide text-slate-400">
                    <th className="pb-2 pr-4">Name</th>
                    <th className="pb-2 pr-4">City</th>
                    <th className="pb-2 pr-4">Industry</th>
                    <th className="pb-2 pr-4">Status</th>
                    <th className="pb-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredCompanies.map((c) => (
                    <tr key={c.id}>
                      <td className="py-2.5 pr-4 font-semibold text-navy">{c.name}</td>
                      <td className="py-2.5 pr-4 text-slate-600">{c.city}</td>
                      <td className="py-2.5 pr-4 text-slate-600">{c.industry}</td>
                      <td className="py-2.5 pr-4">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            c.is_verified
                              ? "bg-brand-teal-soft text-teal-800"
                              : "bg-amber-50 text-amber-700"
                          }`}
                        >
                          {c.is_verified ? "Verified" : "Pending"}
                        </span>
                      </td>
                      <td className="py-2.5 text-right">
                        <div className="inline-flex gap-1.5">
                          {!c.is_verified && (
                            <button
                              type="button"
                              onClick={() => void act(() => phase6Api.verifyCompany(c.id))}
                              className="rounded-lg bg-brand-teal-soft px-2 py-1 text-[11px] font-bold text-teal-800"
                            >
                              Verify
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              if (window.confirm(`Delete ${c.name}?`)) {
                                void act(() => phase6Api.rejectCompany(c.id));
                              }
                            }}
                            className="rounded-lg bg-rose-50 px-2 py-1 text-[11px] font-bold text-rose-600"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-card border border-slate-200 bg-white p-5 shadow-soft">
            <h2 className="mb-3 font-display text-sm font-bold text-navy">
              Hotels ({filteredHotels.length})
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 uppercase tracking-wide text-slate-400">
                    <th className="pb-2 pr-4">Name</th>
                    <th className="pb-2 pr-4">City</th>
                    <th className="pb-2 pr-4">Rate / Night</th>
                    <th className="pb-2 pr-4">Status</th>
                    <th className="pb-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredHotels.map((h) => (
                    <tr key={h.id}>
                      <td className="py-2.5 pr-4 font-semibold text-navy">{h.name}</td>
                      <td className="py-2.5 pr-4 text-slate-600">{h.city}</td>
                      <td className="py-2.5 pr-4 text-slate-600">₹{h.price_per_night_inr}</td>
                      <td className="py-2.5 pr-4">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            h.is_verified
                              ? "bg-brand-teal-soft text-teal-800"
                              : "bg-amber-50 text-amber-700"
                          }`}
                        >
                          {h.is_verified ? "Verified" : "Pending"}
                        </span>
                      </td>
                      <td className="py-2.5 text-right">
                        <div className="inline-flex gap-1.5">
                          {!h.is_verified && (
                            <button
                              type="button"
                              onClick={() => void act(() => phase6Api.verifyHotel(h.id))}
                              className="rounded-lg bg-brand-teal-soft px-2 py-1 text-[11px] font-bold text-teal-800"
                            >
                              Verify
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              if (window.confirm(`Delete ${h.name}?`)) {
                                void act(() => phase6Api.rejectHotel(h.id));
                              }
                            }}
                            className="rounded-lg bg-rose-50 px-2 py-1 text-[11px] font-bold text-rose-600"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* SECTION 4: Users & Roles */}
      {section === "users" && (
        <div className="space-y-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h1 className="font-display text-2xl font-bold text-navy">Users &amp; Roles</h1>
              <p className="mt-0.5 text-sm text-slate-500">
                Inspect registered students &amp; coordinators and manage super-admin privileges.
              </p>
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search name, email, college..."
                value={userQuery}
                onChange={(e) => void handleSearchUsers(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-navy"
              />
            </div>
          </div>

          <section className="rounded-card border border-slate-200 bg-white p-5 shadow-soft">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 uppercase tracking-wide text-slate-400">
                    <th className="pb-2 pr-4">User</th>
                    <th className="pb-2 pr-4">College / Dept</th>
                    <th className="pb-2 pr-4">Role</th>
                    <th className="pb-2 pr-4">Privilege</th>
                    <th className="pb-2 text-right">Admin Toggle</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td className="py-3 pr-4">
                        <p className="font-semibold text-navy">{u.full_name}</p>
                        <p className="text-slate-500">{u.email}</p>
                      </td>
                      <td className="py-3 pr-4 text-slate-600">
                        <p className="font-medium text-navy">{u.college}</p>
                        <p>
                          {u.department} · {u.year}
                        </p>
                      </td>
                      <td className="py-3 pr-4 capitalize text-slate-700">{u.role}</td>
                      <td className="py-3 pr-4">
                        {u.is_admin ? (
                          <span className="rounded-full bg-navy px-2 py-0.5 text-[10px] font-bold text-teal-200">
                            Super Admin
                          </span>
                        ) : (
                          <span className="text-slate-400">Standard</span>
                        )}
                      </td>
                      <td className="py-3 text-right">
                        {u.id === user?.id ? (
                          <span className="text-[11px] text-slate-400">Current user</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              void act(() => phase6Api.adminToggleUserAdmin(u.id, !u.is_admin))
                            }
                            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                              u.is_admin
                                ? "bg-rose-50 text-rose-600 hover:bg-rose-100"
                                : "bg-blue-50 text-brand-blue hover:bg-blue-100"
                            }`}
                          >
                            {u.is_admin ? (
                              <>
                                <ShieldOff className="h-3.5 w-3.5" /> Revoke
                              </>
                            ) : (
                              <>
                                <ShieldCheck className="h-3.5 w-3.5" /> Make Admin
                              </>
                            )}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* SECTION 5: Trips & Company HR Decision Audit (Read-Only) */}
      {section === "audit" && (
        <div className="space-y-6">
          <div>
            <h1 className="font-display text-2xl font-bold text-navy">
              Trips &amp; IV Decision Audit
            </h1>
            <p className="mt-0.5 text-sm text-slate-500">
              Read-only oversight of all college trips and verified company HR Magic-Link responses.
            </p>
          </div>

          <section className="rounded-card border border-slate-200 bg-white p-5 shadow-soft">
            <h2 className="mb-3 font-display text-sm font-bold text-navy">
              All Group Trips ({trips.length})
            </h2>
            {trips.length === 0 ? (
              <p className="text-xs text-slate-500">No trips created yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 uppercase tracking-wide text-slate-400">
                      <th className="pb-2 pr-4">Trip</th>
                      <th className="pb-2 pr-4">College / Lead</th>
                      <th className="pb-2 pr-4">Dates</th>
                      <th className="pb-2 pr-4">Roster</th>
                      <th className="pb-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {trips.map((t) => (
                      <tr key={t.id}>
                        <td className="py-2.5 pr-4">
                          <p className="font-semibold text-navy">{t.title}</p>
                          <p className="text-slate-500">
                            {t.destination_city} · Code: {t.join_code}
                          </p>
                        </td>
                        <td className="py-2.5 pr-4 text-slate-600">
                          <p className="font-medium text-navy">{t.college}</p>
                          <p>{t.creator_name}</p>
                        </td>
                        <td className="py-2.5 pr-4 text-slate-600">
                          {t.start_date} → {t.end_date}
                        </td>
                        <td className="py-2.5 pr-4 text-slate-700">
                          {t.member_count}/{t.max_students}
                        </td>
                        <td className="py-2.5">
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold capitalize text-slate-700">
                            {t.status.replace("_", " ")}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="rounded-card border border-slate-200 bg-white p-5 shadow-soft">
            <h2 className="mb-3 font-display text-sm font-bold text-navy">
              Company HR Decision Audit ({audit.length})
            </h2>
            {audit.length === 0 ? (
              <p className="text-xs text-slate-500">No IV requests logged yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[700px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 uppercase tracking-wide text-slate-400">
                      <th className="pb-2 pr-4">Company</th>
                      <th className="pb-2 pr-4">College / Dept</th>
                      <th className="pb-2 pr-4">Date</th>
                      <th className="pb-2 pr-4">HR Status</th>
                      <th className="pb-2">HR Responder</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {audit.map((r) => (
                      <tr key={r.id}>
                        <td className="py-2.5 pr-4">
                          <p className="font-semibold text-navy">{r.company_name}</p>
                          <p className="text-slate-500">{r.company_city}</p>
                        </td>
                        <td className="py-2.5 pr-4 text-slate-600">
                          <p className="font-medium text-navy">{r.college}</p>
                          <p>
                            {r.department} · {r.student_count} students
                          </p>
                        </td>
                        <td className="py-2.5 pr-4 text-slate-600">
                          {r.proposed_alternate_date || r.proposed_date}
                        </td>
                        <td className="py-2.5 pr-4">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                              r.status === "accepted"
                                ? "bg-brand-teal-soft text-teal-800"
                                : r.status === "rejected"
                                ? "bg-rose-50 text-rose-700"
                                : "bg-amber-50 text-amber-700"
                            }`}
                          >
                            {r.status}
                          </span>
                        </td>
                        <td className="py-2.5 text-slate-600">
                          {r.hr_responded_at ? (
                            <span>{r.hr_responder_name || r.hr_responder_email || "Verified HR"}</span>
                          ) : (
                            <span className="text-slate-400">Awaiting HR</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </AdminShell>
  );
}
