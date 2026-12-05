import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Bot,
  Boxes,
  Code2,
  Copy,
  Database,
  Download,
  Globe,
  Layers,
  ListChecks,
  Palette,
  Pencil,
  Plus,
  Rocket,
  Sparkles,
  Star,
  Terminal,
  Trash2,
  Users,
  Wand2,
} from "lucide-react";
import type {
  ContextSnapshot,
  ContextResult,
  Memory,
  MemoryConflict,
  Paginated,
  Project,
  ProjectContextSummary,
  ProjectMember,
} from "@aether/core";
import { api, errorMessage, queryString } from "../lib/api";
import { CATEGORY_META } from "../lib/constants";
import {
  copyText,
  downloadText,
  formatDateTime,
  formatNumber,
  relativeTime,
  truncate,
} from "../lib/format";
import { useApp, useToast } from "../app/state";
import { MemoryDetailModal, MemoryEditor } from "../components/memory";
import { ProjectEditor } from "../components/project";
import {
  Badge,
  Button,
  CategoryBadge,
  ConfirmDialog,
  CopyButton,
  EmptyState,
  ErrorState,
  Field,
  Input,
  InlineNote,
  Modal,
  Select,
  Skeleton,
  Tabs,
  Textarea,
  cn,
} from "../components/ui";

const PROJECT_ICONS: Record<string, React.ReactNode> = {
  layers: <Layers size={18} />,
  code: <Code2 size={18} />,
  sparkles: <Sparkles size={18} />,
  rocket: <Rocket size={18} />,
  bot: <Bot size={18} />,
  book: <BookOpen size={18} />,
  database: <Database size={18} />,
  palette: <Palette size={18} />,
  terminal: <Terminal size={18} />,
  globe: <Globe size={18} />,
};

function ProjectGlyph({ project, size = "md" }: { project: Project; size?: "sm" | "md" | "lg" }) {
  return (
    <span
      className={cn("project-glyph", `project-glyph-${size}`)}
      style={{ ["--project-color" as string]: project.color }}
    >
      {PROJECT_ICONS[project.icon] ?? <Boxes size={18} />}
    </span>
  );
}

