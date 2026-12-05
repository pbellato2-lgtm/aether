import { AetherError } from "@aether/core";
import { ZodError, type ZodType } from "zod";

export function parseInput<T>(schema: ZodType<T>, data: unknown): T {
  try {
    return schema.parse(data);
  } catch (error) {
    if (error instanceof ZodError) {
      throw new AetherError("VALIDATION_ERROR", "Dados inválidos.", 400, {
        details: {
          issues: error.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message,
          })),
        },
      });
    }
    throw error;
  }
}

export function booleanParam(value: unknown): boolean {
  return value === true || value === "true" || value === "1";
}

export function stringParam(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}
