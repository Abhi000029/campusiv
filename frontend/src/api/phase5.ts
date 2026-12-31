import { apiRequest } from "./client";
import type {
  BookingStatus,
  HotelBookingItem,
  HRDecisionSubmitPayload,
  HRPortalSummary,
  IVDecisionListResponse,
  IVDecisionStatus,
  IVRequestItem,
  MagicLinkData,
} from "../types/phase5";

export const phase5Api = {
  listRequests(statusFilter: "all" | IVDecisionStatus = "all") {
    return apiRequest<IVDecisionListResponse>(
      `/api/v1/requests?status_filter=${statusFilter}`,
      { method: "GET" }
    );
  },

  createRequest(payload: {
    company_id: number;
    proposed_date?: string;
    student_count: number;
    subject?: string;
    message?: string;
    send_email?: boolean;
    channel?: "email" | "whatsapp" | "phone";
  }) {
    return apiRequest<IVRequestItem>("/api/v1/requests", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  updateRequestStatus(
    requestId: number,
    status: IVDecisionStatus,
    companyNote = ""
  ) {
    return apiRequest<IVRequestItem>(`/api/v1/requests/${requestId}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status, company_note: companyNote }),
    });
  },

  deleteRequest(requestId: number) {
    return apiRequest<null>(`/api/v1/requests/${requestId}`, {
      method: "DELETE",
    });
  },

  generateMagicLink(requestId: number) {
    return apiRequest<MagicLinkData>(`/api/v1/requests/${requestId}/magic-link`, {
      method: "POST",
    });
  },

  getHRRequest(token: string) {
    return apiRequest<HRPortalSummary>(
      `/api/v1/hr/respond/${encodeURIComponent(token)}`,
      { method: "GET" }
    );
  },

  submitHRDecision(token: string, payload: HRDecisionSubmitPayload) {
    return apiRequest<HRPortalSummary>(
      `/api/v1/hr/respond/${encodeURIComponent(token)}`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
  },

  listHotelBookings() {
    return apiRequest<HotelBookingItem[]>("/api/v1/bookings/hotels", {
      method: "GET",
    });
  },

  createHotelBooking(payload: {
    hotel_id: number;
    check_in_date?: string;
    check_out_date?: string;
    guest_count: number;
    special_requirements?: string;
    send_email?: boolean;
  }) {
    return apiRequest<HotelBookingItem>("/api/v1/bookings/hotels", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  updateBookingStatus(bookingId: number, status: BookingStatus) {
    return apiRequest<HotelBookingItem>(
      `/api/v1/bookings/hotels/${bookingId}/status`,
      {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }
    );
  },
};
