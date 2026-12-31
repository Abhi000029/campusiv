import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  Briefcase,
  Building2,
  CheckCircle2,
  CheckSquare,
  ExternalLink,
  Globe,
  IndianRupee,
  ListChecks,
  MessageSquareText,
  Printer,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
} from "lucide-react";
import { ApiError } from "../api/client";
import {
  geminiApi,
  type BudgetAdvisorResult,
  type CitationLink,
  type CompanyBriefResult,
  type GeminiStatus,
  type PrepChecklistResult,
} from "../api/gemini";
import { phase2Api } from "../api/phase2";
import { AppShell } from "../components/AppShell";
import { Button } from "../components/Button";
import { InputField } from "../components/InputField";
import { Spinner } from "../components/Spinner";
import { useAuth } from "../hooks/useAuth";
import { useToast } from "../hooks/useToast";
import type { Company } from "../types/phase2";

type StudioTab = "chat" | "brief" | "checklist" | "budget";

interface ChatBubble {
  id: string;
  role: "user" | "assistant";
  text: string;
  model?: string | null;
  grounded?: boolean;
  groundingNote?: string;
  citations?: CitationLink[];
}

const STARTER_PROMPTS = [
  "Best 2-day Bengaluru IV itinerary for 40 AIML students under ₹3,000?",
  "What official documents do Indian companies require before an IV visit?",
  "Compare Pune vs Chennai for a Mechanical Engineering Industrial Visit.",
  "Give me 5 ice-breaker questions to ask software engineers during an IV.",
];

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export function GeminiStudioPage() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [tab, setTab] = useState<StudioTab>("chat");
  const [status, setStatus] = useState<GeminiStatus | null>(null);
  const [companies, setCompanies] = useState<Company[]>([]);

  // --- Chat state (stateful multi-turn via previous_interaction_id) ---
  const [bubbles, setBubbles] = useState<ChatBubble[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [interactionId, setInteractionId] = useState<string | null>(null);
  const [useWebSearch, setUseWebSearch] = useState(false);
  const [chatLoading, setChatLoading] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // --- Company Brief state ---
  const [briefCompanyId, setBriefCompanyId] = useState("");
  const [briefWebSearch, setBriefWebSearch] = useState(false);
  const [briefLoading, setBriefLoading] = useState(false);
  const [briefResult, setBriefResult] = useState<CompanyBriefResult | null>(null);

  // --- Prep Checklist state ---
  const [checkCity, setCheckCity] = useState(user?.preferred_city || "Bengaluru");
  const [checkDays, setCheckDays] = useState(2);
  const [checkMonth, setCheckMonth] = useState("February");
  const [checkNotes, setCheckNotes] = useState("");
  const [checkLoading, setCheckLoading] = useState(false);
  const [checkResult, setCheckResult] = useState<PrepChecklistResult | null>(null);
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({});

  // --- Budget Advisor state ---
  const [budCity, setBudCity] = useState(user?.preferred_city || "Bengaluru");
  const [budDays, setBudDays] = useState(2);
  const [budStudents, setBudStudents] = useState(40);
  const [budTarget, setBudTarget] = useState(3000);
  const [budLoading, setBudLoading] = useState(false);
  const [budResult, setBudResult] = useState<BudgetAdvisorResult | null>(null);

  useEffect(() => {
    void geminiApi.getStatus().then((r) => setStatus(r.data)).catch(() => {});
    void phase2Api
      .listCompanies()
      .then((r) => {
        setCompanies(r.data.items);
        if (r.data.items.length > 0) setBriefCompanyId(String(r.data.items[0].id));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [bubbles, chatLoading]);

  const cities = useMemo(
    () => Array.from(new Set(companies.map((c) => c.city))).sort(),
    [companies]
  );

  const sendChat = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (trimmed.length < 2 || chatLoading) return;
    setChatInput("");
    setBubbles((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: "user", text: trimmed },
    ]);
    setChatLoading(true);
    try {
      const res = await geminiApi.chat({
        message: trimmed,
        previous_interaction_id: interactionId,
        use_web_search: useWebSearch,
      });
      if (res.data.interaction_id) setInteractionId(res.data.interaction_id);
      setBubbles((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          text: res.data.reply,
          model: res.data.model_used,
          grounded: res.data.grounded,
          groundingNote: res.data.grounding_note,
          citations: res.data.citations,
        },
      ]);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Gemini request failed.", "error");
    } finally {
      setChatLoading(false);
    }
  };

  const handleChatSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void sendChat(chatInput);
  };

  const handleResetChat = () => {
    setBubbles([]);
    setInteractionId(null);
    showToast("Started a fresh Gemini conversation.", "info");
  };

  const handleGenerateBrief = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!briefCompanyId) return;
    setBriefLoading(true);
    try {
      const res = await geminiApi.companyBrief({
        company_id: Number(briefCompanyId),
        use_web_search: briefWebSearch,
      });
      setBriefResult(res.data);
      showToast(res.message, "success");
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Could not generate brief.", "error");
    } finally {
      setBriefLoading(false);
    }
  };

  const handleGenerateChecklist = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setCheckLoading(true);
    setCheckedItems({});
    try {
      const res = await geminiApi.prepChecklist({
        destination_city: checkCity,
        duration_days: checkDays,
        travel_month: checkMonth,
        focus_notes: checkNotes,
      });
      setCheckResult(res.data);
      showToast(res.message, "success");
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Could not build checklist.", "error");
    } finally {
      setCheckLoading(false);
    }
  };

  const handleGenerateBudget = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBudLoading(true);
    try {
      const res = await geminiApi.budgetAdvisor({
        destination_city: budCity,
        duration_days: budDays,
        student_count: budStudents,
        budget_per_student_inr: budTarget,
      });
      setBudResult(res.data);
      showToast(res.message, "success");
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Could not analyze budget.", "error");
    } finally {
      setBudLoading(false);
    }
  };

  const totalCheckable = checkResult
    ? checkResult.packing_list.length +
      checkResult.documents_required.length +
      checkResult.safety_reminders.length
    : 0;
  const doneCheckable = Object.values(checkedItems).filter(Boolean).length;

  const toggleCheck = (key: string) =>
    setCheckedItems((prev) => ({ ...prev, [key]: !prev[key] }));

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Hero Header */}
        <section className="relative overflow-hidden rounded-card bg-navy p-6 text-white shadow-card sm:p-8 print:hidden">
          <div className="pointer-events-none absolute -right-12 -top-12 h-56 w-56 rounded-full bg-brand-blue/35 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-16 left-1/3 h-48 w-48 rounded-full bg-brand-teal/25 blur-3xl" />
          <div className="relative z-10 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-semibold text-teal-200">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Powered by Gemini Interactions API
                {status?.primary_model ? ` · ${status.primary_model}` : ""}
              </span>
              <h1 className="mt-2.5 font-display text-2xl font-bold tracking-tight sm:text-3xl">
                Gemini AI Studio
              </h1>
              <p className="mt-1 max-w-2xl text-sm text-slate-300">
                Multi-turn Trip Advisor, Company Pre-Visit Briefings, Smart Packing &amp; Document
                Checklists, and Real-Catalog Budget Optimization — tailored to{" "}
                <strong className="text-white">{user?.department}</strong>.
              </p>
            </div>
            {status && (
              <span
                className={`w-fit rounded-full px-3 py-1 text-xs font-semibold ${
                  status.ai_enabled
                    ? "bg-brand-teal/25 text-teal-200"
                    : "bg-amber-400/20 text-amber-200"
                }`}
              >
                {status.ai_enabled ? "Live Gemini Connected" : "Smart Fallback Mode"}
              </span>
            )}
          </div>
        </section>

        {/* Studio Tabs */}
        <div className="flex flex-wrap gap-2 print:hidden">
          {(
            [
              { id: "chat", label: "Ask Gemini", icon: MessageSquareText },
              { id: "brief", label: "Company Brief", icon: Building2 },
              { id: "checklist", label: "Prep Checklist", icon: ListChecks },
              { id: "budget", label: "Budget Advisor", icon: IndianRupee },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-colors sm:text-sm ${
                tab === id
                  ? "bg-navy text-white shadow-soft"
                  : "border border-slate-200 bg-white text-slate-600 hover:border-brand-blue/40 hover:text-navy"
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Tab 1: Stateful Multi-Turn Gemini Trip Advisor */}
        {tab === "chat" && (
          <section className="rounded-card border border-slate-200/80 bg-white shadow-soft">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-navy">
                <Sparkles className="h-4 w-4 text-brand-blue" />
                <span>Multi-turn Trip Advisor</span>
                {interactionId && (
                  <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-brand-blue">
                    Context Active
                  </span>
                )}
              </div>
              <div className="flex items-center gap-3">
                <label className="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-600">
                  <input
                    type="checkbox"
                    checked={useWebSearch}
                    onChange={(e) => setUseWebSearch(e.target.checked)}
                    className="rounded border-slate-300 text-brand-blue"
                  />
                  <Globe className="h-3.5 w-3.5 text-brand-teal" />
                  <span>Google Search grounding</span>
                </label>
                {bubbles.length > 0 && (
                  <button
                    type="button"
                    onClick={handleResetChat}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> New Chat
                  </button>
                )}
              </div>
            </div>

            <div className="max-h-[460px] min-h-[300px] space-y-4 overflow-y-auto p-5">
              {bubbles.length === 0 ? (
                <div className="space-y-4 py-6 text-center">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-brand-blue">
                    <Sparkles className="h-6 w-6" />
                  </div>
                  <div>
                    <h2 className="font-display text-base font-bold text-navy">
                      Ask Gemini anything about your Industrial Visit
                    </h2>
                    <p className="mt-1 text-xs text-slate-500">
                      Gemini remembers your follow-up questions in this thread and knows your college
                      profile and verified catalog.
                    </p>
                  </div>
                  <div className="mx-auto grid max-w-2xl grid-cols-1 gap-2 sm:grid-cols-2">
                    {STARTER_PROMPTS.map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => void sendChat(p)}
                        className="rounded-xl border border-slate-200 bg-surface px-3.5 py-2.5 text-left text-xs font-medium text-navy transition-colors hover:border-brand-blue/40 hover:bg-blue-50/50"
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                bubbles.map((b) => (
                  <div
                    key={b.id}
                    className={`flex ${b.role === "user" ? "justify-end" : "justify-start"}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                        b.role === "user"
                          ? "bg-navy text-white"
                          : "border border-slate-200/80 bg-surface text-navy"
                      }`}
                    >
                      <p className="whitespace-pre-line">{b.text}</p>
                      {b.role === "assistant" && (
                        <div className="mt-2.5 space-y-2 border-t border-slate-200/70 pt-2">
                          <div className="flex flex-wrap items-center gap-2 text-[10px] font-semibold text-slate-500">
                            <span>{b.model || "Smart fallback"}</span>
                            {b.grounded && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-brand-teal-soft px-2 py-0.5 text-teal-800">
                                <Globe className="h-3 w-3" /> Grounded with Google Search
                              </span>
                            )}
                          </div>
                          {b.groundingNote && (
                            <p className="text-[11px] text-amber-700">{b.groundingNote}</p>
                          )}
                          {b.citations && b.citations.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {b.citations.map((c) => (
                                <a
                                  key={c.url}
                                  href={c.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-brand-blue hover:bg-blue-50"
                                >
                                  <ExternalLink className="h-3 w-3" />
                                  {c.title}
                                </a>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                ))
              )}

              {chatLoading && (
                <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
                  <Spinner size="sm" />
                  <span>Gemini is thinking...</span>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            <form
              onSubmit={handleChatSubmit}
              className="flex gap-2 border-t border-slate-100 p-4"
            >
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Ask a follow-up question about routes, companies, budgets, safety..."
                className="flex-1 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-2.5 text-sm text-navy focus:border-brand-blue focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-blue/20"
              />
              <Button type="submit" fullWidth={false} isLoading={chatLoading}>
                <Send className="h-4 w-4" />
                <span>Send</span>
              </Button>
            </form>
          </section>
        )}

        {/* Tab 2: Company Pre-Visit Briefing */}
        {tab === "brief" && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <form
              onSubmit={handleGenerateBrief}
              className="space-y-4 rounded-card border border-slate-200/80 bg-white p-5 shadow-soft lg:col-span-4 print:hidden"
            >
              <h2 className="font-display text-base font-bold text-navy">
                Pre-Visit Company Dossier
              </h2>
              <p className="text-xs text-slate-500">
                Get smart questions, tour expectations, career paths &amp; entry rules tailored to{" "}
                {user?.department}.
              </p>
              <div className="space-y-1.5">
                <label
                  htmlFor="brief-comp"
                  className="block text-xs font-semibold uppercase text-slate-600"
                >
                  Select Verified Company
                </label>
                <select
                  id="brief-comp"
                  value={briefCompanyId}
                  onChange={(e) => setBriefCompanyId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-navy"
                >
                  {companies.map((c) => (
                    <option key={c.id} value={String(c.id)}>
                      {c.name} ({c.city})
                    </option>
                  ))}
                </select>
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600">
                <input
                  type="checkbox"
                  checked={briefWebSearch}
                  onChange={(e) => setBriefWebSearch(e.target.checked)}
                  className="rounded border-slate-300 text-brand-blue"
                />
                Include live Google Search grounding (if quota available)
              </label>
              <Button type="submit" isLoading={briefLoading}>
                <Sparkles className="h-4 w-4" /> Generate Briefing
              </Button>
            </form>

            <div className="lg:col-span-8">
              {briefLoading ? (
                <div className="flex min-h-[280px] items-center justify-center rounded-card border border-slate-200 bg-white text-brand-blue">
                  <Spinner size="lg" />
                </div>
              ) : !briefResult ? (
                <div className="flex min-h-[280px] flex-col items-center justify-center rounded-card border border-dashed border-slate-300 bg-white p-8 text-center">
                  <Building2 className="h-10 w-10 text-slate-300" />
                  <p className="mt-3 text-sm font-semibold text-navy">
                    Pick a company to generate a Gemini pre-visit brief
                  </p>
                </div>
              ) : (
                <article className="space-y-4 rounded-card border border-slate-200/80 bg-white p-6 shadow-soft">
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-4">
                    <div>
                      <span className="rounded-full bg-brand-teal-soft px-2.5 py-0.5 text-[11px] font-bold text-teal-800">
                        {briefResult.model_used || "Smart Brief"}
                      </span>
                      <h2 className="mt-2 font-display text-xl font-bold text-navy">
                        {briefResult.company_name}
                      </h2>
                      <p className="text-xs text-slate-500">{briefResult.city}</p>
                    </div>
                    <Button
                      variant="secondary"
                      fullWidth={false}
                      onClick={() => window.print()}
                      className="!px-3 !py-1.5 !text-xs print:hidden"
                    >
                      <Printer className="h-3.5 w-3.5" /> Print Brief
                    </Button>
                  </div>

                  <p className="text-sm leading-relaxed text-slate-700">{briefResult.overview}</p>

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div className="rounded-xl bg-surface p-4">
                      <h3 className="text-xs font-bold uppercase tracking-wide text-brand-blue">
                        Recent Focus Areas
                      </h3>
                      <ul className="mt-2 space-y-1.5 text-xs text-slate-700">
                        {briefResult.recent_focus_areas.map((x) => (
                          <li key={x} className="flex gap-2">
                            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-teal" />
                            <span>{x}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="rounded-xl bg-surface p-4">
                      <h3 className="text-xs font-bold uppercase tracking-wide text-brand-blue">
                        What to Expect on Tour
                      </h3>
                      <ul className="mt-2 space-y-1.5 text-xs text-slate-700">
                        {briefResult.tour_expectations.map((x) => (
                          <li key={x} className="flex gap-2">
                            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-blue" />
                            <span>{x}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="rounded-xl border border-blue-100 bg-blue-50/50 p-4">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-navy">
                      Smart Questions to Ask Engineers
                    </h3>
                    <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-xs leading-relaxed text-slate-700">
                      {briefResult.smart_questions_to_ask.map((q) => (
                        <li key={q}>{q}</li>
                      ))}
                    </ol>
                  </div>

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div className="rounded-xl bg-surface p-4">
                      <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-navy">
                        <Briefcase className="h-3.5 w-3.5 text-brand-blue" /> Career Paths
                      </h3>
                      <ul className="mt-2 space-y-1 text-xs text-slate-700">
                        {briefResult.career_paths.map((x) => (
                          <li key={x}>• {x}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="rounded-xl bg-surface p-4">
                      <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-navy">
                        <ShieldCheck className="h-3.5 w-3.5 text-brand-teal" /> Dress &amp; Entry Tips
                      </h3>
                      <ul className="mt-2 space-y-1 text-xs text-slate-700">
                        {briefResult.dress_and_entry_tips.map((x) => (
                          <li key={x}>• {x}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {briefResult.citations.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-2">
                      {briefResult.citations.map((c) => (
                        <a
                          key={c.url}
                          href={c.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-full border border-blue-200 px-2.5 py-0.5 text-[11px] font-medium text-brand-blue hover:bg-blue-50"
                        >
                          <ExternalLink className="h-3 w-3" />
                          {c.title}
                        </a>
                      ))}
                    </div>
                  )}
                </article>
              )}
            </div>
          </div>
        )}

        {/* Tab 3: Smart Packing, Documents & Prep Checklist */}
        {tab === "checklist" && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <form
              onSubmit={handleGenerateChecklist}
              className="space-y-4 rounded-card border border-slate-200/80 bg-white p-5 shadow-soft lg:col-span-4"
            >
              <h2 className="font-display text-base font-bold text-navy">
                Trip Prep Checklist
              </h2>
              <div className="space-y-1.5">
                <label htmlFor="chk-city" className="block text-xs font-semibold uppercase text-slate-600">
                  Destination City
                </label>
                <select
                  id="chk-city"
                  value={checkCity}
                  onChange={(e) => setCheckCity(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-navy"
                >
                  {(cities.length ? cities : ["Bengaluru", "Pune", "Chennai", "Hyderabad", "Mumbai"]).map(
                    (c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    )
                  )}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <InputField
                  id="chk-days"
                  label="Days"
                  type="number"
                  min={1}
                  max={10}
                  value={checkDays}
                  onChange={(e) => setCheckDays(Number(e.target.value) || 2)}
                />
                <div className="space-y-1.5">
                  <label htmlFor="chk-month" className="block text-xs font-semibold uppercase text-slate-600">
                    Month
                  </label>
                  <select
                    id="chk-month"
                    value={checkMonth}
                    onChange={(e) => setCheckMonth(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5 text-sm text-navy"
                  >
                    {MONTHS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <InputField
                id="chk-notes"
                label="Extra Notes (Optional)"
                placeholder="e.g. Overnight bus, factory tour, lab visit"
                value={checkNotes}
                onChange={(e) => setCheckNotes(e.target.value)}
              />
              <Button type="submit" isLoading={checkLoading}>
                <Sparkles className="h-4 w-4" /> Build Checklist
              </Button>
            </form>

            <div className="lg:col-span-8">
              {checkLoading ? (
                <div className="flex min-h-[280px] items-center justify-center rounded-card border border-slate-200 bg-white text-brand-blue">
                  <Spinner size="lg" />
                </div>
              ) : !checkResult ? (
                <div className="flex min-h-[280px] flex-col items-center justify-center rounded-card border border-dashed border-slate-300 bg-white p-8 text-center">
                  <ListChecks className="h-10 w-10 text-slate-300" />
                  <p className="mt-3 text-sm font-semibold text-navy">
                    Generate an interactive packing &amp; document checklist
                  </p>
                </div>
              ) : (
                <div className="space-y-4 rounded-card border border-slate-200/80 bg-white p-6 shadow-soft">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-lg font-bold text-navy">
                        {checkResult.destination_city} · {checkResult.duration_days}-Day Prep (
                        {checkResult.travel_month})
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {checkResult.weather_and_season_note}
                      </p>
                    </div>
                    <span className="rounded-full bg-brand-teal-soft px-3 py-1 text-xs font-bold text-teal-900">
                      {doneCheckable} / {totalCheckable} Ready
                    </span>
                  </div>

                  <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full bg-brand-teal transition-all"
                      style={{
                        width: totalCheckable
                          ? `${Math.round((doneCheckable / totalCheckable) * 100)}%`
                          : "0%",
                      }}
                    />
                  </div>

                  {(
                    [
                      { title: "Packing List", key: "pack", items: checkResult.packing_list },
                      { title: "Documents Required", key: "doc", items: checkResult.documents_required },
                      { title: "Safety Reminders", key: "safe", items: checkResult.safety_reminders },
                    ] as const
                  ).map((section) => (
                    <div key={section.key} className="space-y-2">
                      <h3 className="text-xs font-bold uppercase tracking-wide text-brand-blue">
                        {section.title}
                      </h3>
                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        {section.items.map((item, idx) => {
                          const k = `${section.key}-${idx}`;
                          const done = Boolean(checkedItems[k]);
                          return (
                            <button
                              key={k}
                              type="button"
                              onClick={() => toggleCheck(k)}
                              className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-left text-xs transition-colors ${
                                done
                                  ? "border-teal-200 bg-brand-teal-soft/50 text-teal-900 line-through"
                                  : "border-slate-200 bg-surface text-navy hover:border-brand-blue/30"
                              }`}
                            >
                              {done ? (
                                <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
                              ) : (
                                <Square className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                              )}
                              <span>{item}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}

                  <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 md:grid-cols-2">
                    <div className="rounded-xl bg-blue-50/50 p-4">
                      <h3 className="text-xs font-bold uppercase text-navy">
                        Questions for Engineers
                      </h3>
                      <ul className="mt-2 space-y-1 text-xs text-slate-700">
                        {checkResult.questions_for_engineers.map((q) => (
                          <li key={q}>• {q}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="rounded-xl bg-surface p-4">
                      <h3 className="text-xs font-bold uppercase text-navy">Local Tips</h3>
                      <ul className="mt-2 space-y-1 text-xs text-slate-700">
                        {checkResult.local_tips.map((t) => (
                          <li key={t}>• {t}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab 4: Real-Catalog Budget Advisor */}
        {tab === "budget" && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <form
              onSubmit={handleGenerateBudget}
              className="space-y-4 rounded-card border border-slate-200/80 bg-white p-5 shadow-soft lg:col-span-4"
            >
              <h2 className="font-display text-base font-bold text-navy">
                AI Budget Optimizer
              </h2>
              <p className="text-xs text-slate-500">
                Analyzes real hotel room rates and company entry fees from your Supabase catalog.
              </p>
              <div className="space-y-1.5">
                <label htmlFor="bud-city" className="block text-xs font-semibold uppercase text-slate-600">
                  City
                </label>
                <select
                  id="bud-city"
                  value={budCity}
                  onChange={(e) => setBudCity(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-navy"
                >
                  {(cities.length ? cities : ["Bengaluru", "Pune", "Chennai", "Hyderabad", "Mumbai"]).map(
                    (c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    )
                  )}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <InputField
                  id="bud-days"
                  label="Days"
                  type="number"
                  min={1}
                  max={10}
                  value={budDays}
                  onChange={(e) => setBudDays(Number(e.target.value) || 2)}
                />
                <InputField
                  id="bud-stu"
                  label="Students"
                  type="number"
                  min={5}
                  max={250}
                  value={budStudents}
                  onChange={(e) => setBudStudents(Number(e.target.value) || 40)}
                />
              </div>
              <InputField
                id="bud-target"
                label="Target Budget / Student (₹)"
                type="number"
                min={300}
                max={100000}
                value={budTarget}
                onChange={(e) => setBudTarget(Number(e.target.value) || 3000)}
              />
              <Button type="submit" isLoading={budLoading}>
                <Sparkles className="h-4 w-4" /> Analyze Budget
              </Button>
            </form>

            <div className="lg:col-span-8">
              {budLoading ? (
                <div className="flex min-h-[280px] items-center justify-center rounded-card border border-slate-200 bg-white text-brand-blue">
                  <Spinner size="lg" />
                </div>
              ) : !budResult ? (
                <div className="flex min-h-[280px] flex-col items-center justify-center rounded-card border border-dashed border-slate-300 bg-white p-8 text-center">
                  <IndianRupee className="h-10 w-10 text-slate-300" />
                  <p className="mt-3 text-sm font-semibold text-navy">
                    Run Gemini Budget Advisor to check if your target fits real prices
                  </p>
                </div>
              ) : (
                <div className="space-y-5 rounded-card border border-slate-200/80 bg-white p-6 shadow-soft">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="rounded-xl bg-surface p-3.5">
                      <p className="text-[11px] font-semibold uppercase text-slate-400">
                        Target / Student
                      </p>
                      <p className="mt-1 font-display text-xl font-bold text-navy">
                        ₹{budResult.target_budget_inr.toLocaleString("en-IN")}
                      </p>
                    </div>
                    <div className="rounded-xl bg-blue-50/70 p-3.5">
                      <p className="text-[11px] font-semibold uppercase text-brand-blue">
                        Est. / Student
                      </p>
                      <p className="mt-1 font-display text-xl font-bold text-brand-blue">
                        ₹{budResult.estimated_per_student_inr.toLocaleString("en-IN")}
                      </p>
                    </div>
                    <div className="rounded-xl bg-brand-teal-soft/60 p-3.5">
                      <p className="text-[11px] font-semibold uppercase text-teal-800">
                        Cohort Total ({budResult.student_count})
                      </p>
                      <p className="mt-1 font-display text-xl font-bold text-teal-900">
                        ₹{budResult.estimated_cohort_total_inr.toLocaleString("en-IN")}
                      </p>
                    </div>
                  </div>

                  <p className="rounded-xl bg-surface p-3.5 text-sm font-medium text-navy">
                    {budResult.verdict}
                  </p>

                  {budResult.recommended_stay && (
                    <p className="text-xs text-slate-600">
                      Recommended stay: <strong className="text-navy">{budResult.recommended_stay}</strong>
                    </p>
                  )}

                  <div className="space-y-2">
                    {budResult.breakdown.map((row) => (
                      <div
                        key={row.category}
                        className="flex items-center justify-between rounded-xl border border-slate-100 bg-surface/60 px-4 py-2.5 text-sm"
                      >
                        <div>
                          <p className="font-semibold text-navy">{row.category}</p>
                          <p className="text-xs text-slate-500">{row.note}</p>
                        </div>
                        <span className="font-display font-bold text-brand-blue">
                          ₹{row.per_student_inr.toLocaleString("en-IN")}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="rounded-xl border border-teal-200 bg-brand-teal-soft/40 p-4">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-teal-900">
                      Cost-Saving Tips
                    </h3>
                    <ul className="mt-2 space-y-1.5 text-xs text-teal-900">
                      {budResult.saving_tips.map((t) => (
                        <li key={t} className="flex gap-2">
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-700" />
                          <span>{t}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
