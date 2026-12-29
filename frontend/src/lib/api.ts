import type { ApiErrorEnvelope } from "@/types/api";

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(
  /\/+$/,
  "",
) ?? "/api/v1";

const TOKEN_STORAGE_KEY = "dad_access_token";

let unauthorizedHandler: (() => void) | null = null;

/**
 * Structured error thrown when a backend HTTP call fails.
 */
export class ApiError extends Error {
  /** HTTP status code returned by the server. */
  public readonly status: number;
  /** Stable machine-readable backend error code. */
  public readonly code: string;
  /** Optional structured error details payload. */
  public readonly details: Record<string, unknown>;

  /**
   * Creates a typed API error instance.
   *
   * @param status - HTTP status code.
   * @param code - Machine-readable error code.
   * @param message - Human-readable error message.
   * @param details - Optional structured error metadata.
   */
  public constructor(
    status: number,
    code: string,
    message: string,
    details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/**
 * Registers a callback invoked when any authenticated request receives HTTP 401.
 *
 * @param handler - Callback that clears auth state and navigates to login, or `null` to clear.
 */
export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

/**
 * Reads the persisted JWT bearer token from `localStorage` or `sessionStorage`.
 *
 * @returns Stored bearer token or `null` when signed out.
 */
export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY) ?? sessionStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

/**
 * Persists a JWT bearer token in `localStorage` (remember me) or `sessionStorage`.
 *
 * @param token - Signed JWT bearer token.
 * @param rememberMe - Whether to persist across browser restarts.
 */
export function storeToken(token: string, rememberMe: boolean): void {
  try {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    if (rememberMe) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
    }
  } catch {
    // Ignore storage quota or private-mode restrictions cleanly.
  }
}

/**
 * Removes any persisted JWT bearer token from browser storage.
 */
export function clearStoredToken(): void {
  try {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage errors cleanly.
  }
}

/**
 * Serializes a parameter map into a URL query string while preserving explicit empty strings.
 *
 * @param params - Key-value query parameters (`undefined` values are omitted; `""` is kept).
 * @returns Encoded query string including leading `?`, or `""` when empty.
 * @remarks Preserving explicit empty strings (such as `developer_ids=`) is required so the
 * backend returns zero totals instead of interpreting an empty selection as all records.
 */
export function buildQueryString(
  params?: Record<string, string | number | boolean | undefined>,
): string {
  if (!params) {
    return "";
  }
  const parts: string[] = [];
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) {
      continue;
    }
    parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
  }
  return parts.length > 0 ? `?${parts.join("&")}` : "";
}

/**
 * Options accepted by `apiRequest`.
 */
export interface ApiRequestOptions {
  /** HTTP verb (defaults to `GET`). */
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** Optional query parameters (`undefined` keys omitted, `""` preserved). */
  params?: Record<string, string | number | boolean | undefined>;
  /** Optional JSON request payload. */
  body?: unknown;
  /** Optional abort signal for TanStack Query cancellation. */
  signal?: AbortSignal;
  /** Skip triggering the global 401 unauthorized handler (used on login). */
  skipAuthRedirect?: boolean;
}

async function parseErrorResponse(response: Response): Promise<ApiError> {
  try {
    const payload = (await response.json()) as Partial<ApiErrorEnvelope> & { detail?: string };
    if (payload.error) {
      return new ApiError(
        response.status,
        payload.error.code,
        payload.error.message,
        payload.error.details ?? {},
      );
    }
    if (typeof payload.detail === "string") {
      return new ApiError(response.status, "http_error", payload.detail);
    }
  } catch {
    // Fallback to HTTP status text when response body is not JSON.
  }
  return new ApiError(
    response.status,
    "http_error",
    response.statusText || `Request failed with status ${response.status}`,
  );
}

/**
 * Resolves a backend-relative asset URL (such as `/api/v1/developers/{id}/avatar`) against
 * `VITE_API_BASE_URL` when a custom API origin is configured.
 *
 * @param url - Relative API URL, absolute URL, data URI, or null/undefined.
 * @returns Browser-loadable image URL, or `null` when absent.
 */
export function resolveApiAssetUrl(url: string | null | undefined): string | null {
  if (!url) {
    return null;
  }
  if (url.startsWith("data:") || url.startsWith("http://") || url.startsWith("https://")) {
    return url;
  }
  if (url.startsWith("/api/v1") && API_BASE_URL !== "/api/v1") {
    return `${API_BASE_URL}${url.slice("/api/v1".length)}`;
  }
  return url;
}

/**
 * Executes a typed JSON request against the FastAPI `/api/v1` backend.
 *
 * @param path - Endpoint path relative to `VITE_API_BASE_URL` (for example, `/analytics/summary`).
 * @param options - HTTP method, query params, JSON body, and abort signal.
 * @returns Parsed JSON response payload (`undefined` for HTTP `204 No Content`).
 * @throws {ApiError} When the server responds with a non-2xx status code.
 */
export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const { method = "GET", params, body, signal, skipAuthRedirect = false } = options;
  const url = `${API_BASE_URL}${path}${buildQueryString(params)}`;
  const headers: Record<string, string> = { Accept: "application/json" };
  const token = getStoredToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  const response = await fetch(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal,
  });

  if (!response.ok) {
    const error = await parseErrorResponse(response);
    if (response.status === 401 && !skipAuthRedirect && unauthorizedHandler) {
      unauthorizedHandler();
    }
    throw error;
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

/**
 * Downloads an authenticated CSV export from any backend CSV endpoint and triggers a browser download.
 *
 * @param path - Endpoint path relative to `VITE_API_BASE_URL` (for example, `/commits/export.csv`).
 * @param params - Query parameters appended to the export URL.
 * @param fallbackFilename - Filename used when `Content-Disposition` is absent.
 * @throws {ApiError} When the export request fails.
 */
export async function downloadCsv(
  path: string,
  params: Record<string, string | number | boolean | undefined>,
  fallbackFilename: string,
): Promise<void> {
  const url = `${API_BASE_URL}${path}${buildQueryString(params)}`;
  const headers: Record<string, string> = { Accept: "text/csv" };
  const token = getStoredToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(url, { method: "GET", headers });
  if (!response.ok) {
    const error = await parseErrorResponse(response);
    if (response.status === 401 && unauthorizedHandler) {
      unauthorizedHandler();
    }
    throw error;
  }

  const blob = await response.blob();
  const disposition = response.headers.get("Content-Disposition") ?? "";
  const filenameMatch = /filename="([^"]+)"/.exec(disposition);
  const filename = filenameMatch?.[1] ?? fallbackFilename;

  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL?.(objectUrl), 1000);
}

/**
 * Downloads the authenticated CSV export from `GET /api/v1/commits/export.csv`
 * and triggers a browser file download.
 *
 * @param params - Active report filter and optional search query parameters.
 * @param fallbackFilename - Filename used when `Content-Disposition` is absent.
 * @throws {ApiError} When the export request fails.
 */
export async function downloadCommitsCsv(
  params: Record<string, string | number | boolean | undefined>,
  fallbackFilename: string,
): Promise<void> {
  return downloadCsv("/commits/export.csv", params, fallbackFilename);
}
