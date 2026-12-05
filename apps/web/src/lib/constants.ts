import type {
  MemoryCategory,
  MemoryStatus,
  MemoryVisibility,
  ProviderKind,
} from "@aether/core";

export const CATEGORY_META: Record<
  MemoryCategory,
  { label: string; short: string; color: string; description: string }
> = {
  semantic: {
    label: "Semântica",
    short: "Semântica",
    color: "#7c8cff",
    description: "Fatos, definições e conhecimento durável.",
  },
  episodic: {
    label: "Episódica",
    short: "Episódica",
    color: "#42e8c8",
    description: "Eventos, sessões e acontecimentos datados.",
  },
  procedural: {
    label: "Procedural",
    short: "Procedural",
    color: "#f5b85a",
    description: "Processos, runbooks e como executar tarefas.",
  },
  preference: {
    label: "Preferência",
    short: "Preferência",
    color: "#f578b8",
    description: "Estilos, escolhas e restrições do usuário.",
  },
  decision: {
    label: "Decisão",
    short: "Decisão",
    color: "#b38cff",
    description: "Decisões tomadas, com justificativa.",
  },
  observation: {
    label: "Observação",
    short: "Observação",
    color: "#8fa2b8",
    description: "Percepções e notas contextuais.",
  },
  task: {
    label: "Tarefa",
    short: "Tarefa",
    color: "#65d68b",
    description: "Pendências e próximos passos.",
  },
};

export const STATUS_META: Record<
  MemoryStatus,
  { label: string; tone: "success" | "warning" | "muted" }
> = {
  active: { label: "Ativa", tone: "success" },
  needs_review: { label: "Revisar", tone: "warning" },
  archived: { label: "Arquivada", tone: "muted" },
};

export const VISIBILITY_META: Record<MemoryVisibility, { label: string; hint: string }> = {
  private: { label: "Privada", hint: "Somente você e seus agentes autorizados." },
  project: { label: "Projeto", hint: "Membros do projeto e administradores." },
  workspace: { label: "Workspace", hint: "Todos os membros do workspace." },
};

export const PROVIDER_KIND_META: Record<ProviderKind, { label: string; hint: string }> = {
  ollama: { label: "Ollama", hint: "Execução local, sem enviar dados a terceiros." },
  openai: { label: "OpenAI", hint: "API oficial da OpenAI." },
  anthropic: { label: "Anthropic", hint: "Claude para chat (sem embeddings)." },
  gemini: { label: "Google Gemini", hint: "Chat e embeddings do Google." },
  openai_compatible: {
    label: "OpenAI compatível",
    hint: "Endpoint compatível com a API da OpenAI (ex.: vLLM, LM Studio).",
  },
};

export const SCOPE_LABELS: Record<string, string> = {
  "memory:read": "Ler memórias",
  "memory:write": "Criar e editar memórias",
  "memory:delete": "Excluir memórias",
  "projects:read": "Ler projetos",
  "projects:write": "Criar e editar projetos",
};

export const CATEGORY_OPTIONS = (Object.keys(CATEGORY_META) as MemoryCategory[]).map(
  (value) => ({ value, label: CATEGORY_META[value].label }),
);

export const STATUS_OPTIONS = (Object.keys(STATUS_META) as MemoryStatus[]).map((value) => ({
  value,
  label: STATUS_META[value].label,
}));

export const VISIBILITY_OPTIONS = (Object.keys(VISIBILITY_META) as MemoryVisibility[]).map(
  (value) => ({ value, label: VISIBILITY_META[value].label }),
);
