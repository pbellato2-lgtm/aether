import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Copy,
  Eye,
  Filter,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import type { Memory, MemoryCategory, Paginated, Project } from "@aether/core";
import { api, errorMessage, queryString } from "../lib/api";
import { CATEGORY_META, CATEGORY_OPTIONS, STATUS_OPTIONS } from "../lib/constants";
import { formatDateTime, relativeTime, truncate } from "../lib/format";
import { useApp, useToast } from "../app/state";
import { MemoryDetailModal, MemoryEditor } from "../components/memory";
import {
  Badge,
  Button,
  CategoryBadge,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  IconButton,
  Input,
  Pagination,
  Select,
  Skeleton,
  StatusBadge,
  cn,
} from "../components/ui";

interface FilterState {
  query: string;
  projectId: string;
  category: string;
  status: string;
  sort: string;
  order: string;
  trashed: boolean;
  page: number;
}

const DEFAULT_FILTERS: FilterState = {
  query: "",
  projectId: "",
  category: "",
  status: "",
  sort: "updated",
  order: "desc",
  trashed: false,
  page: 1,
};

export function MemoriesPage() {
  const { workspaceId } = useApp();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorMemory, setEditorMemory] = useState<Memory | null>(null);
  const [detail, setDetail] = useState<Memory | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Memory | null>(null);
  const [purgeTarget, setPurgeTarget] = useState<Memory | null>(null);
  const [purgeText, setPurgeText] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(filters.query.trim()), 280);
    return () => window.clearTimeout(timer);
  }, [filters.query]);

  useEffect(() => {
    setFilters((current) => ({ ...current, page: 1 }));
  }, [debouncedQuery, filters.projectId, filters.category, filters.status, filters.sort, filters.order, filters.trashed]);

  const editId = params.get("edit");
  const newRequested = params.get("new") === "1";

  const projectsQuery = useQuery({
    queryKey: ["projects", workspaceId],
    queryFn: ({ signal }) =>
      api.get<Project[]>(`/api/v1/workspaces/${workspaceId}/projects`, signal),
    enabled: Boolean(workspaceId),
    staleTime: 60_000,
  });

  const editQuery = useQuery({
    queryKey: ["memory", editId, workspaceId],
    queryFn: ({ signal }) =>
      api.get<{ memory: Memory }>(`/api/v1/memories/${editId}`, signal),
    enabled: Boolean(editId),
  });

  useEffect(() => {
    if (newRequested) {
      setEditorMemory(null);
      setEditorOpen(true);
      setParams((current) => {
        const next = new URLSearchParams(current);
        next.delete("new");
        return next;
      }, { replace: true });
    }
  }, [newRequested, setParams]);

  useEffect(() => {
    if (editId && editQuery.data) {
      setEditorMemory(editQuery.data.memory);
      setEditorOpen(true);
      setParams((current) => {
        const next = new URLSearchParams(current);
        next.delete("edit");
        return next;
      }, { replace: true });
    }
  }, [editId, editQuery.data, setParams]);

  const listQuery = useQuery({
    queryKey: ["memories", workspaceId, filters.projectId, filters.category, filters.status, filters.sort, filters.order, filters.trashed, filters.page, debouncedQuery],
    queryFn: ({ signal }) =>
      api.get<Paginated<Memory>>(
        `/api/v1/workspaces/${workspaceId}/memories${queryString({
          query: debouncedQuery || undefined,
          projectId: filters.projectId || undefined,
          category: filters.category || undefined,
          status: filters.status || undefined,
          trashed: filters.trashed || undefined,
          page: filters.page,
          pageSize: 20,
          sort: filters.sort,
          order: filters.order,
        })}`,
        signal,
      ),
    enabled: Boolean(workspaceId),
    placeholderData: (previous) => previous,
  });

  const deleteMutation = useMutation({
    mutationFn: (memory: Memory) => api.delete(`/api/v1/memories/${memory.id}`),
    onSuccess: () => {
      void queryClient.invalidateQueries();
      toast.success("Memória movida para a lixeira");
      setDeleteTarget(null);
    },
    onError: (error) => toast.failure(error),
  });

  const restoreMutation = useMutation({
    mutationFn: (memory: Memory) => api.post(`/api/v1/memories/${memory.id}/restore`),
    onSuccess: () => {
      void queryClient.invalidateQueries();
      toast.success("Memória restaurada");
    },
    onError: (error) => toast.failure(error),
  });

  const purgeMutation = useMutation({
    mutationFn: (memory: Memory) =>
      api.delete(`/api/v1/memories/${memory.id}/purge`, { confirmation: purgeText }),
    onSuccess: () => {
      void queryClient.invalidateQueries();
      toast.success("Memória excluída definitivamente");
      setPurgeTarget(null);
      setPurgeText("");
    },
    onError: (error) => toast.failure(error),
  });

  const activeFilterCount = useMemo(
    () =>
      [
        filters.projectId,
        filters.category,
        filters.status,
        filters.sort !== "updated" ? filters.sort : "",
        filters.trashed ? "trash" : "",
      ].filter(Boolean).length,
    [filters],
  );

  const rows = listQuery.data?.items ?? [];

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <span className="page-eyebrow">Biblioteca</span>
          <h1>Memórias</h1>
          <p className="page-description">
            Conhecimento durável do workspace, com versionamento, revisão e busca híbrida.
          </p>
        </div>
        <div className="page-actions">
          <Button
            variant="secondary"
            icon={<Filter size={15} />}
            onClick={() => setFiltersOpen((current) => !current)}
            className={cn(activeFilterCount > 0 && "button-has-indicator")}
          >
            Filtros{activeFilterCount > 0 ? ` · ${activeFilterCount}` : ""}
          </Button>
          <Button
            variant="primary"
            icon={<Plus size={15} />}
            onClick={() => {
              setEditorMemory(null);
              setEditorOpen(true);
            }}
          >
            Nova memória
          </Button>
        </div>
      </header>

      <div className="toolbar">
        <div className="search-field">
          <Search size={16} />
          <Input
            value={filters.query}
            placeholder="Buscar por título, conteúdo ou tag…"
            aria-label="Buscar memórias"
            onChange={(event) => setFilters({ ...filters, query: event.target.value })}
          />
          {filters.query ? (
            <button
              type="button"
              aria-label="Limpar busca"
              className="search-clear"
              onClick={() => setFilters({ ...filters, query: "" })}
            >
              <X size={14} />
            </button>
          ) : null}
        </div>
        <div className="toolbar-actions">
          <Select
            aria-label="Ordenar memórias"
            value={`${filters.sort}:${filters.order}`}
            onChange={(event) => {
              const [sort, order] = event.target.value.split(":");
              setFilters({ ...filters, sort: sort ?? "updated", order: order ?? "desc" });
            }}
          >
            <option value="updated:desc">Mais recentes</option>
            <option value="created:desc">Criadas recentemente</option>
            <option value="importance:desc">Mais importantes</option>
            <option value="title:asc">Título A–Z</option>
          </Select>
          <Button
            variant={filters.trashed ? "soft" : "ghost"}
            icon={<Trash2 size={14} />}
            onClick={() => setFilters({ ...filters, trashed: !filters.trashed, page: 1 })}
          >
            Lixeira
          </Button>
        </div>
      </div>

      {filtersOpen || activeFilterCount > 0 ? (
        <div className="filter-panel">
          <div className="filter-grid">
            <label className="filter-field">
              <span>Projeto</span>
              <Select
                value={filters.projectId}
                onChange={(event) => setFilters({ ...filters, projectId: event.target.value })}
              >
                <option value="">Todos os projetos</option>
                {(projectsQuery.data ?? []).map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </Select>
            </label>
            <label className="filter-field">
              <span>Categoria</span>
              <Select
                value={filters.category}
                onChange={(event) => setFilters({ ...filters, category: event.target.value })}
              >
                <option value="">Todas</option>
                {CATEGORY_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </label>
            <label className="filter-field">
              <span>Status</span>
              <Select
                value={filters.status}
                onChange={(event) => setFilters({ ...filters, status: event.target.value })}
              >
                <option value="">Todos</option>
                {STATUS_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </label>
            <div className="filter-reset">
              <Button
                variant="ghost"
                size="sm"
                icon={<RotateCcw size={14} />}
                onClick={() => setFilters(DEFAULT_FILTERS)}
              >
                Limpar filtros
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      <div className="panel panel-flush">
        {listQuery.isLoading ? (
          <div className="table-loading">
            <Skeleton lines={8} />
          </div>
        ) : listQuery.isError ? (
          <ErrorState error={listQuery.error} onRetry={() => void listQuery.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<SlidersHorizontal size={22} />}
            title={filters.trashed ? "Lixeira vazia" : "Nenhuma memória encontrada"}
            description={
              debouncedQuery || activeFilterCount > 0
                ? "Ajuste os filtros ou limpe a busca para ver mais resultados."
                : "Crie a primeira memória para começar a construir o contexto dos seus agentes."
            }
            action={
              debouncedQuery || activeFilterCount > 0 ? (
                <Button variant="secondary" onClick={() => setFilters(DEFAULT_FILTERS)}>
                  Limpar filtros
                </Button>
              ) : (
                <Button
                  variant="primary"
                  icon={<Plus size={15} />}
                  onClick={() => {
                    setEditorMemory(null);
                    setEditorOpen(true);
                  }}
                >
                  Nova memória
                </Button>
              )
            }
          />
        ) : (
          <>
            <div className="memory-table-head">
              <span>Memória</span>
              <span>Categoria</span>
              <span>Projeto</span>
              <span>Status</span>
              <span>Atualizada</span>
              <span aria-hidden />
            </div>
            <div className="memory-rows">
              {rows.map((memory) => (
                <div
                  key={memory.id}
                  className={cn("memory-row", memory.deletedAt && "is-trashed")}
                  onClick={() => setDetail(memory)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") setDetail(memory);
                  }}
                >
                  <div className="memory-cell-main">
                    <span
                      className="category-rail"
                      style={{ background: CATEGORY_META[memory.category].color }}
                    />
                    <div>
                      <div className="memory-title-line">
                        <strong>{memory.title}</strong>
                        {memory.pinned ? <Badge tone="info">fixada</Badge> : null}
                        {memory.deletedAt ? <Badge tone="muted">lixeira</Badge> : null}
                      </div>
                      <p>{truncate(memory.content, 170)}</p>
                      <div className="memory-tag-line">
                        {memory.tags.slice(0, 3).map((tag) => (
                          <span key={tag}>#{tag}</span>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div>
                    <CategoryBadge category={memory.category} />
                  </div>
                  <div className="cell-muted">{memory.projectName ?? "—"}</div>
                  <div>
                    <StatusBadge status={memory.status} />
                  </div>
                  <div className="cell-muted" title={formatDateTime(memory.updatedAt)}>
                    {relativeTime(memory.updatedAt)}
                  </div>
                  <div className="row-actions" onClick={(event) => event.stopPropagation()}>
                    <IconButton label="Abrir detalhes" size="sm" onClick={() => setDetail(memory)}>
                      <Eye size={15} />
                    </IconButton>
                    {memory.deletedAt ? (
                      <>
                        <IconButton
                          label="Restaurar memória"
                          size="sm"
                          onClick={() => restoreMutation.mutate(memory)}
                        >
                          <RotateCcw size={15} />
                        </IconButton>
                        <IconButton
                          label="Excluir definitivamente"
                          size="sm"
                          tone="danger"
                          onClick={() => {
                            setPurgeTarget(memory);
                            setPurgeText("");
                          }}
                        >
                          <Trash2 size={15} />
                        </IconButton>
                      </>
                    ) : (
                      <>
                        <IconButton
                          label="Editar memória"
                          size="sm"
                          onClick={() => {
                            setEditorMemory(memory);
                            setEditorOpen(true);
                          }}
                        >
                          <Pencil size={15} />
                        </IconButton>
                        <IconButton
                          label="Copiar conteúdo"
                          size="sm"
                          onClick={async () => {
                            await navigator.clipboard.writeText(memory.content);
                            toast.success("Conteúdo copiado");
                          }}
                        >
                          <Copy size={15} />
                        </IconButton>
                        <IconButton
                          label="Mover para a lixeira"
                          size="sm"
                          tone="danger"
                          onClick={() => setDeleteTarget(memory)}
                        >
                          <Trash2 size={15} />
                        </IconButton>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
            <Pagination
              page={listQuery.data?.page ?? 1}
              totalPages={listQuery.data?.totalPages ?? 1}
              total={listQuery.data?.total ?? 0}
              onPage={(page) => setFilters({ ...filters, page })}
            />
          </>
        )}
      </div>

      <MemoryEditor
        open={editorOpen}
        onClose={() => {
          setEditorOpen(false);
          setEditorMemory(null);
        }}
        memory={editorMemory}
        defaultProjectId={filters.projectId || null}
        onSaved={() => void queryClient.invalidateQueries()}
      />

      <MemoryDetailModal
        open={Boolean(detail)}
        memory={detail}
        onClose={() => setDetail(null)}
        onEdit={(memory) => {
          setDetail(null);
          setEditorMemory(memory);
          setEditorOpen(true);
        }}
        onChanged={() => void queryClient.invalidateQueries()}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Mover para a lixeira?"
        description={
          deleteTarget
            ? `“${deleteTarget.title}” deixará de aparecer em buscas e contexto até ser restaurada.`
            : undefined
        }
        confirmLabel="Mover para a lixeira"
        loading={deleteMutation.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget)}
      />

      <ConfirmDialog
        open={Boolean(purgeTarget)}
        title="Excluir definitivamente?"
        description="Versões, relações, conflitos e embeddings desta memória serão removidos. Não há como desfazer."
        confirmLabel="Excluir para sempre"
        loading={purgeMutation.isPending}
        onCancel={() => {
          setPurgeTarget(null);
          setPurgeText("");
        }}
        onConfirm={() => purgeTarget && purgeMutation.mutate(purgeTarget)}
      >
        <label className="field">
          <span className="field-label">Digite EXCLUIR para confirmar</span>
          <Input value={purgeText} onChange={(event) => setPurgeText(event.target.value)} />
        </label>
        {purgeTarget ? (
          <p className="muted small">
            Alvo: <strong>{purgeTarget.title}</strong>
          </p>
        ) : null}
      </ConfirmDialog>
    </div>
  );
}
