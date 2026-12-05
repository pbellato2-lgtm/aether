import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArchiveRestore,
  ArrowUpRight,
  Brain,
  Check,
  ExternalLink,
  History,
  Link2,
  Pencil,
  ShieldAlert,
  Sparkles,
  Tag,
  Trash2,
  Undo2,
  Wand2,
} from "lucide-react";
import type {
  DuplicateCandidate,
  Memory,
  MemoryAnalysis,
  MemoryCategory,
  MemoryConflict,
  MemorySuggestion,
  MemoryVersion,
  MemoryVisibility,
  Project,
} from "@aether/core";
import { api, ApiError, errorMessage } from "../lib/api";
import { CATEGORY_META, CATEGORY_OPTIONS, VISIBILITY_META, VISIBILITY_OPTIONS } from "../lib/constants";
import { formatDateTime, relativeTime, truncate } from "../lib/format";
import { useApp, useToast } from "../app/state";
import {
  Badge,
  Button,
  CategoryBadge,
  Checkbox,
  ConfirmDialog,
  CopyButton,
  EmptyState,
  Field,
  Input,
  InlineNote,
  Modal,
  Select,
  Skeleton,
  StatusBadge,
  Tabs,
  Textarea,
  cn,
} from "./ui";

interface MemoryEditorProps {
  open: boolean;
  onClose: () => void;
  memory?: Memory | null;
  defaultProjectId?: string | null;
  onSaved?: (memory: Memory) => void;
}

interface EditorState {
  title: string;
  content: string;
  category: MemoryCategory | "";
  projectId: string;
  tags: string;
  importance: number;
  visibility: MemoryVisibility;
  pinned: boolean;
  status: "active" | "needs_review" | "archived";
  allowConflict: boolean;
}

const EMPTY_STATE: EditorState = {
  title: "",
  content: "",
  category: "",
  projectId: "",
  tags: "",
  importance: 3,
  visibility: "private",
  pinned: false,
  status: "active",
  allowConflict: false,
};

function parseTags(value: string): string[] {
  return [
    ...new Set(
      value
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean)
        .slice(0, 20),
    ),
  ];
}

function duplicateCandidates(details: unknown): DuplicateCandidate[] {
  if (!details || typeof details !== "object") return [];
  const record = details as Record<string, unknown>;
  const direct = record.candidates;
  if (Array.isArray(direct)) return direct as DuplicateCandidate[];
  const nested = record.details;
  if (nested && typeof nested === "object" && Array.isArray((nested as Record<string, unknown>).candidates)) {
    return (nested as { candidates: DuplicateCandidate[] }).candidates;
  }
  return [];
}

