import { useEffect, useMemo, useRef, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Bell,
  Brain,
  ChevronDown,
  Code2,
  Command,
  FolderKanban,
  LayoutDashboard,
  Menu,
  Moon,
  Orbit,
  Plug,
  Search,
  Settings,
  Sun,
  X,
} from "lucide-react";
import type { MemoryConflict, MemorySuggestion, Workspace } from "@aether/core";
import { api } from "../lib/api";
import { initials } from "../lib/format";
import { useApp, useTheme, useToast } from "../app/state";
import { AetherMark, LoadingScene } from "./celestial";
import { OnboardingOverlay } from "./onboarding";
import { Button, IconButton, cn } from "./ui";

interface NavItem {
  to: string;
  label: string;
  icon: React.ReactNode;
  end?: boolean;
  badge?: number;
}

const NAV_SECTIONS: Array<{ title: string; items: Omit<NavItem, "badge">[] }> = [
  {
    title: "Workspace",
    items: [
      { to: "/", label: "Visão geral", icon: <LayoutDashboard size={16} />, end: true },
      { to: "/memories", label: "Memória", icon: <Brain size={16} /> },
      { to: "/projects", label: "Projetos", icon: <FolderKanban size={16} /> },
    ],
  },
  {
    title: "Inteligência",
    items: [{ to: "/knowledge", label: "Knowledge Space", icon: <Orbit size={16} /> }],
  },
  {
    title: "Plataforma",
    items: [
      { to: "/integrations", label: "Integrações", icon: <Plug size={16} /> },
      { to: "/developers", label: "Desenvolvedores", icon: <Code2 size={16} /> },
      { to: "/settings", label: "Configurações", icon: <Settings size={16} /> },
    ],
  },
];

const PAGE_TITLES: Record<string, string> = {
  "": "Visão geral",
  memories: "Memória",
  projects: "Projetos",
  review: "Revisão",
  recall: "Recall",
  knowledge: "Knowledge Space",
  graph: "Knowledge Space",
  activity: "Atividade",
  data: "Dados",
  developers: "Desenvolvedores",
  integrations: "Integrações",
  mcp: "Servidores MCP",
  appearance: "Aparência",
  settings: "Configurações",
  system: "Sistema",
};

function pageTitle(pathname: string): string {
  const segments = pathname.split("/").filter(Boolean);
  const root = segments[0] ?? "";
  const title = PAGE_TITLES[root] ?? "Aether";
  if ((root === "memories" || root === "projects") && segments[1]) {
    return `${title} · detalhe`;
  }
  return title;
}

function WorkspaceSwitcher() {
  const { workspaces, workspace, setWorkspace, isLocal } = useApp();
  const navigate = useNavigate();
  const roleLabel: Record<string, string> = {
    owner: "Proprietário",
    admin: "Administrador",
    member: "Membro",
  };
  if (!workspace) return null;
  if (workspaces.length <= 1) {
    return (
      <div className="workspace-switcher is-single">
        <span className="workspace-avatar">{initials(workspace.name)}</span>
        <div>
          <strong>{workspace.name}</strong>
          <span>
            {workspace.isDemo
              ? "Demonstração"
              : isLocal
                ? "Instância local"
                : (roleLabel[workspace.role] ?? workspace.role)}
          </span>
        </div>
      </div>
    );
  }
  return (
    <div className="workspace-switcher">
      <span className="workspace-avatar">{initials(workspace.name)}</span>
      <div className="workspace-switcher-select">
        <select
          value={workspace.id}
          aria-label="Selecionar workspace"
          onChange={(event) => {
            const next = workspaces.find((item) => item.id === event.target.value);
            if (next) {
              setWorkspace(next.id);
              navigate("/");
            }
          }}
        >
          {workspaces.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
              {item.isDemo ? " (demonstração)" : ""}
            </option>
          ))}
        </select>
        <ChevronDown size={13} aria-hidden />
      </div>
    </div>
  );
}

