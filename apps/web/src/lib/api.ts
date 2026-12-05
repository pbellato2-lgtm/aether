let csrfMemory: string | null = null;
let localMode = false;
let localSessionPromise: Promise<boolean> | null = null;

export function setLocalMode(value: boolean): void {
  localMode = value;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;
  readonly requestId?: string;

  constructor(
    message: string,
    status: number,
    code: string,
    details?: unknown,
    requestId?: string,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }
}

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const prefix = `${name}=`;
  const entry = document.cookie
    .split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith(prefix));
  return entry ? decodeURIComponent(entry.slice(prefix.length)) : null;
}

export function rememberCsrfToken(token: string | null | undefined): void {
  if (token) csrfMemory = token;
}

export function currentCsrfToken(): string | null {
  return readCookie("aether_csrf") ?? csrfMemory;
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE" | "PUT";
  body?: unknown;
  signal?: AbortSignal;
  headers?: Record<string, string>;
}

function parseError(payload: unknown, status: number): ApiError {
  if (payload && typeof payload === "object") {
    const error = (payload as { error?: unknown }).error;
    if (error && typeof error === "object") {
      const value = error as Record<string, unknown>;
      return new ApiError(
        typeof value.message === "string" ? value.message : `A API respondeu ${status}.`,
        status,
        typeof value.code === "string" ? value.code : "HTTP_ERROR",
        value.details,
        typeof value.requestId === "string" ? value.requestId : undefined,
      );
    }
  }
  return new ApiError(`A API respondeu ${status}.`, status, "HTTP_ERROR");
}

async function ensureLocalSession(): Promise<boolean> {
  localSessionPromise ??= (async () => {
    try {
      const response = await fetch("/api/v1/auth/local", {
        method: "POST",
        credentials: "same-origin",
        headers: { accept: "application/json" },
      });
      if (!response.ok) return false;
      const payload = (await response.json()) as { csrfToken?: string };
      rememberCsrfToken(payload.csrfToken);
      return true;
    } catch {
      return false;
    } finally {
      localSessionPromise = null;
    }
  })();
  return localSessionPromise;
}

async function request<T>(
  path: string,
  options: RequestOptions = {},
  allowLocalRetry = true,
): Promise<T> {
  const method = options.method ?? "GET";
  const headers: Record<string, string> = {
    accept: "application/json",
    ...options.headers,
  };
  if (options.body !== undefined) headers["content-type"] = "application/json";
  if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
    const csrf = currentCsrfToken();
    if (csrf) headers["x-csrf-token"] = csrf;
  }

  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers,
      credentials: "same-origin",
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError(
      "Não foi possível conectar à API do Aether. Verifique se o servidor está em execução.",
      0,
      "NETWORK_ERROR",
    );
  }

  if (!response.ok) {
    if (
      response.status === 401 &&
      localMode &&
      allowLocalRetry &&
      path !== "/api/v1/auth/local"
    ) {
      const restored = await ensureLocalSession();
      if (restored) return request<T>(path, options, false);
    }
    let payload: unknown = null;
    try {
      payload = await response.json();
    } catch {
      // Mantém a mensagem padrão.
    }
    throw parseError(payload, response.status);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export const api = {
  get<T>(path: string, signal?: AbortSignal): Promise<T> {
    return request<T>(path, { signal });
  },
  post<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
    return request<T>(path, { method: "POST", body, signal });
  },
  patch<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
    return request<T>(path, { method: "PATCH", body, signal });
  },
  delete<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
    return request<T>(path, { method: "DELETE", body, signal });
  },
};

export async function downloadFile(
  path: string,
): Promise<{ blob: Blob; fileName: string | null }> {
  const response = await fetch(path, {
    credentials: "same-origin",
    headers: { accept: "*/*" },
  });
  if (!response.ok) {
    let payload: unknown = null;
    try {
      payload = await response.json();
    } catch {
      // Ignora corpo inválido.
    }
    throw parseError(payload, response.status);
  }
  const disposition = response.headers.get("content-disposition") ?? "";
  const match = /filename="([^"]+)"/i.exec(disposition);
  return { blob: await response.blob(), fileName: match?.[1] ?? null };
}

export function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return "Ocorreu um erro inesperado.";
}

export function queryString(
  values: Record<string, string | number | boolean | undefined | null>,
): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined || value === null || value === "") continue;
    params.set(key, String(value));
  }
  const result = params.toString();
  return result ? `?${result}` : "";
}
