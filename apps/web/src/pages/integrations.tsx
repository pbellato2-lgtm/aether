import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  Cpu,
  KeyRound,
  Laptop,
  Plug,
  Plus,
  RefreshCw,
  Server,
  Sparkles,
  Trash2,
  Wifi,
  WifiOff,
  Zap,
} from "lucide-react";
import type {
  ApiKeyInfo,
  ApiScope,
  ProviderCapability,
  ProviderInfo,
  ProviderKind,
  ProviderTestResult,
} from "@aether/core";
import { API_SCOPES } from "@aether/core";
import { api, errorMessage } from "../lib/api";
import { PROVIDER_KIND_META, SCOPE_LABELS } from "../lib/constants";
import { formatDateTime, relativeTime } from "../lib/format";
import { useApp, useToast } from "../app/state";
import {
  Badge,
  Button,
  ConfirmDialog,
  CopyButton,
  EmptyState,
  ErrorState,
  Field,
  IconButton,
  InlineNote,
  Input,
  Modal,
  Select,
  Skeleton,
  Tabs,
  Checkbox,
  cn,
} from "../components/ui";
import { ProviderCatalogPanel } from "../components/provider-catalog-panel";

export function IntegrationsPage({ initialTab = "providers" }: { initialTab?: string }) {
  const { workspaceId, workspace } = useApp();
  const [tab, setTab] = useState(
    ["providers", "keys", "mcp"].includes(initialTab) ? initialTab : "providers",
  );

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <span className="page-eyebrow">
            {initialTab === "mcp" ? "Conexões" : "Plataforma"}
          </span>
          <h1>{initialTab === "mcp" ? "Servidores MCP" : "Integrações"}</h1>
          <p className="page-description">
            {initialTab === "mcp"
              ? "Conecte Claude Code, OpenCode, Cursor e clientes compatíveis ao servidor MCP do Aether."
              : "Conecte modelos, emita chaves com escopos e ligue Claude, OpenCode, Cursor e outros agentes ao mesmo workspace."}
          </p>
        </div>
      </header>

      <Tabs
        items={[
          { id: "providers", label: "Provedores" },
          { id: "keys", label: "Chaves de API" },
          { id: "mcp", label: "MCP" },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === "providers" ? <ProvidersTab workspaceId={workspaceId} /> : null}
      {tab === "keys" ? <ApiKeysTab workspaceId={workspaceId} /> : null}
      {tab === "mcp" ? <McpTab workspaceName={workspace?.name ?? "workspace"} /> : null}
    </div>
  );
}