function DemoBanner() {
  const { workspace, refreshSession, setWorkspace, workspaces } = useApp();
  const toast = useToast();
  const [busy, setBusy] = useState<"reset" | "remove" | null>(null);
  if (!workspace?.isDemo) return null;

  const reset = async () => {
    setBusy("reset");
    try {
      await api.post("/api/v1/demo/reset");
      toast.success("Demonstração atualizada", "Os dados de exemplo foram recriados.");
      window.location.reload();
    } catch (error) {
      toast.failure(error);
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    setBusy("remove");
    try {
      await api.delete("/api/v1/demo");
      await refreshSession();
      const target = workspaces.find((item) => !item.isDemo);
      if (target) setWorkspace(target.id);
      toast.success("Demonstração removida", "Você voltou para o workspace normal.");
    } catch (error) {
      toast.failure(error);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="demo-banner">
      <span className="demo-pill">DEMO</span>
      <p>Workspace de demonstração com dados reais no banco local.</p>
      <div className="demo-actions">
        <Button size="sm" variant="ghost" loading={busy === "reset"} onClick={reset}>
          Recriar
        </Button>
        <Button size="sm" variant="ghost" loading={busy === "remove"} onClick={remove}>
          Sair
        </Button>
      </div>
    </div>
  );
}

function UserMenu() {
  const { user, logout } = useApp();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  const toast = useToast();

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    return () => document.removeEventListener("mousedown", onPointer);
  }, [open]);

  if (!user) return null;
  return (
    <div className="user-menu" ref={ref}>
      <button
        type="button"
        className="user-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        <span className="avatar">{initials(user.name)}</span>
        <span className="user-trigger-copy">
          <strong>{user.name}</strong>
          <span>{user.email}</span>
        </span>
        <ChevronDown size={13} />
      </button>
      {open ? (
        <div className="user-popover" role="menu">
          <div className="user-popover-head">
            <span className="avatar avatar-lg">{initials(user.name)}</span>
            <div>
              <strong>{user.name}</strong>
              <span>{user.email}</span>
            </div>
          </div>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              navigate("/settings");
            }}
          >
            <Settings size={15} /> Configurações
          </button>
          <button
            type="button"
            role="menuitem"
            className="is-danger"
            onClick={async () => {
              setOpen(false);
              try {
                await logout();
                navigate("/login");
              } catch (error) {
                toast.failure(error);
              }
            }}
          >
            <X size={15} /> Sair da conta
          </button>
        </div>
      ) : null}
    </div>
  );
}

function SystemStatusPill() {
  const health = useQuery({
    queryKey: ["system-health"],
    queryFn: ({ signal }) =>
      api.get<{ status: "ok" | "error"; database: "ok" | "error" }>(
        "/api/v1/system/health",
        signal,
      ),
    retry: false,
    refetchInterval: 60_000,
    staleTime: 30_000,
  });
  const ok = health.data?.status === "ok";
  const label = health.isLoading ? "Verificando" : ok ? "Operacional" : "Indisponível";
  return (
    <span
      className={cn(
        "system-status-pill",
        ok ? "is-ok" : health.isLoading ? "is-loading" : "is-error",
      )}
      title={label}
    >
      <span className="system-status-dot" />
      {label}
    </span>
  );
}

