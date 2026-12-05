import { AetherError, type ApiErrorBody } from "@aether/core";
import type { FastifyError, FastifyInstance } from "fastify";
import { ZodError } from "zod";

function requestId(request: { id: string }): string {
  return request.id;
}

export function registerErrorHandlers(app: FastifyInstance): void {
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof AetherError) {
      const body: ApiErrorBody = {
        error: {
          code: error.code,
          message: error.message,
          details: error.details,
          requestId: requestId(request),
        },
      };
      reply.status(error.statusCode).send(body);
      return;
    }
    if (error instanceof ZodError) {
      reply.status(400).send({
        error: {
          code: "VALIDATION_ERROR",
          message: "Dados inválidos.",
          details: {
            issues: error.issues.map((issue) => ({
              path: issue.path.join("."),
              message: issue.message,
            })),
          },
          requestId: requestId(request),
        },
      } satisfies ApiErrorBody);
      return;
    }
    const fastifyError = error as FastifyError;
    if (fastifyError.statusCode === 413) {
      reply.status(413).send({
        error: {
          code: "PAYLOAD_TOO_LARGE",
          message: "O corpo da requisição excede o limite configurado.",
          requestId: requestId(request),
        },
      } satisfies ApiErrorBody);
      return;
    }
    if (fastifyError.statusCode === 415) {
      reply.status(415).send({
        error: {
          code: "UNSUPPORTED_MEDIA_TYPE",
          message: "Envie o corpo como application/json.",
          requestId: requestId(request),
        },
      } satisfies ApiErrorBody);
      return;
    }
    if (fastifyError.statusCode === 429) {
      reply.status(429).send({
        error: {
          code: "RATE_LIMITED",
          message: "Muitas requisições. Aguarde antes de tentar novamente.",
          requestId: requestId(request),
        },
      } satisfies ApiErrorBody);
      return;
    }
    if (fastifyError.validation) {
      reply.status(400).send({
        error: {
          code: "VALIDATION_ERROR",
          message: "Dados inválidos.",
          details: fastifyError.validation,
          requestId: requestId(request),
        },
      } satisfies ApiErrorBody);
      return;
    }
    request.log.error({ err: error }, "Erro não tratado na API");
    reply.status(500).send({
      error: {
        code: "INTERNAL_ERROR",
        message: "Erro interno. Tente novamente ou consulte os logs do servidor.",
        requestId: requestId(request),
      },
    } satisfies ApiErrorBody);
  });
}
