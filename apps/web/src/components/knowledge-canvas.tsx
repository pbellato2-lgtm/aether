import { useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls, Stars } from "@react-three/drei";
import * as THREE from "three";
import type { PerformanceMode } from "../app/appearance";
import type {
  KnowledgeIsland,
  KnowledgeMemory,
  KnowledgeScene,
  KnowledgeSelection,
} from "../lib/knowledge";
import { selectionForIsland, selectionForMemory } from "../lib/knowledge";

interface QualityConfig {
  stars: number;
  clouds: number;
  shadows: boolean;
  dpr: number;
  aurora: boolean;
}

const QUALITY: Record<PerformanceMode, QualityConfig> = {
  light: {
    stars: 280,
    clouds: 5,
    shadows: false,
    dpr: 1,
    aurora: false,
  },
  balanced: {
    stars: 760,
    clouds: 9,
    shadows: false,
    dpr: 1.5,
    aurora: true,
  },
  full: {
    stars: 1500,
    clouds: 14,
    shadows: true,
    dpr: 2,
    aurora: true,
  },
};

const BUILDING_BODY_COLORS = ["#d8cbb4", "#cfc0a6", "#e0d2ba", "#c9b89e", "#d4c3a8", "#c4b59d"];

export interface KnowledgeCanvasProps {
  scene: KnowledgeScene;
  selected: KnowledgeSelection | null;
  onSelect: (selection: KnowledgeSelection | null) => void;
  onHoverMemory: (memory: KnowledgeMemory | null) => void;
  quality: PerformanceMode;
  reducedMotion: boolean;
  paused: boolean;
  resetSignal: number;
  category: string;
  query: string;
}

function seeded(index: number, salt: number): number {
  const value = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

function hashString(value: string): number {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
  }
  return hash;
}

function makeGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (context) {
    const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    gradient.addColorStop(0, "rgba(255,255,255,1)");
    gradient.addColorStop(0.25, "rgba(255,255,255,0.55)");
    gradient.addColorStop(0.6, "rgba(255,255,255,0.12)");
    gradient.addColorStop(1, "rgba(255,255,255,0)");
    context.fillStyle = gradient;
    context.fillRect(0, 0, size, size);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function useGlowTexture(): THREE.CanvasTexture {
  const texture = useMemo(() => makeGlowTexture(), []);
  useEffect(() => () => texture.dispose(), [texture]);
  return texture;
}

function roundedRect(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  const r = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + r, y);
  context.lineTo(x + width - r, y);
  context.quadraticCurveTo(x + width, y, x + width, y + r);
  context.lineTo(x + width, y + height - r);
  context.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  context.lineTo(x + r, y + height);
  context.quadraticCurveTo(x, y + height, x, y + height - r);
  context.lineTo(x, y + r);
  context.quadraticCurveTo(x, y, x + r, y);
  context.closePath();
}

