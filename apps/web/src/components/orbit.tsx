import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Maximize2, Minus, Move3d, Plus } from "lucide-react";
import { useAppearance } from "../app/appearance";
import { cn } from "./ui";

const VIEW_W = 960;
const VIEW_H = 640;
const MIN_ZOOM = 0.55;
const MAX_ZOOM = 2.35;

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

interface Projected extends Vec3 {
  scale: number;
}

export interface OrbitNode {
  id: string;
  label: string;
  type: "memory" | "project" | "tag" | "stat";
  color: string;
  size?: number;
  meta?: string;
  value?: string;
  href?: string;
}

export interface OrbitEdge {
  id: string;
  source: string;
  target: string;
  type?: "related" | "tagged" | "project" | string;
}

export interface OrbitStat extends OrbitNode {
  type: "stat";
  value: string;
  href: string;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) / 4294967295;
}

function spherePoint(index: number, count: number): Vec3 {
  if (count <= 1) return { x: 0, y: 0, z: 1 };
  const y = 1 - (index / (count - 1)) * 2;
  const radius = Math.sqrt(Math.max(0, 1 - y * y));
  const theta = index * 2.399963229728653;
  return {
    x: Math.cos(theta) * radius,
    y,
    z: Math.sin(theta) * radius,
  };
}

function projectPoint(point: Vec3, yaw: number, pitch: number, zoom: number): Projected {
  const cosYaw = Math.cos(yaw);
  const sinYaw = Math.sin(yaw);
  const cosPitch = Math.cos(pitch);
  const sinPitch = Math.sin(pitch);
  const x1 = point.x * cosYaw - point.z * sinYaw;
  const z1 = point.x * sinYaw + point.z * cosYaw;
  const y1 = point.y * cosPitch - z1 * sinPitch;
  const z2 = point.y * sinPitch + z1 * cosPitch;
  const perspective = 2.65 / (2.65 - z2);
  const radius = Math.min(VIEW_W, VIEW_H) * 0.37;
  return {
    x: VIEW_W / 2 + x1 * radius * zoom * perspective,
    y: VIEW_H / 2 + y1 * radius * zoom * perspective,
    z: z2,
    scale: perspective,
  };
}

function ringPath(
  radius: number,
  tiltX: number,
  tiltZ: number,
  yaw: number,
  pitch: number,
  zoom: number,
): string {
  const points: string[] = [];
  const segments = 72;
  for (let index = 0; index <= segments; index += 1) {
    const angle = (index / segments) * Math.PI * 2;
    const x0 = Math.cos(angle) * radius;
    const z0 = Math.sin(angle) * radius;
    const y0 = z0 * Math.sin(tiltX);
    const z1 = z0 * Math.cos(tiltX);
    const x = x0 * Math.cos(tiltZ) - y0 * Math.sin(tiltZ);
    const y = x0 * Math.sin(tiltZ) + y0 * Math.cos(tiltZ);
    const projected = projectPoint({ x, y, z: z1 }, yaw, pitch, zoom);
    points.push(`${index === 0 ? "M" : "L"}${projected.x.toFixed(1)} ${projected.y.toFixed(1)}`);
  }
  return `${points.join(" ")} Z`;
}

interface CameraOptions {
  autoRotate?: boolean;
  onTap?: (nodeId: string) => void;
  initialYaw?: number;
  initialPitch?: number;
}

