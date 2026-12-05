import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { AuthSession, InstanceMeta, Workspace } from "@aether/core";
import {
  api,
  ApiError,
  errorMessage,
  rememberCsrfToken,
  setLocalMode,
} from "../lib/api";

interface AuthResponse {
  user: AuthSession["user"];
  workspace: Workspace | null;
  workspaces: Workspace[];
  csrfToken: string;
  expiresAt: string;
}

interface AppContextValue {
  loading: boolean;
  bootError: string | null;
  meta: InstanceMeta | null;
  session: AuthSession | null;
  user: AuthSession["user"] | null;
  workspace: Workspace | null;
  workspaceId: string | null;
  workspaces: Workspace[];
  isLocal: boolean;
  setWorkspace: (workspaceId: string) => void;
  login: (email: string, password: string) => Promise<void>;
  register: (input: {
    name: string;
    email: string;
    password: string;
    workspaceName?: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
  refreshMeta: () => Promise<void>;
  retryBoot: () => void;
  isDemo: boolean;
}

const AppContext = createContext<AppContextValue | null>(null);

const WORKSPACE_KEY = "aether.workspace";

export function AppProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [loading, setLoading] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);
  const [meta, setMeta] = useState<InstanceMeta | null>(null);
  const [session, setSession] = useState<AuthSession | null>(null);
  const [workspaceId, setWorkspaceId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(WORKSPACE_KEY);
    } catch {
      return null;
    }
  });
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const loadMeta = useCallback(async () => {
    try {
      const value = await api.get<InstanceMeta>("/api/v1/system/meta");
      if (mounted.current) {
        setMeta(value);
        setLocalMode(value.deploymentMode === "local");
      }
    } catch {
      if (mounted.current) setMeta(null);
    }
  }, []);

  const loadSession = useCallback(async (): Promise<AuthSession | null> => {
    try {
      const value = await api.get<AuthSession>("/api/v1/auth/session");
      if (!mounted.current) return null;
      rememberCsrfToken(value.csrfToken);
      setSession(value);
      return value;
    } catch {
      if (!mounted.current) return null;
      setSession(null);
      return null;
    }
  }, []);

  const boot = useCallback(async () => {
    setLoading(true);
    setBootError(null);
    try {
      const instance = await api.get<InstanceMeta>("/api/v1/system/meta");
      if (!mounted.current) return;
      setMeta(instance);
      setLocalMode(instance.deploymentMode === "local");
      if (instance.deploymentMode === "local") {
        await api.post("/api/v1/auth/local");
      }
      const loaded = await loadSession();
      if (instance.deploymentMode === "local" && !loaded) {
        throw new Error("Não foi possível iniciar a sessão local automática.");
      }
    } catch (error) {
      if (mounted.current) {
        setBootError(errorMessage(error));
        setSession(null);
      }
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, [loadSession]);

  useEffect(() => {
    void boot();
  }, [boot]);

  const workspaces = session?.workspaces ?? [];
  const isLocal = meta?.deploymentMode === "local";
  const workspace = useMemo(() => {
    if (!workspaceId) return session?.workspace ?? workspaces[0] ?? null;
    return workspaces.find((item) => item.id === workspaceId) ?? session?.workspace ?? null;
  }, [workspaceId, workspaces, session?.workspace]);

  useEffect(() => {
    if (!workspace) return;
    if (workspace.id !== workspaceId) {
      setWorkspaceId(workspace.id);
      try {
        localStorage.setItem(WORKSPACE_KEY, workspace.id);
      } catch {
        // armazenamento indisponível
      }
    }
  }, [workspace, workspaceId]);

  const selectWorkspace = useCallback(
    (id: string) => {
      setWorkspaceId(id);
      try {
        localStorage.setItem(WORKSPACE_KEY, id);
      } catch {
        // armazenamento indisponível
      }
      void queryClient.invalidateQueries();
    },
    [queryClient],
  );

  const completeAuth = useCallback(
    async (response: AuthResponse) => {
      rememberCsrfToken(response.csrfToken);
      const full = await api.get<AuthSession>("/api/v1/auth/session");
      rememberCsrfToken(full.csrfToken);
      setSession(full);
      queryClient.clear();
      await loadMeta();
    },
    [loadMeta, queryClient],
  );

  const login = useCallback(
    async (email: string, password: string) => {
      const response = await api.post<AuthResponse>("/api/v1/auth/login", {
        email,
        password,
      });
      await completeAuth(response);
    },
    [completeAuth],
  );

  const register = useCallback(
    async (input: {
      name: string;
      email: string;
      password: string;
      workspaceName?: string;
    }) => {
      const response = await api.post<AuthResponse>("/api/v1/auth/register", input);
      await completeAuth(response);
    },
    [completeAuth],
  );

  const logout = useCallback(async () => {
    try {
      await api.post("/api/v1/auth/logout");
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 401)) throw error;
    } finally {
      rememberCsrfToken(null);
      setSession(null);
      queryClient.clear();
    }
  }, [queryClient]);

  const refreshSession = useCallback(async () => {
    await loadSession();
  }, [loadSession]);

  const refreshMeta = useCallback(async () => {
    await loadMeta();
  }, [loadMeta]);

  const retryBoot = useCallback(() => {
    void boot();
  }, [boot]);

  const value = useMemo<AppContextValue>(
    () => ({
      loading,
      bootError,
      meta,
      session,
      user: session?.user ?? null,
      workspace,
      workspaceId: workspace?.id ?? null,
      workspaces,
      isLocal,
      setWorkspace: selectWorkspace,
      login,
      register,
      logout,
      refreshSession,
      refreshMeta,
      retryBoot,
      isDemo: workspace?.isDemo ?? false,
    }),
    [
      loading,
      bootError,
      meta,
      session,
      workspace,
      workspaces,
      isLocal,
      selectWorkspace,
      login,
      register,
      logout,
      refreshSession,
      refreshMeta,
      retryBoot,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const context = useContext(AppContext);
  if (!context) throw new Error("useApp deve ser usado dentro de AppProvider.");
  return context;
}

export type ToastKind = "success" | "error" | "info";

interface ToastItem {
  id: number;
  kind: ToastKind;
  title: string;
  description?: string;
}

interface ToastContextValue {
  notify: (kind: ToastKind, title: string, description?: string) => void;
  success: (title: string, description?: string) => void;
  failure: (error: unknown, description?: string) => void;
  info: (title: string, description?: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const counter = useRef(0);

  const dismiss = useCallback((id: number) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const notify = useCallback(
    (kind: ToastKind, title: string, description?: string) => {
      counter.current += 1;
      const id = counter.current;
      setItems((current) => [...current.slice(-3), { id, kind, title, description }]);
      window.setTimeout(() => dismiss(id), kind === "error" ? 7000 : 4200);
    },
    [dismiss],
  );

  const success = useCallback(
    (title: string, description?: string) => notify("success", title, description),
    [notify],
  );
  const info = useCallback(
    (title: string, description?: string) => notify("info", title, description),
    [notify],
  );
  const failure = useCallback(
    (error: unknown, description?: string) =>
      notify("error", "Não foi possível concluir", description ?? errorMessage(error)),
    [notify],
  );

  const value = useMemo(
    () => ({ notify, success, failure, info }),
    [notify, success, failure, info],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-viewport" aria-live="polite" aria-atomic="false">
        {items.map((item) => (
          <div key={item.id} className={`toast toast-${item.kind}`} role="status">
            <div className="toast-marker" />
            <div className="toast-body">
              <strong>{item.title}</strong>
              {item.description ? <span>{item.description}</span> : null}
            </div>
            <button
              type="button"
              className="toast-close"
              aria-label="Fechar notificação"
              onClick={() => dismiss(item.id)}
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast deve ser usado dentro de ToastProvider.");
  return context;
}

type Theme = "dark" | "light";

interface ThemeContextValue {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggle: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(() => {
    try {
      const saved = localStorage.getItem("aether.theme");
      return saved === "dark" ? "dark" : "light";
    } catch {
      return "light";
    }
  });

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem("aether.theme", theme);
    } catch {
      // armazenamento indisponível
    }
  }, [theme]);

  const toggle = useCallback(() => {
    setTheme((current) => (current === "dark" ? "light" : "dark"));
  }, []);

  const value = useMemo(() => ({ theme, setTheme, toggle }), [theme, toggle]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (!context) throw new Error("useTheme deve ser usado dentro de ThemeProvider.");
  return context;
}
