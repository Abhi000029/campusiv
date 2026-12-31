export interface Hotel {
  id: number;
  name: string;
  slug: string;
  city: string;
  state: string;
  address: string;
  location_url?: string;
  latitude?: number | null;
  longitude?: number | null;
  star_rating: number;
  price_per_night_inr: number;
  max_group_capacity: number;
  amenities: string[];
  description: string;
  website: string;
  contact_phone: string;
  contact_email: string;
  is_verified: boolean;
  created_at: string;
}

export interface HotelListResponse {
  items: Hotel[];
  total: number;
  cities: string[];
}

export interface RegisterHotelPayload {
  name: string;
  city: string;
  state: string;
  address: string;
  location_url?: string;
  latitude?: number | null;
  longitude?: number | null;
  star_rating: number;
  price_per_night_inr: number;
  max_group_capacity: number;
  amenities: string;
  description: string;
  website: string;
  contact_phone: string;
  contact_email: string;
}

export interface RegisterCompanyPayload {
  name: string;
  city: string;
  state: string;
  address?: string;
  location_url?: string;
  industry: string;
  department_tags: string;
  description: string;
  visit_duration_hours: number;
  capacity_min: number;
  capacity_max: number;
  fee_per_student_inr: number;
  best_months: string;
  contact_email: string;
  contact_phone: string;
  website: string;
  highlights: string;
  safety_notes: string;
}

export interface UpdateProfilePayload {
  full_name: string;
  college: string;
  department: string;
  year: string;
  roll_number: string;
  emergency_contact: string;
  preferred_city: string;
  interests: string;
  dietary_preference: string;
  bio: string;
}

export interface GlobalSearchItem {
  id: string;
  category: "company" | "hotel" | "trip" | "itinerary" | "page";
  title: string;
  subtitle: string;
  route: string;
  badge: string;
}

export interface GlobalSearchResponse {
  query: string;
  total: number;
  items: GlobalSearchItem[];
}

export interface VoiceTurn {
  role: "user" | "assistant";
  content: string;
}

export interface VoiceAgentResponse {
  reply_text: string;
  detected_language?: string;
  action:
    | "none"
    | "generate_itinerary"
    | "create_trip"
    | "send_company_email"
    | "book_hotel"
    | "update_decision"
    | "call_company"
    | "whatsapp_company"
    | "navigate";
  action_label?: string | null;
  action_route?: string | null;
  external_url?: string | null;
  external_label?: string | null;
  model_used?: string | null;
  created_itinerary_id?: number | null;
  created_trip_id?: number | null;
  created_join_code?: string | null;
  created_request_id?: number | null;
  created_booking_id?: number | null;
}