function useOrbitCamera({
  autoRotate = true,
  onTap,
  initialYaw = -0.42,
  initialPitch = 0.26,
}: CameraOptions) {
  const { reducedMotion } = useAppearance();
  const [yaw, setYaw] = useState(initialYaw);
  const [pitch, setPitch] = useState(initialPitch);
  const [zoom, setZoom] = useState(1);
  const [dragging, setDragging] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    x: number;
    y: number;
    yaw: number;
    pitch: number;
    pointerId: number;
  } | null>(null);
  const movedRef = useRef(false);
  const pressedNodeRef = useRef<string | null>(null);
  const velocityRef = useRef({ yaw: 0, pitch: 0 });
  const visibleRef = useRef(true);
  const onTapRef = useRef(onTap);
  onTapRef.current = onTap;

  useEffect(() => {
    const element = containerRef.current;
    if (!element || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) visibleRef.current = entry.isIntersecting;
      },
      { threshold: 0.05 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      setZoom((current) => clamp(current - event.deltaY * 0.0012, MIN_ZOOM, MAX_ZOOM));
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, []);

  useEffect(() => {
    if (!autoRotate || reducedMotion) return;
    let frame = 0;
    let last = 0;
    const tick = (now: number) => {
      frame = window.requestAnimationFrame(tick);
      if (document.hidden || !visibleRef.current) {
        last = now;
        return;
      }
      if (!last) last = now;
      const delta = Math.min(64, now - last);
      if (delta < 32) return;
      last = now;
      if (dragRef.current) return;
      const velocity = velocityRef.current;
      if (Math.abs(velocity.yaw) > 0.00002 || Math.abs(velocity.pitch) > 0.00002) {
        setYaw((current) => current + velocity.yaw * delta);
        setPitch((current) => clamp(current + velocity.pitch * delta, -1.18, 1.18));
        velocity.yaw *= 0.94;
        velocity.pitch *= 0.94;
        return;
      }
      setYaw((current) => current + delta * 0.000055);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [autoRotate, reducedMotion]);

  const reset = useCallback(() => {
    setYaw(initialYaw);
    setPitch(initialPitch);
    setZoom(1);
    velocityRef.current = { yaw: 0, pitch: 0 };
  }, [initialPitch, initialYaw]);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const target = event.target;
    if (
      target instanceof Element &&
      target.closest("button, a, input, select, textarea, [role='button']:not([data-orbit-node])")
    ) {
      return;
    }
    const nodeElement =
      target instanceof Element ? target.closest<SVGGElement>("[data-orbit-node]") : null;
    pressedNodeRef.current = nodeElement?.dataset.orbitNode ?? null;
    movedRef.current = false;
    velocityRef.current = { yaw: 0, pitch: 0 };
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      x: event.clientX,
      y: event.clientY,
      yaw,
      pitch,
      pointerId: event.pointerId,
    };
    setDragging(true);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) movedRef.current = true;
    const nextYaw = drag.yaw + dx * 0.006;
    const nextPitch = clamp(drag.pitch + dy * 0.005, -1.18, 1.18);
    velocityRef.current = {
      yaw: (nextYaw - yaw) * 0.12,
      pitch: (nextPitch - pitch) * 0.12,
    };
    setYaw(nextYaw);
    setPitch(nextPitch);
  };

  const finishPointer = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    const nodeId = pressedNodeRef.current;
    const moved = movedRef.current;
    dragRef.current = null;
    pressedNodeRef.current = null;
    setDragging(false);
    if (!moved && nodeId) {
      onTapRef.current?.(nodeId);
      velocityRef.current = { yaw: 0, pitch: 0 };
    }
  };

  return {
    yaw,
    pitch,
    zoom,
    setZoom,
    dragging,
    containerRef,
    reset,
    containerProps: {
      ref: containerRef,
      onPointerDown,
      onPointerMove,
      onPointerUp: finishPointer,
      onPointerCancel: finishPointer,
    },
  };
}

function stars(count: number) {
  return Array.from({ length: count }, (_, index) => {
    const x = hashString(`x-${index}`) * VIEW_W;
    const y = hashString(`y-${index}`) * VIEW_H;
    const radius = 0.35 + hashString(`r-${index}`) * 1.25;
    const opacity = 0.12 + hashString(`o-${index}`) * 0.55;
    return { x, y, radius, opacity };
  });
}

