import { apiRequest } from "./client";
import type { CreateTripPayload, TripDetail, TripSummary } from "../types/phase3";

export const phase3Api = {
  listTrips(scope: "mine" | "approvals" | "all" = "mine") {
    return apiRequest<TripSummary[]>(`/api/v1/trips?scope=${scope}`, {
      method: "GET",
    });
  },

  createTrip(payload: CreateTripPayload) {
    return apiRequest<TripDetail>("/api/v1/trips", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  joinTrip(joinCode: string) {
    return apiRequest<TripDetail>("/api/v1/trips/join", {
      method: "POST",
      body: JSON.stringify({ join_code: joinCode }),
    });
  },

  getTrip(tripId: number) {
    return apiRequest<TripDetail>(`/api/v1/trips/${tripId}`, {
      method: "GET",
    });
  },

  updateConsent(tripId: number, emergencyContact: string, consentNote: string) {
    return apiRequest<TripDetail>(`/api/v1/trips/${tripId}/consent`, {
      method: "PATCH",
      body: JSON.stringify({
        emergency_contact: emergencyContact,
        consent_note: consentNote,
      }),
    });
  },

  verifyMemberConsent(
    tripId: number,
    memberId: number,
    consentStatus: "pending" | "verified"
  ) {
    return apiRequest<TripDetail>(
      `/api/v1/trips/${tripId}/members/${memberId}/verify`,
      {
        method: "PATCH",
        body: JSON.stringify({ consent_status: consentStatus }),
      }
    );
  },

  removeMember(tripId: number, memberId: number) {
    return apiRequest<TripDetail>(
      `/api/v1/trips/${tripId}/members/${memberId}`,
      { method: "DELETE" }
    );
  },

  submitForApproval(tripId: number) {
    return apiRequest<TripDetail>(`/api/v1/trips/${tripId}/submit-approval`, {
      method: "POST",
    });
  },

  reviewTrip(
    tripId: number,
    decision: "approved" | "rejected" | "completed",
    approvalNote = ""
  ) {
    return apiRequest<TripDetail>(`/api/v1/trips/${tripId}/review`, {
      method: "POST",
      body: JSON.stringify({ decision, approval_note: approvalNote }),
    });
  },

  deleteTrip(tripId: number) {
    return apiRequest<null>(`/api/v1/trips/${tripId}`, { method: "DELETE" });
  },

  rosterCsvUrl(tripId: number) {
    return `/api/v1/trips/${tripId}/roster.csv`;
  },
};
