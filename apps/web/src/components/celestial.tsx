import { useId } from "react";
import { cn } from "./ui";
import { OrbitLoader } from "./orbit";

export function AetherMark({
  size = 30,
  className,
  monochrome = false,
}: {
  size?: number;
  className?: string;
  monochrome?: boolean;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const core = `core-${uid}`;
  const orbit = `orbit-${uid}`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={cn("aether-mark", className)}
      aria-hidden
    >
      <defs>
        <linearGradient id={core} x1="22" y1="18" x2="44" y2="48" gradientUnits="userSpaceOnUse">
          <stop stopColor={monochrome ? "currentColor" : "#e8edff"} />
          <stop offset="0.42" stopColor={monochrome ? "currentColor" : "#9fb1ff"} />
          <stop offset="1" stopColor={monochrome ? "currentColor" : "#4b5cff"} />
        </linearGradient>
        <linearGradient id={orbit} x1="8" y1="40" x2="58" y2="24" gradientUnits="userSpaceOnUse">
          <stop stopColor={monochrome ? "currentColor" : "#7d8fff"} stopOpacity="0.25" />
          <stop offset="0.5" stopColor={monochrome ? "currentColor" : "#c7d1ff"} stopOpacity="0.9" />
          <stop offset="1" stopColor={monochrome ? "currentColor" : "#6a7bff"} stopOpacity="0.2" />
        </linearGradient>
      </defs>
      <circle
        cx="32"
        cy="32"
        r="21.5"
        stroke={monochrome ? "currentColor" : "rgba(150, 165, 255, 0.34)"}
        strokeWidth="1"
      />
      <ellipse
        cx="32"
        cy="32"
        rx="27"
        ry="8.5"
        transform="rotate(-24 32 32)"
        stroke={`url(#${orbit})`}
        strokeWidth="1.3"
      />
      <circle cx="32" cy="32" r="7.2" fill={`url(#${core})`} />
      <circle
        cx="32"
        cy="32"
        r="11.5"
        stroke={monochrome ? "currentColor" : "rgba(190, 202, 255, 0.18)"}
        strokeWidth="0.8"
      />
      <circle cx="52.6" cy="21.4" r="2.1" fill={monochrome ? "currentColor" : "#dfe6ff"} />
      <path
        d="M32 7.5l1.25 3.55 3.55 1.25-3.55 1.25L32 17.1l-1.25-3.55-3.55-1.25 3.55-1.25L32 7.5Z"
        fill={monochrome ? "currentColor" : "#eef1ff"}
        opacity="0.9"
      />
      <circle
        cx="12.8"
        cy="44.5"
        r="1.2"
        fill={monochrome ? "currentColor" : "#aab8ff"}
        opacity="0.7"
      />
    </svg>
  );
}

export function LoadingScene({ label = "Abrindo o Aether" }: { label?: string }) {
  return <OrbitLoader label={label} />;
}
