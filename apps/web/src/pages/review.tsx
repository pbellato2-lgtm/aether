import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  GitCompare,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import type { Memory, MemoryConflict, MemorySuggestion } from "@aether/core";
import { api, errorMessage } from "../lib/api";
import { formatDateTime, relativeTime, truncate } from "../lib/format";
import { useApp, useToast } from "../app/state";
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Input,
  Skeleton,
  Tabs,
  cn,
} from "../components/ui";

export function ReviewPage() {
  const { workspaceId } = useApp();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState("conflicts");

  const conflictsQuery = useQuery({
    queryKey: ["conflicts", workspaceId],
    queryFn: ({ signal }) =>
      api.get<MemoryConflict[]>(`/api/v1/workspaces/${workspaceId}/conflicts`, signal),
    enabled: Boolean(workspaceId),
  });

  const suggestionsQuery = useQuery({
    queryKey: ["suggestions", workspaceId],
    queryFn: ({ signal }) =>
      api.get<MemorySuggestion[]>(`/api/v1/workspaces/${workspaceId}/suggestions`, signal),
    enabled: Boolean(workspaceId),
  });

  const resolveConflict = useMutation({
    mutationFn: ({
      conflictId,
      resolution,
      note,
    }: {
      conflictId: string;
      resolution: "keep_new" | "keep_old" | "keep_both" | "dismiss";
      note?: string;
    }) => api.post(`/api/v1/conflicts/${conflictId}/resolve`, { resolution, note }),
    onSuccess: () => {
      void queryClient.invalidateQueries();
      toast.success("Conflito resolvido");
    },
    onError: (error) => toast.failure(error),
  });

  const resolveSuggestion = useMutation({
    mutationFn: ({
      suggestionId,
      resolution,
    }: {
      suggestionId: string;
      resolution: "approve" | "reject";
    }) => api.post(`/api/v1/suggestions/${suggestionId}/resolve`, { resolution }),
    onSuccess: () => {
      void queryClient.invalidateQueries();
      toast.success("Sugestão resolvida");
    },
    onError: (error) => toast.failure(error),
  });

  const conflictCount = conflictsQuery.data?.length ?? 0;
  const suggestionCount = suggestionsQuery.data?.length ?? 0;

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <span className="page-eyebrow">Qualidade</span>
          <h1>Revisão</h1>
          <p className="page-description">
            Conflitos e sugestões ficam fora do contexto confiável até uma decisão humana.
          </p>
        </div>
      </header>

      <div className="review-summary">
        <div className="review-summary-card">
          <span className="review-icon review-icon-warning">
            <ShieldAlert size={18} />
          </span>
          <div>
            <strong>{conflictCount}</strong>
            <span>conflitos abertos</span>
          </div>
        </div>
        <div className="review-summary-card">
          <span className="review-icon review-icon-violet">
            <Sparkles size={18} />
          </span>
          <div>
            <strong>{suggestionCount}</strong>
            <span>sugestões pendentes</span>
          </div>
        </div>
        <div className="review-summary-copy">
          <p>
            Memórias com conflito aberto ficam com status <strong>precisa de revisão</strong> e não
            aparecem na busca padrão. Resolver é uma decisão explícita, registrada na atividade.
          </p>
        </div>
      </div>

      <Tabs
        items={[
          { id: "conflicts", label: "Conflitos", count: conflictCount },
          { id: "suggestions", label: "Sugestões", count: suggestionCount },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === "conflicts" ? (
        conflictsQuery.isLoading ? (
          <Skeleton lines={8} />
        ) : conflictsQuery.isError ? (
          <ErrorState error={conflictsQuery.error} onRetry={() => void conflictsQuery.refetch()} />
        ) : (conflictsQuery.data?.length ?? 0) === 0 ? (
          <div className="panel">
            <EmptyState
              icon={<Check size={22} />}
              title="Nenhum conflito aberto"
              description="O motor de memória não encontrou contradições pendentes."
            />
          </div>
        ) : (
          <div className="review-list">
            {conflictsQuery.data?.map((conflict) => (
              <ConflictCard
                key={conflict.id}
                conflict={conflict}
                busy={resolveConflict.isPending}
                onResolve={(resolution, note) =>
                  resolveConflict.mutate({ conflictId: conflict.id, resolution, note })
                }
              />
            ))}
          </div>
        )
      ) : suggestionsQuery.isLoading ? (
        <Skeleton lines={8} />
      ) : suggestionsQuery.isError ? (
        <ErrorState error={suggestionsQuery.error} onRetry={() => void suggestionsQuery.refetch()} />
      ) : (suggestionsQuery.data?.length ?? 0) === 0 ? (
        <div className="panel">
          <EmptyState
            icon={<Sparkles size={22} />}
            title="Nenhuma sugestão pendente"
            description="Sugestões criadas por agentes ou pessoas aparecem aqui para aprovação."
          />
        </div>
      ) : (
        <div className="review-list">
          {suggestionsQuery.data?.map((suggestion) => (
            <SuggestionCard
              key={suggestion.id}
              suggestion={suggestion}
              busy={resolveSuggestion.isPending}
              onResolve={(resolution) =>
                resolveSuggestion.mutate({ suggestionId: suggestion.id, resolution })
              }
            />
          ))}
        </div>
      )}
    </div>
  );
}

function useMemory(id: string | null) {
  return useQuery({
    queryKey: ["memory", id, "review"],
    queryFn: ({ signal }) => api.get<{ memory: Memory }>(`/api/v1/memories/${id}`, signal),
    enabled: Boolean(id),
  });
}