function buildPositions(nodes: OrbitNode[]): Map<string, Vec3> {
  const positions = new Map<string, Vec3>();
  const groups = new Map<string, OrbitNode[]>();
  for (const node of nodes) {
    const group = groups.get(node.type) ?? [];
    group.push(node);
    groups.set(node.type, group);
  }
  for (const [type, group] of groups) {
    const shell = type === "project" ? 0.4 : type === "tag" ? 0.98 : 0.71;
    group.forEach((node, index) => {
      const point = spherePoint(index, group.length);
      const jitter = 0.94 + hashString(node.id) * 0.12;
      positions.set(node.id, {
        x: point.x * shell * jitter,
        y: point.y * shell * jitter,
        z: point.z * shell * jitter,
      });
    });
  }
  return positions;
}

export function OrbitViewer({
  nodes,
  edges = [],
  selectedId,
  onSelect,
  className,
  ariaLabel = "Visualização orbital do grafo",
}: {
  nodes: OrbitNode[];
  edges?: OrbitEdge[];
  selectedId?: string | null;
  onSelect?: (nodeId: string) => void;
  className?: string;
  ariaLabel?: string;
}) {
  const camera = useOrbitCamera({ onTap: onSelect });
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const positions = useMemo(() => buildPositions(nodes), [nodes]);
  const projected = useMemo(() => {
    const map = new Map<string, Projected>();
    for (const node of nodes) {
      const position = positions.get(node.id);
      if (position) map.set(node.id, projectPoint(position, camera.yaw, camera.pitch, camera.zoom));
    }
    return map;
  }, [camera.pitch, camera.yaw, camera.zoom, nodes, positions]);

  const activeId = hoveredId ?? selectedId ?? null;
  const connected = useMemo(() => {
    if (!activeId) return new Set<string>();
    const ids = new Set<string>();
    for (const edge of edges) {
      if (edge.source === activeId) ids.add(edge.target);
      if (edge.target === activeId) ids.add(edge.source);
    }
    return ids;
  }, [activeId, edges]);

  const orderedNodes = useMemo(
    () =>
      nodes
        .slice()
        .sort(
          (left, right) =>
            (projected.get(left.id)?.z ?? 0) - (projected.get(right.id)?.z ?? 0),
        ),
    [nodes, projected],
  );

  const hovered = hoveredId ? nodes.find((node) => node.id === hoveredId) : null;
  const starField = useMemo(() => stars(56), []);

  return (
    <div
      className={cn("orbit-viewer", camera.dragging && "is-dragging", className)}
      {...camera.containerProps}
      role="group"
      aria-label={ariaLabel}
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === "+" || event.key === "=") {
          camera.setZoom((current) => clamp(current + 0.12, MIN_ZOOM, MAX_ZOOM));
        }
        if (event.key === "-") {
          camera.setZoom((current) => clamp(current - 0.12, MIN_ZOOM, MAX_ZOOM));
        }
        if (event.key === "0") camera.reset();
      }}
    >
      <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} className="orbit-svg" aria-hidden>
        <defs>
          <radialGradient id="orbit-bg" cx="0.5" cy="0.42" r="0.72">
            <stop offset="0" stopColor="#16244a" />
            <stop offset="0.55" stopColor="#0a1024" />
            <stop offset="1" stopColor="#05070f" />
          </radialGradient>
          <radialGradient id="orbit-core" cx="0.4" cy="0.35" r="0.7">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="0.28" stopColor="#b9c8ff" />
            <stop offset="0.7" stopColor="#5f76ff" />
            <stop offset="1" stopColor="#2438b8" />
          </radialGradient>
          <filter id="orbit-glow" x="-80%" y="-80%" width="260%" height="260%">
            <feGaussianBlur stdDeviation="4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <filter id="orbit-soft-glow" x="-100%" y="-100%" width="300%" height="300%">
            <feGaussianBlur stdDeviation="12" />
          </filter>
        </defs>

        <rect width={VIEW_W} height={VIEW_H} fill="url(#orbit-bg)" />
        <g className="orbit-stars">
          {starField.map((star, index) => (
            <circle
              key={index}
              cx={star.x}
              cy={star.y}
              r={star.radius}
              fill="#dfe7ff"
              opacity={star.opacity}
            />
          ))}
        </g>

        <g className="orbit-rings" fill="none">
          <path
            d={ringPath(0.55, 0.24, 0.1, camera.yaw, camera.pitch, camera.zoom)}
            stroke="rgba(150, 170, 255, 0.22)"
            strokeWidth="0.8"
          />
          <path
            d={ringPath(0.82, -0.34, -0.22, camera.yaw, camera.pitch, camera.zoom)}
            stroke="rgba(150, 170, 255, 0.14)"
            strokeWidth="0.7"
          />
          <path
            d={ringPath(1.04, 0.76, 0.35, camera.yaw, camera.pitch, camera.zoom)}
            stroke="rgba(150, 170, 255, 0.09)"
            strokeWidth="0.6"
          />
        </g>

        <g className="graph-edges orbit-edges">
          {edges.map((edge) => {
            const source = projected.get(edge.source);
            const target = projected.get(edge.target);
            if (!source || !target) return null;
            const active =
              activeId === edge.source ||
              activeId === edge.target ||
              (selectedId === edge.source && selectedId === edge.target);
            const depth = (source.z + target.z) / 2;
            const opacity = active ? 0.78 : clamp(0.08 + (depth + 1) * 0.08, 0.06, 0.24);
            return (
              <line
                key={edge.id}
                x1={source.x}
                y1={source.y}
                x2={target.x}
                y2={target.y}
                className={cn(
                  "edge",
                  edge.type === "related" && "edge-related",
                  edge.type === "tagged" && "edge-tagged",
                  active && "is-active",
                )}
                opacity={opacity}
              />
            );
          })}
        </g>

        <g className="graph-nodes orbit-nodes">
          {orderedNodes.map((node) => {
            const point = projected.get(node.id);
            if (!point) return null;
            const isSelected = selectedId === node.id;
            const isHovered = hoveredId === node.id;
            const isConnected = connected.has(node.id);
            const dimmed = Boolean(activeId) && !isSelected && !isHovered && !isConnected;
            const base =
              node.size ?? (node.type === "project" ? 8.5 : node.type === "tag" ? 3.6 : 5.6);
            const radius = Math.max(2.4, base * point.scale * (0.72 + camera.zoom * 0.28));
            const showLabel = node.type === "project" || isSelected || isHovered;
            return (
              <g
                key={node.id}
                data-orbit-node={node.id}
                className={cn(
                  "graph-node orbit-node",
                  isSelected && "is-selected",
                  isHovered && "is-hovered",
                  dimmed && "is-dimmed",
                )}
                transform={`translate(${point.x.toFixed(2)} ${point.y.toFixed(2)})`}
                role="button"
                tabIndex={0}
                aria-label={`${node.type}: ${node.label}`}
                onPointerEnter={() => setHoveredId(node.id)}
                onPointerLeave={() => setHoveredId((current) => (current === node.id ? null : current))}
                onFocus={() => setHoveredId(node.id)}
                onBlur={() => setHoveredId((current) => (current === node.id ? null : current))}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onSelect?.(node.id);
                  }
                }}
              >
                <circle r={Math.max(14, radius + 9)} fill="transparent" />
                {(isSelected || isHovered) && (
                  <circle
                    r={radius + 7}
                    fill="none"
                    stroke={node.color}
                    strokeWidth="1.2"
                    opacity="0.8"
                    filter="url(#orbit-glow)"
                  />
                )}
                <circle
                  r={radius + 3.2}
                  fill={node.color}
                  opacity={dimmed ? 0.1 : 0.2}
                  filter="url(#orbit-glow)"
                />
                <circle
                  r={radius}
                  fill={node.color}
                  stroke={isSelected ? "#ffffff" : "rgba(255,255,255,0.58)"}
                  strokeWidth={isSelected ? 1.6 : 0.7}
                  opacity={dimmed ? 0.38 : 1}
                />
                <circle r={Math.max(1.1, radius * 0.24)} fill="#ffffff" opacity="0.82" />
                {showLabel ? (
                  <text
                    y={radius + 15}
                    textAnchor="middle"
                    className="graph-label orbit-label"
                  >
                    {node.label.length > 26 ? `${node.label.slice(0, 24)}…` : node.label}
                  </text>
                ) : null}
              </g>
            );
          })}
        </g>
      </svg>

      <div className="orbit-hud orbit-hud-top">
        <span className="orbit-kicker">ORBITAL VIEW</span>
        <span className="orbit-meta">
          {hovered ? hovered.label : `${nodes.length} nós · ${edges.length} arestas`}
        </span>
      </div>

      <div className="orbit-hud orbit-hud-bottom">
        <span className="orbit-hint">
          <Move3d size={12} /> arraste para orbitar
        </span>
        <span className="orbit-hint">scroll para zoom</span>
        <div className="orbit-zoom">
          <button
            type="button"
            aria-label="Diminuir zoom"
            onClick={() => camera.setZoom((current) => clamp(current - 0.12, MIN_ZOOM, MAX_ZOOM))}
          >
            <Minus size={12} />
          </button>
          <span>{Math.round(camera.zoom * 100)}%</span>
          <button
            type="button"
            aria-label="Aumentar zoom"
            onClick={() => camera.setZoom((current) => clamp(current + 0.12, MIN_ZOOM, MAX_ZOOM))}
          >
            <Plus size={12} />
          </button>
          <button type="button" aria-label="Reajustar visualização" onClick={camera.reset}>
            <Maximize2 size={12} />
          </button>
        </div>
      </div>
    </div>
  );
}

