import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  BadgeCheck,
  Clock,
  IndianRupee,
  MapPin,
  Plus,
  Search,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { phase2Api } from "../api/phase2";
import { AppShell } from "../components/AppShell";
import { Button } from "../components/Button";
import { CompanyDetailModal } from "../components/CompanyDetailModal";
import { Spinner } from "../components/Spinner";
import { useAuth } from "../hooks/useAuth";
import { useToast } from "../hooks/useToast";
import type { Company, RecommendedCompany } from "../types/phase2";

const PLANNER_STORAGE_KEY = "campusiv_planner_companies";

function readSelectedIds(): number[] {
  try {
    const raw = window.sessionStorage.getItem(PLANNER_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((n) => typeof n === "number") : [];
  } catch {
    return [];
  }
}

export function CompaniesPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const prefersReducedMotion = useReducedMotion();

  const [companies, setCompanies] = useState<Company[]>([]);
  const [cities, setCities] = useState<string[]>([]);
  const [industries, setIndustries] = useState<string[]>([]);
  const [recommendations, setRecommendations] = useState<RecommendedCompany[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [search, setSearch] = useState(() => searchParams.get("q") || "");
  const [cityFilter, setCityFilter] = useState("");
  const [industryFilter, setIndustryFilter] = useState("");
  const [selectedIds, setSelectedIds] = useState<number[]>(() => readSelectedIds());
  const [activeCompany, setActiveCompany] = useState<Company | null>(null);

  const recMap = useMemo(() => {
    const map = new Map<number, RecommendedCompany>();
    recommendations.forEach((r) => map.set(r.company.id, r));
    return map;
  }, [recommendations]);

  const fetchCompanies = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await phase2Api.listCompanies({
        q: search.trim() || undefined,
        city: cityFilter || undefined,
        industry: industryFilter || undefined,
      });
      setCompanies(res.data.items);
      setCities(res.data.cities);
      setIndustries(res.data.industries);
    } catch {
      showToast("Unable to load companies right now.", "error");
    } finally {
      setIsLoading(false);
    }
  }, [search, cityFilter, industryFilter, showToast]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetchCompanies();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [fetchCompanies]);

  useEffect(() => {
    const qParam = searchParams.get("q");
    if (qParam !== null) setSearch(qParam);
  }, [searchParams]);

  useEffect(() => {
    void phase2Api
      .getRecommendations("", undefined, 6)
      .then((res) => setRecommendations(res.data))
      .catch(() => {
        /* non-blocking */
      });
  }, []);

  const persistSelection = (next: number[]) => {
    setSelectedIds(next);
    window.sessionStorage.setItem(PLANNER_STORAGE_KEY, JSON.stringify(next));
  };

  const toggleSelect = (company: Company) => {
    if (selectedIds.includes(company.id)) {
      persistSelection(selectedIds.filter((id) => id !== company.id));
      showToast(`Removed ${company.name} from trip planner.`, "info");
    } else if (selectedIds.length >= 6) {
      showToast("You can include up to 6 companies in a single itinerary.", "error");
    } else {
      persistSelection([...selectedIds, company.id]);
      showToast(`Added ${company.name} to AI Planner.`, "success");
    }
  };

  const handlePlanFromModal = (company: Company) => {
    if (!selectedIds.includes(company.id)) {
      if (selectedIds.length >= 6) {
        showToast("Maximum 6 companies per itinerary.", "error");
        return;
      }
      persistSelection([...selectedIds, company.id]);
    }
    setActiveCompany(null);
    navigate("/planner");
  };

  return (
    <AppShell>
      <div className="space-y-7">
        {/* Header */}
        <section className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-navy sm:text-3xl">
              Discover Companies
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Verified Industrial Visit hosts ranked for{" "}
              <span className="font-semibold text-navy">{user?.department}</span>.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Link to="/companies/register">
              <Button variant="secondary" fullWidth={false}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Register Company</span>
              </Button>
            </Link>
            {selectedIds.length > 0 && (
              <Button fullWidth={false} onClick={() => navigate("/planner")}>
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                <span>Plan with {selectedIds.length} Selected</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            )}
          </div>
        </section>

        {/* Top ML Recommendations Strip */}
        {!search && !cityFilter && !industryFilter && recommendations.length > 0 && (
          <section className="rounded-card border border-blue-100 bg-gradient-to-br from-navy to-navy-800 p-5 text-white shadow-card sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-brand-teal" aria-hidden="true" />
                <h2 className="font-display text-sm font-bold uppercase tracking-wide text-teal-200">
                  Recommended for {user?.department}
                </h2>
              </div>
              <span className="text-[11px] font-medium text-slate-300">
                TF-IDF Similarity Ranking
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {recommendations.slice(0, 3).map((rec) => {
                const isSelected = selectedIds.includes(rec.company.id);
                return (
                  <article
                    key={rec.company.id}
                    className="flex flex-col justify-between rounded-xl border border-white/10 bg-white/10 p-4 backdrop-blur-sm"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded-full bg-brand-teal/20 px-2.5 py-0.5 text-[11px] font-bold text-teal-200">
                          {rec.match_percent}% Match
                        </span>
                        <span className="text-xs text-slate-300">{rec.company.city}</span>
                      </div>
                      <h3 className="mt-2 font-display text-sm font-bold text-white">
                        {rec.company.name}
                      </h3>
                      <p className="mt-1 text-xs text-slate-300">{rec.reason}</p>
                    </div>
                    <div className="mt-3 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveCompany(rec.company)}
                        className="text-xs font-semibold text-teal-200 hover:text-white"
                      >
                        Details
                      </button>
                      <span className="text-white/25">·</span>
                      <button
                        type="button"
                        onClick={() => toggleSelect(rec.company)}
                        className="text-xs font-semibold text-white hover:text-teal-200"
                      >
                        {isSelected ? "Selected ✓" : "+ Add to Plan"}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        {/* Filter Bar */}
        <section className="rounded-card border border-slate-200/80 bg-white p-4 shadow-soft">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
            <div className="relative md:col-span-6">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search companies, domains, or keywords..."
                aria-label="Search companies"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pl-10 pr-3.5 text-sm text-navy placeholder:text-slate-400 focus:border-brand-blue focus:bg-white"
              />
            </div>

            <select
              value={cityFilter}
              onChange={(e) => setCityFilter(e.target.value)}
              aria-label="Filter by city"
              className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-navy focus:border-brand-blue focus:bg-white md:col-span-3"
            >
              <option value="">All Cities</option>
              {cities.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              value={industryFilter}
              onChange={(e) => setIndustryFilter(e.target.value)}
              aria-label="Filter by industry"
              className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-navy focus:border-brand-blue focus:bg-white md:col-span-3"
            >
              <option value="">All Industries</option>
              {industries.map((ind) => (
                <option key={ind} value={ind}>
                  {ind}
                </option>
              ))}
            </select>
          </div>

          {(search || cityFilter || industryFilter) && (
            <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 text-xs">
              <span className="text-slate-500">
                Showing <strong className="text-navy">{companies.length}</strong> result(s)
              </span>
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setCityFilter("");
                  setIndustryFilter("");
                }}
                className="inline-flex items-center gap-1 font-semibold text-brand-blue hover:text-brand-blue-hover"
              >
                <X className="h-3.5 w-3.5" /> Clear filters
              </button>
            </div>
          )}
        </section>

        {/* Company Cards Grid */}
        {isLoading ? (
          <div className="flex items-center justify-center py-16 text-brand-blue">
            <Spinner size="lg" />
          </div>
        ) : companies.length === 0 ? (
          <div className="rounded-card border border-dashed border-slate-300 bg-white p-12 text-center">
            <p className="font-display text-base font-semibold text-navy">
              No companies match your filters
            </p>
            <p className="mt-1 text-sm text-slate-500">
              Try clearing your search or choosing a different city or industry.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {companies.map((company, idx) => {
              const rec = recMap.get(company.id);
              const isSelected = selectedIds.includes(company.id);
              return (
                <motion.article
                  key={company.id}
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
                  animate={prefersReducedMotion ? undefined : { opacity: 1, y: 0 }}
                  transition={{ duration: 0.25, delay: Math.min(idx * 0.03, 0.24) }}
                  className={[
                    "flex flex-col justify-between rounded-card border bg-white p-5 shadow-soft transition-all hover:shadow-card",
                    isSelected ? "border-brand-blue ring-1 ring-brand-blue/25" : "border-slate-200/80",
                  ].join(" ")}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-brand-blue">
                        {company.industry}
                      </span>
                      {rec ? (
                        <span className="rounded-full bg-brand-teal-soft px-2 py-0.5 text-[11px] font-bold text-teal-800">
                          {rec.match_percent}% match
                        </span>
                      ) : (
                        <BadgeCheck className="h-4 w-4 text-brand-teal" aria-label="Verified" />
                      )}
                    </div>

                    <h3 className="mt-3 font-display text-base font-bold text-navy">
                      {company.name}
                    </h3>
                    <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-slate-500">
                      <MapPin className="h-3.5 w-3.5 text-brand-teal" aria-hidden="true" />
                      {company.city}, {company.state}
                    </p>
                    <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-slate-600">
                      {company.description}
                    </p>

                    <div className="mt-3 flex flex-wrap gap-3 text-[11px] font-medium text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" /> {company.visit_duration_hours}h
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3.5 w-3.5" /> {company.capacity_min}–{company.capacity_max}
                      </span>
                      <span className="inline-flex items-center gap-1 font-semibold text-navy">
                        <IndianRupee className="h-3.5 w-3.5" />
                        {company.fee_per_student_inr === 0 ? "Free" : company.fee_per_student_inr}
                      </span>
                    </div>

                    {(company.contact_phone || company.website || company.location_url) && (
                      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
                        {company.contact_phone && (
                          <a
                            href={`tel:${company.contact_phone.replace(/\s+/g, "")}`}
                            className="font-medium text-slate-600 hover:text-brand-blue"
                          >
                            {company.contact_phone}
                          </a>
                        )}
                        {company.location_url && (
                          <a
                            href={company.location_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-semibold text-teal-700 hover:underline"
                          >
                            Map ↗
                          </a>
                        )}
                        {company.website && (
                          <a
                            href={company.website}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-semibold text-brand-blue hover:underline"
                          >
                            Website ↗
                          </a>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-3.5">
                    <Button
                      variant="secondary"
                      fullWidth={false}
                      onClick={() => setActiveCompany(company)}
                      className="flex-1 !px-3 !py-2 !text-xs"
                    >
                      View Details
                    </Button>
                    <Button
                      variant={isSelected ? "ghost" : "primary"}
                      fullWidth={false}
                      onClick={() => toggleSelect(company)}
                      className="flex-1 !px-3 !py-2 !text-xs"
                    >
                      <Plus className={`h-3.5 w-3.5 ${isSelected ? "rotate-45" : ""}`} />
                      <span>{isSelected ? "Selected" : "Add to Plan"}</span>
                    </Button>
                  </div>
                </motion.article>
              );
            })}
          </div>
        )}
      </div>

      <CompanyDetailModal
        company={activeCompany}
        matchPercent={activeCompany ? recMap.get(activeCompany.id)?.match_percent : undefined}
        isSelected={activeCompany ? selectedIds.includes(activeCompany.id) : false}
        onClose={() => setActiveCompany(null)}
        onPlanWithCompany={handlePlanFromModal}
      />
    </AppShell>
  );
}