export function ProjectsPage() {
  const { workspaceId, workspace } = useApp();
  const [params, setParams] = useSearchParams();
  const queryClient = useQueryClient();
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<Project | null>(null);
  const [includeArchived, setIncludeArchived] = useState(false);

  const projectsQuery = useQuery({
    queryKey: ["projects", workspaceId, includeArchived],
    queryFn: ({ signal }) =>
      api.get<Project[]>(
        `/api/v1/workspaces/${workspaceId}/projects${queryString({
          includeArchived: includeArchived || undefined,
        })}`,
        signal,
      ),
    enabled: Boolean(workspaceId),
  });

  useEffect(() => {
    if (params.get("new") === "1") {
      setEditing(null);
      setEditorOpen(true);
      setParams((current) => {
        const next = new URLSearchParams(current);
        next.delete("new");
        return next;
      }, { replace: true });
    }
  }, [params, setParams]);

  const projects = projectsQuery.data ?? [];
  const active = projects.filter((project) => !project.archivedAt);
  const archived = projects.filter((project) => project.archivedAt);

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <span className="page-eyebrow">Contextos</span>
          <h1>Projetos</h1>
          <p className="page-description">
            Separe memórias por iniciativa e transfira contexto consolidado entre agentes.
          </p>
        </div>
        <div className="page-actions">
          <Button
            variant="ghost"
            icon={<Archive size={15} />}
            onClick={() => setIncludeArchived((current) => !current)}
          >
            {includeArchived ? "Ocultar arquivados" : "Mostrar arquivados"}
          </Button>
          <Button
            variant="primary"
            icon={<Plus size={15} />}
            onClick={() => {
              setEditing(null);
              setEditorOpen(true);
            }}
          >
            Novo projeto
          </Button>
        </div>
      </header>

      {projectsQuery.isLoading ? (
        <div className="project-grid">
          {[0, 1, 2].map((item) => (
            <div className="project-card" key={item}>
              <Skeleton lines={5} />
            </div>
          ))}
        </div>
      ) : projectsQuery.isError ? (
        <ErrorState error={projectsQuery.error} onRetry={() => void projectsQuery.refetch()} />
      ) : projects.length === 0 ? (
        <div className="panel">
          <EmptyState
            icon={<Layers size={22} />}
            title="Nenhum projeto ainda"
            description={`Crie o primeiro projeto de ${workspace?.name ?? "seu workspace"} para organizar memórias e contexto.`}
            action={
              <Button
                variant="primary"
                icon={<Plus size={15} />}
                onClick={() => {
                  setEditing(null);
                  setEditorOpen(true);
                }}
              >
                Criar projeto
              </Button>
            }
          />
        </div>
      ) : (
        <>
          <div className="project-grid">
            {active.map((project) => (
              <Link key={project.id} to={`/projects/${project.id}`} className="project-card">
                <div className="project-card-head">
                  <ProjectGlyph project={project} />
                  <div className="project-card-title">
                    <strong>{project.name}</strong>
                    <span>{project.visibility === "members" ? "Somente membros" : "Todo o workspace"}</span>
                  </div>
                  <ArrowRight size={15} className="project-card-arrow" />
                </div>
                <p>{project.description || "Sem descrição."}</p>
                <div className="project-card-tags">
                  {project.tags.slice(0, 3).map((tag) => (
                    <span key={tag}>#{tag}</span>
                  ))}
                </div>
                <div className="project-card-foot">
                  <span>{formatNumber(project.memoryCount ?? 0)} memórias</span>
                  <span>Atualizado {relativeTime(project.updatedAt)}</span>
                </div>
              </Link>
            ))}
          </div>

          {archived.length > 0 && includeArchived ? (
            <section className="panel">
              <div className="panel-head">
                <div>
                  <h2>Projetos arquivados</h2>
                  <p>Somente consulta até serem reativados na edição.</p>
                </div>
              </div>
              <div className="archived-list">
                {archived.map((project) => (
                  <div key={project.id} className="archived-row">
                    <ProjectGlyph project={project} size="sm" />
                    <div>
                      <strong>{project.name}</strong>
                      <span>Arquivado em {formatDateTime(project.archivedAt)}</span>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={<Pencil size={13} />}
                      onClick={() => {
                        setEditing(project);
                        setEditorOpen(true);
                      }}
                    >
                      Editar
                    </Button>
                  </div>
                ))}
              </div>
            </section>
          ) : null}
        </>
      )}

      <ProjectEditor
        open={editorOpen}
        onClose={() => {
          setEditorOpen(false);
          setEditing(null);
        }}
        project={editing}
        onSaved={() => void queryClient.invalidateQueries()}
      />
    </div>
  );
}

interface ProjectBundle {
  summary: ProjectContextSummary;
  latestSnapshot: ContextSnapshot | null;
}