function ProvidersTab({ workspaceId }: { workspaceId: string | null }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<ProviderInfo | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProviderInfo | null>(null);
  const [testResult, setTestResult] = useState<ProviderTestResult | null>(null);
  const [testProviderId, setTestProviderId] = useState<string | null>(null);

  const providersQuery = useQuery({
    queryKey: ["providers", workspaceId],
    queryFn: ({ signal }) =>
      api.get<ProviderInfo[]>(`/api/v1/workspaces/${workspaceId}/providers`, signal),
    enabled: Boolean(workspaceId),
  });

  const deleteMutation = useMutation({
    mutationFn: (provider: ProviderInfo) =>
      api.delete(`/api/v1/workspaces/${workspaceId}/providers/${provider.id}`),
    onSuccess: () => {
      void queryClient.invalidateQueries();
      setDeleteTarget(null);
      toast.success("Provedor removido");
    },
    onError: (error) => toast.failure(error),
  });

  const defaultMutation = useMutation({
    mutationFn: ({
      providerId,
      capability,
    }: {
      providerId: string;
      capability: ProviderCapability;
    }) =>
      api.post(`/api/v1/workspaces/${workspaceId}/providers/${providerId}/default`, {
        capability,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries();
      toast.success("Provedor padrão atualizado");
    },
    onError: (error) => toast.failure(error),
  });

  const reindexMutation = useMutation({
    mutationFn: () =>
      api.post<{ queued: number }>(`/api/v1/workspaces/${workspaceId}/providers/reindex`),
    onSuccess: (result) => {
      void queryClient.invalidateQueries();
      toast.success("Reindexação enfileirada", `${result.queued} memórias serão reprocessadas.`);
    },
    onError: (error) => toast.failure(error),
  });

  const testMutation = useMutation({
    mutationFn: async ({
      provider,
      capability,
    }: {
      provider: ProviderInfo;
      capability: ProviderCapability;
    }) => {
      setTestProviderId(provider.id);
      return api.post<ProviderTestResult>(
        `/api/v1/workspaces/${workspaceId}/providers/${provider.id}/test`,
        {
          kind: provider.kind,
          baseUrl: provider.baseUrl,
          chatModel: provider.chatModel ?? undefined,
          embeddingModel: provider.embeddingModel ?? undefined,
          capability,
        },
      );
    },
    onSuccess: (result) => {
      setTestResult(result);
      void queryClient.invalidateQueries();
      if (result.ok) toast.success("Provedor respondeu", `${result.message} · ${result.latencyMs} ms`);
      else toast.notify("error", "Provedor não respondeu", result.message);
    },
    onError: (error) => toast.failure(error),
    onSettled: () => setTestProviderId(null),
  });

  if (providersQuery.isLoading) return <Skeleton lines={8} />;
  if (providersQuery.isError)
    return <ErrorState error={providersQuery.error} onRetry={() => void providersQuery.refetch()} />;

  const providers = providersQuery.data ?? [];

  return (
    <div className="page-stack">
      <div className="section-toolbar">
        <div>
          <h2>Provedores de IA</h2>
          <p>Conecte modelos locais ou comerciais individualmente ou pelo catálogo em lote.</p>
        </div>
        <div className="section-toolbar-actions">
          <Button
            variant="ghost"
            icon={<RefreshCw size={14} />}
            loading={reindexMutation.isPending}
            onClick={() => reindexMutation.mutate()}
          >
            Reindexar embeddings
          </Button>
          <Button
            variant="primary"
            icon={<Plus size={15} />}
            onClick={() => {
              setEditing(null);
              setEditorOpen(true);
            }}
          >
            Novo provedor
          </Button>
        </div>
      </div>

      {testResult ? (
        <InlineNote tone={testResult.ok ? "success" : "danger"} title={testResult.ok ? "Teste bem-sucedido" : "Falha no teste"}>
          {testResult.message} · capacidade {testResult.capability} · {testResult.latencyMs} ms
          {testResult.models && testResult.models.length > 0
            ? ` · modelos: ${testResult.models.slice(0, 8).join(", ")}`
            : ""}
        </InlineNote>
      ) : null}

      {providers.length === 0 ? (
        <div className="panel">
          <EmptyState
            icon={<Cpu size={22} />}
            title="Nenhum provedor configurado"
            description="A busca textual e o CRUD de memórias funcionam sem provedor. Configure Ollama ou outro provedor para embeddings e busca semântica."
            action={
              <Button
                variant="primary"
                icon={<Plus size={15} />}
                onClick={() => {
                  setEditing(null);
                  setEditorOpen(true);
                }}
              >
                Configurar provedor
              </Button>
            }
          />
        </div>
      ) : (
        <div className="provider-grid">
          {providers.map((provider) => (
            <article key={provider.id} className="provider-card">
              <div className="provider-head">
                <span className="provider-icon">
                  {provider.kind === "ollama" ? <Laptop size={18} /> : <Sparkles size={18} />}
                </span>
                <div>
                  <strong>{provider.name}</strong>
                  <span>
                    {PROVIDER_KIND_META[provider.kind].label} · {provider.baseUrl}
                  </span>
                </div>
                <Badge
                  tone={
                    provider.status === "ok"
                      ? "success"
                      : provider.status === "error"
                        ? "danger"
                        : provider.enabled
                          ? "warning"
                          : "muted"
                  }
                  dot
                >
                  {provider.enabled ? provider.status : "disabled"}
                </Badge>
              </div>
              <div className="provider-capabilities">
                {provider.capabilities.map((capability) => (
                  <span key={capability} className="provider-capability">
                    {capability === "chat" ? <Cpu size={12} /> : <Zap size={12} />}
                    {capability}
                    {capability === "chat" && provider.isDefaultChat ? (
                      <em>padrão</em>
                    ) : capability === "embeddings" && provider.isDefaultEmbeddings ? (
                      <em>padrão</em>
                    ) : null}
                  </span>
                ))}
              </div>
              <dl className="provider-meta">
                <div>
                  <dt>Chat</dt>
                  <dd>{provider.chatModel ?? "—"}</dd>
                </div>
                <div>
                  <dt>Embeddings</dt>
                  <dd>{provider.embeddingModel ?? "—"}</dd>
                </div>
                <div>
                  <dt>Dimensões</dt>
                  <dd>{provider.embeddingDimensions ?? "—"}</dd>
                </div>
                <div>
                  <dt>Segredo</dt>
                  <dd>{provider.hasApiKey ? "armazenado" : "não configurado"}</dd>
                </div>
              </dl>
              {provider.statusMessage ? (
                <p className="provider-status-message">{provider.statusMessage}</p>
              ) : null}
              <div className="provider-actions">
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<Wifi size={13} />}
                  loading={testProviderId === provider.id}
                  onClick={() =>
                    testMutation.mutate({
                      provider,
                      capability: provider.capabilities.includes("chat") ? "chat" : "embeddings",
                    })
                  }
                >
                  Testar
                </Button>
                {provider.capabilities.includes("chat") && !provider.isDefaultChat ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      defaultMutation.mutate({ providerId: provider.id, capability: "chat" })
                    }
                  >
                    Padrão chat
                  </Button>
                ) : null}
                {provider.capabilities.includes("embeddings") && !provider.isDefaultEmbeddings ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      defaultMutation.mutate({
                        providerId: provider.id,
                        capability: "embeddings",
                      })
                    }
                  >
                    Padrão embeddings
                  </Button>
                ) : null}
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setEditing(provider);
                    setEditorOpen(true);
                  }}
                >
                  Editar
                </Button>
                <IconButton
                  label="Remover provedor"
                  size="sm"
                  tone="danger"
                  onClick={() => setDeleteTarget(provider)}
                >
                  <Trash2 size={14} />
                </IconButton>
              </div>
            </article>
          ))}
        </div>
      )}

      <ProviderCatalogPanel providers={providers} workspaceId={workspaceId} />

      <ProviderEditor
        open={editorOpen}
        provider={editing}
        onClose={() => {
          setEditorOpen(false);
          setEditing(null);
        }}
        workspaceId={workspaceId}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remover provedor?"
        description={
          deleteTarget
            ? `“${deleteTarget.name}” deixará de gerar embeddings. Memórias existentes mantêm seus vetores até serem reindexadas.`
            : undefined
        }
        confirmLabel="Remover"
        loading={deleteMutation.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget)}
      />
    </div>
  );
}

