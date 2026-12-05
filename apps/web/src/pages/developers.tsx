import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  BookOpen,
  Braces,
  Code2,
  KeyRound,
  ServerCog,
  Terminal,
} from "lucide-react";
import { Link } from "react-router-dom";
import type { ApiKeyInfo } from "@aether/core";
import { api } from "../lib/api";
import { formatDateTime, relativeTime } from "../lib/format";
import { useApp } from "../app/state";
import {
  Badge,
  Button,
  CopyButton,
  EmptyState,
  ErrorState,
  Skeleton,
} from "../components/ui";

function CodeBlock({ title, code }: { title: string; code: string }) {
  return (
    <div className="developer-code">
      <div className="developer-code-head">
        <span>{title}</span>
        <CopyButton value={code} label="Copiar" />
      </div>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  );
}

export function DevelopersPage() {
  const { workspaceId, workspace } = useApp();
  const origin = window.location.origin;
  const apiBase = `${origin}/api/v1`;
  const mcpUrl = `${origin}/mcp`;

  const keysQuery = useQuery({
    queryKey: ["api-keys", workspaceId],
    queryFn: ({ signal }) =>
      api.get<ApiKeyInfo[]>(`/api/v1/workspaces/${workspaceId}/api-keys`, signal),
    enabled: Boolean(workspaceId),
  });

  const curl = `curl -X POST "${apiBase}/workspaces/${workspaceId ?? "<workspaceId>"}/search" \\
  -H "Authorization: Bearer <SUA_CHAVE>" \\
  -H "Content-Type: application/json" \\
  -d '{"query":"decisões sobre arquitetura","mode":"hybrid","limit":5}'`;

  const sdk = `import { AetherClient } from "@aether/sdk";

const aether = new AetherClient({
  baseUrl: "${origin}",
  apiKey: process.env.AETHER_API_KEY,
});

const result = await aether.search({
  workspaceId: "${workspaceId ?? "<workspaceId>"}",
  query: "preferências do projeto",
  mode: "hybrid",
});`;

  const mcp = `claude mcp add --transport http aether ${mcpUrl} \\
  --header "Authorization: Bearer <SUA_CHAVE>"`;

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <span className="page-eyebrow">Plataforma</span>
          <h1>Desenvolvedores</h1>
          <p className="page-description">
            Conecte agentes, automações e ferramentas ao workspace{" "}
            <strong>{workspace?.name ?? "Aether"}</strong> usando a API REST, o SDK TypeScript
            ou MCP.
          </p>
        </div>
        <div className="page-actions">
          <Link to="/integrations">
            <Button variant="secondary" icon={<KeyRound size={14} />}>
              Gerenciar chaves
            </Button>
          </Link>
          <Link to="/mcp">
            <Button variant="primary" icon={<ServerCog size={14} />}>
              Abrir MCP
            </Button>
          </Link>
        </div>
      </header>

      <div className="developer-endpoints">
        <div className="panel developer-endpoint">
          <span className="developer-endpoint-icon">
            <Terminal size={17} />
          </span>
          <div>
            <span>API REST</span>
            <code>{apiBase}</code>
          </div>
          <CopyButton value={apiBase} />
        </div>
        <div className="panel developer-endpoint">
          <span className="developer-endpoint-icon">
            <ServerCog size={17} />
          </span>
          <div>
            <span>MCP HTTP</span>
            <code>{mcpUrl}</code>
          </div>
          <CopyButton value={mcpUrl} />
        </div>
        <div className="panel developer-endpoint">
          <span className="developer-endpoint-icon">
            <Braces size={17} />
          </span>
          <div>
            <span>SDK TypeScript</span>
            <code>@aether/sdk</code>
          </div>
          <Badge tone="info">open source</Badge>
        </div>
      </div>

      <div className="developer-grid">
        <section className="panel developer-keys">
          <div className="panel-head">
            <div>
              <h2>
                <KeyRound size={16} /> Chaves de API
              </h2>
              <p>Segredos são exibidos apenas na criação. Escopos limitam o acesso.</p>
            </div>
            <Link to="/integrations" className="panel-link">
              Criar chave <ArrowRight size={14} />
            </Link>
          </div>
          {keysQuery.isLoading ? (
            <Skeleton lines={4} />
          ) : keysQuery.isError ? (
            <ErrorState error={keysQuery.error} onRetry={() => void keysQuery.refetch()} />
          ) : (keysQuery.data?.length ?? 0) === 0 ? (
            <EmptyState
              icon={<KeyRound size={20} />}
              title="Nenhuma chave ativa"
              description="Crie uma chave em Integrações para conectar agentes e clientes MCP."
              action={
                <Link to="/integrations">
                  <Button size="sm" variant="primary">
                    Abrir integrações
                  </Button>
                </Link>
              }
              compact
            />
          ) : (
            <div className="developer-key-list">
              {keysQuery.data?.map((key) => (
                <div key={key.id} className="developer-key-row">
                  <div>
                    <strong>{key.name}</strong>
                    <span>
                      {key.prefix}… · {key.scopes.length} escopos ·{" "}
                      {key.lastUsedAt ? `usada ${relativeTime(key.lastUsedAt)}` : "nunca usada"}
                    </span>
                  </div>
                  <span>{formatDateTime(key.createdAt)}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="panel developer-guide">
          <div className="panel-head">
            <div>
              <h2>
                <BookOpen size={16} /> Comece rápido
              </h2>
              <p>Exemplos reais contra esta instância. Substitua a chave e o workspace.</p>
            </div>
          </div>
          <div className="developer-code-list">
            <CodeBlock title="Busca híbrida via REST" code={curl} />
            <CodeBlock title="SDK TypeScript" code={sdk} />
            <CodeBlock title="Cliente MCP HTTP" code={mcp} />
          </div>
        </section>
      </div>

      <section className="panel developer-note">
        <div>
          <Code2 size={20} />
          <div>
            <h2>Importação, exportação e dados</h2>
            <p>
              O Aether exporta memórias em JSON, Markdown e CSV, e importa arquivos com
              validação e dry-run. Segredos de provedores e chaves nunca entram nos exports.
            </p>
          </div>
        </div>
        <Link to="/data">
          <Button variant="secondary" icon={<ArrowRight size={14} />}>
            Abrir dados
          </Button>
        </Link>
      </section>
    </div>
  );
}
