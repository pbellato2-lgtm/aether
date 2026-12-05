import type { GraphData, MemoryCategory, Project } from "@aether/core";
import { CATEGORY_META } from "./constants";

export type KnowledgeNodeType = "project" | "memory";

export interface KnowledgeSelection {
  id: string;
  type: KnowledgeNodeType;
  label: string;
  islandId: string | null;
}

export interface KnowledgeIsland {
  id: string;
  projectId: string | null;
  name: string;
  description: string;
  color: string;
  tags: string[];
  position: [number, number, number];
  radius: number;
  memoryCount: number;
}

export interface KnowledgeMemory {
  id: string;
  nodeId: string;
  title: string;
  category: MemoryCategory;
  importance: number;
  color: string;
  islandId: string | null;
  position: [number, number, number];
  width: number;
  depth: number;
  height: number;
  roofHeight: number;
  rotation: number;
}

export interface KnowledgeLink {
  id: string;
  source: string;
  target: string;
  weight: number;
}

export interface KnowledgeScene {
  islands: KnowledgeIsland[];
  memories: KnowledgeMemory[];
  links: KnowledgeLink[];
  bounds: number;
  unassignedCount: number;
}

const PROJECT_COLORS = ["#6d7cff", "#42c8b0", "#e6a85c", "#d77fae", "#9c86e8", "#5fa8e8"];

const BUILDING_PROFILE: Record<
  MemoryCategory,
  { width: number; depth: number; height: number; roof: number }
> = {
  semantic: { width: 1, depth: 0.95, height: 1.15, roof: 0.92 },
  episodic: { width: 1.18, depth: 1.05, height: 0.88, roof: 1 },
  procedural: { width: 1.22, depth: 1.05, height: 0.92, roof: 0.62 },
  preference: { width: 1.05, depth: 0.95, height: 0.9, roof: 1.1 },
  decision: { width: 0.88, depth: 0.88, height: 1.4, roof: 1.15 },
  observation: { width: 0.92, depth: 0.9, height: 0.82, roof: 0.9 },
  task: { width: 0.98, depth: 0.92, height: 1, roof: 0.95 },
};

function hashNodeId(value: string): number {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
  }
  return hash;
}

