import type { ApiErrorEnvelope, ApiSuccessEnvelope } from "../types/auth";

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: ApiErrorEnvelope["error"]["details"];

  constructor(
    message: string,
    status: number,
    code = "API_ERROR",
    details?: ApiErrorEnvelope["error"]["details"]
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let activeRefreshPromise: Promise<boolean> | null = null;

async function tryRefreshSession(): Promise<boolean> {
  if (!activeRefreshPromise) {
    activeRefreshPromise = fetch(`${API_BASE_URL}/auth/refresh`, {
      method: "POST",
      credentials: "include",
      headers: { Accept: "application/json" },
    })
      .then((res) => res.ok)
      .catch(() => false)
      .finally(() => {
        activeRefreshPromise = null;
      });
  }
  return activeRefreshPromise;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  allowRefresh = true
): Promise<ApiSuccessEnvelope<T>> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  headers.set("Accept", "application/json");

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers,
      credentials: "include",
    });
  } catch {
    throw new ApiError(
      "Unable to reach the CampusIV server. Please check your connection and try again.",
      0,
      "NETWORK_ERROR"
    );
  }

  // Silently rotate refresh token once on expired access token (except auth entry routes)
  if (
    response.status === 401 &&
    allowRefresh &&
    !path.startsWith("/auth/login") &&
    !path.startsWith("/auth/register") &&
    !path.startsWith("/auth/refresh") &&
    !path.startsWith("/auth/verify-otp") &&
    !path.startsWith("/auth/logout")
  ) {
    const refreshed = await tryRefreshSession();
    if (refreshed) {
      return apiRequest<T>(path, options, false);
    }
  }

  let payload: unknown = null;
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    payload = await response.json();
  }

  if (!response.ok) {
    const errBody = payload as Partial<ApiErrorEnvelope> | null;
    const message =
      errBody?.error?.message || "Something went wrong. Please try again.";
    const code = errBody?.error?.code || `HTTP_${response.status}`;
    throw new ApiError(message, response.status, code, errBody?.error?.details);
  }

  return payload as ApiSuccessEnvelope<T>;
}
