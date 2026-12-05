import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Network, Search, Tags } from "lucide-react";
import type { GraphData, GraphNode, Project } from "@aether/core";
import { api } from "../lib/api";
import { CATEGORY_META } from "../lib/constants";
import { formatNumber } from "../lib/format";
import { useApp } from "../app/state";
import { OrbitViewer, type OrbitEdge, type OrbitNode } from "../components/orbit";
import {
  Badge,
  Button,
  CategoryBadge,
  EmptyState,
  ErrorState,
  Input,
  Select,
  Skeleton,
} from "../components/ui";

function nodeColor(node: GraphNode): string {
  if (node.type === "project") return "#d9e0ff";
  if (node.type === "tag") return "#7e8aa6";
  return node.category ? CATEGORY_META[node.category].color : "#8ea2ff";
}

function toOrbitNode(node: GraphNode): OrbitNode {
  return {
    id: node.id,
    label: node.label,
    type: node.type === "project" ? "project" : node.type === "tag" ? "tag" : "memory",
    color: nodeColor(node),
    size: node.type === "project" ? 9.5 : node.type === "tag" ? 3.4 : 5.4,
    meta: node.category,
  };
}

export function GraphPage() {
  const { workspaceId } = useApp();
  const navigate = useNavigate();
  const [projectId, setProjectId] = useState("");
  const [limit, setLimit] = useState(120);
  const [selected, setSelected] = useState<GraphNode | null>(null);
  const [filter, setFilter] = useState("");

  const projectsQuery = useQuery({
    queryKey: ["projects", workspaceId],
    queryFn: ({ signal }) =>
      api.get<Project[]>(`/api/v1/workspaces/${workspaceId}/projects`, signal),
    enabled: Boolean(workspaceId),
    staleTime: 60_000,
  });

  const graphQuery = useQuery({
    queryKey: ["graph", workspaceId, projectId, limit],
    queryFn: ({ signal }) =>
      api.get<GraphData>(
        `/api/v1/workspaces/${workspaceId}/graph?limit=${limit}${projectId ? `&projectId=${projectId}` : ""}`,
        signal,
      ),
    enabled: Boolean(workspaceId),
  });

  const visibleGraph = useMemo(() => {
    if (!graphQuery.data) return null;
    const needle = filter.trim().toLowerCase();
    if (!needle) return graphQuery.data;
    const nodes = graphQuery.data.nodes.filter((node) =>
      node.label.toLowerCase().includes(needle),
    );
    const ids = new Set(nodes.map((node) => node.id));
    return {
      ...graphQuery.data,
      nodes,
      edges: graphQuery.data.edges.filter(
        (edge) => ids.has(edge.source) || ids.has(edge.target),
      ),
    };
  }, [graphQuery.data, filter]);

  const orbitNodes = useMemo(
    () => (visibleGraph?.nodes ?? []).map(toOrbitNode),
    [visibleGraph],
  );

  const orbitEdges = useMemo<OrbitEdge[]>(
    () =>
      (visibleGraph?.edges ?? []).map((edge) => ({
        id: edge.id,
        source: edge.source,
        target: edge.target,
        type: edge.type,
      })),
    [visibleGraph],
  );

  const selectedEdges = useMemo(() => {
    if (!visibleGraph || !selected) return [];
    return visibleGraph.edges.filter(
      (edge) => edge.source === selected.id || edge.target === selected.id,
    );
  }, [visibleGraph, selected]);

  const selectedDetail = useQuery({
    queryKey: ["graph-memory-detail", selected?.id],
    queryFn: ({ signal }) =>
      api.get<{ memory: { id: string; title: string; content: string; category: string; projectName?: string | null } }>(
        `/api/v1/memories/${selected?.id.replace(/^memory:/, "")}`,
        signal,
      ),
    enabled: Boolean(selected && selected.type === "memory"),
  });

  if (graphQuery.isLoading) {
    return (
      <div className="page-stack">
        <Skeleton lines={3} />
        <Skeleton lines={12} />
      </div>
    );
  }

  if (graphQuery.isError) {
    return <ErrorState error={graphQuery.error} onRetry={() => void graphQuery.refetch()} />;
  }

  return (
    <div className="page-stack">
      <header className="page-header graph-header">
        <div>
          <span className="page-eyebrow">Observatório · visualização 3D</span>
          <h1>Grafo de memória</h1>
          <p className="page-description">
            Uma constelação navegável de memórias, projetos e tags. Arraste para orbitar,
            use o scroll para aproximar e clique em um nó para inspecionar.
          </p>
        </div>
        <div className="page-actions">
          <Select
            aria-label="Filtrar grafo por projeto"
            value={projectId}
            onChange={(event) => {
              setProjectId(event.target.value);
              setSelected(null);
            }}
          >
            <option value="">Todo o workspace</option>
            {(projectsQuery.data ?? []).map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Limite de nós"
            value={limit}
            onChange={(event) => setLimit(Number(event.target.value))}
          >
            <option value={40}>40 nós</option>
            <option value={80}>80 nós</option>
            <option value={120}>120 nós</option>
            <option value={200}>200 nós</option>
          </Select>
        </div>
      </header>

      <div className="graph-layout">
        <section className="panel graph-panel">
          <div className="graph-toolbar">
            <div className="search-field compact-search">
              <Search size={15} />
              <Input
                value={filter}
                placeholder="Destacar nó por título…"
                onChange={(event) => setFilter(event.target.value)}
              />
            </div>
            <div className="graph-toolbar-meta">
              <span>{formatNumber(orbitNodes.length)} nós</span>
              <span>{formatNumber(orbitEdges.length)} arestas</span>
            </div>
          </div>

          {(visibleGraph?.nodes.length ?? 0) === 0 ? (
            <EmptyState
              icon={<Network size={22} />}
              title="Nenhum nó para exibir"
              description="Crie memórias, projetos e tags para popular o grafo."
            />
          ) : (
            <div className="graph-canvas">
              <OrbitViewer
                nodes={orbitNodes}
                edges={orbitEdges}
                selectedId={selected?.id}
                onSelect={(id) => {
                  const node = visibleGraph?.nodes.find((entry) => entry.id === id);
                  if (node) setSelected(node);
                }}
              />
            </div>
          )}

          <div className="graph-footer">
            <div className="graph-legend">
              <span>
                <i className="legend-dot legend-project" /> Projeto
              </span>
              <span>
                <i className="legend-dot legend-memory" /> Memória
              </span>
              <span>
                <i className="legend-dot legend-tag" /> Tag
              </span>
              <span>
                <i className="legend-line legend-related" /> Relação
              </span>
              <span>
                <i className="legend-line legend-tagged" /> Tag
              </span>
            </div>
            <span className="graph-depth-note">profundidade real · projeção perspectiva</span>
          </div>
        </section>

        <aside className="graph-side">
          <section className="panel">
            <div className="panel-head">
              <div>
                <h2>Composição</h2>
                <p>Nós e arestas carregados.</p>
              </div>
            </div>
            <div className="graph-stats">
              <div>
                <span>Memórias</span>
                <strong>{formatNumber(visibleGraph?.nodes.filter((node) => node.type === "memory").length ?? 0)}</strong>
              </div>
              <div>
                <span>Projetos</span>
                <strong>{formatNumber(visibleGraph?.nodes.filter((node) => node.type === "project").length ?? 0)}</strong>
              </div>
              <div>
                <span>Tags</span>
                <strong>{formatNumber(visibleGraph?.nodes.filter((node) => node.type === "tag").length ?? 0)}</strong>
              </div>
              <div>
                <span>Arestas</span>
                <strong>{formatNumber(visibleGraph?.edges.length ?? 0)}</strong>
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-head">
              <div>
                <h2>Nó selecionado</h2>
                <p>Clique em um nó do grafo.</p>
              </div>
            </div>
            {!selected ? (
              <EmptyState icon={<Network size={20} />} title="Nada selecionado" compact />
            ) : (
              <div className="graph-selected">
                <Badge tone={selected.type === "project" ? "info" : selected.type === "tag" ? "neutral" : "violet"}>
                  {selected.type}
                </Badge>
                <h3>{selected.label}</h3>
                {selected.type === "memory" && selected.category ? (
                  <CategoryBadge category={selected.category} />
                ) : null}
                {selected.type === "memory" && selected.importance ? (
                  <span className="muted small">Importância {selected.importance}/5</span>
                ) : null}
                {selectedDetail.data?.memory ? (
                  <p className="graph-snippet">{selectedDetail.data.memory.content.slice(0, 240)}…</p>
                ) : null}
                <div className="graph-selected-actions">
                  {selected.type === "memory" ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        navigate(`/memories?edit=${selected.id.replace(/^memory:/, "")}`)
                      }
                    >
                      Abrir memória
                    </Button>
                  ) : null}
                  {selected.type === "project" ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => navigate(`/projects/${selected.id.replace(/^project:/, "")}`)}
                    >
                      Abrir projeto
                    </Button>
                  ) : null}
                  {selected.type === "tag" ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      icon={<Tags size={13} />}
                      onClick={() => navigate(`/recall?q=${encodeURIComponent(selected.label)}`)}
                    >
                      Buscar tag
                    </Button>
                  ) : null}
                </div>
                <p className="muted small">{selectedEdges.length} conexões diretas.</p>
              </div>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
