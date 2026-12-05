import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  Brain,
  Database,
  FolderKanban,
  HardDrive,
  HeartPulse,
  Layers,
  Orbit,
  Plug,
  Plus,
  Search,
  ShieldAlert,
  Sparkles,
  TriangleAlert,
} from "lucide-react";
import type {
  ActivityEvent,
  Memory,
  MemoryConflict,
  MemoryHealth,
  MemorySuggestion,
  OverviewStats,
  Project,
} from "@aether/core";
import { api } from "../lib/api";
import { actionLabel, formatBytes, formatNumber, relativeTime, truncate } from "../lib/format";
import { CATEGORY_META } from "../lib/constants";
import { useApp, useToast } from "../app/state";
import { MemoryDetailModal, MemoryEditor } from "../components/memory";
import { ProjectEditor } from "../components/project";
import { Badge, Button, EmptyState, ErrorState, Skeleton, cn } from "../components/ui";

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 6) return "Boa madrugada";
  if (hour < 12) return "Bom dia";
  if (hour < 19) return "Boa tarde";
  return "Boa noite";
}

export function OverviewPage() {
  const { user, workspaceId, workspace, meta, refreshSession, setWorkspace } = useApp();
  const toast = useToast();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [editorOpen, setEditorOpen] = useState(false);
  const [projectOpen, setProjectOpen] = useState(false);
  const [detail, setDetail] = useState<Memory | null>(null);
  const [demoBusy, setDemoBusy] = useState(false);

  const overviewQuery = useQuery({
    queryKey: ["overview", workspaceId],
    queryFn: ({ signal }) =>
      api.get<OverviewStats>(`/api/v1/workspaces/${workspaceId}/overview`, signal),
    enabled: Boolean(workspaceId),
  });

  const projectsQuery = useQuery({
    queryKey: ["projects", workspaceId],
    queryFn: ({ signal }) =>
      api.get<Project[]>(`/api/v1/workspaces/${workspaceId}/projects`, signal),
    enabled: Boolean(workspaceId),
  });

  const reviewQuery = useQuery({
    queryKey: ["review-summary", workspaceId],
    queryFn: async ({ signal }) => {
      const [conflicts, suggestions] = await Promise.all([
        api.get<MemoryConflict[]>(`/api/v1/workspaces/${workspaceId}/conflicts`, signal),
        api.get<MemorySuggestion[]>(`/api/v1/workspaces/${workspaceId}/suggestions`, signal),
      ]);
      return { conflicts, suggestions };
    },
    enabled: Boolean(workspaceId),
  });

  const healthQuery = useQuery({
    queryKey: ["system-health"],
    queryFn: ({ signal }) =>
      api.get<{ status: "ok" | "error"; database: "ok" | "error" }>(
        "/api/v1/system/health",
        signal,
      ),
    retry: false,
    refetchInterval: 60_000,
  });

  const data = overviewQuery.data;
  const activeProjects = (projectsQuery.data ?? []).filter((project) => !project.archivedAt);
  const reviewTotal =
    (reviewQuery.data?.conflicts.length ?? 0) + (reviewQuery.data?.suggestions.length ?? 0);

  const loadDemo = async () => {
    setDemoBusy(true);
    try {
      const result = await api.post<{ workspace: { id: string; name: string }; memoryCount: number }>(
        "/api/v1/demo",
      );
      await refreshSession();
      setWorkspace(result.workspace.id);
      toast.success("Demonstração carregada", `${result.memoryCount} memórias reais foram criadas.`);
      navigate("/");
    } catch (error) {
      toast.failure(error);
    } finally {
      setDemoBusy(false);
    }
  };

  if (overviewQuery.isLoading) {
    return (
      <div className="page-stack">
        <Skeleton lines={2} />
        <div className="overview-metrics">
          {[0, 1, 2, 3].map((item) => (
            <div key={item} className="overview-metric">
              <Skeleton lines={2} />
            </div>
          ))}
        </div>
        <Skeleton lines={8} />
      </div>
    );
  }

  if (overviewQuery.isError) {
    return <ErrorState error={overviewQuery.error} onRetry={() => void overviewQuery.refetch()} />;
  }

  const isEmpty = (data?.memoryCount ?? 0) === 0 && activeProjects.length === 0;

  return (
    <div className="page-stack overview-page">
      <header className="page-header overview-header">
        <div>
          <span className="page-eyebrow">Workspace</span>
          <h1>Visão geral</h1>
          <p className="page-description">
            {greeting()}, {user?.name?.split(" ")[0] ?? "explorador"}.{" "}
            {isEmpty
              ? "Seu workspace está pronto para a primeira memória."
              : `${formatNumber(data?.activeMemoryCount ?? 0)} memórias ativas em ${formatNumber(
                  activeProjects.length,
                )} projetos.`}
          </p>
        </div>
        <div className="page-actions">
          <Button
            variant="secondary"
            icon={<Search size={14} />}
            onClick={() => navigate("/recall")}
          >
            Buscar
          </Button>
          <Button variant="primary" icon={<Plus size={14} />} onClick={() => setEditorOpen(true)}>
            Nova memória
          </Button>
        </div>
      </header>

      {isEmpty ? (
        <EmptyWorkspace
          demoEnabled={Boolean(meta?.demoEnabled)}
          demoBusy={demoBusy}
          onCreateMemory={() => setEditorOpen(true)}
          onCreateProject={() => setProjectOpen(true)}
          onLoadDemo={loadDemo}
        />
      ) : (
        <>
          <section className="overview-metrics" aria-label="Resumo do workspace">
            <Metric
              icon={<Brain size={16} />}
              label="Memórias ativas"
              value={formatNumber(data?.activeMemoryCount ?? 0)}
              hint={`${formatNumber(data?.memoriesThisWeek ?? 0)} nesta semana`}
              onClick={() => navigate("/memories")}
            />
            <Metric
              icon={<FolderKanban size={16} />}
              label="Projetos"
              value={formatNumber(activeProjects.length)}
              hint={`${formatNumber(data?.projectCount ?? 0)} no total`}
              onClick={() => navigate("/projects")}
            />
            <Metric
              icon={<Plug size={16} />}
              label="Integrações"
              value={formatNumber(data?.integrationCount ?? 0)}
              hint={`${formatNumber(data?.providerCount ?? 0)} provedores`}
              onClick={() => navigate("/integrations")}
            />
            <Metric
              icon={<ShieldAlert size={16} />}
              label="Revisão"
              value={reviewTotal > 0 ? formatNumber(reviewTotal) : "Em dia"}
              hint={reviewTotal > 0 ? "itens aguardando" : "nada pendente"}
              tone={reviewTotal > 0 ? "warning" : "success"}
              onClick={() => navigate("/review")}
            />
          </section>

          <div className="overview-columns">
            <section className="panel overview-memories">
              <div className="panel-head">
                <div>
                  <h2>Memórias recentes</h2>
                  <p>Últimas atualizações visíveis para você.</p>
                </div>
                <Link to="/memories" className="panel-link">
                  Ver todas <ArrowRight size={13} />
                </Link>
              </div>
              {data && data.recentMemories.length === 0 ? (
                <EmptyState
                  title="Nenhuma memória ainda"
                  description="Registre uma decisão ou preferência para começar."
                  action={
                    <Button size="sm" variant="primary" onClick={() => setEditorOpen(true)}>
                      Criar memória
                    </Button>
                  }
                />
              ) : (
                <div className="recent-list">
                  {data?.recentMemories.map((memory) => (
                    <button
                      key={memory.id}
                      type="button"
                      className="recent-item"
                      onClick={() => setDetail(memory)}
                    >
                      <span
                        className="category-rail"
                        style={{ background: CATEGORY_META[memory.category].color }}
                      />
                      <div className="recent-copy">
                        <div className="recent-title">
                          <strong>{memory.title}</strong>
                          {memory.pinned ? <Badge tone="info">fixada</Badge> : null}
                        </div>
                        <p>{truncate(memory.content, 150)}</p>
                        <div className="recent-meta">
                          <span>{CATEGORY_META[memory.category].label}</span>
                          {memory.projectName ? <span>{memory.projectName}</span> : null}
                          <span>{relativeTime(memory.updatedAt)}</span>
                        </div>
                      </div>
                      <ArrowRight size={14} className="recent-arrow" />
                    </button>
                  ))}
                </div>
              )}
            </section>

            <aside className="overview-rail">
              <section className="panel">
                <div className="panel-head">
                  <div>
                    <h2>Saúde da memória</h2>
                    <p>Qualidade e manutenção do conhecimento.</p>
                  </div>
                  <Link to="/review" className="panel-link">
                    Revisar
                  </Link>
                </div>
                {data?.health ? <HealthList health={data.health} /> : <Skeleton lines={4} />}
                <div className="engine-vitals">
                  <span>
                    <HardDrive size={13} /> {formatBytes(data?.storageBytes ?? 0)}
                  </span>
                  <span>
                    <HeartPulse size={13} /> {formatNumber(data?.pendingEmbeddings ?? 0)} pendentes
                  </span>
                  <span className={healthQuery.data?.database === "ok" ? "is-ok" : "is-warn"}>
                    <Database size={13} />{" "}
                    {healthQuery.isLoading
                      ? "verificando"
                      : healthQuery.data?.database === "ok"
                        ? "banco conectado"
                        : "banco indisponível"}
                  </span>
                </div>
              </section>

              <section className="panel knowledge-cta">
                <div className="knowledge-cta-head">
                  <span className="knowledge-cta-icon">
                    <Orbit size={18} />
                  </span>
                  <div>
                    <h2>Knowledge Space</h2>
                    <p>Seus projetos como ilhas, memórias como luzes.</p>
                  </div>
                </div>
                <div className="knowledge-cta-stats">
                  <span>
                    <strong>{formatNumber(activeProjects.length)}</strong> ilhas
                  </span>
                  <span>
                    <strong>{formatNumber(data?.activeMemoryCount ?? 0)}</strong> memórias
                  </span>
                </div>
                <Button
                  variant="secondary"
                  icon={<Orbit size={14} />}
                  onClick={() => navigate("/knowledge")}
                >
                  Abrir viewer 3D
                </Button>
              </section>
            </aside>
          </div>

          <div className="overview-columns overview-columns-even">
            <section className="panel">
              <div className="panel-head">
                <div>
                  <h2>Projetos ativos</h2>
                  <p>Contextos separados por iniciativa.</p>
                </div>
                <div className="panel-head-actions">
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Plus size={13} />}
                    onClick={() => setProjectOpen(true)}
                  >
                    Novo
                  </Button>
                  <Link to="/projects" className="panel-link">
                    Ver todos <ArrowRight size={13} />
                  </Link>
                </div>
              </div>
              {activeProjects.length === 0 ? (
                <EmptyState
                  title="Nenhum projeto"
                  description="Projetos mantêm memórias e contexto isolados por iniciativa."
                  action={
                    <Button size="sm" variant="primary" onClick={() => setProjectOpen(true)}>
                      Criar projeto
                    </Button>
                  }
                  compact
                />
              ) : (
                <div className="compact-project-list">
                  {activeProjects.slice(0, 5).map((project) => (
                    <Link
                      key={project.id}
                      to={`/projects/${project.id}`}
                      className="compact-project-row"
                    >
                      <span className="project-color" style={{ background: project.color }} />
                      <div>
                        <strong>{project.name}</strong>
                        <span>
                          {formatNumber(project.memoryCount ?? 0)} memórias
                          {project.tags.length > 0 ? ` · ${project.tags.slice(0, 2).join(", ")}` : ""}
                        </span>
                      </div>
                      <ArrowRight size={13} />
                    </Link>
                  ))}
                </div>
              )}
            </section>

            <section className="panel">
              <div className="panel-head">
                <div>
                  <h2>Atividade recente</h2>
                  <p>O que mudou no workspace.</p>
                </div>
                <Link to="/activity" className="panel-link">
                  Histórico
                </Link>
              </div>
              {data && data.recentActivity.length > 0 ? (
                <div className="activity-mini">
                  {data.recentActivity.slice(0, 6).map((event) => (
                    <ActivityRow key={event.id} event={event} />
                  ))}
                </div>
              ) : (
                <EmptyState
                  title="Sem atividade"
                  description="As ações no workspace aparecem aqui."
                  compact
                />
              )}
            </section>
          </div>
        </>
      )}

      <MemoryEditor
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        onSaved={() => void queryClient.invalidateQueries()}
      />
      <ProjectEditor open={projectOpen} onClose={() => setProjectOpen(false)} />
      <MemoryDetailModal
        open={Boolean(detail)}
        memory={detail}
        onClose={() => setDetail(null)}
        onEdit={(memory) => {
          setDetail(null);
          window.setTimeout(() => navigate(`/memories?edit=${memory.id}`), 0);
        }}
        onChanged={() => void queryClient.invalidateQueries()}
      />
    </div>
  );
}