function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  const commands = useMemo(
    () => [
      ...NAV_SECTIONS.flatMap((section) =>
        section.items.map((item) => ({
          id: item.to,
          label: item.label,
          hint: section.title,
          run: () => navigate(item.to),
        })),
      ),
      { id: "review", label: "Revisão pendente", hint: "Workspace", run: () => navigate("/review") },
      { id: "recall", label: "Montar contexto", hint: "Recall", run: () => navigate("/recall") },
      { id: "activity", label: "Atividade", hint: "Workspace", run: () => navigate("/activity") },
      { id: "new-memory", label: "Nova memória", hint: "Ação", run: () => navigate("/memories?new=1") },
      { id: "new-project", label: "Novo projeto", hint: "Ação", run: () => navigate("/projects?new=1") },
      { id: "data", label: "Importar e exportar", hint: "Dados", run: () => navigate("/data") },
      { id: "mcp", label: "Servidores MCP", hint: "Integrações", run: () => navigate("/mcp") },
      { id: "appearance", label: "Aparência", hint: "Preferências", run: () => navigate("/appearance") },
      { id: "system", label: "Sistema", hint: "Instância", run: () => navigate("/system") },
    ],
    [navigate],
  );

  useEffect(() => {
    if (!open) {
      setQuery("");
      return;
    }
    const timer = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  const filtered = commands.filter((command) =>
    `${command.label} ${command.hint}`.toLowerCase().includes(query.trim().toLowerCase()),
  );

  return (
    <div className="command-backdrop" onMouseDown={onClose}>
      <div
        className="command-panel"
        role="dialog"
        aria-label="Paleta de comandos"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="command-input">
          <Search size={16} />
          <input
            ref={inputRef}
            value={query}
            placeholder="Buscar páginas e ações…"
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                const first = filtered[0];
                if (first) {
                  first.run();
                  onClose();
                } else if (query.trim()) {
                  navigate(`/recall?q=${encodeURIComponent(query.trim())}`);
                  onClose();
                }
              }
            }}
          />
          <kbd>ESC</kbd>
        </div>
        <div className="command-list">
          {filtered.length === 0 ? (
            <div className="command-empty">
              Pressione Enter para buscar “{query}” no Recall.
            </div>
          ) : (
            filtered.map((command) => (
              <button
                key={command.id}
                type="button"
                className="command-item"
                onClick={() => {
                  command.run();
                  onClose();
                }}
              >
                <span>{command.label}</span>
                <em>{command.hint}</em>
              </button>
            ))
          )}
        </div>
        <div className="command-footer">
          <span>
            <kbd>↵</kbd> abrir
          </span>
          <span>
            <kbd>⌘K</kbd> fechar
          </span>
        </div>
      </div>
    </div>
  );
}

