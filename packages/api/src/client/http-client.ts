/**
 * The single transport for every clc-core request.
 *
 * Configured once by the app that owns it and passed to each resource module, so
 * nothing in this package reads `import.meta.env` or mutates a global. That makes
 * resource modules testable by handing them a stub `fetch` instead of patching
 * `globalThis`, and makes a misconfigured deployment fail at startup rather than
 * one request at a time.
 */

import { BackendApiError, NO_HTTP_STATUS, parseRetryAfterMs } from "./errors";

type ApiOk<T> = {
  ok: true;
  description?: string;
  result: T;
};

type ApiErr = {
  ok: false;
  description?: string;
  code?: string;
  result?: unknown;
};

export type HttpClient = {
  /** Issues a request and unwraps the backend's `{ ok, result }` envelope. */
  request<T>(path: string, init?: RequestInit): Promise<T>;
  /** The normalized base URL, for diagnostics and tests. */
  readonly baseUrl: string;
};

export type CreateHttpClientOptions = {
  /**
   * Absolute backend origin, optionally with a path prefix. Required — an empty
   * value throws rather than silently falling back, because a base URL guessed
   * in production sends every request somewhere wrong.
   */
  baseUrl: string;
  /** Opt into the console cookie. This never grants a role. */
  adminSession?: boolean;
  /**
   * Injectable for tests. When omitted, the platform `fetch` is resolved on each
   * request rather than captured here, so a `fetch` replaced after startup —
   * a test double, a mock service worker — is still honoured.
   */
  fetch?: typeof globalThis.fetch;
};

export function createHttpClient({
  baseUrl,
  fetch: fetchImpl,
  adminSession,
}: CreateHttpClientOptions): HttpClient {
  const normalizedBaseUrl = normalizeBaseUrl(baseUrl);
  const doFetch: typeof globalThis.fetch = fetchImpl ?? ((...args) => globalThis.fetch(...args));

  async function request<T>(path: string, init?: RequestInit): Promise<T> {
    const headers: Record<string, string> = {
      ...(adminSession && init?.credentials !== "omit" ? { "X-CLC-Client": "admin" } : {}),
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...(init?.headers as Record<string, string> | undefined),
    };

    let res: Response;
    try {
      res = await doFetch(`${normalizedBaseUrl}${path}`, {
        credentials: "include",
        ...init,
        headers,
      });
    } catch (cause) {
      // `fetch` rejects only when no response was produced — offline, DNS, TLS,
      // CORS, or a dropped socket. An AbortError is deliberately not converted:
      // a cancelled request is not a failure the caller should surface.
      init?.signal?.throwIfAborted();
      if (cause instanceof Error && cause.name === "AbortError") throw cause;
      throw new BackendApiError(
        NO_HTTP_STATUS,
        cause instanceof Error ? cause.message : "Could not reach the server",
        undefined,
        { kind: "network", cause },
      );
    }

    const retryAfterMs = parseRetryAfterMs(res.headers?.get?.("retry-after") ?? null);

    let text: string;
    try {
      text = await res.text();
    } catch (cause) {
      init?.signal?.throwIfAborted();
      const method = init?.method?.toUpperCase() ?? "GET";
      // A write may have committed before the body was lost. Leave its error
      // untouched so existing mutation retry rules cannot replay the write.
      if (method !== "GET" && method !== "HEAD") throw cause;
      if (cause instanceof Error && cause.name === "AbortError") throw cause;
      throw new BackendApiError(
        res.ok ? NO_HTTP_STATUS : res.status,
        res.statusText || "Could not read the server response",
        undefined,
        { retryAfterMs, cause },
      );
    }
    let body: ApiOk<T> | ApiErr | T | null = null;
    if (text) {
      try {
        body = JSON.parse(text) as ApiOk<T> | ApiErr | T;
      } catch (cause) {
        // An unintelligible body on an *error* status is still that error — a 502
        // HTML gateway page is a server fault and worth retrying. `protocol` is
        // reserved for a successful response that broke the contract, which no
        // retry can fix.
        throw new BackendApiError(
          res.status,
          res.statusText || "Non-JSON response from server",
          undefined,
          { kind: res.ok ? "protocol" : undefined, retryAfterMs, cause },
        );
      }
    }

    if (!res.ok) {
      const errBody = body as ApiErr | null;
      throw new BackendApiError(
        res.status,
        errBody?.description ?? (res.statusText || "Request failed"),
        errBody?.code,
        { retryAfterMs, result: errBody?.result },
      );
    }

    if (body && typeof body === "object" && "ok" in body) {
      const envelope = body as ApiOk<T> | ApiErr;
      if (!envelope.ok) {
        throw new BackendApiError(200, envelope.description ?? "Request failed", envelope.code, {
          retryAfterMs,
          result: envelope.result,
        });
      }
      return envelope.result;
    }

    return body as T;
  }

  return { request, baseUrl: normalizedBaseUrl };
}

/**
 * Validates a configured origin once, at startup.
 *
 * A trailing slash is dropped so callers can pass resource paths beginning with
 * `/` without producing a double slash.
 *
 * Exported and parameterized because the image upload client points at a
 * different service and needs the same validation with its own name in the
 * message. The defaults keep clc-core's wording unchanged.
 */
export function normalizeBaseUrl(
  baseUrl: string,
  service = "clc-core",
  hint = "Pass a VITE_API_URL-derived value to createClcApi",
): string {
  const trimmed = baseUrl?.trim() ?? "";
  if (!trimmed) {
    throw new Error(
      `${service} base URL is missing. ${hint}; ` +
        "a build with no backend URL would send every request to the wrong place.",
    );
  }

  // A same-origin path prefix — "/api" behind a reverse proxy — is a legitimate
  // deployment and resolves against the page's own origin. Accepted rather than
  // rejected as "not absolute", because the apps supported it before this client
  // existed and a deployment using it would otherwise fail at module load.
  if (trimmed.startsWith("/")) return trimmed.replace(/\/+$/, "");

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`${service} base URL is not a valid absolute URL: ${trimmed}`);
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`${service} base URL must be http or https, received: ${parsed.protocol}`);
  }

  return trimmed.replace(/\/+$/, "");
}