export function ProjectDetailPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const { workspaceId, workspace } = useApp();
  const toast = useToast();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [tab, setTab] = useState("context");
  const [editorOpen, setEditorOpen] = useState(false);
  const [editProject, setEditProject] = useState<Project | null>(null);
  const [memoryEditorOpen, setMemoryEditorOpen] = useState(false);
  const [detail, setDetail] = useState<Memory | null>(null);
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferTokens, setTransferTokens] = useState(8000);
  const [transferResult, setTransferResult] = useState<{
    contextText: string;
    estimatedTokens: number;
    memoryCount: number;
    generatedAt: string;
  } | null>(null);
  const [transferBusy, setTransferBusy] = useState(false);
  const [snapshotName, setSnapshotName] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteText, setDeleteText] = useState("");
  const [memberEmail, setMemberEmail] = useState("");
  const [memberRole, setMemberRole] = useState<"admin" | "member">("member");
  const [page, setPage] = useState(1);

  const projectQuery = useQuery({
    queryKey: ["project", projectId],
    queryFn: ({ signal }) => api.get<Project>(`/api/v1/projects/${projectId}`, signal),
    enabled: Boolean(projectId),
  });

  const contextQuery = useQuery({
    queryKey: ["project-context", projectId],
    queryFn: ({ signal }) =>
      api.get<ProjectBundle>(`/api/v1/projects/${projectId}/context`, signal),
    enabled: Boolean(projectId),
  });

  const memoriesQuery = useQuery({
    queryKey: ["project-memories", projectId, page],
    queryFn: ({ signal }) =>
      api.get<Paginated<Memory>>(
        `/api/v1/workspaces/${workspaceId}/memories${queryString({
          projectId,
          page,
          pageSize: 12,
          sort: "updated",
          order: "desc",
        })}`,
        signal,
      ),
    enabled: Boolean(projectId && workspaceId && tab === "memories"),
  });

  const snapshotsQuery = useQuery({
    queryKey: ["project-snapshots", projectId],
    queryFn: ({ signal }) =>
      api.get<ContextSnapshot[]>(`/api/v1/projects/${projectId}/snapshots`, signal),
    enabled: Boolean(projectId) && tab === "snapshots",
  });

  const membersQuery = useQuery({
    queryKey: ["project-members", projectId],
    queryFn: ({ signal }) =>
      api.get<ProjectMember[]>(`/api/v1/projects/${projectId}/members`, signal),
    enabled: Boolean(projectId) && tab === "members",
  });

  const conflictsQuery = useQuery({
    queryKey: ["project-conflicts", projectId],
    queryFn: ({ signal }) =>
      api.get<MemoryConflict[]>(`/api/v1/workspaces/${workspaceId}/conflicts`, signal),
    enabled: Boolean(workspaceId),
  });

  const archiveMutation = useMutation({
    mutationFn: () => api.post(`/api/v1/projects/${projectId}/archive`),
    onSuccess: () => {
      void queryClient.invalidateQueries();
      toast.success("Projeto arquivado");
      navigate("/projects");
    },
    onError: (error) => toast.failure(error),
  });

  const deleteMutation = useMutation({
    mutationFn: () =>
      api.delete(`/api/v1/projects/${projectId}`, { confirmation: deleteText }),
    onSuccess: () => {
      void queryClient.invalidateQueries();
      toast.success("Projeto excluído");
      navigate("/projects");
    },
    onError: (error) => toast.failure(error),
  });

  const snapshotMutation = useMutation({
    mutationFn: () =>
      api.post<ContextSnapshot>(`/api/v1/projects/${projectId}/snapshots`, {
        name: snapshotName.trim(),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries();
      setSnapshotName("");
      toast.success("Snapshot criado", "O resumo do contexto foi congelado.");
    },
    onError: (error) => toast.failure(error),
  });

  const addMemberMutation = useMutation({
    mutationFn: () =>
      api.post<ProjectMember[]>(`/api/v1/projects/${projectId}/members`, {
        email: memberEmail.trim(),
        role: memberRole,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries();
      setMemberEmail("");
      toast.success("Membro adicionado ao projeto");
    },
    onError: (error) => toast.failure(error),
  });

  const updateMemberMutation = useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: "admin" | "member" }) =>
      api.patch(`/api/v1/projects/${projectId}/members/${userId}`, { role }),
    onSuccess: () => {
      void queryClient.invalidateQueries();
      toast.success("Papel atualizado");
    },
    onError: (error) => toast.failure(error),
  });

  const removeMemberMutation = useMutation({
    mutationFn: (userId: string) =>
      api.delete(`/api/v1/projects/${projectId}/members/${userId}`),
    onSuccess: () => {
      void queryClient.invalidateQueries();
      toast.success("Membro removido do projeto");
    },
    onError: (error) => toast.failure(error),
  });

  const project = projectQuery.data;
  const summary = contextQuery.data?.summary;

  const canManage = useMemo(() => {
    if (!workspace) return false;
    return workspace.role === "owner" || workspace.role === "admin";
  }, [workspace]);

  const transfer = async () => {
    setTransferBusy(true);
    try {
      const result = await api.post<{
        contextText: string;
        estimatedTokens: number;
        memoryCount: number;
        generatedAt: string;
      }>(`/api/v1/projects/${projectId}/context/transfer`, { maxTokens: transferTokens });
      setTransferResult(result);
    } catch (error) {
      toast.failure(error);
    } finally {
      setTransferBusy(false);
    }
  };

  if (projectQuery.isLoading) {
    return (
      <div className="page-stack">
        <Skeleton lines={4} />
        <Skeleton lines={10} />
      </div>
    );
  }

  if (projectQuery.isError || !project) {
    return (
      <div className="page-stack">
        <ErrorState error={projectQuery.error} onRetry={() => void projectQuery.refetch()} />
        <Button variant="ghost" icon={<ArrowLeft size={14} />} onClick={() => navigate("/projects")}>
          Voltar para projetos
        </Button>
      </div>
    );
  }

  const projectConflictCount = (conflictsQuery.data ?? []).filter((conflict) =>
    summary?.conflicts.some((item) => item.memoryId === conflict.memoryId),
  ).length;

  return (
    <div className="page-stack">
      <div className="detail-topbar">
        <Button variant="ghost" size="sm" icon={<ArrowLeft size={14} />} onClick={() => navigate("/projects")}>
          Projetos
        </Button>
        <div className="detail-topbar-actions">
          <Button size="sm" variant="ghost" icon={<Pencil size={14} />} onClick={() => setEditProject(project)}>
            Editar
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon={<Download size={14} />}
            onClick={() => {
              setTransferOpen(true);
              setTransferResult(null);
            }}
          >
            Transferir contexto
          </Button>
          {canManage ? (
            <>
              <Button
                size="sm"
                variant="ghost"
                icon={<Archive size={14} />}
                loading={archiveMutation.isPending}
                onClick={() => archiveMutation.mutate()}
              >
                Arquivar
              </Button>
              <Button
                size="sm"
                variant="ghost"
                icon={<Trash2 size={14} />}
                onClick={() => {
                  setDeleteText("");
                  setDeleteOpen(true);
                }}
              >
                Excluir
              </Button>
            </>
          ) : null}
        </div>
      </div>

      <header className="project-detail-head">
        <ProjectGlyph project={project} size="lg" />
        <div className="project-detail-copy">
          <div className="page-eyebrow">
            {project.visibility === "members" ? "Projeto restrito" : "Projeto do workspace"}
            {project.archivedAt ? " · arquivado" : ""}
          </div>
          <h1>{project.name}</h1>
          <p>{project.description || "Sem descrição registrada."}</p>
          <div className="detail-meta-row">
            <Badge tone="neutral">{formatNumber(project.memoryCount ?? 0)} memórias</Badge>
            <Badge tone="neutral">Atualizado {relativeTime(project.updatedAt)}</Badge>
            {project.tags.map((tag) => (
              <Badge key={tag}>#{tag}</Badge>
            ))}
          </div>
        </div>
        <Button
          variant="primary"
          icon={<Plus size={15} />}
          onClick={() => setMemoryEditorOpen(true)}
          disabled={Boolean(project.archivedAt)}
        >
          Nova memória
        </Button>
      </header>

      {project.archivedAt ? (
        <InlineNote tone="warning" title="Projeto arquivado">
          Este projeto está em modo somente consulta. Edite o projeto e desmarque “arquivado”
          para voltar a escrever.
        </InlineNote>
      ) : null}

      <Tabs
        items={[
          { id: "context", label: "Contexto" },
          { id: "memories", label: "Memórias", count: project.memoryCount },
          { id: "snapshots", label: "Snapshots" },
          { id: "members", label: "Membros" },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === "context" ? (
        contextQuery.isLoading ? (
          <Skeleton lines={9} />
        ) : contextQuery.isError ? (
          <ErrorState error={contextQuery.error} onRetry={() => void contextQuery.refetch()} />
        ) : summary ? (
          <div className="context-layout">
            <section className="panel context-overview">
              <div className="panel-head">
                <div>
                  <h2>Resumo consolidado</h2>
                  <p>Gerado deterministicamente em {formatDateTime(summary.generatedAt)}.</p>
                </div>
                <CopyButton value={summary.overview} label="Copiar resumo" />
              </div>
              <p className="context-overview-text">{summary.overview}</p>
              {summary.technologies.length > 0 ? (
                <div className="tech-list">
                  {summary.technologies.map((technology) => (
                    <Badge key={technology} tone="info">
                      {technology}
                    </Badge>
                  ))}
                </div>
              ) : null}
              {projectConflictCount > 0 ? (
                <InlineNote tone="warning" title="Conflitos abertos no projeto">
                  {projectConflictCount} conflito(s) não foram tratados como estado confirmado.{" "}
                  <Link to="/review" className="text-link">
                    Revisar agora
                  </Link>
                </InlineNote>
              ) : null}
              <div className="context-warning">
                <Sparkles size={14} />
                {summary.limitations.join(" ")}
              </div>
            </section>

            <div className="context-column">
              <SummaryList
                title="Decisões"
                icon={<Star size={15} />}
                items={summary.decisions}
                empty="Nenhuma decisão registrada."
              />
              <SummaryList
                title="Estado atual"
                icon={<ListChecks size={15} />}
                items={summary.currentState}
                empty="Nenhuma observação de estado."
              />
              <SummaryList
                title="Tarefas abertas"
                icon={<ListChecks size={15} />}
                items={summary.openTasks}
                empty="Nenhuma tarefa pendente."
              />
              <SummaryList
                title="Preferências"
                icon={<Wand2 size={15} />}
                items={summary.preferences}
                empty="Nenhuma preferência registrada."
              />
            </div>

            <section className="panel">
              <div className="panel-head">
                <div>
                  <h2>Atividade recente</h2>
                  <p>Memórias que compõem o contexto atual.</p>
                </div>
              </div>
              <div className="source-list">
                {summary.recentActivity.map((item) => (
                  <Link key={item.memoryId} to={`/memories?edit=${item.memoryId}`} className="source-row">
                    <span>{truncate(item.title, 90)}</span>
                    <span>{relativeTime(item.updatedAt)}</span>
                  </Link>
                ))}
                {summary.recentActivity.length === 0 ? (
                  <EmptyState title="Sem memórias no projeto" compact />
                ) : null}
              </div>
            </section>

            <section className="panel">
              <div className="panel-head">
                <div>
                  <h2>Fontes</h2>
                  <p>{summary.sources.length} memórias consideradas.</p>
                </div>
              </div>
              <div className="source-list source-list-scroll">
                {summary.sources.map((item) => (
                  <Link key={item.memoryId} to={`/memories?edit=${item.memoryId}`} className="source-row">
                    <span>{truncate(item.title, 90)}</span>
                    <span>{relativeTime(item.updatedAt)}</span>
                  </Link>
                ))}
              </div>
            </section>
          </div>
        ) : null
      ) : null}

      {tab === "memories" ? (
        <div className="panel panel-flush">
          {memoriesQuery.isLoading ? (
            <div className="table-loading">
              <Skeleton lines={7} />
            </div>
          ) : memoriesQuery.isError ? (
            <ErrorState error={memoriesQuery.error} onRetry={() => void memoriesQuery.refetch()} />
          ) : (memoriesQuery.data?.items.length ?? 0) === 0 ? (
            <EmptyState
              title="Nenhuma memória no projeto"
              description="Adicione a primeira memória com contexto específico deste projeto."
              action={
                <Button variant="primary" onClick={() => setMemoryEditorOpen(true)}>
                  Nova memória
                </Button>
              }
            />
          ) : (
            <div className="memory-rows compact-rows">
              {memoriesQuery.data?.items.map((memory) => (
                <button
                  key={memory.id}
                  type="button"
                  className="memory-row"
                  onClick={() => setDetail(memory)}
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
                      </div>
                      <p>{truncate(memory.content, 150)}</p>
                    </div>
                  </div>
                  <CategoryBadge category={memory.category} />
                  <span className="cell-muted">{relativeTime(memory.updatedAt)}</span>
                  <ArrowRight size={14} />
                </button>
              ))}
            </div>
          )}
          {memoriesQuery.data && memoriesQuery.data.totalPages > 1 ? (
            <div className="pagination">
              <span>{formatNumber(memoriesQuery.data.total)} memórias</span>
              <div className="pagination-controls">
                <Button size="sm" variant="ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                  Anterior
                </Button>
                <span className="pagination-page">
                  {page} / {memoriesQuery.data.totalPages}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={page >= memoriesQuery.data.totalPages}
                  onClick={() => setPage(page + 1)}
                >
                  Próxima
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {tab === "snapshots" ? (
        <div className="snapshot-layout">
          <div className="panel">
            <div className="panel-head">
              <div>
                <h2>Novo snapshot</h2>
                <p>Congele o resumo atual do projeto para comparação futura.</p>
              </div>
            </div>
            <div className="snapshot-form">
              <Field label="Nome do snapshot">
                <Input
                  value={snapshotName}
                  maxLength={120}
                  placeholder="Ex.: Baseline antes do redesign"
                  onChange={(event) => setSnapshotName(event.target.value)}
                />
              </Field>
              <Button
                variant="primary"
                icon={<Plus size={14} />}
                loading={snapshotMutation.isPending}
                disabled={snapshotName.trim().length < 2 || Boolean(project.archivedAt)}
                onClick={() => snapshotMutation.mutate()}
              >
                Criar snapshot
              </Button>
            </div>
          </div>
          <div className="panel">
            <div className="panel-head">
              <div>
                <h2>Histórico de snapshots</h2>
                <p>Resumos imutáveis gerados a partir das memórias visíveis.</p>
              </div>
            </div>
            {snapshotsQuery.isLoading ? (
              <Skeleton lines={4} />
            ) : (snapshotsQuery.data?.length ?? 0) === 0 ? (
              <EmptyState title="Nenhum snapshot" description="Crie o primeiro snapshot acima." compact />
            ) : (
              <div className="snapshot-list">
                {snapshotsQuery.data?.map((snapshot) => (
                  <div key={snapshot.id} className="snapshot-row">
                    <div>
                      <strong>{snapshot.name}</strong>
                      <span>
                        {formatDateTime(snapshot.createdAt)} · {formatNumber(snapshot.tokenEstimate)} tokens
                        estimados
                      </span>
                    </div>
                    <CopyButton value={snapshot.summary.overview} label="Resumo" />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : null}

      {tab === "members" ? (
        <div className="members-layout">
          <div className="panel">
            <div className="panel-head">
              <div>
                <h2>Membros do projeto</h2>
                <p>Controla quem pode ler e escrever memórias com visibilidade de projeto.</p>
              </div>
            </div>
            {membersQuery.isLoading ? (
              <Skeleton lines={4} />
            ) : (membersQuery.data?.length ?? 0) === 0 ? (
              <EmptyState title="Nenhum membro específico" description="O projeto segue a visibilidade do workspace." compact />
            ) : (
              <div className="member-list">
                {membersQuery.data?.map((member) => (
                  <div key={member.userId} className="member-row">
                    <span className="avatar avatar-sm">
                      {member.name.slice(0, 1).toUpperCase()}
                    </span>
                    <div>
                      <strong>{member.name}</strong>
                      <span>{member.email}</span>
                    </div>
                    <Select
                      value={member.role}
                      disabled={!canManage}
                      onChange={(event) =>
                        updateMemberMutation.mutate({
                          userId: member.userId,
                          role: event.target.value as "admin" | "member",
                        })
                      }
                    >
                      <option value="member">Membro</option>
                      <option value="admin">Administrador</option>
                    </Select>
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={<Trash2 size={13} />}
                      disabled={!canManage}
                      onClick={() => removeMemberMutation.mutate(member.userId)}
                    >
                      Remover
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="panel">
            <div className="panel-head">
              <div>
                <h2>Adicionar membro</h2>
                <p>O usuário precisa já pertencer ao workspace.</p>
              </div>
            </div>
            <div className="member-add-form">
              <Field label="E-mail">
                <Input
                  type="email"
                  value={memberEmail}
                  placeholder="pessoa@exemplo.com"
                  onChange={(event) => setMemberEmail(event.target.value)}
                />
              </Field>
              <Field label="Papel">
                <Select
                  value={memberRole}
                  onChange={(event) => setMemberRole(event.target.value as "admin" | "member")}
                >
                  <option value="member">Membro</option>
                  <option value="admin">Administrador</option>
                </Select>
              </Field>
              <Button
                variant="secondary"
                icon={<Users size={14} />}
                loading={addMemberMutation.isPending}
                disabled={!canManage || !memberEmail.trim()}
                onClick={() => addMemberMutation.mutate()}
              >
                Adicionar
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      <MemoryEditor
        open={memoryEditorOpen}
        onClose={() => setMemoryEditorOpen(false)}
        defaultProjectId={project.id}
        onSaved={() => {
          void queryClient.invalidateQueries();
          void memoriesQuery.refetch();
          void contextQuery.refetch();
        }}
      />

      <MemoryDetailModal
        open={Boolean(detail)}
        memory={detail}
        onClose={() => setDetail(null)}
        onEdit={(memory) => {
          setDetail(null);
          navigate(`/memories?edit=${memory.id}`);
        }}
        onChanged={() => void queryClient.invalidateQueries()}
      />

      <ProjectEditor
        open={Boolean(editProject)}
        project={editProject}
        onClose={() => setEditProject(null)}
        onSaved={() => void queryClient.invalidateQueries()}
      />

      <Modal
        open={transferOpen}
        onClose={() => {
          setTransferOpen(false);
          setTransferResult(null);
        }}
        title="Pacote de transferência de contexto"
        description="Um bloco pronto para colar em outro agente, respeitando o orçamento de tokens."
        size="lg"
        footer={
          <>
            <span className="modal-footer-hint">Estimativa heurística de tokens</span>
            <div className="modal-footer-actions">
              <Button variant="ghost" onClick={() => setTransferOpen(false)}>
                Fechar
              </Button>
              {transferResult ? (
                <>
                  <Button
                    variant="secondary"
                    icon={<Copy size={14} />}
                    onClick={async () => {
                      await copyText(transferResult.contextText);
                      toast.success("Pacote copiado");
                    }}
                  >
                    Copiar
                  </Button>
                  <Button
                    variant="primary"
                    icon={<Download size={14} />}
                    onClick={() =>
                      downloadText(
                        transferResult.contextText,
                        `${project.name.replace(/\s+/g, "-").toLowerCase()}-context.md`,
                        "text/markdown",
                      )
                    }
                  >
                    Baixar .md
                  </Button>
                </>
              ) : (
                <Button variant="primary" loading={transferBusy} onClick={transfer}>
                  Gerar pacote
                </Button>
              )}
            </div>
          </>
        }
      >
        {transferResult ? (
          <>
            <div className="transfer-meta">
              <Badge tone="info">{formatNumber(transferResult.estimatedTokens)} tokens</Badge>
              <Badge tone="neutral">{transferResult.memoryCount} memórias</Badge>
              <span>{formatDateTime(transferResult.generatedAt)}</span>
            </div>
            <pre className="context-output">{transferResult.contextText}</pre>
          </>
        ) : (
          <div className="form-grid">
            <Field label="Orçamento de tokens" hint="Entre 256 e 32.000 tokens estimados.">
              <Input
                type="number"
                min={256}
                max={32_000}
                step={256}
                value={transferTokens}
                onChange={(event) => setTransferTokens(Number(event.target.value))}
              />
            </Field>
            <InlineNote tone="info">
              O pacote inclui decisões, preferências, estado atual e tarefas. Memórias em revisão
              não são tratadas como confirmadas.
            </InlineNote>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={deleteOpen}
        title="Excluir projeto definitivamente?"
        description="As memórias permanecem no workspace, mas perdem o vínculo com este projeto. Snapshots e membros do projeto serão removidos."
        confirmLabel="Excluir projeto"
        loading={deleteMutation.isPending}
        onCancel={() => {
          setDeleteOpen(false);
          setDeleteText("");
        }}
        onConfirm={() => deleteMutation.mutate()}
      >
        <Field label="Digite EXCLUIR para confirmar">
          <Input value={deleteText} onChange={(event) => setDeleteText(event.target.value)} />
        </Field>
      </ConfirmDialog>
    </div>
  );
}

function SummaryList({
  title,
  icon,
  items,
  empty,
}: {
  title: string;
  icon: React.ReactNode;
  items: Array<{ memoryId: string; title: string; updatedAt: string }>;
  empty: string;
}) {
  return (
    <section className="panel summary-panel">
      <div className="summary-head">
        <span className="summary-icon">{icon}</span>
        <h3>{title}</h3>
        <Badge>{items.length}</Badge>
      </div>
      {items.length === 0 ? (
        <p className="muted small">{empty}</p>
      ) : (
        <div className="summary-list">
          {items.slice(0, 6).map((item) => (
            <Link key={item.memoryId} to={`/memories?edit=${item.memoryId}`} className="summary-item">
              <span>{truncate(item.title, 80)}</span>
              <small>{relativeTime(item.updatedAt)}</small>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
