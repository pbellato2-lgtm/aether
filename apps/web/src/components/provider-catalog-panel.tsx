import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Cloud,
  ExternalLink,
  Laptop,
  Network,
  Plug,
  Search,
} from "lucide-react";
import type {
  ProviderBulkResult,
  ProviderCapability,
  ProviderInfo,
  ProviderKind,
} from "@aether/core";
import { api, errorMessage } from "../lib/api";
import {
  CATALOG_CATEGORY_META,
  PROVIDER_CATALOG,
  normalizeProviderBaseUrl,
  type ProviderCatalogCategory,
  type ProviderCatalogEntry,
} from "../lib/provider-catalog";
import { useToast } from "../app/state";
import { Badge, Button, Checkbox, Field, InlineNote, Input, Modal, cn } from "./ui";

type CatalogFilter = "all" | "local" | "cloud" | "chat" | "embeddings";

const CATALOG_FILTERS: Array<{ id: CatalogFilter; label: string }> = [
  { id: "all", label: "Todos" },
  { id: "local", label: "Locais" },
  { id: "cloud", label: "Nuvem" },
  { id: "chat", label: "Chat" },
  { id: "embeddings", label: "Embeddings" },
];

export function ProviderCatalogPanel({
  providers,
  workspaceId,
}: {
  providers: ProviderInfo[];
  workspaceId: string | null;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<CatalogFilter>("all");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkEntries, setBulkEntries] = useState<ProviderCatalogEntry[]>([]);
  const [bulkOpen, setBulkOpen] = useState(false);

  const isConnected = useMemo(() => {
    const endpoints = new Set(
      providers.map(
        (provider) => `${provider.kind}|${normalizeProviderBaseUrl(provider.baseUrl)}`,
      ),
    );
    return (entry: ProviderCatalogEntry): boolean =>
      endpoints.has(`${entry.kind}|${normalizeProviderBaseUrl(entry.baseUrl)}`);
  }, [providers]);

  useEffect(() => {
    setSelectedIds((current) => {
      const next = current.filter((id) => {
        const entry = PROVIDER_CATALOG.find((item) => item.id === id);
        return entry ? !isConnected(entry) : false;
      });
      return next.length === current.length ? current : next;
    });
  }, [isConnected]);

  const visibleCatalog = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return PROVIDER_CATALOG.filter((entry) => {
      if (filter === "local" && entry.requiresApiKey) return false;
      if (filter === "cloud" && !entry.requiresApiKey) return false;
      if (filter === "chat" && !entry.capabilities.includes("chat")) return false;
      if (filter === "embeddings" && !entry.capabilities.includes("embeddings")) return false;
      if (!normalizedQuery) return true;
      return [
        entry.name,
        entry.vendor,
        entry.description,
        entry.baseUrl,
        entry.chatModel ?? "",
        entry.embeddingModel ?? "",
      ].some((value) => value.toLowerCase().includes(normalizedQuery));
    });
  }, [filter, query]);

  const selectedEntries = selectedIds
    .map((id) => PROVIDER_CATALOG.find((entry) => entry.id === id))
    .filter(
      (entry): entry is ProviderCatalogEntry => entry !== undefined && !isConnected(entry),
    );

  const availableInFilter = visibleCatalog.filter((entry) => !isConnected(entry)).length;

  const toggleEntry = (entry: ProviderCatalogEntry) => {
    if (isConnected(entry)) return;
    setSelectedIds((current) =>
      current.includes(entry.id)
        ? current.filter((id) => id !== entry.id)
        : [...current, entry.id],
    );
  };

  const openBulk = () => {
    if (selectedEntries.length === 0) return;
    setBulkEntries(selectedEntries);
    setBulkOpen(true);
  };

  const closeBulk = () => {
    setBulkOpen(false);
    setBulkEntries([]);
    setSelectedIds([]);
  };

  return (
    <section className="catalog-panel" aria-labelledby="catalog-title">
      <div className="catalog-head">
        <div>
          <span className="page-eyebrow">Catálogo</span>
          <h3 id="catalog-title">Conecte várias IAs de uma vez</h3>
          <p>
            Selecione provedores, informe as chaves e conecte tudo em uma única operação. Modelos,
            URLs e capacidades continuam editáveis antes de salvar.
          </p>
        </div>
        <span className="catalog-count">
          <strong>{PROVIDER_CATALOG.length}</strong> opções
        </span>
      </div>

      <div className="catalog-controls">
        <label className="search-field">
          <Search size={15} aria-hidden />
          <Input
            type="search"
            value={query}
            aria-label="Buscar provedores no catálogo"
            placeholder="Buscar por nome, fornecedor ou modelo"
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <div className="chip-select" role="group" aria-label="Filtrar catálogo">
          {CATALOG_FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={cn("chip-toggle", filter === item.id && "is-active")}
              aria-pressed={filter === item.id}
              onClick={() => setFilter(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {visibleCatalog.length === 0 ? (
        <p className="catalog-empty">Nenhum provedor corresponde a esta busca e filtro.</p>
      ) : (
        <div className="catalog-grid">
          {visibleCatalog.map((entry) => (
            <CatalogCard
              key={entry.id}
              entry={entry}
              selected={selectedIds.includes(entry.id)}
              connected={isConnected(entry)}
              onToggle={() => toggleEntry(entry)}
            />
          ))}
        </div>
      )}

      {selectedEntries.length > 0
        ? createPortal(
            <div
              className="catalog-selection-bar"
              role="region"
              aria-label="Seleção do catálogo"
            >
              <div className="catalog-selection-count">
                <strong>{selectedEntries.length}</strong>
                <span>
                  {selectedEntries.length === 1
                    ? "provedor selecionado"
                    : "provedores selecionados"}
                </span>
                <span className="cell-muted">
                  {availableInFilter} disponíveis neste filtro
                </span>
              </div>
              <div className="catalog-selection-actions">
                <Button variant="ghost" size="sm" onClick={() => setSelectedIds([])}>
                  Limpar
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  icon={<Plug size={14} />}
                  onClick={openBulk}
                >
                  Conectar selecionadas
                </Button>
              </div>
            </div>,
            document.body,
          )
        : null}

      <p className="catalog-footnote">
        Provedores locais usam loopback (<code>localhost</code> ou <code>127.0.0.1</code>) e não
        exigem chave por padrão. Chaves de nuvem são criptografadas com AES-256-GCM e nunca
        retornam pela API.
      </p>

      {bulkOpen ? (
        <BulkConnectModal
          open
          entries={bulkEntries}
          workspaceId={workspaceId}
          onClose={closeBulk}
        />
      ) : null}
    </section>
  );
}
function CatalogIcon({ category }: { category: ProviderCatalogCategory }) {
  if (category === "local") return <Laptop size={14} />;
  if (category === "gateway") return <Network size={14} />;
  return <Cloud size={14} />;
}

function CatalogCard({
  entry,
  selected,
  connected,
  onToggle,
}: {
  entry: ProviderCatalogEntry;
  selected: boolean;
  connected: boolean;
  onToggle: () => void;
}) {
  const models = [entry.chatModel, entry.embeddingModel].filter(
    (model): model is string => Boolean(model),
  );

  return (
    <div
      className={cn("catalog-card", selected && "is-selected", connected && "is-connected")}
      role="checkbox"
      aria-checked={selected}
      aria-disabled={connected}
      tabIndex={connected ? -1 : 0}
      onClick={() => {
        if (!connected) onToggle();
      }}
      onKeyDown={(event) => {
        if (connected) return;
        if (event.key !== "Enter" && event.key !== " ") return;
        if ((event.target as HTMLElement).closest("a")) return;
        event.preventDefault();
        onToggle();
      }}
    >
      <div className="catalog-card-head">
        <span className="catalog-mark">
          <CatalogIcon category={entry.category} />
        </span>
        <div>
          <strong>{entry.name}</strong>
          <span>
            {entry.vendor} · {CATALOG_CATEGORY_META[entry.category].label}
          </span>
        </div>
        {connected ? (
          <Badge tone="success" dot>
            conectado
          </Badge>
        ) : (
          <span className={cn("catalog-check", selected && "is-on")} aria-hidden>
            {selected ? <Check size={11} /> : null}
          </span>
        )}
      </div>

      <p className="catalog-description">{entry.description}</p>

      <div className="catalog-models">
        {models.length > 0 ? (
          models.map((model) => <span key={model}>{model}</span>)
        ) : (
          <span className="is-empty">Modelo definido na conexão</span>
        )}
      </div>

      <div className="catalog-card-foot">
        <span>{entry.baseUrl.replace(/^https?:\/\//, "")}</span>
        <a
          href={entry.docsUrl}
          target="_blank"
          rel="noreferrer"
          onClick={(event) => event.stopPropagation()}
        >
          docs <ExternalLink size={10} />
        </a>
      </div>
    </div>
  );
}

interface BulkDraft {
  entryId: string;
  name: string;
  kind: ProviderKind;
  baseUrl: string;
  apiKey: string;
  chatModel: string;
  embeddingModel: string;
  dimensions: string;
  capabilities: ProviderCapability[];
  requiresApiKey: boolean;
  expanded: boolean;
}

interface ProviderPayload {
  name: string;
  kind: ProviderKind;
  baseUrl: string;
  apiKey?: string;
  chatModel?: string;
  embeddingModel?: string;
  embeddingDimensions?: number;
  capabilities: ProviderCapability[];
  enabled: boolean;
}

function draftFromEntry(entry: ProviderCatalogEntry): BulkDraft {
  return {
    entryId: entry.id,
    name: entry.name,
    kind: entry.kind,
    baseUrl: entry.baseUrl,
    apiKey: "",
    chatModel: entry.chatModel ?? "",
    embeddingModel: entry.embeddingModel ?? "",
    dimensions: entry.embeddingDimensions ? String(entry.embeddingDimensions) : "",
    capabilities: [...entry.capabilities],
    requiresApiKey: entry.requiresApiKey,
    expanded: entry.category === "local",
  };
}

function draftIssue(draft: BulkDraft): string | null {
  const name = draft.name.trim();
  if (name.length < 2) return "Informe um nome com ao menos 2 caracteres.";
  if (name.length > 80) return "O nome deve ter no máximo 80 caracteres.";
  let url: URL;
  try {
    url = new URL(draft.baseUrl.trim());
  } catch {
    return "Informe uma URL base válida.";
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return "A URL base deve usar HTTP ou HTTPS.";
  }
  if (draft.requiresApiKey && !draft.apiKey.trim()) return "Informe a API key para conectar.";
  if (draft.capabilities.length === 0) return "Selecione ao menos uma capacidade.";
  if (draft.capabilities.includes("chat") && !draft.chatModel.trim()) {
    return "Informe o modelo de chat.";
  }
  if (draft.capabilities.includes("embeddings") && !draft.embeddingModel.trim()) {
    return "Informe o modelo de embeddings.";
  }
  if (draft.capabilities.includes("embeddings") && draft.dimensions.trim()) {
    const dimensions = Number(draft.dimensions);
    if (!Number.isInteger(dimensions) || dimensions < 64 || dimensions > 8192) {
      return "As dimensões devem ser um inteiro entre 64 e 8192.";
    }
  }
  return null;
}

function draftPayload(draft: BulkDraft): ProviderPayload {
  const chat = draft.capabilities.includes("chat");
  const embeddings = draft.capabilities.includes("embeddings");
  return {
    name: draft.name.trim(),
    kind: draft.kind,
    baseUrl: draft.baseUrl.trim(),
    apiKey: draft.apiKey.trim() || undefined,
    chatModel: chat ? draft.chatModel.trim() : undefined,
    embeddingModel: embeddings ? draft.embeddingModel.trim() : undefined,
    embeddingDimensions:
      embeddings && draft.dimensions.trim() ? Number(draft.dimensions) : undefined,
    capabilities: draft.capabilities,
    enabled: true,
  };
}

function countLabel(value: number, singular: string, plural: string): string {
  return `${value} ${value === 1 ? singular : plural}`;
}

function BulkConnectModal({
  open,
  entries,
  workspaceId,
  onClose,
}: {
  open: boolean;
  entries: ProviderCatalogEntry[];
  workspaceId: string | null;
  onClose: () => void;
}) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [drafts, setDrafts] = useState<BulkDraft[]>(() => entries.map(draftFromEntry));
  const [result, setResult] = useState<ProviderBulkResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: () => {
      if (!workspaceId) throw new Error("Workspace não carregado.");
      return api.post<ProviderBulkResult>(
        `/api/v1/workspaces/${workspaceId}/providers/bulk`,
        { items: drafts.map(draftPayload) },
      );
    },
    onSuccess: (data) => {
      setResult(data);
      void queryClient.invalidateQueries({ queryKey: ["providers", workspaceId] });
      if (data.connected === 0 && data.failed === 0 && data.skipped > 0) {
        toast.info(
          "Nada novo",
          `${countLabel(data.skipped, "provedor já estava conectado", "provedores já estavam conectados")}.`,
        );
      } else if (data.connected === 0 && data.failed > 0) {
        toast.notify(
          "error",
          "Nenhum provedor conectado",
          `${countLabel(data.failed, "falhou", "falharam")}.`,
        );
      } else if (data.failed > 0) {
        toast.info(
          "Conexão parcial",
          `${countLabel(data.connected, "conectado", "conectados")}, ${countLabel(data.failed, "falhou", "falharam")}.`,
        );
      } else {
        toast.success(
          "Provedores conectados",
          `${countLabel(data.connected, "configurado", "configurados")}${
            data.skipped > 0 ? `, ${countLabel(data.skipped, "já existia", "já existiam")}` : ""
          }.`,
        );
      }
    },
    onError: (mutationError) => setError(errorMessage(mutationError)),
  });

  const issues = drafts.map(draftIssue);
  const readyCount = issues.filter((issue) => issue === null).length;
  const pendingCount = drafts.length - readyCount;
  const canConnect = drafts.length > 0 && pendingCount === 0;

  const resultTone: "success" | "warning" | "danger" | "info" = result
    ? result.failed > 0
      ? result.connected > 0
        ? "warning"
        : "danger"
      : result.connected > 0
        ? "success"
        : "info"
    : "success";
  const resultTitle = result
    ? result.failed > 0
      ? result.connected > 0
        ? "Conexão parcial"
        : "Nenhum provedor conectado"
      : result.connected > 0
        ? "Provedores conectados"
        : "Nada novo"
    : "";

  const updateDraft = (entryId: string, patch: Partial<BulkDraft>) => {
    setDrafts((current) =>
      current.map((draft) => (draft.entryId === entryId ? { ...draft, ...patch } : draft)),
    );
  };

  const toggleCapability = (entryId: string, capability: ProviderCapability) => {
    setDrafts((current) =>
      current.map((draft) => {
        if (draft.entryId !== entryId) return draft;
        const enabled = draft.capabilities.includes(capability);
        return {
          ...draft,
          capabilities: enabled
            ? draft.capabilities.filter((item) => item !== capability)
            : [...draft.capabilities, capability],
        };
      }),
    );
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Conectar ${entries.length} ${entries.length === 1 ? "provedor" : "provedores"}`}
      description="As conexões são criadas como não verificadas. Use Testar no cartão do provedor para validar a chave e o modelo."
      size="xl"
      footer={
        result ? (
          <div className="modal-footer-actions">
            <Button variant="primary" onClick={onClose}>
              Fechar
            </Button>
          </div>
        ) : (
          <>
            <span className="modal-footer-hint">
              {pendingCount > 0
                ? `${pendingCount} ${pendingCount === 1 ? "provedor precisa" : "provedores precisam"} de ajuste.`
                : "Chaves criptografadas com AES-256-GCM."}
            </span>
            <div className="modal-footer-actions">
              <Button variant="ghost" onClick={onClose} disabled={mutation.isPending}>
                Cancelar
              </Button>
              <Button
                variant="primary"
                loading={mutation.isPending}
                disabled={!canConnect}
                onClick={() => {
                  setError(null);
                  mutation.mutate();
                }}
              >
                Conectar {drafts.length}
              </Button>
            </div>
          </>
        )
      }
    >
      {result ? (
        <div className="bulk-results">
          <InlineNote tone={resultTone} title={resultTitle}>
            {countLabel(result.connected, "conectado", "conectados")} ·{" "}
            {countLabel(result.skipped, "já existia", "já existiam")} ·{" "}
            {countLabel(result.failed, "falhou", "falharam")}.
          </InlineNote>
          <div className="bulk-result-list">
            {result.results.map((item) => (
              <div key={`${item.index}-${item.name}`} className="bulk-result-row">
                <Badge
                  tone={
                    item.status === "connected"
                      ? "success"
                      : item.status === "skipped"
                        ? "warning"
                        : "danger"
                  }
                >
                  {item.status === "connected"
                    ? "conectado"
                    : item.status === "skipped"
                      ? "já existia"
                      : "falhou"}
                </Badge>
                <strong>{item.name}</strong>
                <span>
                  {item.message ??
                    (item.status === "connected"
                      ? "Configurado. Use Testar para validar."
                      : "—")}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="bulk-form">
          <div className="bulk-summary">
            <span>
              <strong>{drafts.length}</strong>{" "}
              {drafts.length === 1 ? "selecionado" : "selecionados"}
            </span>
            <span>
              <strong>{readyCount}</strong> {readyCount === 1 ? "pronto" : "prontos"}
            </span>
            {pendingCount > 0 ? (
              <Badge tone="warning">
                {pendingCount} {pendingCount === 1 ? "pendente" : "pendentes"}
              </Badge>
            ) : (
              <Badge tone="success">tudo pronto</Badge>
            )}
          </div>

          <InlineNote tone="info">
            Provedores locais aceitam loopback sem chave. Para nuvem, informe a API key de cada
            provedor. Você pode ajustar nome, URL, modelos e capacidades antes de conectar.
          </InlineNote>

          <div className="bulk-provider-list">
            {drafts.map((draft, index) => {
              const entry = entries.find((item) => item.id === draft.entryId);
              if (!entry) return null;
              const issue = issues[index] ?? null;
              return (
                <article
                  key={draft.entryId}
                  className={cn("bulk-provider", issue && "has-issue")}
                >
                  <header className="bulk-provider-head">
                    <span className="catalog-mark">
                      <CatalogIcon category={entry.category} />
                    </span>
                    <div>
                      <strong>{draft.name || entry.name}</strong>
                      <span>
                        {entry.vendor} · {draft.requiresApiKey ? "chave obrigatória" : "servidor local"}
                      </span>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={draft.expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                      onClick={() =>
                        updateDraft(draft.entryId, { expanded: !draft.expanded })
                      }
                    >
                      Ajustar
                    </Button>
                  </header>

                  <div className="bulk-provider-main">
                    <Field
                      label="API key"
                      optional={!draft.requiresApiKey}
                      hint={
                        draft.requiresApiKey
                          ? "Criptografada em repouso; nunca é exibida novamente."
                          : "Opcional para servidores locais."
                      }
                    >
                      <Input
                        type="password"
                        autoComplete="off"
                        value={draft.apiKey}
                        placeholder={draft.requiresApiKey ? "sk-…" : "opcional"}
                        onChange={(event) =>
                          updateDraft(draft.entryId, { apiKey: event.target.value })
                        }
                      />
                    </Field>
                    <div className="bulk-provider-summary">
                      {draft.capabilities.map((capability) => (
                        <span key={capability} className="provider-capability">
                          {capability}
                        </span>
                      ))}
                      <span className="cell-muted">
                        {draft.chatModel || "sem chat"} · {draft.embeddingModel || "sem embeddings"}
                      </span>
                    </div>
                  </div>

                  {draft.expanded ? (
                    <div className="form-grid bulk-provider-fields">
                      <div className="form-row">
                        <Field label="Nome">
                          <Input
                            value={draft.name}
                            onChange={(event) =>
                              updateDraft(draft.entryId, { name: event.target.value })
                            }
                          />
                        </Field>
                        <Field label="URL base">
                          <Input
                            value={draft.baseUrl}
                            onChange={(event) =>
                              updateDraft(draft.entryId, { baseUrl: event.target.value })
                            }
                          />
                        </Field>
                      </div>
                      <div className="form-row">
                        <Field
                          label="Modelo de chat"
                          optional={!draft.capabilities.includes("chat")}
                        >
                          <Input
                            value={draft.chatModel}
                            disabled={!draft.capabilities.includes("chat")}
                            placeholder="modelo carregado no servidor"
                            onChange={(event) =>
                              updateDraft(draft.entryId, { chatModel: event.target.value })
                            }
                          />
                        </Field>
                        <Field
                          label="Modelo de embeddings"
                          optional={!draft.capabilities.includes("embeddings")}
                        >
                          <Input
                            value={draft.embeddingModel}
                            disabled={!draft.capabilities.includes("embeddings")}
                            placeholder="modelo de embeddings"
                            onChange={(event) =>
                              updateDraft(draft.entryId, {
                                embeddingModel: event.target.value,
                              })
                            }
                          />
                        </Field>
                      </div>
                      <div className="form-row">
                        <Field
                          label="Dimensões do embedding"
                          optional
                          hint="Necessário para alguns provedores compatíveis."
                        >
                          <Input
                            type="number"
                            min={64}
                            max={8192}
                            value={draft.dimensions}
                            disabled={!draft.capabilities.includes("embeddings")}
                            onChange={(event) =>
                              updateDraft(draft.entryId, { dimensions: event.target.value })
                            }
                          />
                        </Field>
                        <div className="field">
                          <span className="field-label">Capacidades</span>
                          <div className="bulk-capabilities">
                            {(["chat", "embeddings"] as ProviderCapability[]).map((capability) => (
                              <Checkbox
                                key={capability}
                                label={capability === "chat" ? "Chat" : "Embeddings"}
                                checked={draft.capabilities.includes(capability)}
                                onChange={() => toggleCapability(draft.entryId, capability)}
                              />
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : null}

                  {issue ? <p className="bulk-provider-issue">{issue}</p> : null}
                </article>
              );
            })}
          </div>

          {error ? <InlineNote tone="danger">{error}</InlineNote> : null}
        </div>
      )}
    </Modal>
  );
}
