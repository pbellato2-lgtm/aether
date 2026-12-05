import { Component, useEffect, type ErrorInfo, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { AppLoading, AppShell, RequireAuth, WorkspaceGate } from "./components/layout";
import { AppProvider, ThemeProvider, ToastProvider } from "./app/state";
import { AppearanceProvider } from "./app/appearance";
import {
  ForgotPasswordPage,
  InvitePage,
  LoginPage,
  RegisterPage,
  ResetPasswordPage,
  VerifyEmailPage,
} from "./pages/auth";
import { OverviewPage } from "./pages/overview";
import { MemoriesPage } from "./pages/memories";
import { ProjectDetailPage, ProjectsPage } from "./pages/projects";
import { ReviewPage } from "./pages/review";
import { RecallPage } from "./pages/recall";
import { KnowledgePage } from "./pages/knowledge";
import { DataPage } from "./pages/data";
import { DevelopersPage } from "./pages/developers";
import { IntegrationsPage } from "./pages/integrations";
import { ActivityPage } from "./pages/activity";
import { SettingsPage } from "./pages/settings";
import { AppearancePage } from "./pages/appearance";
import { SystemPage } from "./pages/system";
import { Button, EmptyState } from "./components/ui";
import { useApp } from "./app/state";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 20_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
    mutations: {
      retry: 0,
    },
  },
});

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error): { error: Error } {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("Erro de interface no Aether:", error, info);
  }

  override render(): ReactNode {
    if (this.state.error) {
      return (
        <div className="centered-state">
          <h1>Algo saiu do curso</h1>
          <p>{this.state.error.message}</p>
          <Button variant="primary" onClick={() => window.location.reload()}>
            Recarregar interface
          </Button>
        </div>
      );
    }
    return this.props.children;
  }
}

function NotFoundPage() {
  const navigate = useNavigate();
  return (
    <div className="page-stack">
      <div className="panel">
        <EmptyState
          title="Página não encontrada"
          description="O endereço não existe ou você não tem acesso a este recurso."
          action={<Button onClick={() => navigate("/")}>Voltar para a visão geral</Button>}
        />
      </div>
    </div>
  );
}

function RemoteOnly({ children }: { children: ReactNode }) {
  const { loading, meta } = useApp();
  if (loading) return <AppLoading />;
  if (meta?.deploymentMode === "local") return <Navigate to="/" replace />;
  return <>{children}</>;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AppearanceProvider>
          <ToastProvider>
            <BrowserRouter>
              <AppProvider>
                <ErrorBoundary>
                  <Routes>
                    <Route
                      path="/login"
                      element={
                        <RemoteOnly>
                          <LoginPage />
                        </RemoteOnly>
                      }
                    />
                    <Route
                      path="/register"
                      element={
                        <RemoteOnly>
                          <RegisterPage />
                        </RemoteOnly>
                      }
                    />
                    <Route
                      path="/forgot-password"
                      element={
                        <RemoteOnly>
                          <ForgotPasswordPage />
                        </RemoteOnly>
                      }
                    />
                    <Route
                      path="/reset-password"
                      element={
                        <RemoteOnly>
                          <ResetPasswordPage />
                        </RemoteOnly>
                      }
                    />
                    <Route
                      path="/verify-email"
                      element={
                        <RemoteOnly>
                          <VerifyEmailPage />
                        </RemoteOnly>
                      }
                    />
                    <Route
                      path="/invite"
                      element={
                        <RemoteOnly>
                          <InvitePage />
                        </RemoteOnly>
                      }
                    />
                    <Route
                      element={
                        <RequireAuth>
                          <AppShell />
                        </RequireAuth>
                      }
                    >
                      <Route
                        path="/"
                        element={
                          <WorkspaceGate>
                            <OverviewPage />
                          </WorkspaceGate>
                        }
                      />
                      <Route path="/memories" element={<MemoriesPage />} />
                      <Route path="/projects" element={<ProjectsPage />} />
                      <Route path="/projects/:projectId" element={<ProjectDetailPage />} />
                      <Route path="/review" element={<ReviewPage />} />
                      <Route path="/recall" element={<RecallPage />} />
                      <Route path="/knowledge" element={<KnowledgePage />} />
                      <Route path="/graph" element={<KnowledgePage />} />
                      <Route path="/data" element={<DataPage />} />
                      <Route path="/developers" element={<DevelopersPage />} />
                      <Route path="/integrations" element={<IntegrationsPage />} />
                      <Route
                        path="/mcp"
                        element={<IntegrationsPage initialTab="mcp" />}
                      />
                      <Route path="/activity" element={<ActivityPage />} />
                      <Route path="/appearance" element={<AppearancePage />} />
                      <Route path="/settings" element={<SettingsPage />} />
                      <Route path="/system" element={<SystemPage />} />
                      <Route path="/overview" element={<Navigate to="/" replace />} />
                      <Route path="*" element={<NotFoundPage />} />
                    </Route>
                  </Routes>
                </ErrorBoundary>
              </AppProvider>
            </BrowserRouter>
          </ToastProvider>
        </AppearanceProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