function ProviderEditor({
  open,
  provider,
  onClose,
  workspaceId,
}: {
  open: boolean;
  provider: ProviderInfo | null;
  onClose: () => void;
  workspaceId: string | null;
}) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<ProviderKind>("ollama");
  const [baseUrl, setBaseUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [chatModel, setChatModel] = useState("");
  const [embeddingModel, setEmbeddingModel] = useState("");
  const [dimensions, setDimensions] = useState("");
  const [capabilities, setCapabilities] = useState<ProviderCapability[]>(["chat", "embeddings"]);
  const [enabled, setEnabled] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [testOutcome, setTestOutcome] = useState<ProviderTestResult | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setTestOutcome(null);
    setApiKey("");
    if (provider) {
      setName(provider.name);
      setKind(provider.kind);
      setBaseUrl(provider.baseUrl);
      setChatModel(provider.chatModel ?? "");
      setEmbeddingModel(provider.embeddingModel ?? "");
      setDimensions(provider.embeddingDimensions ? String(provider.embeddingDimensions) : "");
      setCapabilities(provider.capabilities);
      setEnabled(provider.enabled);
    } else {
      setName("");
      setKind("ollama");
      setBaseUrl("http://127.0.0.1:11434");
      setChatModel("");
      setEmbeddingModel("");
      setDimensions("");
      setCapabilities(["chat", "embeddings"]);
      setEnabled(true);
    }
  }, [open, provider]);

  const payload = () => ({
    name: name.trim(),
    kind,
    baseUrl: baseUrl.trim() || undefined,
    apiKey: apiKey.trim() || undefined,
    chatModel: chatModel.trim() || undefined,
    embeddingModel: embeddingModel.trim() || undefined,
    embeddingDimensions: dimensions ? Number(dimensions) : undefined,
    capabilities,
    enabled,
  });

  const mutation = useMutation({
    mutationFn: () =>
      provider
        ? api.patch<ProviderInfo>(
            `/api/v1/workspaces/${workspaceId}/providers/${provider.id}`,
            payload(),
          )
        : api.post<ProviderInfo>(`/api/v1/workspaces/${workspaceId}/providers`, payload()),
    onSuccess: () => {
      void queryClient.invalidateQueries();
      toast.success(provider ? "Provedor atualizado" : "Provedor criado");
      onClose();
    },
    onError: (errorValue) => setError(errorMessage(errorValue)),
  });

  const test = async () => {
    setTesting(true);
    setError(null);
    try {
      const result = await api.post<ProviderTestResult>(
        `/api/v1/workspaces/${workspaceId}/providers/test`,
        {
          kind,
          baseUrl: baseUrl.trim() || undefined,
          apiKey: apiKey.trim() || undefined,
          chatModel: chatModel.trim() || undefined,
          embeddingModel: embeddingModel.trim() || undefined,
          capability: capabilities.includes("chat") ? "chat" : "embeddings",
        },
      );
      setTestOutcome(result);
    } catch (errorValue) {
      setError(errorMessage(errorValue));
    } finally {
      setTesting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={provider ? "Editar provedor" : "Novo provedor"}
      description="Credenciais são criptografadas com AES-256-GCM e nunca retornam pela API."
      size="lg"
      footer={
        <>
          <span className="modal-footer-hint">A URL é validada contra SSRF.</span>
          <div className="modal-footer-actions">
            <Button variant="ghost" onClick={onClose} disabled={mutation.isPending}>
              Cancelar
            </Button>
            <Button variant="soft" onClick={test} loading={testing}>
              Testar conexão
            </Button>
            <Button
              variant="primary"
              loading={mutation.isPending}
              disabled={!name.trim() || capabilities.length === 0}
              onClick={() => {
                setError(null);
                mutation.mutate();
              }}
            >
              {provider ? "Salvar" : "Criar provedor"}
            </Button>
          </div>
        </>
      }
    >
      <div className="form-grid">
        <div className="form-row">
          <Field label="Nome">
            <Input
              value={name}
              placeholder="Ex.: Ollama local"
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <Field label="Tipo">
            <Select
              value={kind}
              onChange={(event) => {
                const value = event.target.value as ProviderKind;
                setKind(value);
                if (value === "ollama" && !baseUrl) setBaseUrl("http://127.0.0.1:11434");
                if (value !== "ollama" && baseUrl.includes("127.0.0.1")) setBaseUrl("");
              }}
            >
              {(Object.keys(PROVIDER_KIND_META) as ProviderKind[]).map((value) => (
                <option key={value} value={value}>
                  {PROVIDER_KIND_META[value].label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <p className="muted small">{PROVIDER_KIND_META[kind].hint}</p>
        <Field label="URL base" hint="Para Ollama, o padrão é http://127.0.0.1:11434.">
          <Input
            value={baseUrl}
            placeholder="https://api.openai.com/v1"
            onChange={(event) => setBaseUrl(event.target.value)}
          />
        </Field>
        <Field
          label="API key"
          hint={
            provider?.hasApiKey
              ? "Já existe uma chave armazenada. Deixe em branco para manter."
              : "Criptografada em repouso; nunca é exibida novamente."
          }
          optional
        >
          <Input
            type="password"
            autoComplete="off"
            value={apiKey}
            placeholder={provider?.hasApiKey ? "•••••••• (manter)" : "sk-…"}
            onChange={(event) => setApiKey(event.target.value)}
          />
        </Field>
        <div className="form-row">
          <Field label="Modelo de chat" optional>
            <Input
              value={chatModel}
              placeholder={kind === "ollama" ? "llama3.2" : "gpt-4.1-mini"}
              onChange={(event) => setChatModel(event.target.value)}
            />
          </Field>
          <Field label="Modelo de embeddings" optional>
            <Input
              value={embeddingModel}
              placeholder={kind === "ollama" ? "nomic-embed-text" : "text-embedding-3-small"}
              onChange={(event) => setEmbeddingModel(event.target.value)}
            />
          </Field>
        </div>
        <div className="form-row">
          <Field label="Dimensões do embedding" optional hint="Necessário para alguns provedores compatíveis.">
            <Input
              type="number"
              min={64}
              max={8192}
              value={dimensions}
              onChange={(event) => setDimensions(event.target.value)}
            />
          </Field>
          <div className="field">
            <span className="field-label">Capacidades</span>
            <div className="checkbox-stack">
              {(["chat", "embeddings"] as ProviderCapability[]).map((capability) => (
                <Checkbox
                  key={capability}
                  label={capability === "chat" ? "Chat" : "Embeddings"}
                  checked={capabilities.includes(capability)}
                  onChange={(event) => {
                    setCapabilities((current) =>
                      event.target.checked
                        ? [...new Set([...current, capability])]
                        : current.filter((item) => item !== capability),
                    );
                  }}
                />
              ))}
            </div>
          </div>
        </div>
        <Checkbox
          label="Provedor habilitado"
          checked={enabled}
          onChange={(event) => setEnabled(event.target.checked)}
        />
        {testOutcome ? (
          <InlineNote
            tone={testOutcome.ok ? "success" : "danger"}
            title={testOutcome.ok ? "Conexão validada" : "Falha na conexão"}
          >
            {testOutcome.message} · {testOutcome.latencyMs} ms
            {testOutcome.models && testOutcome.models.length > 0
              ? ` · modelos: ${testOutcome.models.slice(0, 6).join(", ")}`
              : ""}
          </InlineNote>
        ) : null}
        {error ? <InlineNote tone="danger">{error}</InlineNote> : null}
      </div>
    </Modal>
  );
}

function ApiKeysTab({ workspaceId }: { workspaceId: string | null }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState<ApiKeyInfo | null>(null);
  const [created, setCreated] = useState<{ secret: string; key: ApiKeyInfo; warnings: string[] } | null>(
    null,
  );

  const keysQuery = useQuery({
    queryKey: ["api-keys", workspaceId],
    queryFn: ({ signal }) =>
      api.get<ApiKeyInfo[]>(`/api/v1/workspaces/${workspaceId}/api-keys`, signal),
    enabled: Boolean(workspaceId),
  });

  const revokeMutation = useMutation({
    mutationFn: (key: ApiKeyInfo) =>
      api.delete(`/api/v1/workspaces/${workspaceId}/api-keys/${key.id}`),
    onSuccess: () => {
      void queryClient.invalidateQueries();
      setRevokeTarget(null);
      toast.success("Chave revogada");
    },
    onError: (error) => toast.failure(error),
  });

  if (keysQuery.isLoading) return <Skeleton lines={6} />;
  if (keysQuery.isError)
    return <ErrorState error={keysQuery.error} onRetry={() => void keysQuery.refetch()} />;

  const keys = keysQuery.data ?? [];

  return (
    <div className="page-stack">
      <div className="section-toolbar">
        <div>
          <h2>Chaves de API</h2>
          <p>
            Cada chave pertence a um workspace e a um usuário. Escopos limitam leitura, escrita e
            exclusão.
          </p>
        </div>
        <Button variant="primary" icon={<KeyRound size={15} />} onClick={() => setCreateOpen(true)}>
          Nova chave
        </Button>
      </div>

      {keys.length === 0 ? (
        <div className="panel">
          <EmptyState
            icon={<KeyRound size={22} />}
            title="Nenhuma chave emitida"
            description="Crie uma chave para conectar agentes via REST ou MCP. O segredo aparece uma única vez."
            action={
              <Button variant="primary" icon={<Plus size={15} />} onClick={() => setCreateOpen(true)}>
                Criar chave
              </Button>
            }
          />
        </div>
      ) : (
        <div className="panel panel-flush">
          <div className="key-table-head">
            <span>Chave</span>
            <span>Escopos</span>
            <span>Último uso</span>
            <span>Expira</span>
            <span aria-hidden />
          </div>
          {keys.map((key) => (
            <div key={key.id} className="key-row">
              <div>
                <strong>{key.name}</strong>
                <code>{key.prefix}…</code>
                {key.revokedAt ? <Badge tone="danger">revogada</Badge> : null}
              </div>
              <div className="key-scopes">
                {key.scopes.map((scope) => (
                  <Badge key={scope}>{scope}</Badge>
                ))}
              </div>
              <span className="cell-muted">{key.lastUsedAt ? relativeTime(key.lastUsedAt) : "nunca"}</span>
              <span className="cell-muted">
                {key.expiresAt ? formatDateTime(key.expiresAt) : "sem expiração"}
              </span>
              <div>
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<Trash2 size={13} />}
                  disabled={Boolean(key.revokedAt)}
                  onClick={() => setRevokeTarget(key)}
                >
                  Revogar
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <CreateKeyModal
        open={createOpen}
        workspaceId={workspaceId}
        onClose={() => setCreateOpen(false)}
        onCreated={(result) => {
          setCreateOpen(false);
          setCreated(result);
          void queryClient.invalidateQueries();
        }}
      />

      <Modal
        open={Boolean(created)}
        onClose={() => setCreated(null)}
        title="Chave criada"
        description="Copie agora. O segredo não será exibido novamente."
        size="md"
        footer={
          <Button variant="primary" onClick={() => setCreated(null)}>
            Entendi
          </Button>
        }
      >
        {created ? (
          <div className="form-grid">
            <div className="secret-box">
              <code>{created.secret}</code>
              <CopyButton value={created.secret} label="Copiar chave" variant="secondary" />
            </div>
            {created.warnings.length > 0 ? (
              <InlineNote tone="warning" title="Atenção">
                <ul>
                  {created.warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              </InlineNote>
            ) : null}
            <InlineNote tone="info">
              Use em <code>Authorization: Bearer &lt;chave&gt;</code> para REST ou nas variáveis do
              servidor MCP.
            </InlineNote>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={Boolean(revokeTarget)}
        title="Revogar chave?"
        description={
          revokeTarget
            ? `“${revokeTarget.name}” deixará de autenticar imediatamente. Esta ação não pode ser desfeita.`
            : undefined
        }
        confirmLabel="Revogar"
        loading={revokeMutation.isPending}
        onCancel={() => setRevokeTarget(null)}
        onConfirm={() => revokeTarget && revokeMutation.mutate(revokeTarget)}
      />
    </div>
  );
}

function CreateKeyModal({
  open,
  workspaceId,
  onClose,
  onCreated,
}: {
  open: boolean;
  workspaceId: string | null;
  onClose: () => void;
  onCreated: (result: { key: ApiKeyInfo; secret: string; warnings: string[] }) => void;
}) {
  const toast = useToast();
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<ApiScope[]>([
    "memory:read",
    "memory:write",
    "projects:read",
  ]);
  const [expires, setExpires] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setName("");
      setExpires("");
      setError(null);
      setScopes(["memory:read", "memory:write", "projects:read"]);
    }
  }, [open]);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await api.post<{ key: ApiKeyInfo; secret: string; warnings: string[] }>(
        `/api/v1/workspaces/${workspaceId}/api-keys`,
        {
          name: name.trim(),
          scopes,
          expiresAt: expires ? new Date(`${expires}T23:59:59Z`).toISOString() : null,
        },
      );
      toast.success("Chave criada", "Copie o segredo antes de fechar.");
      onCreated(result);
    } catch (errorValue) {
      setError(errorMessage(errorValue));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Nova chave de API"
      description="Conceda somente os escopos necessários para o agente."
      size="md"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            loading={busy}
            disabled={name.trim().length < 2 || scopes.length === 0}
            onClick={submit}
          >
            Criar chave
          </Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Nome">
          <Input
            value={name}
            maxLength={80}
            placeholder="Ex.: Claude Code · notebook"
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <div className="field">
          <span className="field-label">Escopos</span>
          <div className="scope-grid">
            {(API_SCOPES as readonly ApiScope[]).map((scope) => (
              <Checkbox
                key={scope}
                label={SCOPE_LABELS[scope] ?? scope}
                description={scope}
                checked={scopes.includes(scope)}
                onChange={(event) => {
                  setScopes((current) =>
                    event.target.checked
                      ? [...new Set([...current, scope])]
                      : current.filter((item) => item !== scope),
                  );
                }}
              />
            ))}
          </div>
        </div>
        <Field label="Expira em" optional hint="Deixe vazio para uma chave sem expiração.">
          <Input type="date" value={expires} onChange={(event) => setExpires(event.target.value)} />
        </Field>
        {error ? <InlineNote tone="danger">{error}</InlineNote> : null}
        <InlineNote tone="warning">
          Uma chave só acessa o workspace em que foi criada. Operações administrativas, provedores e
          criação de outras chaves exigem sessão de navegador.
        </InlineNote>
      </div>
    </Modal>
  );
}

function McpTab({ workspaceName }: { workspaceName: string }) {
  const { workspaceId, isLocal } = useApp();
  const toast = useToast();
  const [transport, setTransport] = useState<"http" | "stdio">("http");
  const [instanceSecret, setInstanceSecret] = useState<string | null>(null);
  const [instanceBusy, setInstanceBusy] = useState(false);
  const [instanceError, setInstanceError] = useState<string | null>(null);
  const origin = typeof window === "undefined" ? "http://localhost:4000" : window.location.origin;
  const httpUrl = `${origin}/mcp`;
  const stdioCommand = `AETHER_API_URL=${origin} AETHER_API_KEY=<SUA_CHAVE> node apps/mcp-server/dist/index.js`;
  const instanceCommand = instanceSecret
    ? `claude mcp add --transport http aether ${httpUrl} \\\n  --header "Authorization: Bearer ${instanceSecret}"`
    : "";

  const generateInstanceKey = async () => {
    if (!workspaceId) return;
    setInstanceBusy(true);
    setInstanceError(null);
    try {
      const result = await api.post<{ key: ApiKeyInfo; secret: string; warnings: string[] }>(
        `/api/v1/workspaces/${workspaceId}/api-keys/local`,
      );
      setInstanceSecret(result.secret);
      toast.success(
        "Chave MCP local gerada",
        "Copie o segredo agora; ele não será exibido novamente.",
      );
    } catch (errorValue) {
      setInstanceError(errorMessage(errorValue));
    } finally {
      setInstanceBusy(false);
    }
  };

  const claudeHttp = `claude mcp add --transport http aether ${httpUrl} \\
  --header "Authorization: Bearer <SUA_CHAVE>"`;

  const genericHttp = JSON.stringify(
    {
      mcpServers: {
        aether: {
          type: "http",
          url: httpUrl,
          headers: { Authorization: "Bearer <SUA_CHAVE>" },
        },
      },
    },
    null,
    2,
  );

  const opencode = JSON.stringify(
    {
      $schema: "https://opencode.ai/config.json",
      mcp: {
        aether: {
          type: "remote",
          url: httpUrl,
          headers: { Authorization: "Bearer <SUA_CHAVE>" },
          enabled: true,
        },
      },
    },
    null,
    2,
  );

  return (
    <div className="page-stack">
      <div className="mcp-hero">
        <div className="mcp-hero-copy">
          <span className="page-eyebrow">Model Context Protocol</span>
          <h2>Conecte agentes ao workspace “{workspaceName}”</h2>
          <p>
            O Aether expõe 13 ferramentas e 4 recursos via Streamable HTTP e STDIO. Toda memória
            retornada é marcada como dado não confiável para reduzir prompt injection.
          </p>
        </div>
        <div className="mcp-badges">
          <Badge tone="success" dot>
            Streamable HTTP
          </Badge>
          <Badge tone="info" dot>
            STDIO
          </Badge>
          <Badge tone="violet">API key + escopos</Badge>
        </div>
      </div>

      <div className="panel">
        <div className="panel-head">
          <div>
            <h2>Endpoint</h2>
            <p>Autenticação obrigatória com chave de API deste workspace.</p>
          </div>
          <CopyButton value={httpUrl} label="Copiar URL" />
        </div>
        <div className="endpoint-box">
          <span>POST</span>
          <code>{httpUrl}</code>
          <Badge tone="warning">stateless</Badge>
        </div>
        <InlineNote tone="info">
          O transporte HTTP é stateless: cada requisição carrega a credencial e o workspace. Para
          STDIO, compile o monorepo (<code>npm run build</code>) e use o binário local.
        </InlineNote>
      </div>

      {isLocal ? (
        <div className="panel">
          <div className="panel-head">
            <div>
              <h2>
                <KeyRound size={16} /> Chave de instância local
              </h2>
              <p>
                Gere uma chave com todos os escopos para conectar clientes MCP sem passar pelo
                formulário de integrações.
              </p>
            </div>
            <Button
              variant="secondary"
              icon={<KeyRound size={14} />}
              onClick={() => void generateInstanceKey()}
              disabled={!workspaceId || instanceBusy}
            >
              {instanceBusy ? "Gerando..." : instanceSecret ? "Gerar novamente" : "Gerar chave MCP"}
            </Button>
          </div>
          {instanceError ? (
            <InlineNote tone="danger" title="Não foi possível gerar a chave">
              {instanceError}
            </InlineNote>
          ) : null}
          {instanceSecret ? (
            <>
              <InlineNote tone="warning" title="Copie agora">
                O segredo é exibido uma única vez e fica salvo apenas como hash. Gerar outra chave
                revoga a anterior.
              </InlineNote>
              <Snippet
                title="Cliente MCP com a chave gerada"
                value={instanceCommand}
                language="bash"
              />
            </>
          ) : (
            <InlineNote tone="info">
              A chave é criada pelo servidor local e não exige senha. Ela continua sujeita aos
              escopos e ao workspace desta instância.
            </InlineNote>
          )}
        </div>
      ) : null}

      <div className="panel">
        <div className="panel-head">
          <div>
            <h2>Configuração por cliente</h2>
            <p>Trechos reais; substitua o placeholder pela chave criada na aba anterior.</p>
          </div>
          <div className="tabs tabs-inline">
            <button
              type="button"
              className={cn("tab", transport === "http" && "is-active")}
              onClick={() => setTransport("http")}
            >
              HTTP
            </button>
            <button
              type="button"
              className={cn("tab", transport === "stdio" && "is-active")}
              onClick={() => setTransport("stdio")}
            >
              STDIO
            </button>
          </div>
        </div>

        {transport === "http" ? (
          <div className="snippet-grid">
            <Snippet title="Claude Code" value={claudeHttp} language="bash" />
            <Snippet title="OpenCode (opencode.json)" value={opencode} language="json" />
            <Snippet title="Cursor / genérico (.mcp.json)" value={genericHttp} language="json" />
            <div className="snippet-card">
              <div className="snippet-head">
                <strong>Escopos recomendados</strong>
              </div>
              <div className="mcp-scopes">
                <Badge>memory:read</Badge>
                <Badge>memory:write</Badge>
                <Badge>memory:delete</Badge>
                <Badge>projects:read</Badge>
              </div>
              <p className="muted small">
                Use <code>memory:delete</code> apenas se o agente precisar mover memórias para a
                lixeira. Exclusão definitiva exige confirmação na interface.
              </p>
            </div>
          </div>
        ) : (
          <div className="snippet-grid">
            <Snippet title="Variáveis de ambiente" value={stdioCommand} language="bash" />
            <div className="snippet-card">
              <div className="snippet-head">
                <strong>Cliente STDIO genérico</strong>
              </div>
              <p className="muted small">
                Configure um servidor MCP do tipo STDIO com comando <code>node</code>, argumento{" "}
                <code>apps/mcp-server/dist/index.js</code> e as variáveis{" "}
                <code>AETHER_API_URL</code> e <code>AETHER_API_KEY</code>.
              </p>
              <InlineNote tone="warning">
                O modo STDIO acessa a API por HTTP e exige que a instância esteja em execução.
              </InlineNote>
            </div>
          </div>
        )}
      </div>

      <div className="mcp-tools">
        <div className="panel">
          <div className="panel-head">
            <div>
              <h2>Ferramentas</h2>
              <p>Contrato implementado em <code>@aether/mcp</code>.</p>
            </div>
          </div>
          <div className="tool-list">
            {[
              ["memory_search", "Busca híbrida com explicação"],
              ["memory_list", "Lista paginada com filtros"],
              ["memory_get", "Detalhe com versões e conflitos"],
              ["memory_analyze", "Analisa sem gravar"],
              ["memory_write", "Cria com confirmação de duplicata"],
              ["memory_update", "Atualização com versão esperada"],
              ["memory_delete", "Move para a lixeira com confirm"],
              ["memory_suggest", "Sugere alteração para revisão"],
              ["context_build", "Contexto com orçamento de tokens"],
              ["project_context", "Resumo consolidado do projeto"],
              ["project_transfer", "Pacote para outro agente"],
              ["projects_list", "Projetos visíveis"],
              ["workspace_overview", "Saúde e estatísticas"],
            ].map(([name, description]) => (
              <div key={name} className="tool-row">
                <code>{name}</code>
                <span>{description}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="panel">
          <div className="panel-head">
            <div>
              <h2>Recursos</h2>
              <p>Leitura direta por URI.</p>
            </div>
          </div>
          <div className="tool-list">
            {[
              ["aether://workspace/guide", "Guia de uso e segurança"],
              ["aether://overview", "Estatísticas do workspace"],
              ["aether://projects", "Projetos visíveis"],
              ["aether://memories/recent", "20 memórias recentes"],
              ["aether://projects/{projectId}/context", "Contexto do projeto"],
            ].map(([uri, description]) => (
              <div key={uri} className="tool-row">
                <code>{uri}</code>
                <span>{description}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function Snippet({
  title,
  value,
  language,
}: {
  title: string;
  value: string;
  language: string;
}) {
  return (
    <div className="snippet-card">
      <div className="snippet-head">
        <strong>{title}</strong>
        <div>
          <Badge>{language}</Badge>
          <CopyButton value={value} label="Copiar" />
        </div>
      </div>
      <pre className="code-block">{value}</pre>
    </div>
  );
}
