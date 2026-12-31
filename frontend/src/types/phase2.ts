export interface Company {
  id: number;
  name: string;
  slug: string;
  city: string;
  state: string;
  address?: string;
  location_url?: string;
  latitude?: number | null;
  longitude?: number | null;
  industry: string;
  department_tags: string[];
  description: string;
  visit_duration_hours: number;
  capacity_min: number;
  capacity_max: number;
  fee_per_student_inr: number;
  best_months: string;
  contact_email: string;
  contact_phone?: string;
  website?: string;
  highlights: string[];
  safety_notes: string;
  is_verified: boolean;
  source?: string;
  created_at: string;
}

export interface CompanyListResponse {
  items: Company[];
  total: number;
  cities: string[];
  industries: string[];
}

export interface RecommendedCompany {
  company: Company;
  match_score: number;
  match_percent: number;
  reason: string;
}

export type ActivityType = "travel" | "visit" | "meal" | "debrief" | "activity";

export interface ItineraryActivity {
  time: string;
  title: string;
  location: string;
  type: ActivityType;
  description: string;
}

export interface ItineraryDay {
  day_number: number;
  theme: string;
  activities: ItineraryActivity[];
}

export interface ItineraryCostEstimate {
  company_fees_inr: number;
  local_transport_inr: number;
  meals_misc_inr: number;
  total_per_student_inr: number;
}

export interface ItineraryPlan {
  title: string;
  summary: string;
  days: ItineraryDay[];
  cost_estimate: ItineraryCostEstimate;
  safety_checklist: string[];
  coordinator_tips: string[];
}

export interface Itinerary {
  id: number;
  title: string;
  destination_city: string;
  department: string;
  year: string;
  duration_days: number;
  student_count: number;
  budget_per_student_inr: number | null;
  company_ids: number[];
  company_names: string[];
  plan: ItineraryPlan;
  generation_mode: "ai" | "smart_template";
  model_used: string | null;
  created_at: string;
}

export interface GenerateItineraryPayload {
  company_ids: number[];
  destination_city: string;
  duration_days: number;
  student_count: number;
  budget_per_student_inr?: number | null;
  focus_notes?: string;
}

export interface AIStatus {
  ai_enabled: boolean;
  model: string;
  provider: string;
}