function ConflictCard({
  conflict,
  busy,
  onResolve,
}: {
  conflict: MemoryConflict;
  busy: boolean;
  onResolve: (
    resolution: "keep_new" | "keep_old" | "keep_both" | "dismiss",
    note?: string,
  ) => void;
}) {
  const currentQuery = useMemory(conflict.memoryId);
  const previousQuery = useMemory(conflict.conflictingMemoryId);
  const [note, setNote] = useState("");

  const current = currentQuery.data?.memory;
  const previous = previousQuery.data?.memory;

  return (
    <article className="review-card">
      <div className="review-card-head">
        <div className="review-card-badges">
          <Badge
            tone={
              conflict.severity === "high"
                ? "danger"
                : conflict.severity === "medium"
                  ? "warning"
                  : "neutral"
            }
            dot
          >
            severidade {conflict.severity}
          </Badge>
          <Badge tone="warning">aberto</Badge>
          <span className="muted small">{formatDateTime(conflict.createdAt)}</span>
        </div>
        <GitCompare size={17} className="muted" />
      </div>

      <h3>{conflict.reason}</h3>
      <p className="review-details">{conflict.details}</p>

      <div className="compare-grid">
        <CompareSide label="Memória atual" memory={current} loading={currentQuery.isLoading} />
        <div className="compare-divider" aria-hidden>
          <ArrowRight size={16} />
        </div>
        <CompareSide
          label="Memória anterior / conflitante"
          memory={previous}
          loading={previousQuery.isLoading}
        />
      </div>

      <div className="review-note">
        <Input
          value={note}
          placeholder="Nota de resolução (opcional, registrada na auditoria)"
          onChange={(event) => setNote(event.target.value)}
        />
      </div>

      <div className="review-actions">
        <Button size="sm" variant="secondary" disabled={busy} onClick={() => onResolve("keep_new", note)}>
          Manter atual
        </Button>
        <Button size="sm" variant="secondary" disabled={busy} onClick={() => onResolve("keep_old", note)}>
          Manter anterior
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => onResolve("keep_both", note)}>
          Manter ambas
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => onResolve("dismiss", note)}>
          Dispensar
        </Button>
      </div>
    </article>
  );
}

function CompareSide({
  label,
  memory,
  loading,
}: {
  label: string;
  memory: Memory | undefined;
  loading: boolean;
}) {
  return (
    <div className="compare-side">
      <span className="compare-label">{label}</span>
      {loading ? (
        <Skeleton lines={3} />
      ) : memory ? (
        <>
          <Link to={`/memories?edit=${memory.id}`} className="compare-title">
            {memory.title}
          </Link>
          <p>{truncate(memory.content, 360)}</p>
          <div className="compare-meta">
            <Badge>{memory.version > 0 ? `v${memory.version}` : "—"}</Badge>
            <span>{relativeTime(memory.updatedAt)}</span>
            <Badge tone={memory.status === "needs_review" ? "warning" : "success"}>
              {memory.status}
            </Badge>
          </div>
        </>
      ) : (
        <p className="muted small">Não foi possível carregar esta memória.</p>
      )}
    </div>
  );
}

function SuggestionCard({
  suggestion,
  busy,
  onResolve,
}: {
  suggestion: MemorySuggestion;
  busy: boolean;
  onResolve: (resolution: "approve" | "reject") => void;
}) {
  const memoryQuery = useMemory(suggestion.memoryId);
  const memory = memoryQuery.data?.memory;
  const [expanded, setExpanded] = useState(false);

  return (
    <article className="review-card">
      <div className="review-card-head">
        <div className="review-card-badges">
          <Badge tone="violet" dot>
            sugestão
          </Badge>
          <Badge tone="warning">pendente</Badge>
          <span className="muted small">criada {relativeTime(suggestion.createdAt)}</span>
        </div>
        <Sparkles size={17} className="muted" />
      </div>

      <h3>{suggestion.memoryTitle ?? memory?.title ?? "Memória"}</h3>
      <p className="review-details">{suggestion.rationale}</p>

      <div className={cn("suggestion-compare", expanded && "is-expanded")}>
        {memory ? (
          <div className="compare-side">
            <span className="compare-label">Conteúdo atual</span>
            <p>{truncate(memory.content, expanded ? 1200 : 280)}</p>
          </div>
        ) : null}
        <div className="compare-side compare-proposed">
          <span className="compare-label">Conteúdo proposto</span>
          <p>{truncate(suggestion.proposedContent, expanded ? 1600 : 360)}</p>
        </div>
      </div>

      <div className="review-actions">
        <Button size="sm" variant="ghost" onClick={() => setExpanded((current) => !current)}>
          {expanded ? "Recolher" : "Ver conteúdo completo"}
        </Button>
        <div className="review-actions-right">
          <Button
            size="sm"
            variant="ghost"
            icon={<X size={13} />}
            disabled={busy}
            onClick={() => onResolve("reject")}
          >
            Rejeitar
          </Button>
          <Button
            size="sm"
            variant="primary"
            icon={<Check size={13} />}
            disabled={busy}
            onClick={() => onResolve("approve")}
          >
            Aprovar e aplicar
          </Button>
        </div>
      </div>
      {memory ? (
        <Link to={`/memories?edit=${memory.id}`} className="review-open-memory">
          Abrir memória <ArrowRight size={13} />
        </Link>
      ) : null}
    </article>
  );
}