export function SystemOrbit({
  items,
  onNavigate,
  className,
  workspaceName,
}: {
  items: OrbitStat[];
  onNavigate: (href: string) => void;
  className?: string;
  workspaceName?: string;
}) {
  const camera = useOrbitCamera({
    onTap: (id) => {
      const item = items.find((entry) => entry.id === id);
      if (item) onNavigate(item.href);
    },
    initialYaw: -0.3,
    initialPitch: 0.22,
  });
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const positions = useMemo(() => {
    const map = new Map<string, Vec3>();
    items.forEach((item, index) => {
      const angle = -Math.PI / 2 + (index / Math.max(1, items.length)) * Math.PI * 2;
      const radius = index % 2 === 0 ? 0.62 : 0.86;
      map.set(item.id, {
        x: Math.cos(angle) * radius,
        y: Math.sin(angle * 2) * 0.12 + (index % 2 === 0 ? 0.08 : -0.06),
        z: Math.sin(angle) * radius,
      });
    });
    return map;
  }, [items]);

  const projected = useMemo(() => {
    const map = new Map<string, Projected>();
    for (const item of items) {
      const position = positions.get(item.id);
      if (position) map.set(item.id, projectPoint(position, camera.yaw, camera.pitch, camera.zoom));
    }
    return map;
  }, [camera.pitch, camera.yaw, camera.zoom, items, positions]);

  const ordered = useMemo(
    () =>
      items
        .slice()
        .sort(
          (left, right) =>
            (projected.get(left.id)?.z ?? 0) - (projected.get(right.id)?.z ?? 0),
        ),
    [items, projected],
  );

  const hovered = hoveredId ? items.find((item) => item.id === hoveredId) : null;

  return (
    <div
      className={cn("system-orbit", camera.dragging && "is-dragging", className)}
      {...camera.containerProps}
      role="group"
      aria-label="Sistema Aether em órbita"
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === "0") camera.reset();
      }}
    >
      <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} className="orbit-svg" aria-hidden>
        <defs>
          <radialGradient id="system-bg" cx="0.5" cy="0.44" r="0.7">
            <stop offset="0" stopColor="#172650" />
            <stop offset="0.52" stopColor="#0a1024" />
            <stop offset="1" stopColor="#05070f" />
          </radialGradient>
          <radialGradient id="system-core" cx="0.38" cy="0.32" r="0.72">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="0.24" stopColor="#c6d2ff" />
            <stop offset="0.62" stopColor="#647cff" />
            <stop offset="1" stopColor="#1c2a92" />
          </radialGradient>
          <radialGradient id="system-aurora" cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" stopColor="#6d82ff" stopOpacity="0.2" />
            <stop offset="0.55" stopColor="#4c63ff" stopOpacity="0.07" />
            <stop offset="1" stopColor="#4c63ff" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="system-portal" x1="270" y1="120" x2="710" y2="520" gradientUnits="userSpaceOnUse">
            <stop stopColor="#8fd0ff" stopOpacity="0" />
            <stop offset="0.42" stopColor="#c7d6ff" stopOpacity="0.62" />
            <stop offset="0.68" stopColor="#9fb1ff" stopOpacity="0.44" />
            <stop offset="1" stopColor="#7d8bff" stopOpacity="0" />
          </linearGradient>
          <filter id="system-glow" x="-100%" y="-100%" width="300%" height="300%">
            <feGaussianBlur stdDeviation="14" />
          </filter>
          <filter id="system-node-glow" x="-90%" y="-90%" width="280%" height="280%">
            <feGaussianBlur stdDeviation="4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <rect width={VIEW_W} height={VIEW_H} fill="url(#system-bg)" />
        <ellipse cx={VIEW_W / 2} cy={VIEW_H / 2} rx="360" ry="252" fill="url(#system-aurora)" />
        <g className="system-portal" fill="none">
          <circle
            cx={VIEW_W / 2}
            cy={VIEW_H / 2}
            r="216"
            stroke="url(#system-portal)"
            strokeWidth="1.2"
            strokeDasharray="42 22 6 18"
          />
          <circle
            cx={VIEW_W / 2}
            cy={VIEW_H / 2}
            r="240"
            stroke="rgba(160, 180, 255, 0.16)"
            strokeWidth="1"
            strokeDasharray="2 12"
          />
        </g>
        <g className="system-portal system-portal--outer" fill="none">
          <circle
            cx={VIEW_W / 2}
            cy={VIEW_H / 2}
            r="262"
            stroke="url(#system-portal)"
            strokeWidth="0.8"
            strokeDasharray="120 520"
            opacity="0.55"
          />
        </g>
        <circle cx={VIEW_W / 2} cy={VIEW_H / 2} r="190" fill="#4c63ff" opacity="0.08" filter="url(#system-glow)" />
        <g className="orbit-rings" fill="none">
          <path
            d={ringPath(0.5, 0.18, 0.08, camera.yaw, camera.pitch, camera.zoom)}
            stroke="rgba(155, 175, 255, 0.26)"
            strokeWidth="0.8"
          />
          <path
            d={ringPath(0.76, -0.3, -0.18, camera.yaw, camera.pitch, camera.zoom)}
            stroke="rgba(155, 175, 255, 0.16)"
            strokeWidth="0.7"
          />
          <path
            d={ringPath(1.02, 0.62, 0.28, camera.yaw, camera.pitch, camera.zoom)}
            stroke="rgba(155, 175, 255, 0.1)"
            strokeWidth="0.6"
          />
        </g>

        <g className="system-core">
          <circle cx={VIEW_W / 2} cy={VIEW_H / 2} r="46" fill="#6d82ff" opacity="0.24" filter="url(#system-glow)" />
          <circle cx={VIEW_W / 2} cy={VIEW_H / 2} r="27" fill="url(#system-core)" />
          <circle
            cx={VIEW_W / 2}
            cy={VIEW_H / 2}
            r="40"
            fill="none"
            stroke="rgba(210, 220, 255, 0.42)"
            strokeWidth="0.8"
            strokeDasharray="2 5"
          />
          <text
            x={VIEW_W / 2}
            y={VIEW_H / 2 + 54}
            textAnchor="middle"
            className="system-core-label"
          >
            AETHER
          </text>
        </g>

        <g className="system-nodes">
          {ordered.map((item) => {
            const point = projected.get(item.id);
            if (!point) return null;
            const radius = 10.5 * point.scale * (0.78 + camera.zoom * 0.22);
            const isHovered = hoveredId === item.id;
            return (
              <g
                key={item.id}
                data-orbit-node={item.id}
                className={cn("orbit-node system-node", isHovered && "is-hovered")}
                transform={`translate(${point.x.toFixed(2)} ${point.y.toFixed(2)})`}
                role="button"
                tabIndex={0}
                aria-label={`${item.label}: ${item.value}`}
                onPointerEnter={() => setHoveredId(item.id)}
                onPointerLeave={() => setHoveredId((current) => (current === item.id ? null : current))}
                onFocus={() => setHoveredId(item.id)}
                onBlur={() => setHoveredId((current) => (current === item.id ? null : current))}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onNavigate(item.href);
                  }
                }}
              >
                <circle r={Math.max(18, radius + 10)} fill="transparent" />
                <circle
                  r={radius + 5}
                  fill={item.color}
                  opacity={isHovered ? 0.32 : 0.18}
                  filter="url(#system-node-glow)"
                />
                <circle
                  r={radius}
                  fill={item.color}
                  stroke={isHovered ? "#ffffff" : "rgba(255,255,255,0.65)"}
                  strokeWidth={isHovered ? 1.6 : 0.8}
                />
                <text
                  y={3.2}
                  textAnchor="middle"
                  className="system-node-value"
                  fill="#08101f"
                >
                  {item.value}
                </text>
              </g>
            );
          })}
        </g>
      </svg>

      <div className="orbit-hud orbit-hud-top">
        <span className="orbit-kicker">SISTEMA · {workspaceName ?? "AETHER"}</span>
        <span className="orbit-meta">{hovered ? `${hovered.label} · ${hovered.value}` : "arraste para orbitar"}</span>
      </div>

      <div className="system-legend">
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            className={cn("system-legend-item", hoveredId === item.id && "is-hovered")}
            onClick={() => onNavigate(item.href)}
            onPointerEnter={() => setHoveredId(item.id)}
            onPointerLeave={() => setHoveredId((current) => (current === item.id ? null : current))}
          >
            <span className="system-legend-dot" style={{ background: item.color }} />
            <span className="system-legend-label">{item.label}</span>
            <strong>{item.value}</strong>
          </button>
        ))}
      </div>
    </div>
  );
}