function Metric({
  icon,
  label,
  value,
  hint,
  tone,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  hint: string;
  tone?: "success" | "warning";
  onClick: () => void;
}) {
  return (
    <button type="button" className="overview-metric" onClick={onClick}>
      <span className="overview-metric-icon">{icon}</span>
      <span className="overview-metric-label">{label}</span>
      <strong className={cn(tone === "success" && "is-ok", tone === "warning" && "is-warn")}>
        {value}
      </strong>
      <span className="overview-metric-hint">{hint}</span>
    </button>
  );
}

function HealthList({ health }: { health: MemoryHealth }) {
  const items = health.items.slice(0, 3);
  if (items.length === 0) {
    return (
      <div className="health-empty">
        <span className="health-ok">✓</span>
        <div>
          <strong>Tudo em ordem</strong>
          <p>Nenhum problema de qualidade detectado.</p>
        </div>
      </div>
    );
  }
  return (
    <div className="health-list">
      {items.map((item, index) => (
        <div key={`${item.kind}-${index}`} className={cn("health-item", `health-${item.severity}`)}>
          <span className="health-icon">
            {item.severity === "danger" ? (
              <ShieldAlert size={14} />
            ) : item.severity === "warning" ? (
              <TriangleAlert size={14} />
            ) : (
              <Layers size={14} />
            )}
          </span>
          <div>
            <strong>{item.title}</strong>
            <p>{item.description}</p>
          </div>
          <Badge
            tone={
              item.severity === "danger"
                ? "danger"
                : item.severity === "warning"
                  ? "warning"
                  : "neutral"
            }
          >
            {item.memoryIds.length}
          </Badge>
        </div>
      ))}
    </div>
  );
}

