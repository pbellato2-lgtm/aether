export type AetherErrorCode =
  | "VALIDATION_ERROR"
  | "AUTH_REQUIRED"
  | "INVALID_CREDENTIALS"
  | "MFA_REQUIRED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "DUPLICATE_MEMORY"
  | "VERSION_CONFLICT"
  | "RATE_LIMITED"
  | "PAYLOAD_TOO_LARGE"
  | "UNSUPPORTED_MEDIA_TYPE"
  | "PROVIDER_ERROR"
  | "PROVIDER_UNAVAILABLE"
  | "EMBEDDING_UNAVAILABLE"
  | "CSRF_FAILED"
  | "ACCOUNT_LOCKED"
  | "INTERNAL_ERROR";

export class AetherError extends Error {
  readonly statusCode: number;
  readonly code: AetherErrorCode;
  readonly details?: unknown;
  readonly expose: boolean;

  constructor(
    code: AetherErrorCode,
    message: string,
    statusCode: number,
    options: { details?: unknown; expose?: boolean; cause?: unknown } = {},
  ) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = "AetherError";
    this.code = code;
    this.statusCode = statusCode;
    this.details = options.details;
    this.expose = options.expose ?? statusCode < 500;
  }

  static badRequest(message: string, details?: unknown): AetherError {
    return new AetherError("VALIDATION_ERROR", message, 400, { details });
  }

  static unauthorized(message = "Autenticação necessária."): AetherError {
    return new AetherError("AUTH_REQUIRED", message, 401);
  }

  static forbidden(message = "Você não tem permissão para esta operação."): AetherError {
    return new AetherError("FORBIDDEN", message, 403);
  }

  static notFound(resource = "Recurso"): AetherError {
    return new AetherError("NOT_FOUND", `${resource} não encontrado.`, 404);
  }

  static conflict(message: string, details?: unknown): AetherError {
    return new AetherError("CONFLICT", message, 409, { details });
  }
}

export interface ApiErrorBody {
  error: {
    code: AetherErrorCode;
    message: string;
    details?: unknown;
    requestId?: string;
  };
}
