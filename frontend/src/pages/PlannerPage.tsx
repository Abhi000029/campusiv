import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  BookmarkCheck,
  Building2,
  MapPin,
  Sparkles,
  X,
} from "lucide-react";
import { phase2Api } from "../api/phase2";
import { ApiError } from "../api/client";
import { AppShell } from "../components/AppShell";
import { Button } from "../components/Button";
import { InputField } from "../components/InputField";
import { ItineraryView } from "../components/ItineraryView";
import { Spinner } from "../components/Spinner";
import { useAuth } from "../hooks/useAuth";
import { useToast } from "../hooks/useToast";
import type { AIStatus, Company, Itinerary } from "../types/phase2";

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

export function PlannerPage() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [companies, setCompanies] = useState<Company[]>([]);
  const [aiStatus, setAiStatus] = useState<AIStatus | null>(null);
  const [isLoadingData, setIsLoadingData] = useState(true);

  const [selectedIds, setSelectedIds] = useState<number[]>(() => readSelectedIds());
  const [destinationCity, setDestinationCity] = useState("");
  const [durationDays, setDurationDays] = useState(2);
  const [studentCount, setStudentCount] = useState(40);
  const [budget, setBudget] = useState("");
  const [focusNotes, setFocusNotes] = useState("");

  const [isGenerating, setIsGenerating] = useState(false);
  const [generated, setGenerated] = useState<Itinerary | null>(null);

  useEffect(() => {
    Promise.all([
      phase2Api.listCompanies(),
      phase2Api.getAIStatus().catch(() => null),
    ])
      .then(([compRes, statusRes]) => {
        setCompanies(compRes.data.items);
        if (statusRes) setAiStatus(statusRes.data);

        // Pre-fill city from first selected company or first available city
        const initialIds = readSelectedIds();
        const firstMatch = compRes.data.items.find((c) => initialIds.includes(c.id));
        if (firstMatch) {
          setDestinationCity(firstMatch.city);
        } else if (compRes.data.cities.length > 0) {
          setDestinationCity(compRes.data.cities[0]);
        }
      })
      .catch(() => showToast("Failed to load planner options.", "error"))
      .finally(() => setIsLoadingData(false));
  }, [showToast]);

  const selectedCompanies = useMemo(
    () =>
      selectedIds
        .map((id) => companies.find((c) => c.id === id))
        .filter((c): c is Company => Boolean(c)),
    [selectedIds, companies]
  );

  const cities = useMemo(
    () => Array.from(new Set(companies.map((c) => c.city))).sort(),
    [companies]
  );

  const saveSelection = (next: number[]) => {
    setSelectedIds(next);
    window.sessionStorage.setItem(PLANNER_STORAGE_KEY, JSON.stringify(next));
  };

  const toggleCompany = (company: Company) => {
    if (selectedIds.includes(company.id)) {
      saveSelection(selectedIds.filter((id) => id !== company.id));
    } else if (selectedIds.length >= 6) {
      showToast("You can select up to 6 companies per itinerary.", "error");
    } else {
      saveSelection([...selectedIds, company.id]);
      if (!destinationCity) setDestinationCity(company.city);
    }
  };

  const handleGenerate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (selectedIds.length === 0) {
      showToast("Select at least one company to build your itinerary.", "error");
      return;
    }
    if (!destinationCity.trim()) {
      showToast("Please specify a destination city.", "error");
      return;
    }

    setIsGenerating(true);
    try {
      const response = await phase2Api.generateItinerary({
        company_ids: selectedIds,
        destination_city: destinationCity.trim(),
        duration_days: durationDays,
        student_count: studentCount,
        budget_per_student_inr: budget.trim() ? Number(budget) : null,
        focus_notes: focusNotes.trim(),
      });
      setGenerated(response.data);
      showToast(response.message, "success");
    } catch (error) {
      if (error instanceof ApiError) {
        showToast(error.message, "error");
      } else {
        showToast("Could not generate itinerary. Please try again.", "error");
      }
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <AppShell>
      <div className="space-y-7">
        {/* Header */}
        <section className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-navy sm:text-3xl">
              AI Itinerary Planner
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Select target companies and generate a complete, safe day-by-day IV plan for{" "}
              <strong className="text-navy">{user?.department}</strong>.
            </p>
          </div>
          {aiStatus && (
            <span
              className={[
                "inline-flex items-center gap-1.5 self-start rounded-full px-3 py-1 text-xs font-semibold sm:self-auto",
                aiStatus.ai_enabled
                  ? "bg-brand-teal-soft text-teal-800"
                  : "bg-slate-200/80 text-slate-600",
              ].join(" ")}
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {aiStatus.ai_enabled
                ? `Gemini AI Ready (${aiStatus.model})`
                : "Smart Schedule Engine"}
            </span>
          )}
        </section>

        {isLoadingData ? (
          <div className="flex items-center justify-center py-16 text-brand-blue">
            <Spinner size="lg" />
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Configuration Form */}
            <form
              onSubmit={handleGenerate}
              className="space-y-5 rounded-card border border-slate-200/80 bg-white p-5 shadow-soft sm:p-6 lg:col-span-5"
            >
              {/* Selected Companies Chips */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Selected Companies ({selectedCompanies.length}/6)
                  </label>
                  <Link
                    to="/companies"
                    className="text-xs font-semibold text-brand-blue hover:text-brand-blue-hover"
                  >
                    Browse catalog →
                  </Link>
                </div>

                {selectedCompanies.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {selectedCompanies.map((c) => (
                      <span
                        key={c.id}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-50 px-2.5 py-1 text-xs font-semibold text-brand-blue"
                      >
                        <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                        {c.name}
                        <button
                          type="button"
                          onClick={() => toggleCompany(c)}
                          aria-label={`Remove ${c.name}`}
                          className="rounded hover:bg-blue-100"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="rounded-xl border border-dashed border-slate-200 bg-surface p-3 text-xs text-slate-500">
                    Pick 1–6 companies from the list below or from the Companies page.
                  </p>
                )}

                {/* Quick Picker */}
                <div className="max-h-44 space-y-1.5 overflow-y-auto rounded-xl border border-slate-200/80 bg-slate-50/50 p-2">
                  {companies.map((c) => {
                    const checked = selectedIds.includes(c.id);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => toggleCompany(c)}
                        className={[
                          "flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition-colors",
                          checked
                            ? "bg-blue-50 font-semibold text-brand-blue"
                            : "text-slate-700 hover:bg-white",
                        ].join(" ")}
                      >
                        <span className="truncate">
                          {c.name}{" "}
                          <span className="font-normal text-slate-400">· {c.city}</span>
                        </span>
                        <span className="ml-2 shrink-0 text-[11px] font-bold">
                          {checked ? "✓" : "+"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="planner-city"
                  className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
                >
                  Destination City
                </label>
                <div className="relative">
                  <MapPin
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <select
                    id="planner-city"
                    value={destinationCity}
                    onChange={(e) => setDestinationCity(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pl-10 pr-3.5 text-sm text-navy focus:border-brand-blue focus:bg-white"
                  >
                    {cities.map((city) => (
                      <option key={city} value={city}>
                        {city}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="planner-days"
                    className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
                  >
                    Duration (Days)
                  </label>
                  <select
                    id="planner-days"
                    value={durationDays}
                    onChange={(e) => setDurationDays(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-navy focus:border-brand-blue focus:bg-white"
                  >
                    {[1, 2, 3, 4, 5].map((d) => (
                      <option key={d} value={d}>
                        {d} Day{d > 1 ? "s" : ""}
                      </option>
                    ))}
                  </select>
                </div>

                <InputField
                  id="planner-students"
                  label="Students"
                  type="number"
                  min={5}
                  max={200}
                  value={studentCount}
                  onChange={(e) => setStudentCount(Math.max(5, Math.min(200, Number(e.target.value) || 5)))}
                />
              </div>

              <InputField
                id="planner-budget"
                label="Target Budget / Student (INR, optional)"
                type="number"
                min={0}
                max={100000}
                placeholder="e.g. 2500"
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
              />

              <div className="space-y-1.5">
                <label
                  htmlFor="planner-notes"
                  className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
                >
                  Focus / Notes (Optional)
                </label>
                <textarea
                  id="planner-notes"
                  rows={2}
                  maxLength={400}
                  placeholder="e.g. Prioritize hands-on lab demos, vegetarian meals, return by 6 PM"
                  value={focusNotes}
                  onChange={(e) => setFocusNotes(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-navy placeholder:text-slate-400 focus:border-brand-blue focus:bg-white"
                />
              </div>

              <Button type="submit" isLoading={isGenerating}>
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                <span>
                  {isGenerating ? "Building your itinerary..." : "Generate Itinerary"}
                </span>
              </Button>
            </form>

            {/* Result Area */}
            <div className="lg:col-span-7">
              {isGenerating ? (
                <div className="flex min-h-[420px] flex-col items-center justify-center gap-4 rounded-card border border-slate-200/80 bg-white p-8 text-center shadow-soft">
                  <Spinner size="lg" />
                  <div>
                    <p className="font-display text-base font-bold text-navy">
                      Designing your Industrial Visit schedule...
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Balancing company durations, travel windows, debrief blocks, and safety notes.
                    </p>
                  </div>
                </div>
              ) : generated ? (
                <div className="space-y-4">
                  <div className="flex items-center justify-between rounded-xl border border-teal-200 bg-brand-teal-soft/50 px-4 py-2.5 text-xs font-semibold text-teal-900">
                    <span>Saved to your account automatically.</span>
                    <Link
                      to="/itineraries"
                      className="inline-flex items-center gap-1 text-teal-800 underline hover:text-navy"
                    >
                      <BookmarkCheck className="h-3.5 w-3.5" /> View all saved
                    </Link>
                  </div>
                  <ItineraryView itinerary={generated} onUpdated={setGenerated} />
                </div>
              ) : (
                <div className="flex min-h-[420px] flex-col items-center justify-center rounded-card border border-dashed border-slate-300 bg-white p-10 text-center">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-brand-blue">
                    <Sparkles className="h-7 w-7" aria-hidden="true" />
                  </div>
                  <h2 className="mt-4 font-display text-lg font-bold text-navy">
                    Your itinerary will appear here
                  </h2>
                  <p className="mt-1.5 max-w-sm text-sm text-slate-500">
                    Choose verified host companies on the left, set your trip duration and cohort
                    size, then hit <strong>Generate Itinerary</strong>.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