export function MemoryEditor({ open, onClose, memory, defaultProjectId, onSaved }: MemoryEditorProps) {
  const { workspaceId } = useApp();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<EditorState>(EMPTY_STATE);
  const [analysis, setAnalysis] = useState<MemoryAnalysis | null>(null);
  const [analysisLoading, setAnalysisLoading] = useState(false);
  const [candidates, setCandidates] = useState<DuplicateCandidate[]>([]);
  const [confirmDuplicate, setConfirmDuplicate] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const projectsQuery = useQuery({
    queryKey: ["projects", workspaceId],
    queryFn: ({ signal }) =>
      api.get<Project[]>(`/api/v1/workspaces/${workspaceId}/projects`, signal),
    enabled: Boolean(workspaceId) && open,
    staleTime: 60_000,
  });

  useEffect(() => {
    if (!open) return;
    setAnalysis(null);
    setCandidates([]);
    setConfirmDuplicate(false);
    setFormError(null);
    if (memory) {
      setForm({
        title: memory.title,
        content: memory.content,
        category: memory.category,
        projectId: memory.projectId ?? "",
        tags: memory.tags.join(", "),
        importance: memory.importance,
        visibility: memory.visibility,
        pinned: memory.pinned,
        status: memory.status,
        allowConflict: false,
      });
    } else {
      setForm({ ...EMPTY_STATE, projectId: defaultProjectId ?? "" });
    }
  }, [open, memory, defaultProjectId]);

  const update = <K extends keyof EditorState>(key: K, value: EditorState[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const saveMutation = useMutation({
    mutationFn: async (force: boolean) => {
      if (!workspaceId) throw new Error("Workspace não selecionado.");
      if (!form.content.trim()) throw new Error("Informe o conteúdo da memória.");
      if (form.visibility === "project" && !form.projectId) {
        throw new Error("Memórias com visibilidade de projeto precisam de um projeto.");
      }
      const payload = {
        title: form.title.trim() || undefined,
        content: form.content,
        category: form.category || undefined,
        projectId: form.projectId || null,
        tags: parseTags(form.tags),
        importance: form.importance,
        visibility: form.visibility,
        pinned: form.pinned,
        allowConflict: form.allowConflict,
        ...(memory
          ? {
              status: form.status,
              expectedVersion: memory.version,
            }
          : { confirmCreate: force || confirmDuplicate }),
      };
      if (memory) {
        return api.patch<{ memory: Memory }>(`/api/v1/memories/${memory.id}`, payload);
      }
      return api.post<{ memory: Memory }>(
        `/api/v1/workspaces/${workspaceId}/memories`,
        payload,
      );
    },
    onSuccess: (result) => {
      void queryClient.invalidateQueries();
      toast.success(
        memory ? "Memória atualizada" : "Memória criada",
        result.memory.status === "needs_review"
          ? "A memória ficou marcada para revisão por possível conflito."
          : result.memory.title,
      );
      onSaved?.(result.memory);
      onClose();
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === "DUPLICATE_MEMORY") {
        setCandidates(duplicateCandidates(error.details));
        setFormError("Já existe uma memória muito semelhante. Revise os candidatos antes de decidir.");
        return;
      }
      setFormError(errorMessage(error));
    },
  });

  const analyze = async () => {
    if (!workspaceId) return;
    if (!form.content.trim()) {
      setFormError("Informe o conteúdo para analisar.");
      return;
    }
    setAnalysisLoading(true);
    setFormError(null);
    try {
      const result = await api.post<MemoryAnalysis>(
        `/api/v1/workspaces/${workspaceId}/memories/analyze`,
        {
          content: form.content,
          title: form.title.trim() || undefined,
          category: form.category || undefined,
          tags: parseTags(form.tags),
          projectId: form.projectId || null,
        },
      );
      setAnalysis(result);
    } catch (error) {
      setFormError(errorMessage(error));
    } finally {
      setAnalysisLoading(false);
    }
  };

  const isEditing = Boolean(memory);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEditing ? "Editar memória" : "Nova memória"}
      description={
        isEditing
          ? "As alterações geram uma nova versão e podem exigir revisão de conflitos."
          : "O Aether classifica categoria, tags e conflitos automaticamente; você pode ajustar tudo."
      }
      size="lg"
      footer={
        <>
          <span className="modal-footer-hint">
            {form.content.trim().length > 0
              ? `${form.content.trim().length.toLocaleString("pt-BR")} caracteres`
              : "Conteúdo obrigatório"}
          </span>
          <div className="modal-footer-actions">
            <Button variant="ghost" onClick={onClose} disabled={saveMutation.isPending}>
              Cancelar
            </Button>
            <Button variant="soft" onClick={analyze} loading={analysisLoading}>
              Analisar
            </Button>
            <Button
              variant="primary"
              loading={saveMutation.isPending}
              onClick={() => {
                setFormError(null);
                saveMutation.mutate(confirmDuplicate);
              }}
            >
              {isEditing ? "Salvar alterações" : "Criar memória"}
            </Button>
          </div>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Título" optional hint="Se vazio, o Aether gera um título a partir do conteúdo.">
          <Input
            value={form.title}
            maxLength={160}
            placeholder="Ex.: Decisão de arquitetura do índice vetorial"
            onChange={(event) => update("title", event.target.value)}
          />
        </Field>

        <Field label="Conteúdo" hint="Texto que será recuperado por busca híbrida e contexto.">
          <Textarea
            value={form.content}
            rows={9}
            maxLength={20_000}
            placeholder="Registre o fato, decisão, procedimento ou preferência que deve persistir entre agentes…"
            onChange={(event) => {
              update("content", event.target.value);
              setAnalysis(null);
            }}
          />
        </Field>

        <div className="form-row form-row-3">
          <Field label="Categoria">
            <Select
              value={form.category}
              onChange={(event) => update("category", event.target.value as MemoryCategory | "")}
            >
              <option value="">Automática</option>
              {CATEGORY_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Projeto" optional>
            <Select
              value={form.projectId}
              onChange={(event) => update("projectId", event.target.value)}
            >
              <option value="">Sem projeto</option>
              {(projectsQuery.data ?? []).map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Visibilidade">
            <Select
              value={form.visibility}
              onChange={(event) => update("visibility", event.target.value as MemoryVisibility)}
            >
              {VISIBILITY_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <div className="form-row">
          <Field label="Tags" optional hint="Separadas por vírgula, até 20.">
            <Input
              value={form.tags}
              placeholder="arquitetura, postgres, decisão"
              onChange={(event) => update("tags", event.target.value)}
            />
          </Field>
          {isEditing ? (
            <Field label="Status">
              <Select
                value={form.status}
                onChange={(event) =>
                  update("status", event.target.value as EditorState["status"])
                }
              >
                <option value="active">Ativa</option>
                <option value="needs_review">Precisa de revisão</option>
                <option value="archived">Arquivada</option>
              </Select>
            </Field>
          ) : null}
        </div>

        <div className="form-row form-row-2">
          <div className="field">
            <span className="field-label">Importância</span>
            <div className="segmented" role="group" aria-label="Importância">
              {[1, 2, 3, 4, 5].map((value) => (
                <button
                  key={value}
                  type="button"
                  className={cn("segment", form.importance === value && "is-active")}
                  onClick={() => update("importance", value)}
                >
                  {value}
                </button>
              ))}
            </div>
            <span className="field-hint">
              {form.importance <= 2
                ? "Baixa: contexto acessório."
                : form.importance === 3
                  ? "Normal: contexto útil recorrente."
                  : form.importance === 4
                    ? "Alta: deve aparecer no contexto sempre que possível."
                    : "Crítica: regra ou decisão que não pode ser perdida."}
            </span>
          </div>
          <div className="field">
            <span className="field-label">Opções</span>
            <div className="checkbox-stack">
              <Checkbox
                label="Fixar no topo"
                description="Memórias fixadas ganham prioridade no contexto."
                checked={form.pinned}
                onChange={(event) => update("pinned", event.target.checked)}
              />
              {isEditing ? (
                <Checkbox
                  label="Permitir gravar mesmo com conflito"
                  description="Marca a memória para revisão em vez de bloquear."
                  checked={form.allowConflict}
                  onChange={(event) => update("allowConflict", event.target.checked)}
                />
              ) : null}
            </div>
          </div>
        </div>

        {formError ? <InlineNote tone="danger">{formError}</InlineNote> : null}

        {candidates.length > 0 ? (
          <div className="analysis-panel">
            <h4>Memórias semelhantes</h4>
            <div className="analysis-list">
              {candidates.map((candidate) => (
                <div key={candidate.memoryId} className="analysis-item">
                  <div>
                    <strong>{candidate.title}</strong>
                    <span>{candidate.reason}</span>
                  </div>
                  <Badge tone={candidate.score >= 0.92 ? "warning" : "neutral"}>
                    {Math.round(candidate.score * 100)}% similar
                  </Badge>
                </div>
              ))}
            </div>
            <div className="analysis-actions">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setConfirmDuplicate(true);
                  saveMutation.mutate(true);
                }}
                loading={saveMutation.isPending}
              >
                Criar mesmo assim
              </Button>
            </div>
          </div>
        ) : null}

        {analysis ? (
          <div className="analysis-panel">
            <div className="analysis-head">
              <h4>
                <Wand2 size={15} /> Análise antes de salvar
              </h4>
              <Button size="sm" variant="ghost" onClick={() => setAnalysis(null)}>
                Limpar
              </Button>
            </div>
            <div className="analysis-facts">
              <div>
                <span>Categoria sugerida</span>
                <CategoryBadge category={analysis.category} />
              </div>
              <div>
                <span>Título sugerido</span>
                <strong>{analysis.title}</strong>
              </div>
              <div>
                <span>Tags sugeridas</span>
                <div className="tag-list">
                  {analysis.tags.length === 0 ? <em>nenhuma</em> : null}
                  {analysis.tags.map((tag) => (
                    <Badge key={tag}>{tag}</Badge>
                  ))}
                </div>
              </div>
              {analysis.safetyFlags.length > 0 ? (
                <div>
                  <span>Alertas de segurança</span>
                  <div className="tag-list">
                    {analysis.safetyFlags.map((flag) => (
                      <Badge key={flag} tone="danger">
                        {flag}
                      </Badge>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
            {analysis.duplicateCandidates.length > 0 ? (
              <div className="analysis-list">
                <span className="analysis-subtitle">Duplicatas potenciais</span>
                {analysis.duplicateCandidates.map((candidate) => (
                  <div key={candidate.memoryId} className="analysis-item">
                    <div>
                      <strong>{candidate.title}</strong>
                      <span>{candidate.reason}</span>
                    </div>
                    <Badge tone="warning">{Math.round(candidate.score * 100)}%</Badge>
                  </div>
                ))}
              </div>
            ) : null}
            {analysis.conflicts.length > 0 ? (
              <div className="analysis-list">
                <span className="analysis-subtitle">Conflitos potenciais</span>
                {analysis.conflicts.map((conflict) => (
                  <div key={conflict.memoryId} className="analysis-item">
                    <div>
                      <strong>{conflict.title}</strong>
                      <span>{conflict.reason}</span>
                    </div>
                    <Badge tone="danger">{conflict.severity}</Badge>
                  </div>
                ))}
              </div>
            ) : null}
            {analysis.suggestedActions.length > 0 ? (
              <p className="analysis-footnote">
                Ações sugeridas: {analysis.suggestedActions.join(", ")}.
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </Modal>
  );
}

interface MemoryDetailData {
  memory: Memory;
  versions: MemoryVersion[];
  conflicts: MemoryConflict[];
  related: Array<{
    relationId: string;
    relationType: "related" | "supersedes" | "derived_from";
    memory: Memory;
  }>;
  canEdit: boolean;
  canDelete: boolean;
}

interface PermissionsData {
  visibility: Memory["visibility"];
  owner: { id: string; name: string; email: string };
  workspaceRole: string;
  project: { id: string; name: string; visibility: string } | null;
  projectMembers: Array<{ userId: string; name: string; email: string; role: string }>;
  workspaceMemberCount: number;
  canEdit: boolean;
  canDelete: boolean;
  ownApiKeys: Array<{ id: string; name: string; scopes: string[]; lastUsedAt: string | null }>;
  explanation: string;
}

export function MemoryDetailModal({
  open,
  memory,
  onClose,
  onEdit,
  onChanged,
}: {
  open: boolean;
  memory: Memory | null;
  onClose: () => void;
  onEdit?: (memory: Memory) => void;
  onChanged?: () => void;
}) {
  const { workspaceId } = useApp();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState("content");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmPurge, setConfirmPurge] = useState(false);
  const [purgeText, setPurgeText] = useState("");
  const [relationTo, setRelationTo] = useState("");
  const [relationType, setRelationType] = useState<"related" | "supersedes" | "derived_from">(
    "related",
  );
  const [suggestionContent, setSuggestionContent] = useState("");
  const [suggestionRationale, setSuggestionRationale] = useState("");

  const memoryId = memory?.id ?? null;
  const deleted = Boolean(memory?.deletedAt);

  const detailQuery = useQuery({
    queryKey: ["memory", memoryId, workspaceId],
    queryFn: ({ signal }) =>
      api.get<MemoryDetailData>(`/api/v1/memories/${memoryId}`, signal),
    enabled: open && Boolean(memoryId) && !deleted,
  });

  const permissionsQuery = useQuery({
    queryKey: ["memory-permissions", memoryId],
    queryFn: ({ signal }) =>
      api.get<PermissionsData>(`/api/v1/memories/${memoryId}/permissions`, signal),
    enabled: open && Boolean(memoryId) && !deleted && tab === "permissions",
  });

  const allMemoriesQuery = useQuery({
    queryKey: ["memory-options", workspaceId],
    queryFn: ({ signal }) =>
      api.get<{ items: Memory[] }>(
        `/api/v1/workspaces/${workspaceId}/memories?page=1&pageSize=100&sort=updated&order=desc`,
        signal,
      ),
    enabled: open && Boolean(workspaceId) && tab === "relations" && !deleted,
  });

  useEffect(() => {
    if (!open) {
      setTab("content");
      setConfirmDelete(false);
      setConfirmPurge(false);
      setPurgeText("");
      setRelationTo("");
      setSuggestionContent("");
      setSuggestionRationale("");
    } else if (memory) {
      setSuggestionContent(memory.content);
    }
  }, [open, memory]);

  const refresh = () => {
    void queryClient.invalidateQueries();
    onChanged?.();
  };

  const deleteMutation = useMutation({
    mutationFn: () => api.delete(`/api/v1/memories/${memoryId}`),
    onSuccess: () => {
      refresh();
      toast.success("Memória movida para a lixeira");
      setConfirmDelete(false);
      onClose();
    },
    onError: (error) => toast.failure(error),
  });

  const restoreMutation = useMutation({
    mutationFn: () => api.post(`/api/v1/memories/${memoryId}/restore`),
    onSuccess: () => {
      refresh();
      toast.success("Memória restaurada");
      onClose();
    },
    onError: (error) => toast.failure(error),
  });

  const purgeMutation = useMutation({
    mutationFn: () =>
      api.delete(`/api/v1/memories/${memoryId}/purge`, { confirmation: purgeText }),
    onSuccess: () => {
      refresh();
      toast.success("Memória excluída definitivamente");
      setConfirmPurge(false);
      onClose();
    },
    onError: (error) => toast.failure(error),
  });

  const restoreVersionMutation = useMutation({
    mutationFn: (version: number) =>
      api.post(`/api/v1/memories/${memoryId}/versions/${version}/restore`),
    onSuccess: () => {
      refresh();
      void detailQuery.refetch();
      toast.success("Versão restaurada");
    },
    onError: (error) => toast.failure(error),
  });

  const addRelationMutation = useMutation({
    mutationFn: () =>
      api.post(`/api/v1/memories/${memoryId}/relations`, {
        toMemoryId: relationTo,
        relationType,
      }),
    onSuccess: () => {
      refresh();
      setRelationTo("");
      toast.success("Relação criada");
    },
    onError: (error) => toast.failure(error),
  });

  const removeRelationMutation = useMutation({
    mutationFn: (relationId: string) =>
      api.delete(`/api/v1/memories/${memoryId}/relations/${relationId}`),
    onSuccess: () => {
      refresh();
      toast.success("Relação removida");
    },
    onError: (error) => toast.failure(error),
  });

  const resolveConflictMutation = useMutation({
    mutationFn: ({
      conflictId,
      resolution,
    }: {
      conflictId: string;
      resolution: "keep_new" | "keep_old" | "keep_both" | "dismiss";
    }) => api.post(`/api/v1/conflicts/${conflictId}/resolve`, { resolution }),
    onSuccess: () => {
      refresh();
      toast.success("Conflito resolvido");
    },
    onError: (error) => toast.failure(error),
  });

  const createSuggestionMutation = useMutation({
    mutationFn: () =>
      api.post(`/api/v1/memories/${memoryId}/suggestions`, {
        proposedContent: suggestionContent,
        rationale: suggestionRationale,
      }),
    onSuccess: () => {
      refresh();
      setSuggestionRationale("");
      toast.success("Sugestão criada", "Ela precisa ser aprovada na página de Revisão.");
    },
    onError: (error) => toast.failure(error),
  });

  const resolveSuggestionMutation = useMutation({
    mutationFn: ({
      suggestionId,
      resolution,
    }: {
      suggestionId: string;
      resolution: "approve" | "reject";
    }) => api.post(`/api/v1/suggestions/${suggestionId}/resolve`, { resolution }),
    onSuccess: () => {
      refresh();
      toast.success("Sugestão resolvida");
    },
    onError: (error) => toast.failure(error),
  });

  if (!memory) return null;
  const detail = detailQuery.data;
  const current = detail?.memory ?? memory;
  const canEdit = detail?.canEdit ?? true;
  const tabs = [
    { id: "content", label: "Conteúdo" },
    { id: "versions", label: "Versões", count: detail?.versions.length },
    { id: "relations", label: "Relações", count: detail?.related.length },
    { id: "conflicts", label: "Conflitos", count: detail?.conflicts.length },
    { id: "suggestions", label: "Sugestões" },
    { id: "permissions", label: "Permissões" },
  ];

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={
          <span className="modal-title-with-badge">
            <CategoryBadge category={current.category} />
            {current.title}
          </span>
        }
        description={
          <span className="detail-subtitle">
            {current.projectName ? `${current.projectName} · ` : ""}
            Atualizada {relativeTime(current.updatedAt)} · v{current.version}
            {current.deletedAt ? " · na lixeira" : ""}
          </span>
        }
        size="xl"
        variant="drawer"
        footer={
          <div className="detail-footer">
            <div className="detail-footer-meta">
              <StatusBadge status={current.status} />
              <Badge tone="neutral">
                {VISIBILITY_META[current.visibility].label}
              </Badge>
              {current.pinned ? <Badge tone="info">Fixada</Badge> : null}
            </div>
            <div className="modal-footer-actions">
              {current.deletedAt ? (
                <>
                  <Button
                    variant="ghost"
                    icon={<Trash2 size={15} />}
                    onClick={() => setConfirmPurge(true)}
                  >
                    Excluir definitivamente
                  </Button>
                  <Button
                    variant="primary"
                    icon={<Undo2 size={15} />}
                    loading={restoreMutation.isPending}
                    onClick={() => restoreMutation.mutate()}
                  >
                    Restaurar
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    variant="ghost"
                    icon={<Trash2 size={15} />}
                    onClick={() => setConfirmDelete(true)}
                    disabled={!canEdit}
                  >
                    Excluir
                  </Button>
                  <Button
                    variant="primary"
                    icon={<Pencil size={15} />}
                    onClick={() => {
                      onEdit?.(current);
                      onClose();
                    }}
                    disabled={!canEdit}
                  >
                    Editar memória
                  </Button>
                </>
              )}
            </div>
          </div>
        }
      >
        {current.deletedAt ? (
          <div className="detail-deleted">
            <InlineNote tone="warning" title="Esta memória está na lixeira">
              Ela não aparece em buscas nem no contexto até ser restaurada. A exclusão
              definitiva é irreversível.
            </InlineNote>
            <pre className="memory-content">{current.content}</pre>
          </div>
        ) : detailQuery.isLoading ? (
          <Skeleton lines={8} />
        ) : detailQuery.isError ? (
          <InlineNote tone="danger">{errorMessage(detailQuery.error)}</InlineNote>
        ) : detail ? (
          <>
            <Tabs items={tabs} value={tab} onChange={setTab} />
            {tab === "content" ? (
              <MemoryContentView memory={detail.memory} detail={detail} />
            ) : null}
            {tab === "versions" ? (
              <div className="version-list">
                {detail.versions.length === 0 ? (
                  <EmptyState title="Nenhuma versão" compact />
                ) : (
                  detail.versions.map((version) => (
                    <div key={version.id} className="version-item">
                      <div className="version-marker">
                        <History size={15} />
                      </div>
                      <div className="version-body">
                        <div className="version-head">
                          <strong>v{version.version}</strong>
                          <Badge tone="neutral">{version.changeType}</Badge>
                          <span>{formatDateTime(version.createdAt)}</span>
                        </div>
                        <p className="version-title">{version.title}</p>
                        <p className="version-note">
                          {version.changeNote ?? "Sem nota de alteração."}
                          {version.changedByName ? ` · ${version.changedByName}` : ""}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={<ArchiveRestore size={14} />}
                        disabled={version.version === detail.memory.version || !canEdit}
                        loading={restoreVersionMutation.isPending}
                        onClick={() => restoreVersionMutation.mutate(version.version)}
                      >
                        Restaurar
                      </Button>
                    </div>
                  ))
                )}
              </div>
            ) : null}
            {tab === "relations" ? (
              <div className="relation-panel">
                <div className="relation-add">
                  <Select
                    value={relationTo}
                    onChange={(event) => setRelationTo(event.target.value)}
                  >
                    <option value="">Selecione uma memória…</option>
                    {(allMemoriesQuery.data?.items ?? [])
                      .filter((item) => item.id !== current.id && !item.deletedAt)
                      .map((item) => (
                        <option key={item.id} value={item.id}>
                          {truncate(item.title, 80)}
                        </option>
                      ))}
                  </Select>
                  <Select
                    value={relationType}
                    onChange={(event) =>
                      setRelationType(
                        event.target.value as "related" | "supersedes" | "derived_from",
                      )
                    }
                  >
                    <option value="related">Relacionada</option>
                    <option value="supersedes">Substitui</option>
                    <option value="derived_from">Derivada de</option>
                  </Select>
                  <Button
                    variant="secondary"
                    icon={<Link2 size={14} />}
                    disabled={!relationTo || !canEdit}
                    loading={addRelationMutation.isPending}
                    onClick={() => addRelationMutation.mutate()}
                  >
                    Relacionar
                  </Button>
                </div>
                {detail.related.length === 0 ? (
                  <EmptyState
                    title="Nenhuma relação"
                    description="Conecte memórias que se substituem, derivam ou se complementam."
                    compact
                  />
                ) : (
                  <div className="relation-list">
                    {detail.related.map((relation) => (
                      <div key={relation.relationId} className="relation-item">
                        <div>
                          <Badge tone="violet">{relation.relationType}</Badge>
                          <strong>{relation.memory.title}</strong>
                          <span>{truncate(relation.memory.content, 140)}</span>
                        </div>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={!canEdit}
                          onClick={() => removeRelationMutation.mutate(relation.relationId)}
                        >
                          Remover
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : null}
            {tab === "conflicts" ? (
              <div className="conflict-list">
                {detail.conflicts.length === 0 ? (
                  <EmptyState
                    title="Nenhum conflito"
                    description="Esta memória não tem conflitos registrados."
                    compact
                  />
                ) : (
                  detail.conflicts.map((conflict) => (
                    <div key={conflict.id} className="conflict-card">
                      <div className="conflict-head">
                        <Badge
                          tone={
                            conflict.severity === "high"
                              ? "danger"
                              : conflict.severity === "medium"
                                ? "warning"
                                : "neutral"
                          }
                        >
                          {conflict.severity}
                        </Badge>
                        <Badge tone={conflict.status === "open" ? "warning" : "success"}>
                          {conflict.status}
                        </Badge>
                        <span>{formatDateTime(conflict.createdAt)}</span>
                      </div>
                      <p>{conflict.reason}</p>
                      <small>{conflict.details}</small>
                      {conflict.status === "open" ? (
                        <div className="conflict-actions">
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() =>
                              resolveConflictMutation.mutate({
                                conflictId: conflict.id,
                                resolution: "keep_new",
                              })
                            }
                          >
                            Manter esta
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() =>
                              resolveConflictMutation.mutate({
                                conflictId: conflict.id,
                                resolution: "keep_old",
                              })
                            }
                          >
                            Manter anterior
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              resolveConflictMutation.mutate({
                                conflictId: conflict.id,
                                resolution: "keep_both",
                              })
                            }
                          >
                            Manter ambas
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  ))
                )}
              </div>
            ) : null}
            {tab === "suggestions" ? (
              <div className="suggestion-panel">
                <div className="suggestion-form">
                  <Field label="Sugerir novo conteúdo" hint="A alteração só é aplicada após aprovação humana.">
                    <Textarea
                      rows={5}
                      value={suggestionContent}
                      onChange={(event) => setSuggestionContent(event.target.value)}
                    />
                  </Field>
                  <Field label="Justificativa">
                    <Input
                      value={suggestionRationale}
                      placeholder="Por que esta atualização é necessária?"
                      onChange={(event) => setSuggestionRationale(event.target.value)}
                    />
                  </Field>
                  <Button
                    variant="secondary"
                    icon={<Sparkles size={14} />}
                    disabled={
                      !canEdit ||
                      suggestionContent.trim().length === 0 ||
                      suggestionRationale.trim().length < 3 ||
                      suggestionContent.trim() === current.content.trim()
                    }
                    loading={createSuggestionMutation.isPending}
                    onClick={() => createSuggestionMutation.mutate()}
                  >
                    Enviar sugestão
                  </Button>
                </div>
                <p className="muted small">
                  As sugestões pendentes aparecem em <strong>Revisão</strong>. Consulte a página
                  para aprovar ou rejeitar.
                </p>
              </div>
            ) : null}
            {tab === "permissions" ? (
              <div className="permissions-panel">
                {permissionsQuery.isLoading ? <Skeleton lines={5} /> : null}
                {permissionsQuery.data ? (
                  <>
                    <p>{permissionsQuery.data.explanation}</p>
                    <dl className="meta-grid">
                      <div>
                        <dt>Proprietário</dt>
                        <dd>
                          {permissionsQuery.data.owner.name} · {permissionsQuery.data.owner.email}
                        </dd>
                      </div>
                      <div>
                        <dt>Seu papel</dt>
                        <dd>{permissionsQuery.data.workspaceRole}</dd>
                      </div>
                      <div>
                        <dt>Visibilidade</dt>
                        <dd>{VISIBILITY_META[permissionsQuery.data.visibility].label}</dd>
                      </div>
                      <div>
                        <dt>Projeto</dt>
                        <dd>{permissionsQuery.data.project?.name ?? "Sem projeto"}</dd>
                      </div>
                      <div>
                        <dt>Membros do workspace</dt>
                        <dd>{permissionsQuery.data.workspaceMemberCount}</dd>
                      </div>
                      <div>
                        <dt>Chaves com acesso</dt>
                        <dd>{permissionsQuery.data.ownApiKeys.length}</dd>
                      </div>
                    </dl>
                    {permissionsQuery.data.projectMembers.length > 0 ? (
                      <div className="permissions-members">
                        <h4>Membros do projeto</h4>
                        {permissionsQuery.data.projectMembers.map((member) => (
                          <div key={member.userId} className="permission-member">
                            <span>{member.name}</span>
                            <Badge>{member.role}</Badge>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </>
                ) : null}
              </div>
            ) : null}
          </>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={confirmDelete}
        title="Mover memória para a lixeira?"
        description={`“${current.title}” deixará de aparecer em buscas e contexto. Você poderá restaurá-la depois.`}
        confirmLabel="Mover para a lixeira"
        loading={deleteMutation.isPending}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => deleteMutation.mutate()}
      />

      <Modal
        open={confirmPurge}
        onClose={() => setConfirmPurge(false)}
        title="Excluir definitivamente"
        description="Esta ação é irreversível e remove versões, conflitos, relações e embeddings."
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmPurge(false)}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              disabled={purgeText !== "EXCLUIR"}
              loading={purgeMutation.isPending}
              onClick={() => purgeMutation.mutate()}
            >
              Excluir para sempre
            </Button>
          </>
        }
      >
        <Field label="Digite EXCLUIR para confirmar">
          <Input value={purgeText} onChange={(event) => setPurgeText(event.target.value)} />
        </Field>
      </Modal>
    </>
  );
}

function MemoryContentView({ memory, detail }: { memory: Memory; detail: MemoryDetailData }) {
  return (
    <div className="memory-content-view">
      <div className="memory-toolbar">
        <div className="tag-list">
          {memory.tags.length === 0 ? (
            <span className="muted small">Sem tags</span>
          ) : (
            memory.tags.map((tag) => (
              <span key={tag} className="tag">
                <Tag size={11} /> {tag}
              </span>
            ))
          )}
        </div>
        <CopyButton value={memory.content} label="Copiar conteúdo" />
      </div>
      <pre className="memory-content">{memory.content}</pre>
      <div className="memory-meta-grid">
        <div>
          <span>Categoria</span>
          <strong>{CATEGORY_META[memory.category].label}</strong>
        </div>
        <div>
          <span>Importância</span>
          <strong>{memory.importance} / 5</strong>
        </div>
        <div>
          <span>Origem</span>
          <strong>{memory.sourceType}</strong>
        </div>
        <div>
          <span>Verificação</span>
          <strong>{memory.verification}</strong>
        </div>
        <div>
          <span>Confiança</span>
          <strong>{Math.round(memory.confidence * 100)}%</strong>
        </div>
        <div>
          <span>Embedding</span>
          <strong>{memory.embeddingStatus ?? "—"}</strong>
        </div>
        <div>
          <span>Criada</span>
          <strong>{formatDateTime(memory.createdAt)}</strong>
        </div>
        <div>
          <span>Atualizada</span>
          <strong>{formatDateTime(memory.updatedAt)}</strong>
        </div>
      </div>
      {Object.keys(memory.metadata).length > 0 ? (
        <div className="memory-metadata">
          <h4>Metadados</h4>
          <pre>{JSON.stringify(memory.metadata, null, 2)}</pre>
        </div>
      ) : null}
      <div className="memory-detail-links">
        <span>
          <Brain size={14} /> {detail.versions.length} versões
        </span>
        <span>
          <Link2 size={14} /> {detail.related.length} relações
        </span>
        <span>
          <ShieldAlert size={14} /> {detail.conflicts.filter((item) => item.status === "open").length}{" "}
          conflitos abertos
        </span>
      </div>
    </div>
  );
}
