import type { GraphData, MemoryCategory, Project } from "@aether/core";
import { describe, expect, it } from "vitest";
import { buildKnowledgeScene } from "../apps/web/src/lib/knowledge";

const project: Project = {
  id: "alpha",
  workspaceId: "workspace-1",
  name: "Alpha",
  description: "Projeto de teste",
  icon: "sparkles",
  color: "#6d7cff",
  tags: ["teste"],
  visibility: "workspace",
  createdBy: "user-1",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  archivedAt: null,
};

const categories: MemoryCategory[] = [
  "semantic",
  "episodic",
  "procedural",
  "preference",
  "decision",
  "observation",
  "task",
];

function graphFor(count: number): GraphData {
  return {
    nodes: [
      { id: "project:alpha", label: "Alpha", type: "project" },
      ...Array.from({ length: count }, (_, index) => ({
        id: `memory:${index}`,
        label: `Memória ${index}`,
        type: "memory" as const,
        category: categories[index % categories.length]!,
        importance: (index % 5) + 1,
      })),
    ],
    edges: Array.from({ length: count }, (_, index) => ({
      id: `contains:${index}`,
      source: "project:alpha",
      target: `memory:${index}`,
      type: "contains" as const,
      weight: 1,
    })),
    generatedAt: "2026-01-01T00:00:00.000Z",
  };
}

describe("buildKnowledgeScene", () => {
  it("distribui uma casa válida por memória dentro da ilha", () => {
    const scene = buildKnowledgeScene(graphFor(categories.length), [project]);
    expect(scene.memories).toHaveLength(categories.length);

    const island = scene.islands[0]!;
    for (const memory of scene.memories) {
      expect(memory.islandId).toBe(island.id);
      expect(memory.width).toBeGreaterThan(0);
      expect(memory.depth).toBeGreaterThan(0);
      expect(memory.height).toBeGreaterThan(0);
      expect(memory.roofHeight).toBeGreaterThan(0);
      expect(memory.position[1]).toBeCloseTo(island.position[1] + 0.16, 6);

      const offsetX = memory.position[0] - island.position[0];
      const offsetZ = memory.position[2] - island.position[2];
      expect(Math.hypot(offsetX, offsetZ)).toBeLessThanOrEqual(island.radius * 0.64 + 1e-6);

      // A fachada (eixo +Z local) aponta para fora do centro da ilha.
      const outward = Math.sin(memory.rotation) * offsetX + Math.cos(memory.rotation) * offsetZ;
      expect(outward).toBeGreaterThan(0);
    }
  });

  it("é determinístico e amplia a casa conforme a importância", () => {
    const first = buildKnowledgeScene(graphFor(4), [project]);
    const second = buildKnowledgeScene(graphFor(4), [project]);

    expect(second.memories.map((memory) => memory.position)).toEqual(
      first.memories.map((memory) => memory.position),
    );
    expect(second.memories.map((memory) => memory.height)).toEqual(
      first.memories.map((memory) => memory.height),
    );

    const sameCategory = buildKnowledgeScene(
      {
        nodes: [
          { id: "project:alpha", label: "Alpha", type: "project" },
          { id: "memory:low", label: "Baixa", type: "memory", category: "semantic", importance: 1 },
          { id: "memory:high", label: "Alta", type: "memory", category: "semantic", importance: 5 },
        ],
        edges: [
          { id: "edge-low", source: "project:alpha", target: "memory:low", type: "contains", weight: 1 },
          {
            id: "edge-high",
            source: "project:alpha",
            target: "memory:high",
            type: "contains",
            weight: 1,
          },
        ],
        generatedAt: "2026-01-01T00:00:00.000Z",
      },
      [project],
    );
    const low = sameCategory.memories.find((memory) => memory.id === "low")!;
    const high = sameCategory.memories.find((memory) => memory.id === "high")!;
    expect(high.height).toBeGreaterThan(low.height);
    expect(high.width).toBeGreaterThan(low.width);
  });

  it("mantém vínculos apenas entre memórias existentes", () => {
    const graph = graphFor(2);
    graph.edges.push(
      { id: "related:valid", source: "memory:0", target: "memory:1", type: "related", weight: 2 },
      { id: "related:invalid", source: "memory:0", target: "memory:missing", type: "related", weight: 1 },
    );
    const scene = buildKnowledgeScene(graph, [project]);
    expect(scene.links).toEqual([
      { id: "related:valid", source: "memory:0", target: "memory:1", weight: 2 },
    ]);
  });
});