export function OrbitPreview({
  colors,
  className,
}: {
  colors: [string, string, string];
  className?: string;
}) {
  return (
    <div
      className={cn("orbit-preview", className)}
      style={
        {
          "--preview-a": colors[0],
          "--preview-b": colors[1],
          "--preview-c": colors[2],
        } as CSSProperties
      }
      aria-hidden
    >
      <span className="orbit-preview-ring orbit-preview-ring-a" />
      <span className="orbit-preview-ring orbit-preview-ring-b" />
      <span className="orbit-preview-ring orbit-preview-ring-c" />
      <span className="orbit-preview-core" />
      <span className="orbit-preview-satellite" />
    </div>
  );
}

export function OrbitLoader({ label = "Abrindo o Aether" }: { label?: string }) {
  return (
    <div className="orbit-loader" role="status" aria-live="polite">
      <div className="orbit-loader-stage" aria-hidden>
        <span className="orbit-loader-ring orbit-loader-ring-a" />
        <span className="orbit-loader-ring orbit-loader-ring-b" />
        <span className="orbit-loader-ring orbit-loader-ring-c" />
        <span className="orbit-loader-core" />
      </div>
      <span className="orbit-loader-kicker">AETHER OBSERVATORY</span>
      <strong>{label}</strong>
      <p>Preparando memória, projetos e conexões.</p>
    </div>
  );
}
