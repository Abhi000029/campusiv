import { apiRequest } from "./client";
import type { Company, Itinerary } from "../types/phase2";
import type { TripDetail } from "../types/phase3";
import type { Hotel } from "../types/phase4";
import type { IVRequestItem } from "../types/phase5";

export type TripMode = "iv_only" | "iv_plus_trip" | "trip_only";

export interface TouristPlace {
  id: number;
  name: string;
  slug: string;
  city: string;
  state: string;
  category: string;
  description: string;
  best_time: string;
  avg_duration_hours: number;
  entry_fee_inr: number;
  latitude: number;
  longitude: number;
  location_url: string;
}

export interface TouristPlaceListResponse {
  items: TouristPlace[];
  total: number;
  cities: string[];
}

export interface RouteStop {
  order: number;
  kind: "hotel" | "company" | "tourist";
  name: string;
  city: string;
  latitude: number;
  longitude: number;
  distance_from_prev_km: number;
  est_drive_minutes: number;
  note: string;
  location_url: string;
}

export interface RoutePlan {
  stops: RouteStop[];
  total_distance_km: number;
  total_drive_minutes: number;
  google_maps_directions_url: string;
}

export interface HotelSuggestion {
  label: string;
  hotel: Hotel;
  distance_km: number | null;
  rooms_needed: number;
  estimated_total_inr: number;
  per_student_stay_inr: number;
}

export interface NearbyTouristItem {
  place: TouristPlace;
  distance_from_company_km: number;
}

export interface AutoPlanStep {
  step: number;
  title: string;
  detail: string;
  status: "done" | "skipped";
}

export interface AutoPlanSummary {
  trip_mode: TripMode;
  trip_id: number;
  trip_title: string;
  join_code: string;
  itinerary_id: number;
  generation_mode: string;
  model_used: string | null;
  selected_companies: Company[];
  selected_hotel: Hotel | null;
  hotel_suggestions: HotelSuggestion[];
  hotel_distance_km: number | null;
  nearby_tourist_places: NearbyTouristItem[];
  route_plan: RoutePlan;
  agent_steps: AutoPlanStep[];
  booking_id: number | null;
  drafted_request_ids: number[];
  estimated_total_per_student_inr: number;
  start_date: string;
  end_date: string;
  message_note: string;
}

export interface AdminAnalytics {
  total_users: number;
  verified_companies: number;
  pending_companies: number;
  verified_hotels: number;
  pending_hotels: number;
  total_itineraries: number;
  total_trips: number;
  total_hotel_bookings: number;
  requests_pending: number;
  requests_accepted: number;
  requests_rejected: number;
}

export interface PendingQueue {
  companies: Company[];
  hotels: Hotel[];
}

export interface AdminUserItem {
  id: number;
  full_name: string;
  email: string;
  phone: string;
  college: string;
  department: string;
  year: string;
  role: string;
  is_verified: boolean;
  is_admin: boolean;
  created_at: string;
  last_login: string | null;
}

export interface AdminTripItem {
  id: number;
  title: string;
  destination_city: string;
  start_date: string;
  end_date: string;
  status: string;
  join_code: string;
  member_count: number;
  max_students: number;
  creator_name: string;
  college: string;
}

export interface AdminRequestAuditItem {
  id: number;
  company_name: string;
  company_city: string;
  college: string;
  coordinator_name: string;
  department: string;
  student_count: number;
  proposed_date: string;
  proposed_alternate_date: string;
  status: string;
  hr_responder_name: string;
  hr_responder_email: string;
  hr_responded_at: string | null;
  company_note: string;
}

export interface TripExpense {
  id: number;
  trip_id: number;
  title: string;
  category: string;
  amount_inr: number;
  paid_by: string;
  note: string;
  created_at: string;
}

export interface TripBudgetSummary {
  total_inr: number;
  per_student_split_inr: number;
  member_count: number;
  paid_members: number;
  expenses: TripExpense[];
}

