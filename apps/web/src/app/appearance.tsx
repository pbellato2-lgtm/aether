import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export type PerformanceMode = "light" | "balanced" | "full";
export type MotionPreference = "system" | "reduced" | "full";

export interface AppearanceSettings {
  performance: PerformanceMode;
  motion: MotionPreference;
  viewerQuality: PerformanceMode;
}

export const DEFAULT_APPEARANCE: AppearanceSettings = {
  performance: "balanced",
  motion: "system",
  viewerQuality: "balanced",
};

const STORAGE_KEY = "aether.appearance.v1";

function readStored(): AppearanceSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_APPEARANCE;
    const parsed = JSON.parse(raw) as Partial<AppearanceSettings>;
    const performance = ["light", "balanced", "full"].includes(parsed.performance ?? "")
      ? (parsed.performance as PerformanceMode)
      : DEFAULT_APPEARANCE.performance;
    const viewerQuality = ["light", "balanced", "full"].includes(parsed.viewerQuality ?? "")
      ? (parsed.viewerQuality as PerformanceMode)
      : DEFAULT_APPEARANCE.viewerQuality;
    const motion = ["system", "reduced", "full"].includes(parsed.motion ?? "")
      ? (parsed.motion as MotionPreference)
      : DEFAULT_APPEARANCE.motion;
    return { performance, viewerQuality, motion };
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

interface AppearanceContextValue {
  settings: AppearanceSettings;
  reducedMotion: boolean;
  update: (patch: Partial<AppearanceSettings>) => void;
  reset: () => void;
}

const AppearanceContext = createContext<AppearanceContextValue | null>(null);

function useSystemReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => {
    if (typeof window === "undefined" || !window.matchMedia) return false;
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  });
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);
  return reduced;
}

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<AppearanceSettings>(readStored);
  const systemReduced = useSystemReducedMotion();
  const reducedMotion =
    settings.motion === "reduced" ||
    (settings.motion === "system" && systemReduced) ||
    settings.performance === "light";

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.aetherPerformance = settings.performance;
    root.dataset.aetherMotion = reducedMotion ? "reduced" : "full";
    root.dataset.aetherViewer = settings.viewerQuality;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // armazenamento indisponível
    }
  }, [settings, reducedMotion]);

  const update = useCallback((patch: Partial<AppearanceSettings>) => {
    setSettings((current) => ({ ...current, ...patch }));
  }, []);

  const reset = useCallback(() => {
    setSettings(DEFAULT_APPEARANCE);
  }, []);

  const value = useMemo(
    () => ({ settings, reducedMotion, update, reset }),
    [settings, reducedMotion, update, reset],
  );

  return <AppearanceContext.Provider value={value}>{children}</AppearanceContext.Provider>;
}

export function useAppearance(): AppearanceContextValue {
  const context = useContext(AppearanceContext);
  if (!context) throw new Error("useAppearance deve ser usado dentro de AppearanceProvider.");
  return context;
}
