import {
  Component,
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  Brain,
  Expand,
  Focus,
  Gauge,
  Layers,
  Loader2,
  Maximize2,
  Minimize2,
  MousePointer2,
  Pause,
  Play,
  Plus,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import type { GraphData, Memory, MemoryCategory, Project } from "@aether/core";
import { api } from "../lib/api";
import { CATEGORY_META, CATEGORY_OPTIONS } from "../lib/constants";
import { formatNumber, relativeTime, truncate } from "../lib/format";
import { useApp, useToast } from "../app/state";
import { useAppearance } from "../app/appearance";
import { MemoryEditor } from "../components/memory";
import { ProjectEditor } from "../components/project";
import {
  Badge,
  Button,
  CategoryBadge,
  ErrorState,
  IconButton,
  Input,
  Select,
  Skeleton,
  cn,
} from "../components/ui";
import {
  buildKnowledgeScene,
  findIsland,
  selectionForMemory,
  type KnowledgeMemory,
  type KnowledgeScene,
  type KnowledgeSelection,
} from "../lib/knowledge";

const KnowledgeCanvas = lazy(() => import("../components/knowledge-canvas"));

function supportsWebGL(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext("webgl2") || canvas.getContext("webgl")),
    );
  } catch {
    return false;
  }
}

class CanvasBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { failed: boolean }
> {
  override state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  override componentDidCatch(error: Error): void {
    console.error("Falha no viewer 3D do Knowledge Space:", error);
  }

  override render(): ReactNode {
    if (this.state.failed) return this.props.fallback;
    return this.props.children;
  }
}

function ViewerLoading() {
  return (
    <div className="ks-loading">
      <Loader2 size={20} className="spin" />
      <span>Preparando o ambiente 3D…</span>
    </div>
  );
}