function ActivityRow({ event }: { event: ActivityEvent }) {
  return (
    <div className="activity-row">
      <span className={cn("activity-dot", `activity-${event.result}`)} />
      <div>
        <strong>{actionLabel(event.action)}</strong>
        <span>
          {event.userName ? `${event.userName} · ` : ""}
          {relativeTime(event.createdAt)}
        </span>
      </div>
      <Badge tone={event.actorType === "agent" ? "violet" : "neutral"}>{event.actorType}</Badge>
    </div>
  );
}

function EmptyWorkspace({
  demoEnabled,
  demoBusy,
  onCreateMemory,
  onCreateProject,
  onLoadDemo,
}: {
  demoEnabled: boolean;
  demoBusy: boolean;
  onCreateMemory: () => void;
  onCreateProject: () => void;
  onLoadDemo: () => void;
}) {
  return (
    <section className="panel empty-workspace">
      <div className="empty-workspace-head">
        <span className="page-eyebrow">
          <Sparkles size={13} /> Primeiro passo
        </span>
        <h2>Comece com memória real</h2>
        <p>
          O Aether classifica, versiona e indexa o conhecimento que seus agentes precisam
          lembrar. Escolha um caminho para começar.
        </p>
        <div className="empty-workspace-actions">
          <Button variant="primary" icon={<Plus size={14} />} onClick={onCreateMemory}>
            Criar memória
          </Button>
          <Button variant="secondary" icon={<FolderKanban size={14} />} onClick={onCreateProject}>
            Criar projeto
          </Button>
          {demoEnabled ? (
            <Button variant="ghost" loading={demoBusy} onClick={onLoadDemo}>
              Explorar demonstração
            </Button>
          ) : null}
        </div>
      </div>
      <div className="empty-workspace-steps">
        <div>
          <span>01</span>
          <strong>Escreva</strong>
          <p>Uma decisão, preferência ou procedimento. O título é opcional.</p>
        </div>
        <div>
          <span>02</span>
          <strong>Conecte</strong>
          <p>Gere uma chave e conecte Claude, OpenCode ou Cursor via MCP.</p>
        </div>
        <div>
          <span>03</span>
          <strong>Explore</strong>
          <p>Veja projetos e memórias no Knowledge Space em 3D.</p>
        </div>
      </div>
    </section>
  );
}
