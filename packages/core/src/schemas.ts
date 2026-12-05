import { z } from "zod";
import {
  API_SCOPES,
  MEMORY_CATEGORIES,
  MEMORY_STATUSES,
  MEMORY_VISIBILITIES,
  PROVIDER_KINDS,
} from "./types.js";

export const idSchema = z.string().uuid("Identificador inválido.");
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3)
  .max(254)
  .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Informe um e-mail válido.");
export const passwordSchema = z
  .string()
  .min(10, "A senha deve ter pelo menos 10 caracteres.")
  .max(200, "A senha deve ter no máximo 200 caracteres.");
const nameSchema = z.string().trim().min(2, "Informe um nome com pelo menos 2 caracteres.").max(80);
const tagsSchema = z.array(z.string().trim().min(1).max(40)).max(20).default([]);

export const registerSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  password: passwordSchema,
  workspaceName: z.string().trim().min(2).max(80).optional(),
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(200),
});

export const forgotPasswordSchema = z.object({ email: emailSchema });
export const resetPasswordSchema = z.object({
  token: z.string().min(20).max(200),
  password: passwordSchema,
});
export const verifyEmailSchema = z.object({ token: z.string().min(20).max(200) });
export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: passwordSchema,
});
export const updateProfileSchema = z.object({
  name: nameSchema.optional(),
  onboardingCompleted: z.boolean().optional(),
});
export const deleteAccountSchema = z.object({
  password: z.string().min(1).max(200),
  confirmation: z.literal("EXCLUIR"),
});

export const createWorkspaceSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
  })
  .strict();

export const updateWorkspaceSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
  })
  .strict();

export const inviteMemberSchema = z
  .object({
    email: emailSchema,
    role: z.enum(["admin", "member"]).default("member"),
  })
  .strict();

export const updateMemberSchema = z
  .object({ role: z.enum(["admin", "member"]) })
  .strict();

export const createProjectSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    description: z.string().trim().max(2000).default(""),
    icon: z.string().trim().max(32).default("layers"),
    color: z
      .string()
      .trim()
      .regex(/^#[0-9a-fA-F]{6}$/, "Cor hexadecimal inválida.")
      .default("#2F57FF"),
    tags: tagsSchema,
    visibility: z.enum(["workspace", "members"]).default("workspace"),
  })
  .strict();

export const updateProjectSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    description: z.string().trim().max(2000).optional(),
    icon: z.string().trim().max(32).optional(),
    color: z
      .string()
      .trim()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .optional(),
    tags: tagsSchema.optional(),
    visibility: z.enum(["workspace", "members"]).optional(),
    archived: z.boolean().optional(),
  })
  .strict();

export const addProjectMemberSchema = z
  .object({
    email: emailSchema,
    role: z.enum(["admin", "member"]).default("member"),
  })
  .strict();

export const memoryBaseSchema = z.object({
  projectId: idSchema.nullable().optional(),
  category: z.enum(MEMORY_CATEGORIES).optional(),
  title: z.string().trim().min(1).max(160).optional(),
  content: z.string().min(1, "O conteúdo não pode ser vazio.").max(20000),
  tags: tagsSchema.optional(),
  importance: z.coerce.number().int().min(1).max(5).default(3),
  visibility: z.enum(MEMORY_VISIBILITIES).default("private"),
  status: z.enum(MEMORY_STATUSES).default("active"),
  verification: z
    .enum(["unverified", "user_confirmed", "ai_extracted", "imported"])
    .optional(),
  sourceType: z.enum(["user", "agent", "import", "demo", "system"]).optional(),
  sourceRef: z.string().trim().max(500).nullable().optional(),
  metadata: z.record(z.string(), z.unknown()).default({}),
  pinned: z.boolean().default(false),
});

export const createMemorySchema = memoryBaseSchema
  .extend({
    confirmCreate: z.boolean().default(false),
    allowConflict: z.boolean().default(false),
  })
  .strict();

export const updateMemorySchema = z
  .object({
    projectId: idSchema.nullable().optional(),
    category: z.enum(MEMORY_CATEGORIES).optional(),
    title: z.string().trim().min(1).max(160).optional(),
    content: z.string().min(1).max(20000).optional(),
    tags: tagsSchema.optional(),
    importance: z.coerce.number().int().min(1).max(5).optional(),
    visibility: z.enum(MEMORY_VISIBILITIES).optional(),
    status: z.enum(MEMORY_STATUSES).optional(),
    verification: z
      .enum(["unverified", "user_confirmed", "ai_extracted", "imported"])
      .optional(),
    pinned: z.boolean().optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
    expectedVersion: z.coerce.number().int().positive().optional(),
    changeNote: z.string().trim().max(500).optional(),
    allowConflict: z.boolean().default(false),
  })
  .strict();

export const analyzeMemorySchema = memoryBaseSchema.pick({
  content: true,
  title: true,
  category: true,
  tags: true,
  projectId: true,
});

export const memorySearchSchema = z
  .object({
    query: z.string().trim().min(1, "Informe um termo de busca.").max(2000),
    projectId: idSchema.optional(),
    category: z.enum(MEMORY_CATEGORIES).optional(),
    tags: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
    visibility: z.enum(MEMORY_VISIBILITIES).optional(),
    from: z.string().datetime().optional(),
    to: z.string().datetime().optional(),
    mode: z.enum(["hybrid", "text", "semantic"]).default("hybrid"),
    limit: z.coerce.number().int().min(1).max(50).default(12),
    minImportance: z.coerce.number().int().min(1).max(5).optional(),
    includeArchived: z.boolean().default(false),
    includeNeedsReview: z.boolean().default(false),
  })
  .strict();