function seeded(index: number, salt: number): number {
  const value = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

function memoryColor(category: MemoryCategory): string {
  return CATEGORY_META[category]?.color ?? "#8fa2b8";
}

export function buildKnowledgeScene(
  graph: GraphData | undefined,
  projects: Project[],
): KnowledgeScene {
  if (!graph) {
    return { islands: [], memories: [], links: [], bounds: 10, unassignedCount: 0 };
  }

  const projectById = new Map(projects.map((project) => [project.id, project]));
  const memoriesByProject = new Map<string, string[]>();
  const containsByMemory = new Map<string, string>();

  for (const edge of graph.edges) {
    if (edge.type !== "contains") continue;
    const projectNode = graph.nodes.find((node) => node.id === edge.source);
    if (!projectNode || projectNode.type !== "project") continue;
    const list = memoriesByProject.get(projectNode.id) ?? [];
    list.push(edge.target);
    memoriesByProject.set(projectNode.id, list);
    containsByMemory.set(edge.target, projectNode.id);
  }

  const projectNodes = graph.nodes.filter((node) => node.type === "project");

  const memoryNodes = graph.nodes.filter((node) => node.type === "memory");
  const unassigned = memoryNodes.filter((node) => !containsByMemory.has(node.id));

  const islands: KnowledgeIsland[] = projectNodes.map((node, index) => {
    const projectId = node.id.replace(/^project:/, "");
    const project = projectById.get(projectId);
    const count = memoriesByProject.get(node.id)?.length ?? 0;
    return {
      id: node.id,
      projectId,
      name: node.label,
      description: project?.description ?? "",
      color: project?.color ?? PROJECT_COLORS[index % PROJECT_COLORS.length]!,
      tags: project?.tags ?? [],
      position: [0, 0, 0],
      radius: 1.05 + Math.min(0.85, Math.sqrt(count) * 0.16),
      memoryCount: count,
    };
  });

  if (unassigned.length > 0) {
    islands.push({
      id: "project:workspace",
      projectId: null,
      name: "Sem projeto",
      description: "Memórias ainda não vinculadas a um projeto.",
      color: "#8fa2b8",
      tags: [],
      position: [0, 0, 0],
      radius: 1.05 + Math.min(0.85, Math.sqrt(unassigned.length) * 0.16),
      memoryCount: unassigned.length,
    });
  }

  // Layout determinístico: ilhas em anel, memórias em vila sobre cada ilha.
  const count = islands.length;
  const ringRadius = count <= 1 ? 0 : Math.max(3.6, 2.1 * Math.sqrt(count) + 1.8);
  islands.forEach((island, index) => {
    if (count === 1) {
      island.position = [0, 0, 0];
      return;
    }
    const angle = (index / count) * Math.PI * 2 + Math.PI / 6;
    const height = Math.sin(index * 1.7) * 0.35;
    island.position = [
      Math.cos(angle) * ringRadius,
      height,
      Math.sin(angle) * ringRadius,
    ];
  });

  const memories: KnowledgeMemory[] = [];

  for (const island of islands) {
    const nodeIds =
      island.id === "project:workspace"
        ? unassigned.map((node) => node.id)
        : (memoriesByProject.get(island.id) ?? []);
    const total = Math.max(1, nodeIds.length);
    const islandSeed = hashNodeId(island.id) % 1000;
    const angleOffset = seeded(islandSeed, 3) * Math.PI * 2;
    const nodeById = new Map(graph.nodes.map((node) => [node.id, node]));
    nodeIds.forEach((nodeId, index) => {
      const node = nodeById.get(nodeId);
      if (!node || node.type !== "memory") return;
      const category = node.category ?? "observation";
      const importance = node.importance ?? 3;
      const profile = BUILDING_PROFILE[category];
      const angle = angleOffset + index * 2.399963;
      const spread =
        total === 1 ? 0.28 : 0.16 + 0.44 * Math.sqrt((index + 0.5) / total);
      const jitter = (seeded(index, islandSeed + 41) - 0.5) * island.radius * 0.035;
      const distance = Math.min(
        island.radius * 0.64,
        Math.max(0.05, island.radius * spread + jitter),
      );
      const base = 0.23 + importance * 0.028;
      const sizeJitter = 0.92 + seeded(index, islandSeed + 51) * 0.16;
      const width = base * profile.width * sizeJitter;
      const depth = base * profile.depth * sizeJitter;
      const height =
        base * profile.height * (0.92 + seeded(index, islandSeed + 61) * 0.16);
      const roofHeight = Math.max(0.075, height * 0.42 * profile.roof);
      const rotation = Math.PI / 2 - angle;
      memories.push({
        id: node.id.replace(/^memory:/, ""),
        nodeId: node.id,
        title: node.label,
        category,
        importance,
        color: memoryColor(category),
        islandId: island.id,
        position: [
          island.position[0] + Math.cos(angle) * distance,
          island.position[1] + 0.16,
          island.position[2] + Math.sin(angle) * distance,
        ],
        width,
        depth,
        height,
        roofHeight,
        rotation,
      });
    });
  }

  const memoryIds = new Set(memories.map((memory) => memory.nodeId));
  const links = graph.edges
    .filter(
      (edge) =>
        edge.type === "related" && memoryIds.has(edge.source) && memoryIds.has(edge.target),
    )
    .map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      weight: edge.weight,
    }));

  let bounds = 8;
  for (const island of islands) {
    bounds = Math.max(
      bounds,
      Math.hypot(island.position[0], island.position[2]) + island.radius + 2,
    );
  }

  return {
    islands,
    memories,
    links,
    bounds,
    unassignedCount: unassigned.length,
  };
}

export function selectionForIsland(island: KnowledgeIsland): KnowledgeSelection {
  return {
    id: island.id,
    type: "project",
    label: island.name,
    islandId: island.id,
  };
}

export function selectionForMemory(memory: KnowledgeMemory): KnowledgeSelection {
  return {
    id: memory.nodeId,
    type: "memory",
    label: memory.title,
    islandId: memory.islandId,
  };
}

export function findIsland(scene: KnowledgeScene, id: string | null): KnowledgeIsland | null {
  if (!id) return null;
  return scene.islands.find((island) => island.id === id) ?? null;
}
