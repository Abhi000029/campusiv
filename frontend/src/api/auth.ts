import { apiRequest } from "./client";
import type {
  AuthSessionResponse,
  OtpChallenge,
  RegisterPayload,
  User,
} from "../types/auth";

export const authApi = {
  register(payload: RegisterPayload) {
    return apiRequest<OtpChallenge>("/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  login(identifier: string) {
    return apiRequest<OtpChallenge>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ identifier }),
    });
  },

  loginWithPassword(identifier: string, password: string) {
    return apiRequest<AuthSessionResponse>("/auth/login/password", {
      method: "POST",
      body: JSON.stringify({ identifier, password }),
    });
  },

  setPassword(newPassword: string, currentPassword?: string) {
    return apiRequest<User>("/auth/set-password", {
      method: "POST",
      body: JSON.stringify({
        new_password: newPassword,
        ...(currentPassword ? { current_password: currentPassword } : {}),
      }),
    });
  },

  forgotPassword(identifier: string) {
    return apiRequest<OtpChallenge>("/auth/forgot-password", {
      method: "POST",
      body: JSON.stringify({ identifier }),
    });
  },

  resetPassword(identifier: string, otp: string, newPassword: string) {
    return apiRequest<null>("/auth/reset-password", {
      method: "POST",
      body: JSON.stringify({
        identifier,
        otp,
        new_password: newPassword,
      }),
    });
  },

  resendOtp(identifier: string, purpose: "register" | "login" | "reset_password") {
    return apiRequest<OtpChallenge>("/auth/resend-otp", {
      method: "POST",
      body: JSON.stringify({ identifier, purpose }),
    });
  },

  verifyOtp(identifier: string, otp: string) {
    return apiRequest<AuthSessionResponse>("/auth/verify-otp", {
      method: "POST",
      body: JSON.stringify({ identifier, otp }),
    });
  },

  me() {
    return apiRequest<User>("/auth/me", { method: "GET" });
  },

  logout() {
    return apiRequest<null>("/auth/logout", { method: "POST" });
  },
};
