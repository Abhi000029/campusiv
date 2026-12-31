export type TripStatus =
  | "draft"
  | "pending_approval"
  | "approved"
  | "rejected"
  | "completed";

export type TripMemberRole = "lead" | "student";
export type ConsentStatus = "pending" | "submitted" | "verified";

export interface TripMember {
  id: number;
  trip_id: number;
  user_id: number;
  full_name: string;
  email: string;
  phone: string;
  college: string;
  department: string;
  year: string;
  member_role: TripMemberRole;
  consent_status: ConsentStatus;
  consent_note: string;
  emergency_contact: string;
  payment_status?: "pending" | "paid" | "refunded";
  joined_at: string;
}

export interface TripSummary {
  id: number;
  title: string;
  destination_city: string;
  start_date: string;
  end_date: string;
  max_students: number;
  join_code: string;
  status: TripStatus;
  notes: string;
  itinerary_id: number | null;
  created_by_id: number;
  created_by_name: string;
  approved_by_name: string | null;
  approval_note: string | null;
  member_count: number;
  consents_submitted: number;
  consents_verified: number;
  is_member: boolean;
  is_lead: boolean;
  my_consent_status: ConsentStatus | null;
  created_at: string;
  updated_at: string;
}

export interface TripDetail extends TripSummary {
  itinerary_title: string | null;
  members: TripMember[];
}

export interface CreateTripPayload {
  title: string;
  destination_city: string;
  start_date: string;
  end_date: string;
  max_students: number;
  notes?: string;
  itinerary_id?: number | null;
}
