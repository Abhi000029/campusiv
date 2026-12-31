import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { authApi } from "../api/auth";
import type { OtpChallenge, PendingOtpContext, User } from "../types/auth";

const PENDING_OTP_STORAGE_KEY = "campusiv_pending_otp";

interface AuthContextValue {
  user: User | null;
  isLoading: boolean;
  pendingOtp: PendingOtpContext | null;
  setPendingFromChallenge: (
    challenge: OtpChallenge,
    purpose: "register" | "login" | "reset_password",
    identifierOverride?: string
  ) => void;
  clearPendingOtp: () => void;
  setAuthenticatedUser: (user: User) => void;
  refreshUser: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function loadStoredPendingOtp(): PendingOtpContext | null {
  try {
    const raw = window.sessionStorage.getItem(PENDING_OTP_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingOtpContext;
    if (!parsed.email || !parsed.expiresAtMs) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [pendingOtp, setPendingOtp] = useState<PendingOtpContext | null>(() =>
    loadStoredPendingOtp()
  );

  const refreshUser = useCallback(async () => {
    try {
      const response = await authApi.me();
      setUser(response.data);
    } catch {
      setUser(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  const setPendingFromChallenge = useCallback(
    (
      challenge: OtpChallenge,
      purpose: "register" | "login" | "reset_password",
      identifierOverride?: string
    ) => {
      const now = Date.now();
      const destination =
        challenge.destination ||
        (challenge.channel === "sms" && challenge.phone ? challenge.phone : challenge.email);
      const context: PendingOtpContext = {
        email: challenge.email,
        identifier: identifierOverride || destination,
        destination,
        purpose,
        channel: challenge.channel,
        expiresAtMs: now + challenge.expires_in_seconds * 1000,
        resendAvailableAtMs: now + challenge.resend_cooldown_seconds * 1000,
      };
      setPendingOtp(context);
      window.sessionStorage.setItem(
        PENDING_OTP_STORAGE_KEY,
        JSON.stringify(context)
      );
    },
    []
  );

  const clearPendingOtp = useCallback(() => {
    setPendingOtp(null);
    window.sessionStorage.removeItem(PENDING_OTP_STORAGE_KEY);
  }, []);

  const setAuthenticatedUser = useCallback(
    (nextUser: User) => {
      setUser(nextUser);
      clearPendingOtp();
    },
    [clearPendingOtp]
  );

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      setUser(null);
      clearPendingOtp();
    }
  }, [clearPendingOtp]);

  const value = useMemo(
    () => ({
      user,
      isLoading,
      pendingOtp,
      setPendingFromChallenge,
      clearPendingOtp,
      setAuthenticatedUser,
      refreshUser,
      logout,
    }),
    [
      user,
      isLoading,
      pendingOtp,
      setPendingFromChallenge,
      clearPendingOtp,
      setAuthenticatedUser,
      refreshUser,
      logout,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider.");
  }
  return ctx;
}
