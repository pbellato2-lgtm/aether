import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  Database,
  HardDrive,
  RefreshCw,
  ServerCog,
  ShieldCheck,
  Timer,
  Users,
  Zap,
} from "lucide-react";
import type { InstanceMeta, SystemStatus } from "@aether/core";
import { api, errorMessage } from "../lib/api";
import { duration, formatNumber } from "../lib/format";
import { useApp } from "../app/state";
import {
  Badge,
  Button,
  ErrorState,
  InlineNote,
  Skeleton,
  StatCard,
} from "../components/ui";

export function SystemPage() {
  const { workspaceId, workspace } = useApp();
  const queryClient = useQueryClient();

  const statusQuery = useQuery({
    queryKey: ["system-status", workspaceId],
    queryFn: ({ signal }) =>
      api.get<SystemStatus>(`/api/v1/workspaces/${workspaceId}/system`, signal),
    enabled: Boolean(workspaceId),
    retry: false,
  });

  const healthQuery = useQuery({
    queryKey: ["system-health"],
    queryFn: ({ signal }) =>
      api.get<{ status: string; database: string; version: string; uptimeSeconds: number }>(
        "/api/v1/system/health",
        signal,
      ),
    retry: false,
  });

  const metaQuery = useQuery({
    queryKey: ["system-meta"],
    queryFn: ({ signal }) => api.get<InstanceMeta>("/api/v1/system/meta", signal),
    staleTime: 60_000,
  });

  const forbidden =
    statusQuery.isError &&
    statusQuery.error instanceof Error &&
    "status" in statusQuery.error &&
    (statusQuery.error as { status?: number }).status === 403;

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <span className="page-eyebrow">Operação</span>
          <h1>Sistema</h1>
          <p className="page-description">
            Estado real da instância, banco, migrações, workers e provedores.
          </p>
        </div>
        <div className="page-actions">
          <Button
            variant="secondary"
            icon={<RefreshCw size={14} />}
            onClick={() => {
              void queryClient.invalidateQueries({ queryKey: ["system-status"] });
              void queryClient.invalidateQueries({ queryKey: ["system-health"] });
            }}
          >
            Atualizar
          </Button>
        </div>
      </header>

      {forbidden ? (
        <InlineNote tone="warning" title="Acesso restrito">
          O status detalhado exige papel de administrador no workspace “{workspace?.name}”. Você
          ainda pode consultar a saúde pública abaixo.
        </InlineNote>
      ) : null}

      {statusQuery.isLoading ? (
        <Skeleton lines={10} />
      ) : statusQuery.data ? (
        <>
          <div className="stat-grid">
            <StatCard
              label="Banco de dados"
              value={statusQuery.data.database === "ok" ? "Operacional" : "Falha"}
              hint={`${statusQuery.data.databaseMode} · ${statusQuery.data.migrationCount} migrações`}
              icon={<Database size={17} />}
              tone={statusQuery.data.database === "ok" ? "accent" : "danger"}
            />
            <StatCard
              label="Uptime"
              value={duration(statusQuery.data.uptimeSeconds)}
              hint="Processo da API"
              icon={<Timer size={17} />}
            />
            <StatCard
              label="Embeddings pendentes"
              value={formatNumber(statusQuery.data.jobs.pendingEmbeddings)}
              hint={`${formatNumber(statusQuery.data.jobs.failedEmbeddings)} falhas · worker ${
                statusQuery.data.jobs.runningWorker ? "ativo" : "inativo"
              }`}
              icon={<Zap size={17} />}
              tone={statusQuery.data.jobs.pendingEmbeddings > 0 ? "warning" : "default"}
            />
            <StatCard
              label="Provedores"
              value={formatNumber(statusQuery.data.providers.length)}
              hint={`${statusQuery.data.providers.filter((provider) => provider.status === "ok").length} saudáveis`}
              icon={<ServerCog size={17} />}
            />
          </div>

          <div className="system-grid">
            <section className="panel">
              <div className="panel-head">
                <div>
                  <h2>Instância</h2>
                  <p>Identidade e limites desta instalação.</p>
                </div>
              </div>
              <dl className="meta-grid">
                <div>
                  <dt>Versão</dt>
                  <dd>{statusQuery.data.version}</dd>
                </div>
                <div>
                  <dt>Modo do banco</dt>
                  <dd>{statusQuery.data.databaseMode}</dd>
                </div>
                <div>
                  <dt>Migrações aplicadas</dt>
                  <dd>{statusQuery.data.migrationCount}</dd>
                </div>
                <div>
                  <dt>Retenção da lixeira</dt>
                  <dd>{statusQuery.data.trashRetentionDays} dias</dd>
                </div>
                <div>
                  <dt>Usuários na instância</dt>
                  <dd>
                    {statusQuery.data.instance.userCount === null
                      ? "restrito"
                      : formatNumber(statusQuery.data.instance.userCount)}
                  </dd>
                </div>
                <div>
                  <dt>Workspaces na instância</dt>
                  <dd>
                    {statusQuery.data.instance.workspaceCount === null
                      ? "restrito"
                      : formatNumber(statusQuery.data.instance.workspaceCount)}
                  </dd>
                </div>
              </dl>
              {statusQuery.data.databaseMode === "embedded" ? (
                <InlineNote tone="info" title="PGlite embarcado">
                  Este processo usa PostgreSQL em WASM para desenvolvimento e testes. Para produção,
                  use <code>DATABASE_URL</code> com PostgreSQL real e pgvector. O worker standalone
                  exige o modo PostgreSQL.
                </InlineNote>
              ) : (
                <InlineNote tone="success" title="PostgreSQL externo">
                  O banco está configurado via <code>DATABASE_URL</code>. O worker pode rodar em
                  processo separado.
                </InlineNote>
              )}
            </section>

            <section className="panel">
              <div className="panel-head">
                <div>
                  <h2>Saúde pública</h2>
                  <p>Endpoint sem autenticação usado por probes.</p>
                </div>
                <Badge tone={healthQuery.data?.status === "ok" ? "success" : "warning"} dot>
                  {healthQuery.data?.status ?? "verificando"}
                </Badge>
              </div>
              {healthQuery.isLoading ? (
                <Skeleton lines={3} />
              ) : healthQuery.isError ? (
                <ErrorState
                  error={healthQuery.error}
                  onRetry={() => void healthQuery.refetch()}
                />
              ) : (
                <dl className="meta-grid">
                  <div>
                    <dt>Status</dt>
                    <dd>{healthQuery.data?.status}</dd>
                  </div>
                  <div>
                    <dt>Banco</dt>
                    <dd>{healthQuery.data?.database}</dd>
                  </div>
                  <div>
                    <dt>Versão</dt>
                    <dd>{healthQuery.data?.version}</dd>
                  </div>
                  <div>
                    <dt>Uptime</dt>
                    <dd>{duration(healthQuery.data?.uptimeSeconds ?? 0)}</dd>
                  </div>
                </dl>
              )}
              <div className="system-endpoints">
                <code>GET /api/v1/system/health</code>
                <code>GET /api/v1/system/meta</code>
                <code>POST /mcp</code>
              </div>
            </section>

            <section className="panel">
              <div className="panel-head">
                <div>
                  <h2>Provedores</h2>
                  <p>Capacidades e estado reportados pelo banco.</p>
                </div>
              </div>
              {statusQuery.data.providers.length === 0 ? (
                <p className="muted small">
                  Nenhum provedor configurado. A busca textual continua funcionando.
                </p>
              ) : (
                <div className="system-provider-list">
                  {statusQuery.data.providers.map((provider) => (
                    <div key={provider.id} className="system-provider-row">
                      <div>
                        <strong>{provider.name}</strong>
                        <span>{provider.capabilities.join(" · ")}</span>
                      </div>
                      <Badge
                        tone={
                          provider.status === "ok"
                            ? "success"
                            : provider.status === "error"
                              ? "danger"
                              : "neutral"
                        }
                      >
                        {provider.status}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="panel">
              <div className="panel-head">
                <div>
                  <h2>Licença e comunidade</h2>
                  <p>Metadados públicos da instância.</p>
                </div>
              </div>
              <dl className="meta-grid">
                <div>
                  <dt>Nome</dt>
                  <dd>{metaQuery.data?.name ?? "Aether"}</dd>
                </div>
                <div>
                  <dt>Licença</dt>
                  <dd>{metaQuery.data?.license ?? "Apache-2.0"}</dd>
                </div>
                <div>
                  <dt>Comunidade</dt>
                  <dd>{metaQuery.data?.communityName ?? "Code Nexus"}</dd>
                </div>
                <div>
                  <dt>Cadastro aberto</dt>
                  <dd>{metaQuery.data?.registrationEnabled ? "sim" : "não"}</dd>
                </div>
                <div>
                  <dt>Demonstração</dt>
                  <dd>{metaQuery.data?.demoEnabled ? "habilitada" : "desabilitada"}</dd>
                </div>
                <div>
                  <dt>Endpoint MCP</dt>
                  <dd>{metaQuery.data?.mcpHttpPath ?? "/mcp"}</dd>
                </div>
              </dl>
              {metaQuery.data?.communityUrl ? (
                <a className="text-link" href={metaQuery.data.communityUrl} target="_blank" rel="noreferrer">
                  Site da comunidade
                </a>
              ) : (
                <p className="muted small">
                  Nenhuma URL de comunidade foi configurada nesta instância.
                </p>
              )}
            </section>
          </div>
        </>
      ) : statusQuery.isError ? (
        <ErrorState error={statusQuery.error} onRetry={() => void statusQuery.refetch()} />
      ) : null}

      <div className="system-footnote">
        <ShieldCheck size={14} />
        <span>
          Métricas são lidas do banco e do processo. Nenhum valor é inventado ou estimado quando o
          dado não está disponível.
        </span>
      </div>
    </div>
  );
}