function makeLabelTexture(name: string, subtitle: string, accent: string): THREE.CanvasTexture {
  const width = 512;
  const height = 144;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (context) {
    context.clearRect(0, 0, width, height);
    roundedRect(context, 6, 6, width - 12, height - 12, 22);
    context.fillStyle = "rgba(8, 14, 26, 0.62)";
    context.fill();
    context.strokeStyle = "rgba(255, 255, 255, 0.1)";
    context.lineWidth = 2;
    context.stroke();

    context.fillStyle = accent;
    roundedRect(context, 26, 30, 6, height - 60, 3);
    context.fill();

    context.textAlign = "left";
    context.textBaseline = "middle";
    context.fillStyle = "#eef3ff";
    context.font = '600 38px "Geist", "Geist Variable", system-ui, sans-serif';
    const label = name.length > 24 ? `${name.slice(0, 23)}…` : name;
    context.fillText(label, 48, 54);
    context.fillStyle = "rgba(238, 243, 255, 0.48)";
    context.font = '500 24px "Geist", "Geist Variable", system-ui, sans-serif';
    context.fillText(subtitle, 48, 99);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function IslandLabel({
  name,
  subtitle,
  accent,
  position,
  active,
}: {
  name: string;
  subtitle: string;
  accent: string;
  position: [number, number, number];
  active: boolean;
}) {
  const texture = useMemo(() => makeLabelTexture(name, subtitle, accent), [name, subtitle, accent]);
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <sprite position={position} scale={active ? [3.25, 0.91, 1] : [3.05, 0.86, 1]}>
      <spriteMaterial
        map={texture}
        transparent
        opacity={active ? 1 : 0.78}
        depthWrite={false}
        toneMapped={false}
      />
    </sprite>
  );
}

function createRockGeometry(radius: number, seed: number): THREE.CylinderGeometry {
  const geometry = new THREE.CylinderGeometry(radius * 0.96, radius * 0.3, radius * 1.5, 9, 4);
  const position = geometry.attributes.position;
  if (position) {
    for (let index = 0; index < position.count; index += 1) {
      const x = position.getX(index);
      const z = position.getZ(index);
      const angle = Math.atan2(z, x);
      const wobble =
        1 +
        Math.sin(angle * 3 + seed) * 0.09 +
        Math.cos(angle * 5 + seed * 1.7) * 0.045;
      position.setX(index, x * wobble);
      position.setZ(index, z * wobble);
    }
    position.needsUpdate = true;
  }
  geometry.computeVertexNormals();
  return geometry;
}

function createGrassGeometry(radius: number, seed: number): THREE.CylinderGeometry {
  const geometry = new THREE.CylinderGeometry(radius, radius * 0.94, 0.24, 10, 1);
  const position = geometry.attributes.position;
  if (position) {
    for (let index = 0; index < position.count; index += 1) {
      const x = position.getX(index);
      const z = position.getZ(index);
      const angle = Math.atan2(z, x);
      const wobble = 1 + Math.sin(angle * 4 + seed) * 0.035;
      position.setX(index, x * wobble);
      position.setZ(index, z * wobble);
    }
    position.needsUpdate = true;
  }
  geometry.computeVertexNormals();
  return geometry;
}

function SkyDome() {
  const uniforms = useMemo(
    () => ({
      topColor: { value: new THREE.Color("#040814") },
      midColor: { value: new THREE.Color("#0e1c39") },
      bottomColor: { value: new THREE.Color("#5476ad") },
    }),
    [],
  );

  return (
    <mesh scale={[-1, 1, 1]} renderOrder={-10}>
      <sphereGeometry args={[90, 32, 32]} />
      <shaderMaterial
        side={THREE.BackSide}
        depthWrite={false}
        uniforms={uniforms}
        vertexShader={`
          varying vec3 vWorld;
          void main() {
            vec4 world = modelMatrix * vec4(position, 1.0);
            vWorld = world.xyz;
            gl_Position = projectionMatrix * viewMatrix * world;
          }
        `}
        fragmentShader={`
          varying vec3 vWorld;
          uniform vec3 topColor;
          uniform vec3 midColor;
          uniform vec3 bottomColor;
          void main() {
            float height = normalize(vWorld).y;
            vec3 color = mix(bottomColor, midColor, smoothstep(-0.3, 0.12, height));
            color = mix(color, topColor, smoothstep(0.08, 0.72, height));
            gl_FragColor = vec4(color, 1.0);
          }
        `}
      />
    </mesh>
  );
}

function Aurora({ reducedMotion, paused }: { reducedMotion: boolean; paused: boolean }) {
  const material = useRef<THREE.ShaderMaterial>(null);
  const uniforms = useMemo(() => ({ uTime: { value: 0 } }), []);
  useFrame(({ clock }) => {
    if (!material.current || reducedMotion || paused) return;
    material.current.uniforms.uTime!.value = clock.elapsedTime;
  });
  return (
    <mesh position={[0, 9, 0]} renderOrder={-5}>
      <cylinderGeometry args={[44, 44, 24, 64, 1, true]} />
      <shaderMaterial
        ref={material}
        side={THREE.BackSide}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        uniforms={uniforms}
        vertexShader={`
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `}
        fragmentShader={`
          varying vec2 vUv;
          uniform float uTime;
          void main() {
            float band = sin(vUv.x * 12.566 + uTime * 0.12) * 0.5 + 0.5;
            float band2 = sin(vUv.x * 6.283 - uTime * 0.08 + 1.7) * 0.5 + 0.5;
            float vertical = smoothstep(0.0, 0.42, vUv.y) * smoothstep(1.0, 0.58, vUv.y);
            vec3 color = mix(vec3(0.18, 0.38, 0.95), vec3(0.58, 0.34, 0.92), band2);
            float alpha = (band * 0.5 + band2 * 0.25) * vertical * 0.16;
            gl_FragColor = vec4(color, alpha);
          }
        `}
      />
    </mesh>
  );
}

function Moon() {
  const glow = useGlowTexture();
  return (
    <group position={[-18, -4.5, -36]}>
      <sprite scale={[8, 8, 1]}>
        <spriteMaterial
          map={glow}
          color="#cfe0ff"
          transparent
          opacity={0.2}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </sprite>
      <mesh>
        <sphereGeometry args={[1, 32, 32]} />
        <meshStandardMaterial
          color="#f4f1e8"
          roughness={0.92}
          metalness={0}
          emissive="#7d8aa8"
          emissiveIntensity={0.28}
        />
      </mesh>
    </group>
  );
}

interface CloudProps {
  position: [number, number, number];
  scale: number;
  opacity: number;
  speed: number;
  drift: number;
  reducedMotion: boolean;
  paused: boolean;
}

function Cloud({ position, scale, opacity, speed, drift, reducedMotion, paused }: CloudProps) {
  const group = useRef<THREE.Group>(null);
  const glow = useGlowTexture();
  const puffs = useMemo(
    () =>
      Array.from({ length: 6 }, (_, index) => ({
        offset: [
          (seeded(index, drift) - 0.5) * 2.8,
          (seeded(index, drift + 3) - 0.5) * 0.6,
          (seeded(index, drift + 7) - 0.5) * 1.4,
        ] as [number, number, number],
        scale: 0.7 + seeded(index, drift + 11) * 0.8,
      })),
    [drift],
  );

  useFrame(({ clock }, delta) => {
    if (!group.current) return;
    if (!reducedMotion && !paused) {
      group.current.position.x += delta * speed;
      if (group.current.position.x > 30) group.current.position.x = -30;
      group.current.position.y = position[1] + Math.sin(clock.elapsedTime * 0.16 + drift) * 0.16;
    }
  });

  return (
    <group ref={group} position={position} scale={scale}>
      {puffs.map((puff, index) => (
        <sprite key={index} position={puff.offset} scale={[puff.scale * 2.6, puff.scale * 1.3, 1]}>
          <spriteMaterial
            map={glow}
            color="#b9cdf3"
            transparent
            opacity={opacity}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            toneMapped={false}
          />
        </sprite>
      ))}
    </group>
  );
}

function CloudField({
  count,
  reducedMotion,
  paused,
}: {
  count: number;
  reducedMotion: boolean;
  paused: boolean;
}) {
  const clouds = useMemo(
    () =>
      Array.from({ length: count }, (_, index) => ({
        position: [
          (seeded(index, 31) - 0.5) * 60,
          -8.6 - seeded(index, 32) * 2,
          -4 + seeded(index, 33) * 26,
        ] as [number, number, number],
        scale: 2 + seeded(index, 34) * 1.2,
        opacity: 0.045 + seeded(index, 35) * 0.035,
        speed: 0.04 + seeded(index, 36) * 0.08,
        drift: index * 5.1,
      })),
    [count],
  );

  return (
    <group>
      {clouds.map((cloud, index) => (
        <Cloud key={index} {...cloud} reducedMotion={reducedMotion} paused={paused} />
      ))}
    </group>
  );
}

function Tree({
  position,
  scale,
  color,
  castShadow,
}: {
  position: [number, number, number];
  scale: number;
  color: string;
  castShadow: boolean;
}) {
  return (
    <group position={position} scale={scale}>
      <mesh position={[0, 0.25, 0]} castShadow={castShadow}>
        <cylinderGeometry args={[0.045, 0.07, 0.5, 5]} />
        <meshStandardMaterial color="#6b5847" roughness={1} flatShading />
      </mesh>
      <mesh position={[0, 0.72, 0]} castShadow={castShadow}>
        <coneGeometry args={[0.34, 0.78, 6]} />
        <meshStandardMaterial color={color} roughness={0.95} flatShading />
      </mesh>
      <mesh position={[0, 1.08, 0]} castShadow={castShadow}>
        <coneGeometry args={[0.24, 0.56, 6]} />
        <meshStandardMaterial color={color} roughness={0.95} flatShading />
      </mesh>
    </group>
  );
}

function Island({
  island,
  memories,
  selected,
  hoveredId,
  onHover,
  onSelect,
  onHoverMemory,
  config,
  reducedMotion,
  paused,
  showLabels,
  category,
  query,
}: {
  island: KnowledgeIsland;
  memories: KnowledgeMemory[];
  selected: KnowledgeSelection | null;
  hoveredId: string | null;
  onHover: (id: string | null) => void;
  onSelect: (selection: KnowledgeSelection) => void;
  onHoverMemory: (memory: KnowledgeMemory | null) => void;
  config: QualityConfig;
  reducedMotion: boolean;
  paused: boolean;
  showLabels: boolean;
  category: string;
  query: string;
}) {
  const group = useRef<THREE.Group>(null);
  const seed = hashString(island.id) % 1000;
  const phase = (seed / 1000) * Math.PI * 2;
  const rockGeometry = useMemo(() => createRockGeometry(island.radius, seed), [island.radius, seed]);
  const grassGeometry = useMemo(
    () => createGrassGeometry(island.radius, seed + 7),
    [island.radius, seed],
  );
  const isSelected = selected?.id === island.id;
  const isHovered = hoveredId === island.id;
  const treeCount = island.memoryCount > 12 ? 2 : island.radius > 1.35 ? 3 : 2;
  const trees = useMemo(
    () =>
      Array.from({ length: treeCount }, (_, index) => {
        const angle = seeded(index, seed + 2) * Math.PI * 2;
        const distance = island.radius * (0.82 + seeded(index, seed + 4) * 0.14);
        return {
          position: [
            Math.cos(angle) * distance,
            0.12,
            Math.sin(angle) * distance,
          ] as [number, number, number],
          scale: 0.52 + seeded(index, seed + 6) * 0.24,
        };
      }),
    [island.radius, seed, treeCount],
  );
  useEffect(
    () => () => {
      rockGeometry.dispose();
      grassGeometry.dispose();
    },
    [rockGeometry, grassGeometry],
  );

  useFrame(({ clock }) => {
    if (!group.current) return;
    const time = clock.elapsedTime;
    group.current.position.y =
      island.position[1] + (reducedMotion || paused ? 0 : Math.sin(time * 0.35 + phase) * 0.07);
    group.current.rotation.y =
      island.position[0] * 0.02 + (reducedMotion || paused ? 0 : Math.sin(time * 0.12 + phase) * 0.04);
  });

  return (
    <group
      ref={group}
      position={island.position}
      onClick={(event) => {
        event.stopPropagation();
        onSelect(selectionForIsland(island));
      }}
      onPointerOver={(event) => {
        event.stopPropagation();
        onHover(island.id);
        document.body.style.cursor = "pointer";
      }}
      onPointerOut={() => {
        onHover(null);
        document.body.style.cursor = "";
      }}
    >
      <mesh geometry={rockGeometry} position={[0, -island.radius * 0.78 - 0.12, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#6b7584" roughness={0.96} metalness={0.02} flatShading />
      </mesh>
      <mesh position={[0, -0.14, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[island.radius * 1.02, island.radius * 0.92, 0.2, 10]} />
        <meshStandardMaterial color="#7d6a55" roughness={1} flatShading />
      </mesh>
      <mesh geometry={grassGeometry} position={[0, 0.03, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#76957d" roughness={0.96} flatShading />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.155, 0]}>
        <ringGeometry args={[island.radius * 1.02, island.radius * 1.075, 48]} />
        <meshBasicMaterial
          color={island.color}
          transparent
          opacity={isSelected ? 0.75 : isHovered ? 0.4 : 0.1}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {trees.map((tree, index) => (
        <Tree
          key={index}
          position={tree.position}
          scale={tree.scale}
          color={index % 2 === 0 ? "#547563" : "#62836d"}
          castShadow={config.shadows}
        />
      ))}

      {memories.length >= 3 ? (
        <group position={[0, 0.16, 0]}>
          <mesh rotation-x={-Math.PI / 2} receiveShadow>
            <circleGeometry args={[island.radius * 0.13, 24]} />
            <meshStandardMaterial color="#8f846f" roughness={1} />
          </mesh>
          <mesh position={[0, 0.05, 0]} castShadow={config.shadows}>
            <cylinderGeometry args={[0.032, 0.042, 0.085, 8]} />
            <meshStandardMaterial color="#6d6558" roughness={1} flatShading />
          </mesh>
          <mesh position={[0, 0.11, 0]}>
            <sphereGeometry args={[0.032, 8, 8]} />
            <meshBasicMaterial color="#ffd9a0" toneMapped={false} />
          </mesh>
        </group>
      ) : null}

      {memories.length >= 4 ? (
        <mesh rotation-x={-Math.PI / 2} position={[0, 0.162, 0]} receiveShadow>
          <ringGeometry args={[island.radius * 0.76, island.radius * 0.82, 40]} />
          <meshStandardMaterial color="#8a7a63" roughness={1} side={THREE.DoubleSide} />
        </mesh>
      ) : null}

      <IslandBuildings
        island={island}
        memories={memories}
        selected={selected}
        onSelect={onSelect}
        onHoverMemory={onHoverMemory}
        category={category}
        query={query}
        shadows={config.shadows}
      />

      {[0, 1, 2].map((index) => {
        const angle = seeded(index, seed + 21) * Math.PI * 2;
        const distance = island.radius * (0.3 + seeded(index, seed + 22) * 0.5);
        return (
          <mesh
            key={`debris-${index}`}
            position={[
              Math.cos(angle) * distance,
              -island.radius * (1.15 + seeded(index, seed + 23) * 0.5),
              Math.sin(angle) * distance,
            ]}
            rotation={[seeded(index, seed + 24) * 2, seeded(index, seed + 25) * 2, 0]}
            scale={0.1 + seeded(index, seed + 26) * 0.14}
          >
            <icosahedronGeometry args={[1, 0]} />
            <meshStandardMaterial color="#59616e" roughness={1} flatShading />
          </mesh>
        );
      })}

      {showLabels || isSelected || isHovered ? (
        <IslandLabel
          name={island.name}
          subtitle={`${island.memoryCount} ${island.memoryCount === 1 ? "memória" : "memórias"}`}
          accent={island.color}
          position={[0, island.radius * 0.62 + 0.62, 0]}
          active={isSelected || isHovered}
        />
      ) : null}
    </group>
  );
}

interface BuildingLayout {
  memory: KnowledgeMemory;
  x: number;
  y: number;
  z: number;
  dim: boolean;
  bodyColor: THREE.Color;
  roofColor: THREE.Color;
  windowColor: THREE.Color;
  doorColor: THREE.Color;
  chimney: boolean;
}

function IslandBuildings({
  island,
  memories,
  selected,
  onSelect,
  onHoverMemory,
  category,
  query,
  shadows,
}: {
  island: KnowledgeIsland;
  memories: KnowledgeMemory[];
  selected: KnowledgeSelection | null;
  onSelect: (selection: KnowledgeSelection) => void;
  onHoverMemory: (memory: KnowledgeMemory | null) => void;
  category: string;
  query: string;
  shadows: boolean;
}) {
  const bodyRef = useRef<THREE.InstancedMesh>(null);
  const roofRef = useRef<THREE.InstancedMesh>(null);
  const doorRef = useRef<THREE.InstancedMesh>(null);
  const windowRef = useRef<THREE.InstancedMesh>(null);
  const chimneyRef = useRef<THREE.InstancedMesh>(null);
  const hitRef = useRef<THREE.InstancedMesh>(null);
  const [hovered, setHovered] = useState<number | null>(null);
  const normalizedQuery = query.trim().toLowerCase();

  const buildings = useMemo<BuildingLayout[]>(() => {
    return memories.map((memory) => {
      const categoryMatch = category === "all" || memory.category === category;
      const queryMatch =
        !normalizedQuery ||
        memory.title.toLowerCase().includes(normalizedQuery) ||
        memory.category.toLowerCase().includes(normalizedQuery);
      const dim = !categoryMatch || !queryMatch;
      const base = new THREE.Color(
        BUILDING_BODY_COLORS[hashString(memory.nodeId) % BUILDING_BODY_COLORS.length]!,
      );
      const categoryColor = new THREE.Color(memory.color);
      const bodyColor = base.lerp(categoryColor, dim ? 0.04 : 0.16);
      if (dim) bodyColor.multiplyScalar(0.42);
      const roofColor = categoryColor.clone().multiplyScalar(dim ? 0.32 : 0.88);
      const windowColor = categoryColor.clone();
      if (dim) {
        windowColor.multiplyScalar(0.24);
      } else {
        windowColor.lerp(new THREE.Color("#ffd9a0"), 0.35).multiplyScalar(1.35);
      }
      const doorColor = new THREE.Color("#4d3b2c");
      if (dim) doorColor.multiplyScalar(0.5);
      return {
        memory,
        x: memory.position[0] - island.position[0],
        y: memory.position[1] - island.position[1],
        z: memory.position[2] - island.position[2],
        dim,
        bodyColor,
        roofColor,
        windowColor,
        doorColor,
        chimney:
          memory.category !== "decision" && hashString(memory.nodeId) % 3 !== 0,
      };
    });
  }, [memories, island.position, category, normalizedQuery]);

  useEffect(() => {
    setHovered(null);
    document.body.style.cursor = "";
  }, [category, normalizedQuery, memories]);

  useEffect(() => {
    if (buildings.length === 0) return;
    const dummy = new THREE.Object3D();
    buildings.forEach((building, index) => {
      const { memory } = building;
      const isHovered = hovered === index;
      const isSelected = selected?.id === memory.nodeId;
      const boost = isHovered ? 1.12 : isSelected ? 1.18 : building.dim ? 0.9 : 1;
      const lift = isHovered || isSelected ? 0.018 : 0;
      const width = memory.width * boost;
      const depth = memory.depth * boost;
      const height = memory.height * boost;
      const roofHeight = memory.roofHeight * boost;
      const sin = Math.sin(memory.rotation);
      const cos = Math.cos(memory.rotation);

      dummy.position.set(
        building.x,
        building.y + height / 2 + lift,
        building.z,
      );
      dummy.rotation.set(0, memory.rotation, 0);
      dummy.scale.set(width, height, depth);
      dummy.updateMatrix();
      bodyRef.current?.setMatrixAt(index, dummy.matrix);

      dummy.position.set(
        building.x,
        building.y + height + roofHeight / 2 + lift,
        building.z,
      );
      dummy.rotation.set(0, memory.rotation + Math.PI / 4, 0);
      dummy.scale.set(width * 0.82, roofHeight, depth * 0.82);
      dummy.updateMatrix();
      roofRef.current?.setMatrixAt(index, dummy.matrix);

      const doorWidth = width * 0.28;
      const doorHeight = Math.min(height * 0.46, 0.12);
      dummy.position.set(
        building.x + sin * (depth / 2 + 0.006),
        building.y + doorHeight / 2 + lift + 0.002,
        building.z + cos * (depth / 2 + 0.006),
      );
      dummy.rotation.set(0, memory.rotation, 0);
      dummy.scale.set(doorWidth, doorHeight, 0.016);
      dummy.updateMatrix();
      doorRef.current?.setMatrixAt(index, dummy.matrix);

      const windowWidth = width * 0.2;
      const windowHeight = Math.min(height * 0.18, 0.055);
      dummy.position.set(
        building.x + sin * (depth / 2 + 0.008),
        building.y + height * 0.68 + lift,
        building.z + cos * (depth / 2 + 0.008),
      );
      dummy.rotation.set(0, memory.rotation, 0);
      dummy.scale.set(windowWidth, windowHeight, 0.012);
      dummy.updateMatrix();
      windowRef.current?.setMatrixAt(index, dummy.matrix);

      if (building.chimney) {
        const chimneyWidth = Math.max(0.028, width * 0.13);
        dummy.position.set(
          building.x + cos * (width * 0.24) + sin * (-depth * 0.12),
          building.y + height + roofHeight * 0.45 + lift,
          building.z - sin * (width * 0.24) + cos * (-depth * 0.12),
        );
        dummy.rotation.set(0, memory.rotation, 0);
        dummy.scale.set(chimneyWidth, roofHeight * 0.9, chimneyWidth);
      } else {
        dummy.position.set(building.x, building.y - 10, building.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(0.001);
      }
      dummy.updateMatrix();
      chimneyRef.current?.setMatrixAt(index, dummy.matrix);

      dummy.position.set(
        building.x,
        building.y + (height + roofHeight) / 2 + lift,
        building.z,
      );
      dummy.rotation.set(0, memory.rotation, 0);
      dummy.scale.set(width * 1.35, height + roofHeight + 0.08, depth * 1.35);
      dummy.updateMatrix();
      hitRef.current?.setMatrixAt(index, dummy.matrix);
    });

    for (const ref of [bodyRef, roofRef, doorRef, windowRef, chimneyRef, hitRef]) {
      if (ref.current) ref.current.instanceMatrix.needsUpdate = true;
    }
  }, [buildings, hovered, selected]);

  useEffect(() => {
    if (buildings.length === 0) return;
    buildings.forEach((building, index) => {
      bodyRef.current?.setColorAt(index, building.bodyColor);
      roofRef.current?.setColorAt(index, building.roofColor);
      windowRef.current?.setColorAt(index, building.windowColor);
      doorRef.current?.setColorAt(index, building.doorColor);
    });
    if (bodyRef.current?.instanceColor) bodyRef.current.instanceColor.needsUpdate = true;
    if (roofRef.current?.instanceColor) roofRef.current.instanceColor.needsUpdate = true;
    if (windowRef.current?.instanceColor) windowRef.current.instanceColor.needsUpdate = true;
    if (doorRef.current?.instanceColor) doorRef.current.instanceColor.needsUpdate = true;
  }, [buildings]);

  useEffect(() => {
    onHoverMemory(hovered !== null ? (buildings[hovered]?.memory ?? null) : null);
  }, [hovered, buildings, onHoverMemory]);

  useEffect(
    () => () => {
      document.body.style.cursor = "";
      onHoverMemory(null);
    },
    [onHoverMemory],
  );

  if (buildings.length === 0) return null;

  const selectedBuilding = selected
    ? buildings.find((building) => building.memory.nodeId === selected.id)
    : undefined;

  return (
    <group>
      <instancedMesh
        ref={bodyRef}
        args={[undefined, undefined, buildings.length]}
        castShadow={shadows}
        receiveShadow
        frustumCulled={false}
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial roughness={0.92} metalness={0.01} flatShading />
      </instancedMesh>

      <instancedMesh
        ref={roofRef}
        args={[undefined, undefined, buildings.length]}
        castShadow={shadows}
        frustumCulled={false}
      >
        <coneGeometry args={[1, 1, 4]} />
        <meshStandardMaterial roughness={0.88} metalness={0.02} flatShading />
      </instancedMesh>

      <instancedMesh
        ref={doorRef}
        args={[undefined, undefined, buildings.length]}
        frustumCulled={false}
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial roughness={1} />
      </instancedMesh>

      <instancedMesh
        ref={windowRef}
        args={[undefined, undefined, buildings.length]}
        frustumCulled={false}
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>

      <instancedMesh
        ref={chimneyRef}
        args={[undefined, undefined, buildings.length]}
        castShadow={shadows}
        frustumCulled={false}
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#75685a" roughness={1} flatShading />
      </instancedMesh>

      <instancedMesh
        ref={hitRef}
        args={[undefined, undefined, buildings.length]}
        frustumCulled={false}
        onPointerMove={(event) => {
          if (event.instanceId === undefined) return;
          event.stopPropagation();
          setHovered(event.instanceId);
          document.body.style.cursor = "pointer";
        }}
        onPointerOut={() => {
          setHovered(null);
          document.body.style.cursor = "";
        }}
        onClick={(event) => {
          if (event.instanceId === undefined) return;
          event.stopPropagation();
          const memory = buildings[event.instanceId]?.memory;
          if (memory) onSelect(selectionForMemory(memory));
        }}
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </instancedMesh>

      {selectedBuilding ? (
        <group
          position={[
            selectedBuilding.x,
            selectedBuilding.y + 0.012,
            selectedBuilding.z,
          ]}
        >
          <mesh rotation-x={-Math.PI / 2}>
            <ringGeometry
              args={[
                Math.max(selectedBuilding.memory.width, selectedBuilding.memory.depth) * 0.8,
                Math.max(selectedBuilding.memory.width, selectedBuilding.memory.depth) * 1.05,
                28,
              ]}
            />
            <meshBasicMaterial
              color="#ffffff"
              transparent
              opacity={0.75}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
          <pointLight
            position={[0, selectedBuilding.memory.height + 0.18, 0]}
            color={selectedBuilding.memory.color}
            intensity={1.6}
            distance={1.4}
            decay={2}
          />
          <mesh
            position={[
              0,
              selectedBuilding.memory.height +
                selectedBuilding.memory.roofHeight +
                0.15,
              0,
            ]}
          >
            <cylinderGeometry args={[0.045, 0.008, 0.3, 8, 1, true]} />
            <meshBasicMaterial
              color="#ffffff"
              transparent
              opacity={0.32}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
              toneMapped={false}
            />
          </mesh>
          <mesh
            position={[
              0,
              selectedBuilding.memory.height +
                selectedBuilding.memory.roofHeight +
                0.34,
              0,
            ]}
          >
            <octahedronGeometry args={[0.045, 0]} />
            <meshBasicMaterial color="#ffffff" toneMapped={false} />
          </mesh>
        </group>
      ) : null}
    </group>
  );
}

function linkAnchor(memory: KnowledgeMemory): [number, number, number] {
  return [
    memory.position[0],
    memory.position[1] + memory.height + memory.roofHeight + 0.03,
    memory.position[2],
  ];
}

function LinkField({ scene, selected }: { scene: KnowledgeScene; selected: KnowledgeSelection | null }) {
  const byNode = useMemo(() => {
    const map = new Map<string, KnowledgeMemory>();
    for (const memory of scene.memories) map.set(memory.nodeId, memory);
    return map;
  }, [scene.memories]);

  const allPositions = useMemo(() => {
    const values: number[] = [];
    for (const link of scene.links) {
      const source = byNode.get(link.source);
      const target = byNode.get(link.target);
      if (!source || !target) continue;
      values.push(...linkAnchor(source), ...linkAnchor(target));
    }
    return new Float32Array(values);
  }, [scene.links, byNode]);

  const selectedPositions = useMemo(() => {
    if (!selected) return new Float32Array();
    const values: number[] = [];
    for (const link of scene.links) {
      if (link.source !== selected.id && link.target !== selected.id) continue;
      const source = byNode.get(link.source);
      const target = byNode.get(link.target);
      if (!source || !target) continue;
      values.push(...linkAnchor(source), ...linkAnchor(target));
    }
    return new Float32Array(values);
  }, [scene.links, selected, byNode]);

  if (allPositions.length === 0) return null;

  return (
    <group>
      <lineSegments>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[allPositions, 3]} />
        </bufferGeometry>
        <lineBasicMaterial
          color="#8fc4ff"
          transparent
          opacity={0.16}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </lineSegments>
      {selectedPositions.length > 0 ? (
        <lineSegments>
          <bufferGeometry>
            <bufferAttribute attach="attributes-position" args={[selectedPositions, 3]} />
          </bufferGeometry>
          <lineBasicMaterial
            color="#e2ecff"
            transparent
            opacity={0.72}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </lineSegments>
      ) : null}
    </group>
  );
}

function CameraRig({
  home,
  target,
  resetSignal,
  bounds,
}: {
  home: [number, number, number];
  target: [number, number, number];
  resetSignal: number;
  bounds: number;
}) {
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  const animation = useRef<{
    fromPosition: THREE.Vector3;
    toPosition: THREE.Vector3;
    fromTarget: THREE.Vector3;
    toTarget: THREE.Vector3;
    time: number;
  } | null>(null);

  useEffect(() => {
    if (resetSignal <= 0 || !controls.current) return;
    const camera = controls.current.object;
    animation.current = {
      fromPosition: camera.position.clone(),
      toPosition: new THREE.Vector3(...home),
      fromTarget: controls.current.target.clone(),
      toTarget: new THREE.Vector3(...target),
      time: 0,
    };
  }, [home, resetSignal, target]);

  useFrame((_, delta) => {
    const instance = controls.current;
    if (!instance) return;
    const limit = bounds + 4;
    instance.target.x = THREE.MathUtils.clamp(instance.target.x, -limit, limit);
    instance.target.z = THREE.MathUtils.clamp(instance.target.z, -limit, limit);
    instance.target.y = THREE.MathUtils.clamp(instance.target.y, 0, 4);
    if (animation.current) {
      animation.current.time = Math.min(1, animation.current.time + delta / 0.7);
      const eased = 1 - Math.pow(1 - animation.current.time, 3);
      instance.object.position.lerpVectors(
        animation.current.fromPosition,
        animation.current.toPosition,
        eased,
      );
      instance.target.lerpVectors(animation.current.fromTarget, animation.current.toTarget, eased);
      instance.update();
      if (animation.current.time >= 1) animation.current = null;
    }
  });

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      target={target}
      enableDamping
      dampingFactor={0.07}
      rotateSpeed={0.55}
      zoomSpeed={0.7}
      panSpeed={0.6}
      minDistance={5}
      maxDistance={Math.max(30, bounds * 3)}
      minPolarAngle={0.22}
      maxPolarAngle={Math.PI / 2.04}
      enablePan
      screenSpacePanning={false}
    />
  );
}

function Scene({
  scene,
  selected,
  onSelect,
  onHoverMemory,
  config,
  reducedMotion,
  paused,
  resetSignal,
  category,
  query,
  home,
  showLabels,
  compact,
}: {
  scene: KnowledgeScene;
  selected: KnowledgeSelection | null;
  onSelect: (selection: KnowledgeSelection | null) => void;
  onHoverMemory: (memory: KnowledgeMemory | null) => void;
  config: QualityConfig;
  reducedMotion: boolean;
  paused: boolean;
  resetSignal: number;
  category: string;
  query: string;
  home: [number, number, number];
  showLabels: boolean;
  compact: boolean;
}) {
  const [hoveredIsland, setHoveredIsland] = useState<string | null>(null);
  const target = useMemo<[number, number, number]>(() => [0, 0.1, 1.9], []);
  const memoriesByIsland = useMemo(() => {
    const map = new Map<string, KnowledgeMemory[]>();
    for (const memory of scene.memories) {
      if (!memory.islandId) continue;
      const list = map.get(memory.islandId);
      if (list) list.push(memory);
      else map.set(memory.islandId, [memory]);
    }
    return map;
  }, [scene.memories]);

  return (
    <>
      <color attach="background" args={["#081120"]} />
      <fog attach="fog" args={["#0d1a34", 26, 92]} />
      <ambientLight intensity={0.72} />
      <hemisphereLight args={["#dbe8ff", "#2a3550", 1.15]} />
      <directionalLight
        position={[10, 18, 8]}
        intensity={2}
        color="#fff4df"
        castShadow={config.shadows}
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-22}
        shadow-camera-right={22}
        shadow-camera-top={22}
        shadow-camera-bottom={-22}
        shadow-camera-near={0.5}
        shadow-camera-far={70}
      />
      <directionalLight position={[-9, -6, -12]} intensity={0.42} color="#5f7fc4" />
      <directionalLight position={[6, 5, 16]} intensity={0.32} color="#9db4e0" />
      <pointLight position={[-12, 7, -8]} intensity={0.9} color="#7f9cff" distance={60} />
      <SkyDome />
      <Stars
        radius={78}
        depth={46}
        count={config.stars}
        factor={2.8}
        saturation={0.15}
        fade
        speed={reducedMotion || paused ? 0 : 0.35}
      />
      {compact ? null : <Moon />}
      {config.aurora ? <Aurora reducedMotion={reducedMotion} paused={paused} /> : null}
      <CloudField count={config.clouds} reducedMotion={reducedMotion} paused={paused} />

      {scene.islands.map((island) => (
        <Island
          key={island.id}
          island={island}
          memories={memoriesByIsland.get(island.id) ?? []}
          selected={selected}
          hoveredId={hoveredIsland}
          onHover={setHoveredIsland}
          onSelect={onSelect}
          onHoverMemory={onHoverMemory}
          config={config}
          reducedMotion={reducedMotion}
          paused={paused}
          showLabels={showLabels}
          category={category}
          query={query}
        />
      ))}

      <LinkField scene={scene} selected={selected} />
      <CameraRig home={home} target={target} resetSignal={resetSignal} bounds={scene.bounds} />
    </>
  );
}

export default function KnowledgeCanvas({
  scene,
  selected,
  onSelect,
  onHoverMemory,
  quality,
  reducedMotion,
  paused,
  resetSignal,
  category,
  query,
}: KnowledgeCanvasProps) {
  const isMobile = useMemo(
    () => typeof window !== "undefined" && window.matchMedia("(max-width: 820px)").matches,
    [],
  );
  const effectiveQuality: PerformanceMode =
    isMobile && quality === "full" ? "balanced" : quality;
  const config = QUALITY[effectiveQuality];
  const home = useMemo<[number, number, number]>(() => {
    const distance = Math.max(11.5, scene.bounds * (isMobile ? 2.2 : 1.45));
    return [0, distance * (isMobile ? 0.6 : 0.54), distance];
  }, [scene.bounds, isMobile]);

  return (
    <Canvas
      dpr={config.dpr}
      shadows={config.shadows}
      camera={{ position: home, fov: isMobile ? 58 : 44, near: 0.1, far: 260 }}
      gl={{
        antialias: effectiveQuality !== "light",
        powerPreference: "high-performance",
        alpha: false,
      }}
      onPointerMissed={() => onSelect(null)}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.08;
      }}
    >
      <Scene
        scene={scene}
        selected={selected}
        onSelect={onSelect}
        onHoverMemory={onHoverMemory}
        config={config}
        reducedMotion={reducedMotion}
        paused={paused}
        resetSignal={resetSignal}
        category={category}
        query={query}
        home={home}
        showLabels={!isMobile}
        compact={isMobile}
      />
    </Canvas>
  );
}
