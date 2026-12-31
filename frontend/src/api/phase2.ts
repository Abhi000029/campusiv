import { apiRequest } from "./client";
import type {
  AIStatus,
  Company,
  CompanyListResponse,
  GenerateItineraryPayload,
  Itinerary,
  RecommendedCompany,
} from "../types/phase2";

export interface CompanyFilters {
  q?: string;
  city?: string;
  industry?: string;
  department?: string;
  max_fee?: number;
  min_capacity?: number;
}

function buildQuery(params: Record<string, string | number | undefined>) {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== "") {
      qs.set(key, String(value));
    }
  });
  const str = qs.toString();
  return str ? `?${str}` : "";
}

export const phase2Api = {
  listCompanies(filters: CompanyFilters = {}) {
    return apiRequest<CompanyListResponse>(
      `/api/v1/companies${buildQuery({
        q: filters.q,
        city: filters.city,
        industry: filters.industry,
        department: filters.department,
        max_fee: filters.max_fee,
        min_capacity: filters.min_capacity,
      })}`,
      { method: "GET" }
    );
  },

  getCompany(companyId: number) {
    return apiRequest<Company>(`/api/v1/companies/${companyId}`, {
      method: "GET",
    });
  },

  getRecommendations(interests = "", city?: string, topK = 6) {
    return apiRequest<RecommendedCompany[]>(
      `/api/v1/recommendations${buildQuery({
        interests,
        city,
        top_k: topK,
      })}`,
      { method: "GET" }
    );
  },

  getAIStatus() {
    return apiRequest<AIStatus>("/api/v1/ai/status", { method: "GET" });
  },

  generateItinerary(payload: GenerateItineraryPayload) {
    return apiRequest<Itinerary>("/api/v1/itineraries/generate", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  listItineraries() {
    return apiRequest<Itinerary[]>("/api/v1/itineraries", { method: "GET" });
  },

  getItinerary(id: number) {
    return apiRequest<Itinerary>(`/api/v1/itineraries/${id}`, { method: "GET" });
  },

  deleteItinerary(id: number) {
    return apiRequest<null>(`/api/v1/itineraries/${id}`, { method: "DELETE" });
  },
};