export function AppShell() {
  const { workspace, workspaceId, user, isLocal } = useApp();
  const { theme, toggle: toggleTheme } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    document.title = `${pageTitle(location.pathname)} · Aether`;
  }, [location.pathname]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((current) => !current);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const reviewQuery = useQuery({
    queryKey: ["review-count", workspaceId],
    queryFn: async ({ signal }) => {
      const [conflicts, suggestions] = await Promise.all([
        api.get<MemoryConflict[]>(`/api/v1/workspaces/${workspaceId}/conflicts`, signal),
        api.get<MemorySuggestion[]>(`/api/v1/workspaces/${workspaceId}/suggestions`, signal),
      ]);
      return conflicts.length + suggestions.length;
    },
    enabled: Boolean(workspaceId),
    staleTime: 30_000,
  });

  const reviewCount = reviewQuery.data ?? 0;
  const navSections = NAV_SECTIONS.map((section) => ({
    ...section,
    items: section.items.map((item) => ({
      ...item,
      badge: item.to === "/review" ? reviewCount : undefined,
    })),
  }));

  return (
    <div className="app-shell">
      <aside className={cn("sidebar", mobileOpen && "is-open")}>
        <div className="sidebar-brand">
          <NavLink to="/" className="brand" aria-label="Aether — início">
            <AetherMark size={28} />
            <span className="brand-word">
              aether
              <em>memory for agents</em>
            </span>
          </NavLink>
          <IconButton
            label="Fechar menu"
            className="sidebar-close"
            onClick={() => setMobileOpen(false)}
          >
            <X size={18} />
          </IconButton>
        </div>

        <WorkspaceSwitcher />

        <nav className="sidebar-nav" aria-label="Navegação principal">
          {navSections.map((section) => (
            <div className="nav-section" key={section.title}>
              <span className="nav-section-title">{section.title}</span>
              {section.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) => cn("nav-item", isActive && "is-active")}
                >
                  {item.icon}
                  <span>{item.label}</span>
                  {typeof item.badge === "number" && item.badge > 0 ? (
                    <span className="nav-badge">{item.badge}</span>
                  ) : null}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        <div className="sidebar-footer">
          <button
            type="button"
            className="sidebar-search-trigger"
            onClick={() => setPaletteOpen(true)}
          >
            <Search size={14} />
            <span>Buscar…</span>
            <kbd>⌘K</kbd>
          </button>
          <div className="local-instance-card">
            <span className="local-instance-dot" />
            <div>
              <strong>{workspace?.name ?? "My Aether Space"}</strong>
              <span>
                {workspace?.isDemo
                  ? "Demonstração · local"
                  : isLocal
                    ? "Local · 127.0.0.1"
                    : (user?.email ?? "Workspace")}
              </span>
            </div>
            <NavLink to="/system" className="sidebar-system-link" aria-label="Abrir sistema">
              <Settings size={14} />
            </NavLink>
          </div>
        </div>
      </aside>

      {mobileOpen ? (
        <button
          type="button"
          className="sidebar-scrim"
          aria-label="Fechar menu"
          onClick={() => setMobileOpen(false)}
        />
      ) : null}

      <div className="main-column">
        <header className="topbar">
          <div className="topbar-left">
            <IconButton
              label="Abrir menu"
              className="mobile-menu"
              onClick={() => setMobileOpen(true)}
            >
              <Menu size={18} />
            </IconButton>
            <span className="topbar-mobile-brand" aria-hidden>
              <AetherMark size={20} />
              <span>aether</span>
            </span>
            <div className="breadcrumb">
              <span>{workspace?.name ?? "Aether"}</span>
              <span className="breadcrumb-sep">/</span>
              <strong>{pageTitle(location.pathname)}</strong>
            </div>
          </div>
          <div className="topbar-right">
            <button
              type="button"
              className="topbar-search"
              onClick={() => setPaletteOpen(true)}
              aria-label="Abrir busca"
            >
              <Search size={14} />
              <span>Buscar</span>
              <kbd>
                <Command size={10} /> K
              </kbd>
            </button>
            <IconButton
              label={theme === "dark" ? "Ativar tema claro" : "Ativar tema escuro"}
              onClick={toggleTheme}
            >
              {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
            </IconButton>
            <SystemStatusPill />
            <IconButton
              label={`Revisão pendente${reviewCount > 0 ? `: ${reviewCount}` : ""}`}
              className="notification-button"
              onClick={() => navigate("/review")}
            >
              <Bell size={16} />
              {reviewCount > 0 ? <span className="notification-dot">{reviewCount}</span> : null}
            </IconButton>
            {!isLocal ? <UserMenu /> : null}
          </div>
        </header>

        <DemoBanner />
        <OnboardingOverlay />

        <main className="main-content">
          <div className="route-view" key={location.pathname}>
            <Outlet />
          </div>
        </main>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}

export function AppLoading({ label = "Abrindo o Aether" }: { label?: string }) {
  return <LoadingScene label={label} />;
}

function BootError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="boot-error">
      <div className="boot-error-panel">
        <AetherMark size={48} />
        <span className="page-eyebrow">Conexão interrompida</span>
        <h1>O céu ainda está carregando.</h1>
        <p>{message}</p>
        <Button variant="primary" onClick={onRetry}>
          Tentar novamente
        </Button>
        <small>Verifique se a API do Aether está em execução em 127.0.0.1:4000.</small>
      </div>
    </div>
  );
}

export function RequireAuth({ children }: { children: React.ReactNode }) {
  const { loading, session, meta, bootError, retryBoot } = useApp();
  const location = useLocation();
  if (loading) return <AppLoading />;
  if (bootError) return <BootError message={bootError} onRetry={retryBoot} />;
  if (!session) {
    if (meta?.deploymentMode === "local") {
      return (
        <BootError
          message="A sessão local automática não foi iniciada. Nenhum formulário de login é necessário."
          onRetry={retryBoot}
        />
      );
    }
    const next = `${location.pathname}${location.search}`;
    return <LoginRedirect next={next} />;
  }
  return <>{children}</>;
}

function LoginRedirect({ next }: { next: string }) {
  const navigate = useNavigate();
  useEffect(() => {
    navigate(`/login?next=${encodeURIComponent(next)}`, { replace: true });
  }, [navigate, next]);
  return <AppLoading label="Redirecionando para a autenticação" />;
}

export function WorkspaceGate({ children }: { children: React.ReactNode }) {
  const { workspace, loading, isLocal } = useApp();
  if (loading) return <AppLoading />;
  if (!workspace) {
    return (
      <div className="centered-state">
        <h2>Nenhum workspace disponível</h2>
        <p>
          {isLocal
            ? "O workspace local My Aether Space ainda está sendo preparado."
            : "Crie um workspace para começar a usar o Aether."}
        </p>
        <Button onClick={() => window.location.assign("/settings")}>Ir para configurações</Button>
      </div>
    );
  }
  return <>{children}</>;
}

export type { Workspace };