export function KnowledgePage() {
  const { workspaceId } = useApp();
  const { settings, update, reducedMotion } = useAppearance();
  const toast = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const viewerRef = useRef<HTMLDivElement | null>(null);

  const [projectId, setProjectId] = useState("");
  const [category, setCategory] = useState<MemoryCategory | "all">("all");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<KnowledgeSelection | null>(null);
  const [hoveredMemory, setHoveredMemory] = useState<KnowledgeMemory | null>(null);
  const [paused, setPaused] = useState(false);
  const [resetSignal, setResetSignal] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const [projectEditorOpen, setProjectEditorOpen] = useState(false);
  const [memoryEditorOpen, setMemoryEditorOpen] = useState(false);
  const [webgl] = useState(() => supportsWebGL());

  const projectsQuery = useQuery({
    queryKey: ["projects", workspaceId],
    queryFn: ({ signal }) =>
      api.get<Project[]>(`/api/v1/workspaces/${workspaceId}/projects`, signal),
    enabled: Boolean(workspaceId),
    staleTime: 60_000,
  });

  const graphQuery = useQuery({
    queryKey: ["knowledge-graph", workspaceId, projectId],
    queryFn: ({ signal }) =>
      api.get<GraphData>(
        `/api/v1/workspaces/${workspaceId}/graph?limit=240${projectId ? `&projectId=${projectId}` : ""}`,
        signal,
      ),
    enabled: Boolean(workspaceId),
  });

  const scene = useMemo(
    () => buildKnowledgeScene(graphQuery.data, projectsQuery.data ?? []),
    [graphQuery.data, projectsQuery.data],
  );

  useEffect(() => {
    if (!selected) return;
    if (selected.type === "memory" && !scene.memories.some((memory) => memory.nodeId === selected.id)) {
      setSelected(null);
    }
    if (selected.type === "project" && !scene.islands.some((island) => island.id === selected.id)) {
      setSelected(null);
    }
  }, [scene, selected]);

  useEffect(() => {
    const onChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const container = viewerRef.current;
    if (!container) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await container.requestFullscreen();
      }
    } catch {
      toast.info("Tela cheia indisponível", "O navegador bloqueou a solicitação.");
    }
  }, [toast]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      if (event.key.toLowerCase() === "r") {
        setResetSignal((value) => value + 1);
      }
      if (event.key.toLowerCase() === "f") {
        void toggleFullscreen();
      }
      if (event.code === "Space") {
        event.preventDefault();
        setPaused((value) => !value);
      }
      if (event.key === "Escape") {
        setSelected(null);
        if (document.fullscreenElement) void document.exitFullscreen();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggleFullscreen]);

  const selectedMemoryQuery = useQuery({
    queryKey: ["knowledge-memory", selected?.type === "memory" ? selected.id : null],
    queryFn: ({ signal }) =>
      api.get<{ memory: Memory }>(
        `/api/v1/memories/${selected?.id.replace(/^memory:/, "")}`,
        signal,
      ),
    enabled: selected?.type === "memory",
  });

  const selectedIsland = findIsland(scene, selected?.islandId ?? selected?.id ?? null);
  const selectedProject = selectedIsland?.projectId
    ? (projectsQuery.data ?? []).find((project) => project.id === selectedIsland.projectId)
    : null;
  const selectedMemory = selectedMemoryQuery.data?.memory ?? null;
  const selectedLinks = useMemo(() => {
    if (!selected || selected.type !== "memory") return [];
    const byNode = new Map(scene.memories.map((memory) => [memory.nodeId, memory]));
    return scene.links
      .filter((link) => link.source === selected.id || link.target === selected.id)
      .map((link) => byNode.get(link.source === selected.id ? link.target : link.source))
      .filter((memory): memory is NonNullable<typeof memory> => Boolean(memory));
  }, [scene, selected]);

  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return [];
    return scene.memories
      .filter((memory) => memory.title.toLowerCase().includes(needle))
      .slice(0, 6);
  }, [scene.memories, query]);

  const selectMemory = (memory: KnowledgeMemory) => {
    setSelected(selectionForMemory(memory));
    setQuery("");
  };

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["knowledge-graph", workspaceId] });
    void queryClient.invalidateQueries({ queryKey: ["projects", workspaceId] });
  };

  if (graphQuery.isLoading || projectsQuery.isLoading) {
    return (
      <div className="page-stack knowledge-page">
        <header className="page-header">
          <div>
            <span className="page-eyebrow">Inteligência</span>
            <h1>Knowledge Space</h1>
            <p className="page-description">
              Projetos como ilhas, memórias como casas na vila.
            </p>
          </div>
        </header>
        <div className="panel knowledge-loading">
          <Skeleton lines={10} />
        </div>
      </div>
    );
  }

  if (graphQuery.isError || projectsQuery.isError) {
    return (
      <ErrorState
        error={graphQuery.error ?? projectsQuery.error}
        onRetry={() => {
          void graphQuery.refetch();
          void projectsQuery.refetch();
        }}
      />
    );
  }

  const empty = scene.islands.length === 0;
  const emptyProject = projectId
    ? (projectsQuery.data ?? []).find((project) => project.id === projectId)
    : null;
  const fallback = (
    <KnowledgeFallback
      scene={scene}
      selected={selected}
      onSelect={setSelected}
    />
  );

  return (
    <div className="page-stack knowledge-page">
      <header className="page-header knowledge-header">
        <div>
          <span className="page-eyebrow">Inteligência · viewer 3D</span>
          <h1>Knowledge Space</h1>
          <p className="page-description">
            Explore seus projetos como ilhas e suas memórias como casas e construções. As conexões
            vêm das relações reais do banco.
          </p>
        </div>
        <div className="page-actions">
          <Button
            variant="secondary"
            icon={<Plus size={14} />}
            onClick={() => setProjectEditorOpen(true)}
          >
            Novo projeto
          </Button>
          <Button variant="primary" icon={<Plus size={14} />} onClick={() => setMemoryEditorOpen(true)}>
            Nova memória
          </Button>
        </div>
      </header>

      <div className={cn("knowledge-viewer", fullscreen && "is-fullscreen")} ref={viewerRef}>
        {empty ? (
          <div className="knowledge-empty">
            <span className="knowledge-empty-icon">
              {emptyProject ? <Brain size={22} /> : <Sparkles size={22} />}
            </span>
            <h2>
              {emptyProject
                ? "Este projeto ainda não tem memórias"
                : "Seu céu ainda está limpo"}
            </h2>
            <p>
              {emptyProject
                ? `Nenhuma memória ativa em ${emptyProject.name}. Adicione uma memória ou volte para a visão completa do workspace.`
                : "Crie o primeiro projeto para transformar o Knowledge Space em um mapa navegável da memória do seu workspace."}
            </p>
            <div className="knowledge-empty-actions">
              {emptyProject ? (
                <>
                  <Button
                    variant="primary"
                    icon={<Plus size={14} />}
                    onClick={() => setMemoryEditorOpen(true)}
                  >
                    Criar memória
                  </Button>
                  <Button variant="ghost" onClick={() => setProjectId("")}>
                    Ver todos os projetos
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    variant="primary"
                    icon={<Plus size={14} />}
                    onClick={() => setProjectEditorOpen(true)}
                  >
                    Criar primeiro projeto
                  </Button>
                  <Button
                    variant="ghost"
                    icon={<Brain size={14} />}
                    onClick={() => setMemoryEditorOpen(true)}
                  >
                    Criar memória
                  </Button>
                </>
              )}
            </div>
          </div>
        ) : (
          <>
            <div className="knowledge-canvas">
              {webgl ? (
                <CanvasBoundary fallback={fallback}>
                  <Suspense fallback={<ViewerLoading />}>
                    <KnowledgeCanvas
                      scene={scene}
                      selected={selected}
                      onSelect={setSelected}
                      onHoverMemory={setHoveredMemory}
                      quality={settings.viewerQuality}
                      reducedMotion={reducedMotion}
                      paused={paused}
                      resetSignal={resetSignal}
                      category={category}
                      query={query}
                    />
                  </Suspense>
                </CanvasBoundary>
              ) : (
                fallback
              )}
            </div>

            <div className="ks-toolbar">
              <div className="ks-search">
                <Search size={14} />
                <Input
                  value={query}
                  placeholder="Buscar memória…"
                  aria-label="Buscar memória no Knowledge Space"
                  onChange={(event) => setQuery(event.target.value)}
                />
                {query ? (
                  <button
                    type="button"
                    className="search-clear"
                    aria-label="Limpar busca"
                    onClick={() => setQuery("")}
                  >
                    <X size={13} />
                  </button>
                ) : null}
                {matches.length > 0 ? (
                  <div className="ks-search-results">
                    {matches.map((memory) => (
                      <button
                        key={memory.nodeId}
                        type="button"
                        onClick={() => selectMemory(memory)}
                      >
                        <span
                          className="ks-result-dot"
                          style={{ background: memory.color }}
                          aria-hidden
                        />
                        <span>{memory.title}</span>
                        <em>{CATEGORY_META[memory.category].label}</em>
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>

              <div className="ks-filters">
                <Select
                  aria-label="Filtrar por projeto"
                  value={projectId}
                  onChange={(event) => {
                    setProjectId(event.target.value);
                    setSelected(null);
                  }}
                >
                  <option value="">Todos os projetos</option>
                  {(projectsQuery.data ?? []).map((project) => (
                    <option key={project.id} value={project.id}>
                      {project.name}
                    </option>
                  ))}
                </Select>
                <Select
                  aria-label="Filtrar por categoria"
                  value={category}
                  onChange={(event) => setCategory(event.target.value as MemoryCategory | "all")}
                >
                  <option value="all">Todas as categorias</option>
                  {CATEGORY_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="ks-controls">
                <div className="ks-quality">
                  <Gauge size={14} />
                  <select
                    aria-label="Qualidade do viewer"
                    value={settings.viewerQuality}
                    onChange={(event) =>
                      update({ viewerQuality: event.target.value as typeof settings.viewerQuality })
                    }
                  >
                    <option value="light">Economia</option>
                    <option value="balanced">Equilibrado</option>
                    <option value="full">Completo</option>
                  </select>
                </div>
                <IconButton
                  label={paused ? "Retomar movimento" : "Pausar movimento"}
                  size="sm"
                  onClick={() => setPaused((value) => !value)}
                >
                  {paused ? <Play size={15} /> : <Pause size={15} />}
                </IconButton>
                <IconButton
                  label="Restaurar câmera"
                  size="sm"
                  onClick={() => setResetSignal((value) => value + 1)}
                >
                  <Focus size={15} />
                </IconButton>
                <IconButton
                  label={fullscreen ? "Sair da tela cheia" : "Tela cheia"}
                  size="sm"
                  onClick={() => void toggleFullscreen()}
                >
                  {fullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
                </IconButton>
              </div>
            </div>

            <div className="ks-counts">
              <span>
                <Layers size={12} /> {formatNumber(scene.islands.length)}{" "}
                {scene.islands.length === 1 ? "ilha" : "ilhas"}
              </span>
              <span>
                <Brain size={12} /> {formatNumber(scene.memories.length)}{" "}
                {scene.memories.length === 1 ? "memória" : "memórias"}
              </span>
              <span>
                <Expand size={12} /> {formatNumber(scene.links.length)}{" "}
                {scene.links.length === 1 ? "relação" : "relações"}
              </span>
            </div>

            <div className="ks-legend">
              <span>
                <i className="ks-dot ks-dot-island" /> Projeto
              </span>
              <span>
                <i className="ks-dot ks-dot-memory" /> Memória
              </span>
              <span>
                <i className="ks-line" /> Relação
              </span>
            </div>

            <div className="ks-hint">
              <MousePointer2 size={12} /> Arraste para orbitar · scroll para zoom · clique para
              selecionar
            </div>

            {hoveredMemory ? (
              <div className="ks-hover-label" role="status">
                <span
                  className="ks-result-dot"
                  style={{ background: hoveredMemory.color }}
                  aria-hidden
                />
                <span>{hoveredMemory.title}</span>
                <em>{CATEGORY_META[hoveredMemory.category].label}</em>
              </div>
            ) : null}

            {selected ? (
              <aside className="ks-panel" aria-label="Detalhes da seleção">
                <div className="ks-panel-head">
                  <Badge tone={selected.type === "project" ? "info" : "violet"}>
                    {selected.type === "project" ? "Projeto" : "Memória"}
                  </Badge>
                  <IconButton label="Fechar painel" size="sm" onClick={() => setSelected(null)}>
                    <X size={14} />
                  </IconButton>
                </div>

                {selected.type === "project" && selectedIsland ? (
                  <div className="ks-panel-body">
                    <span className="ks-project-color" style={{ background: selectedIsland.color }} />
                    <h2>{selectedIsland.name}</h2>
                    <p>
                      {selectedIsland.description ||
                        "Projeto sem descrição. Use-o para agrupar memórias e contexto."}
                    </p>
                    <div className="ks-panel-meta">
                      <span>{formatNumber(selectedIsland.memoryCount)} memórias</span>
                      {selectedProject?.tags.length ? (
                        <span>{selectedProject.tags.slice(0, 3).join(" · ")}</span>
                      ) : null}
                    </div>
                    <div className="ks-panel-actions">
                      {selectedIsland.projectId ? (
                        <Button
                          size="sm"
                          variant="primary"
                          icon={<ArrowRight size={13} />}
                          onClick={() => navigate(`/projects/${selectedIsland.projectId}`)}
                        >
                          Abrir projeto
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => navigate("/memories")}
                        >
                          Ver memórias
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setProjectId(selectedIsland.projectId ?? "");
                          setSelected(null);
                        }}
                      >
                        Isolar ilha
                      </Button>
                    </div>
                  </div>
                ) : null}

                {selected.type === "memory" ? (
                  <div className="ks-panel-body">
                    {selectedMemoryQuery.isLoading ? (
                      <Skeleton lines={5} />
                    ) : selectedMemory ? (
                      <>
                        <div className="ks-panel-title">
                          <h2>{selectedMemory.title}</h2>
                          {selectedMemory.pinned ? <Badge tone="info">fixada</Badge> : null}
                        </div>
                        <div className="ks-panel-badges">
                          <CategoryBadge category={selectedMemory.category} />
                          <Badge tone="neutral">importância {selectedMemory.importance}/5</Badge>
                        </div>
                        <p className="ks-panel-content">{truncate(selectedMemory.content, 420)}</p>
                        <div className="ks-panel-meta">
                          {selectedMemory.projectName ? <span>{selectedMemory.projectName}</span> : null}
                          <span>atualizada {relativeTime(selectedMemory.updatedAt)}</span>
                        </div>
                        {selectedLinks.length > 0 ? (
                          <div className="ks-connections">
                            <span className="ks-connections-title">Conexões reais</span>
                            {selectedLinks.slice(0, 5).map((memory) => (
                              <button
                                key={memory.nodeId}
                                type="button"
                                onClick={() => selectMemory(memory)}
                              >
                                <span
                                  className="ks-result-dot"
                                  style={{ background: memory.color }}
                                  aria-hidden
                                />
                                {memory.title}
                              </button>
                            ))}
                          </div>
                        ) : null}
                        <div className="ks-panel-actions">
                          <Button
                            size="sm"
                            variant="primary"
                            icon={<ArrowRight size={13} />}
                            onClick={() => navigate(`/memories?edit=${selectedMemory.id}`)}
                          >
                            Abrir memória
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => navigate(`/memories?edit=${selectedMemory.id}`)}
                          >
                            Editar
                          </Button>
                        </div>
                      </>
                    ) : (
                      <p className="muted">Não foi possível carregar esta memória.</p>
                    )}
                  </div>
                ) : null}
              </aside>
            ) : null}
          </>
        )}
      </div>

      <ProjectEditor
        open={projectEditorOpen}
        onClose={() => setProjectEditorOpen(false)}
        onSaved={() => refresh()}
      />
      <MemoryEditor
        open={memoryEditorOpen}
        onClose={() => setMemoryEditorOpen(false)}
        defaultProjectId={projectId || null}
        onSaved={() => refresh()}
      />
    </div>
  );
}

function KnowledgeFallback({
  scene,
  selected,
  onSelect,
}: {
  scene: KnowledgeScene;
  selected: KnowledgeSelection | null;
  onSelect: (selection: KnowledgeSelection | null) => void;
}) {
  const max = Math.max(8, scene.bounds);
  const project = (value: number) => 500 + (value / max) * 420;
  const depth = (value: number) => 300 + (value / max) * 240;
  const byNode = new Map(scene.memories.map((memory) => [memory.nodeId, memory]));

  return (
    <div className="ks-fallback">
      <svg viewBox="0 0 1000 600" role="img" aria-label="Mapa 2D do Knowledge Space">
        {scene.links.map((link) => {
          const source = byNode.get(link.source);
          const target = byNode.get(link.target);
          if (!source || !target) return null;
          return (
            <line
              key={link.id}
              x1={project(source.position[0])}
              y1={depth(source.position[2])}
              x2={project(target.position[0])}
              y2={depth(target.position[2])}
              className="ks-fallback-link"
            />
          );
        })}
        {scene.islands.map((island) => {
          const cx = project(island.position[0]);
          const cy = depth(island.position[2]);
          const active = selected?.id === island.id;
          return (
            <g
              key={island.id}
              className="ks-fallback-island"
              onClick={() => onSelect({ id: island.id, type: "project", label: island.name, islandId: island.id })}
            >
              <circle cx={cx} cy={cy} r={island.radius * 22} fill={island.color} opacity={active ? 0.28 : 0.12} />
              <circle cx={cx} cy={cy} r={island.radius * 22} fill="none" stroke={island.color} strokeWidth={active ? 2 : 1} opacity={0.7} />
              <text x={cx} y={cy + 4} textAnchor="middle">{island.name}</text>
            </g>
          );
        })}
        {scene.memories.map((memory) => (
          <circle
            key={memory.nodeId}
            cx={project(memory.position[0])}
            cy={depth(memory.position[2])}
            r={selected?.id === memory.nodeId ? 6 : 3.5}
            fill={memory.color}
            className="ks-fallback-memory"
            onClick={() => onSelect(selectionForMemory(memory))}
          >
            <title>{memory.title}</title>
          </circle>
        ))}
      </svg>
      <span className="ks-fallback-note">Modo 2D · WebGL indisponível neste dispositivo</span>
    </div>
  );
}