export const phase6Api = {
  autoPlan(payload: {
    prompt: string;
    trip_mode: TripMode;
    destination_city: string;
    duration_days: number;
    student_count: number;
    budget_per_student_inr: number;
    start_date?: string;
    dietary_preference?: string;
    use_prompt_override?: boolean;
  }) {
    return apiRequest<AutoPlanSummary>("/api/v1/auto-plan", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  listTouristPlaces(city = "") {
    const qs = city.trim() ? `?city=${encodeURIComponent(city.trim())}` : "";
    return apiRequest<TouristPlaceListResponse>(`/api/v1/tourist-places${qs}`, {
      method: "GET",
    });
  },

  parseCompanyReply(requestId: number, replyEmailText: string) {
    return apiRequest<IVRequestItem>(`/api/v1/requests/${requestId}/parse-reply`, {
      method: "POST",
      body: JSON.stringify({ reply_email_text: replyEmailText }),
    });
  },

  replanItinerary(itineraryId: number, instruction: string) {
    return apiRequest<Itinerary>(`/api/v1/itineraries/${itineraryId}/replan`, {
      method: "POST",
      body: JSON.stringify({ instruction }),
    });
  },

  listExpenses(tripId: number) {
    return apiRequest<TripBudgetSummary>(`/api/v1/trips/${tripId}/expenses`, {
      method: "GET",
    });
  },

  addExpense(
    tripId: number,
    payload: {
      title: string;
      category: "transport" | "hotel" | "meals" | "tickets" | "misc";
      amount_inr: number;
      paid_by?: string;
      note?: string;
    }
  ) {
    return apiRequest<TripExpense>(`/api/v1/trips/${tripId}/expenses`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  deleteExpense(tripId: number, expenseId: number) {
    return apiRequest<null>(`/api/v1/trips/${tripId}/expenses/${expenseId}`, {
      method: "DELETE",
    });
  },

  updateMemberPayment(
    tripId: number,
    memberId: number,
    paymentStatus: "pending" | "paid" | "refunded"
  ) {
    return apiRequest<TripDetail>(
      `/api/v1/trips/${tripId}/members/${memberId}/payment`,
      {
        method: "PATCH",
        body: JSON.stringify({ payment_status: paymentStatus }),
      }
    );
  },

  adminAnalytics() {
    return apiRequest<AdminAnalytics>("/api/v1/admin/analytics", { method: "GET" });
  },

  adminPending() {
    return apiRequest<PendingQueue>("/api/v1/admin/pending", { method: "GET" });
  },

  verifyCompany(id: number) {
    return apiRequest<Company>(`/api/v1/admin/companies/${id}/verify`, { method: "POST" });
  },

  rejectCompany(id: number) {
    return apiRequest<null>(`/api/v1/admin/companies/${id}`, { method: "DELETE" });
  },

  verifyHotel(id: number) {
    return apiRequest<Hotel>(`/api/v1/admin/hotels/${id}/verify`, { method: "POST" });
  },

  rejectHotel(id: number) {
    return apiRequest<null>(`/api/v1/admin/hotels/${id}`, { method: "DELETE" });
  },

  adminCatalog() {
    return apiRequest<PendingQueue>("/api/v1/admin/catalog", { method: "GET" });
  },

  adminUsers(query = "") {
    const qs = query.trim() ? `?q=${encodeURIComponent(query.trim())}` : "";
    return apiRequest<AdminUserItem[]>(`/api/v1/admin/users${qs}`, { method: "GET" });
  },

  adminToggleUserAdmin(userId: number, isAdmin: boolean) {
    return apiRequest<AdminUserItem>(`/api/v1/admin/users/${userId}/admin`, {
      method: "PATCH",
      body: JSON.stringify({ is_admin: isAdmin }),
    });
  },

  adminTrips() {
    return apiRequest<AdminTripItem[]>("/api/v1/admin/trips", { method: "GET" });
  },

  adminRequestAudit() {
    return apiRequest<AdminRequestAuditItem[]>("/api/v1/admin/requests", { method: "GET" });
  },
};
