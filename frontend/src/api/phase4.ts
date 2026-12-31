import { apiRequest } from "./client";
import type { User } from "../types/auth";
import type { Company } from "../types/phase2";
import type {
  GlobalSearchResponse,
  Hotel,
  HotelListResponse,
  RegisterCompanyPayload,
  RegisterHotelPayload,
  UpdateProfilePayload,
  VoiceAgentResponse,
  VoiceTurn,
} from "../types/phase4";

export const phase4Api = {
  registerCompany(payload: RegisterCompanyPayload) {
    return apiRequest<Company>("/api/v1/companies/register", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  listHotels(params: { q?: string; city?: string; max_price?: number } = {}) {
    const qs = new URLSearchParams();
    if (params.q) qs.set("q", params.q);
    if (params.city) qs.set("city", params.city);
    if (params.max_price !== undefined) qs.set("max_price", String(params.max_price));
    const qStr = qs.toString() ? `?${qs.toString()}` : "";
    return apiRequest<HotelListResponse>(`/api/v1/hotels${qStr}`, { method: "GET" });
  },

  registerHotel(payload: RegisterHotelPayload) {
    return apiRequest<Hotel>("/api/v1/hotels/register", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  updateProfile(payload: UpdateProfilePayload) {
    return apiRequest<User>("/api/v1/profile", {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },

  globalSearch(query: string) {
    return apiRequest<GlobalSearchResponse>(
      `/api/v1/search?q=${encodeURIComponent(query)}`,
      { method: "GET" }
    );
  },

  chatVoiceAgent(message: string, history: VoiceTurn[], language = "auto") {
    return apiRequest<VoiceAgentResponse>("/api/v1/voice-agent/chat", {
      method: "POST",
      body: JSON.stringify({ message, history, language }),
    });
  },
};
