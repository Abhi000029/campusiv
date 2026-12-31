import { apiRequest } from "./client";

export interface CitationLink {
  title: string;
  url: string;
}

export interface GeminiStatus {
  ai_enabled: boolean;
  primary_model: string;
  fallback_models: string[];
  features: string[];
}

export interface GeminiChatResult {
  reply: string;
  interaction_id: string | null;
  model_used: string | null;
  generation_mode: string;
  grounded: boolean;
  grounding_note: string;
  citations: CitationLink[];
  search_queries: string[];
}

export interface CompanyBriefResult {
  company_name: string;
  city: string;
  overview: string;
  recent_focus_areas: string[];
  tour_expectations: string[];
  smart_questions_to_ask: string[];
  career_paths: string[];
  dress_and_entry_tips: string[];
  model_used: string | null;
  generation_mode: string;
  grounded: boolean;
  citations: CitationLink[];
}

export interface PrepChecklistResult {
  destination_city: string;
  duration_days: number;
  travel_month: string;
  weather_and_season_note: string;
  packing_list: string[];
  documents_required: string[];
  safety_reminders: string[];
  questions_for_engineers: string[];
  local_tips: string[];
  model_used: string | null;
  generation_mode: string;
}

export interface BudgetBreakdownItem {
  category: string;
  per_student_inr: number;
  note: string;
}

export interface BudgetAdvisorResult {
  destination_city: string;
  student_count: number;
  duration_days: number;
  target_budget_inr: number;
  estimated_per_student_inr: number;
  estimated_cohort_total_inr: number;
  verdict: string;
  breakdown: BudgetBreakdownItem[];
  saving_tips: string[];
  recommended_stay: string;
  model_used: string | null;
  generation_mode: string;
}

export const geminiApi = {
  getStatus() {
    return apiRequest<GeminiStatus>("/api/v1/gemini/status", { method: "GET" });
  },

  chat(payload: {
    message: string;
    previous_interaction_id?: string | null;
    use_web_search?: boolean;
  }) {
    return apiRequest<GeminiChatResult>("/api/v1/gemini/chat", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  companyBrief(payload: { company_id: number; use_web_search?: boolean }) {
    return apiRequest<CompanyBriefResult>("/api/v1/gemini/company-brief", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  prepChecklist(payload: {
    destination_city: string;
    duration_days: number;
    travel_month: string;
    focus_notes?: string;
  }) {
    return apiRequest<PrepChecklistResult>("/api/v1/gemini/prep-checklist", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  budgetAdvisor(payload: {
    destination_city: string;
    duration_days: number;
    student_count: number;
    budget_per_student_inr: number;
  }) {
    return apiRequest<BudgetAdvisorResult>("/api/v1/gemini/budget-advisor", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
};
