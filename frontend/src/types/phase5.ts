export type IVDecisionStatus = "pending" | "accepted" | "rejected";
export type BookingStatus = "pending" | "confirmed" | "cancelled";

export interface IVRequestItem {
  id: number;
  company_id: number;
  company_name: string;
  company_city: string;
  company_email: string;
  company_phone: string;
  company_website: string;
  company_location_url: string;
  trip_id: number | null;
  proposed_date: string;
  student_count: number;
  department: string;
  subject: string;
  message: string;
  email_sent: boolean;
  channel: string;
  status: IVDecisionStatus;
  company_note: string;
  has_magic_link?: boolean;
  magic_link_expires_at?: string | null;
  hr_responded_at?: string | null;
  hr_responder_name?: string;
  hr_responder_email?: string;
  proposed_alternate_date?: string;
  created_at: string;
  updated_at: string;
}

export interface MagicLinkData {
  request_id: number;
  magic_link_url: string;
  expires_at: string;
}

export interface HRPortalSummary {
  company_name: string;
  company_city: string;
  college_name: string;
  department: string;
  coordinator_name: string;
  coordinator_role: string;
  student_count: number;
  proposed_date: string;
  subject: string;
  message: string;
  status: IVDecisionStatus;
  company_note: string;
  proposed_alternate_date: string;
  hr_responder_name: string;
  hr_responder_email: string;
  hr_responded_at: string | null;
  expires_at: string | null;
}

export interface HRDecisionSubmitPayload {
  status: IVDecisionStatus;
  company_note: string;
  proposed_alternate_date: string;
  responder_name: string;
  responder_email: string;
}

export interface IVDecisionListResponse {
  items: IVRequestItem[];
  pending_count: number;
  accepted_count: number;
  rejected_count: number;
}

export interface HotelBookingItem {
  id: number;
  hotel_id: number;
  hotel_name: string;
  hotel_city: string;
  hotel_website: string;
  hotel_phone: string;
  hotel_location_url: string;
  check_in_date: string;
  check_out_date: string;
  guest_count: number;
  rooms_needed: number;
  special_requirements: string;
  estimated_total_inr: number;
  email_sent: boolean;
  status: BookingStatus;
  created_at: string;
}
