export type UserRole = "student" | "coordinator";

export interface User {
  id: number;
  full_name: string;
  email: string;
  phone: string;
  college: string;
  department: string;
  year: string;
  role: UserRole;
  is_verified: boolean;
  is_admin?: boolean;
  has_password: boolean;
  password_updated_at?: string | null;
  roll_number?: string;
  emergency_contact?: string;
  preferred_city?: string;
  interests?: string;
  dietary_preference?: string;
  bio?: string;
  created_at: string;
  last_login: string | null;
}

export interface ApiSuccessEnvelope<T> {
  success: true;
  message: string;
  data: T;
}

export interface ApiErrorDetail {
  field?: string;
  message?: string;
  retry_after?: number;
  remaining_attempts?: number;
}

export interface ApiErrorEnvelope {
  success: false;
  error: {
    code: string;
    message: string;
    details?: ApiErrorDetail | ApiErrorDetail[];
  };
}

export interface RegisterPayload {
  full_name: string;
  college: string;
  department: string;
  year: string;
  email: string;
  phone: string;
  role: UserRole;
}

export interface OtpChallenge {
  email: string;
  phone?: string | null;
  destination?: string | null;
  expires_in_seconds: number;
  resend_cooldown_seconds: number;
  channel: string;
}

export interface PendingOtpContext {
  email: string;
  identifier: string;
  destination: string;
  purpose: "register" | "login" | "reset_password";
  expiresAtMs: number;
  resendAvailableAtMs: number;
  channel: string;
}

export interface AuthSessionResponse {
  user: User;
  token_type: string;
  expires_in_seconds: number;
  access_token?: string | null;
}