export const listMemoriesSchema = z.object({
  query: z.string().trim().max(2000).optional(),
  projectId: idSchema.optional(),
  category: z.enum(MEMORY_CATEGORIES).optional(),
  visibility: z.enum(MEMORY_VISIBILITIES).optional(),
  status: z.enum(MEMORY_STATUSES).optional(),
  tag: z.string().trim().max(40).optional(),
  pinned: z
    .preprocess((value) => (value === undefined ? undefined : value === "true" || value === true), z.boolean())
    .optional(),
  trashed: z.preprocess(
    (value) => (value === undefined ? false : value === "true" || value === true),
    z.boolean(),
  ),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  sort: z.enum(["updated", "created", "importance", "title"]).default("updated"),
  order: z.enum(["asc", "desc"]).default("desc"),
});

export const retrieveContextSchema = z
  .object({
    query: z.string().trim().min(1).max(2000),
    projectId: idSchema.nullable().optional(),
    limit: z.coerce.number().int().min(1).max(50).default(12),
    maxTokens: z.coerce.number().int().min(256).max(32000).default(4000),
    includePrivate: z.boolean().default(true),
    categories: z.array(z.enum(MEMORY_CATEGORIES)).max(7).optional(),
  })
  .strict();

export const createSnapshotSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
  })
  .strict();

export const resolveConflictSchema = z
  .object({
    resolution: z.enum(["keep_new", "keep_old", "keep_both", "dismiss"]),
    note: z.string().trim().max(500).optional(),
  })
  .strict();

export const createSuggestionSchema = z
  .object({
    proposedContent: z.string().trim().min(1).max(20000),
    rationale: z.string().trim().min(3).max(1000),
  })
  .strict();

export const resolveSuggestionSchema = z
  .object({
    resolution: z.enum(["approve", "reject"]),
    note: z.string().trim().max(500).optional(),
  })
  .strict();

export const providerCapabilitiesSchema = z
  .array(z.enum(["chat", "embeddings"]))
  .min(1, "Selecione ao menos uma capacidade.");

export const providerInputSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    kind: z.enum(PROVIDER_KINDS),
    baseUrl: z.string().url("Informe uma URL válida.").max(500).optional(),
    apiKey: z.string().max(1000).optional(),
    chatModel: z.string().trim().max(120).optional(),
    embeddingModel: z.string().trim().max(120).optional(),
    embeddingDimensions: z.coerce.number().int().min(64).max(8192).optional(),
    capabilities: providerCapabilitiesSchema,
    enabled: z.boolean().default(true),
  })
  .strict();

export const testProviderSchema = z
  .object({
    kind: z.enum(PROVIDER_KINDS),
    baseUrl: z.string().url().max(500).optional(),
    apiKey: z.string().max(1000).optional(),
    chatModel: z.string().trim().max(120).optional(),
    embeddingModel: z.string().trim().max(120).optional(),
    capability: z.enum(["chat", "embeddings"]),
    existingProviderId: idSchema.optional(),
  })
  .strict();

export const providerBulkConnectSchema = z
  .object({
    items: z.array(providerInputSchema).min(1).max(40),
  })
  .strict();

export const createApiKeySchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    scopes: z.array(z.enum(API_SCOPES)).min(1).max(API_SCOPES.length),
    expiresAt: z.string().datetime().nullable().optional(),
  })
  .strict();

export const listActivitySchema = z.object({
  action: z.string().trim().max(80).optional(),
  resourceType: z.string().trim().max(40).optional(),
  result: z.enum(["success", "failure", "partial"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(30),
});

export const exportRequestSchema = z
  .object({
    scope: z.enum(["workspace", "project", "history"]),
    format: z.enum(["json", "markdown", "csv"]),
    projectId: idSchema.optional(),
  })
  .strict();

export const importRequestSchema = z
  .object({
    format: z.enum(["json", "markdown", "txt", "csv"]),
    fileName: z.string().trim().min(1).max(200).optional(),
    content: z.string().min(1).max(2_000_000),
    projectId: idSchema.nullable().optional(),
    dryRun: z.boolean().default(false),
    skipDuplicates: z.boolean().default(true),
  })
  .strict();

export const graphQuerySchema = z.object({
  projectId: idSchema.optional(),
  limit: z.coerce.number().int().min(5).max(300).default(120),
});

export const globalSearchSchema = z.object({
  query: z.string().trim().min(1).max(200),
  limit: z.coerce.number().int().min(1).max(20).default(8),
});

export const sessionIdSchema = z.object({ sessionId: idSchema });
export const invitationTokenSchema = z.object({ token: z.string().min(20).max(200) });

export const deleteConfirmationSchema = z
  .object({ confirmation: z.literal("EXCLUIR") })
  .strict();

export const transferContextSchema = z
  .object({
    maxTokens: z.coerce.number().int().min(256).max(32000).default(8000),
  })
  .strict();

export const createRelationSchema = z
  .object({
    toMemoryId: idSchema,
    relationType: z.enum(["related", "supersedes", "derived_from"]),
  })
  .strict();

export const setDefaultProviderSchema = z
  .object({ capability: z.enum(["chat", "embeddings"]) })
  .strict();

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type CreateMemoryInput = z.infer<typeof createMemorySchema>;
export type UpdateMemoryInput = z.infer<typeof updateMemorySchema>;
export type MemorySearchInput = z.infer<typeof memorySearchSchema>;
export type ListMemoriesInput = z.infer<typeof listMemoriesSchema>;
export type RetrieveContextInput = z.infer<typeof retrieveContextSchema>;
export type CreateProjectInput = z.infer<typeof createProjectSchema>;
export type ProviderInput = z.infer<typeof providerInputSchema>;
