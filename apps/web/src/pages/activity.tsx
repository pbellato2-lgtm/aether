import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Activity, ChevronDown, RotateCcw } from "lucide-react";
import type { ActivityEvent, Paginated } from "@aether/core";
import { api, queryString } from "../lib/api";
import { actionLabel, formatDateTime, relativeTime } from "../lib/format";
import { useApp } from "../app/state";
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Pagination,
  Select,
  Skeleton,
  cn,
} from "../components/ui";

export function ActivityPage() {
  const { workspaceId } = useApp();
  const [action, setAction] = useState("");
  const [resourceType, setResourceType] = useState("");
  const [result, setResult] = useState("");
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ["activity", workspaceId, action, resourceType, result, page],
    queryFn: ({ signal }) =>
      api.get<Paginated<ActivityEvent>>(
        `/api/v1/workspaces/${workspaceId}/activity${queryString({
          action: action || undefined,
          resourceType: resourceType || undefined,
          result: result || undefined,
          page,
          pageSize: 30,
        })}`,
        signal,
      ),
    enabled: Boolean(workspaceId),
    placeholderData: (previous) => previous,
  });

  const rows = query.data?.items ?? [];

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <span className="page-eyebrow">Auditoria</span>
          <h1>Atividade</h1>
          <p className="page-description">
            Registro imutável de ações humanas e de agentes neste workspace.
          </p>
        </div>
        <div className="page-actions">
          <Button
            variant="ghost"
            icon={<RotateCcw size={14} />}
            onClick={() => {
              setAction("");
              setResourceType("");
              setResult("");
              setPage(1);
            }}
          >
            Limpar filtros
          </Button>
        </div>
      </header>

      <div className="toolbar">
        <div className="toolbar-filters">
          <Select
            aria-label="Filtrar por ação"
            value={action}
            onChange={(event) => {
              setAction(event.target.value);
              setPage(1);
            }}
          >
            <option value="">Todas as ações</option>
            <option value="memory.created">Memória criada</option>
            <option value="memory.updated">Memória atualizada</option>
            <option value="memory.trashed">Memória na lixeira</option>
            <option value="memory.conflict_resolved">Conflito resolvido</option>
            <option value="memory.suggestion_approved">Sugestão aprovada</option>
            <option value="project.created">Projeto criado</option>
            <option value="provider.test">Teste de provedor</option>
            <option value="auth.login">Login</option>
          </Select>
          <Select
            aria-label="Filtrar por recurso"
            value={resourceType}
            onChange={(event) => {
              setResourceType(event.target.value);
              setPage(1);
            }}
          >
            <option value="">Todos os recursos</option>
            <option value="memory">Memória</option>
            <option value="memory_conflict">Conflito</option>
            <option value="memory_suggestion">Sugestão</option>
            <option value="project">Projeto</option>
            <option value="workspace">Workspace</option>
            <option value="provider">Provedor</option>
            <option value="api_key">Chave de API</option>
            <option value="user">Usuário</option>
          </Select>
          <Select
            aria-label="Filtrar por resultado"
            value={result}
            onChange={(event) => {
              setResult(event.target.value);
              setPage(1);
            }}
          >
            <option value="">Todos os resultados</option>
            <option value="success">Sucesso</option>
            <option value="failure">Falha</option>
            <option value="partial">Parcial</option>
          </Select>
        </div>
      </div>

      <div className="panel panel-flush">
        {query.isLoading ? (
          <div className="table-loading">
            <Skeleton lines={10} />
          </div>
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<Activity size={22} />}
            title="Nenhum evento"
            description="Ajuste os filtros ou interaja com o workspace para gerar atividade."
          />
        ) : (
          <>
            <div className="activity-table-head">
              <span>Ação</span>
              <span>Ator</span>
              <span>Recurso</span>
              <span>Resultado</span>
              <span>Quando</span>
              <span aria-hidden />
            </div>
            {rows.map((event) => (
              <div key={event.id} className="activity-table-row-wrap">
                <button
                  type="button"
                  className="activity-table-row"
                  onClick={() => setExpanded(expanded === event.id ? null : event.id)}
                >
                  <div>
                    <strong>{actionLabel(event.action)}</strong>
                    <code>{event.action}</code>
                  </div>
                  <div className="activity-actor">
                    <span className={cn("actor-dot", `actor-${event.actorType}`)} />
                    {event.userName ?? event.actorType}
                  </div>
                  <div className="cell-muted">
                    {event.resourceType}
                    {event.resourceId ? ` · ${event.resourceId.slice(0, 8)}` : ""}
                  </div>
                  <div>
                    <Badge
                      tone={
                        event.result === "success"
                          ? "success"
                          : event.result === "failure"
                            ? "danger"
                            : "warning"
                      }
                    >
                      {event.result}
                    </Badge>
                  </div>
                  <div className="cell-muted" title={formatDateTime(event.createdAt)}>
                    {relativeTime(event.createdAt)}
                  </div>
                  <ChevronDown
                    size={15}
                    className={cn("row-expand", expanded === event.id && "is-open")}
                  />
                </button>
                {expanded === event.id ? (
                  <div className="activity-detail">
                    <dl>
                      <div>
                        <dt>Evento</dt>
                        <dd>{event.id}</dd>
                      </div>
                      <div>
                        <dt>Ator</dt>
                        <dd>
                          {event.actorType}
                          {event.userName ? ` · ${event.userName}` : ""}
                        </dd>
                      </div>
                      <div>
                        <dt>Recurso</dt>
                        <dd>
                          {event.resourceType}
                          {event.resourceId ? ` · ${event.resourceId}` : ""}
                        </dd>
                      </div>
                      <div>
                        <dt>Data</dt>
                        <dd>{formatDateTime(event.createdAt)}</dd>
                      </div>
                    </dl>
                    <pre>{JSON.stringify(event.metadata, null, 2)}</pre>
                  </div>
                ) : null}
              </div>
            ))}
            <Pagination
              page={query.data?.page ?? 1}
              totalPages={query.data?.totalPages ?? 1}
              total={query.data?.total ?? 0}
              onPage={setPage}
            />
          </>
        )}
      </div>
    </div>
  );
}
