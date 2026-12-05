import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  Brain,
  Copy,
  Download,
  FolderKanban,
  Search,
  Sparkles,
  Wand2,
} from "lucide-react";
import type {
  ActivityEvent,
  ContextResult,
  Memory,
  MemoryCategory,
  Paginated,
  Project,
  SearchResponse,
} from "@aether/core";
import { api, errorMessage } from "../lib/api";
import { CATEGORY_META } from "../lib/constants";
import {
  actionLabel,
  copyText,
  downloadText,
  formatNumber,
  relativeTime,
  truncate,
} from "../lib/format";
import { useApp, useToast } from "../app/state";
import { MemoryDetailModal } from "../components/memory";
import {
  Badge,
  Button,
  CategoryBadge,
  EmptyState,
  ErrorState,
  Field,
  InlineNote,
  Input,
  Select,
  Skeleton,
  Tabs,
  Textarea,
  cn,
} from "../components/ui";

const ALL_CATEGORIES = Object.keys(CATEGORY_META) as MemoryCategory[];

export function RecallPage() {
  const { workspaceId } = useApp();
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState("context");
  const [query, setQuery] = useState(params.get("q") ?? "");
  const [projectId, setProjectId] = useState("");
  const [maxTokens, setMaxTokens] = useState(4000);
  const [limit, setLimit] = useState(12);
  const [categories, setCategories] = useState<Set<MemoryCategory>>(new Set());
  const [result, setResult] = useState<ContextResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<Memory | null>(null);
  const [searchQuery, setSearchQuery] = useState(params.get("q") ?? "");
  const [searchMode, setSearchMode] = useState<"hybrid" | "text" | "semantic">("hybrid");
  const [searchResult, setSearchResult] = useState<SearchResponse | null>(null);
  const [searchBusy, setSearchBusy] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const toast = useToast();

  const projectsQuery = useQuery({
    queryKey: ["projects", workspaceId],
    queryFn: ({ signal }) =>
      api.get<Project[]>(`/api/v1/workspaces/${workspaceId}/projects`, signal),
    enabled: Boolean(workspaceId),
    staleTime: 60_000,
  });

  const overviewQuery = useQuery({
    queryKey: ["overview-mini", workspaceId],
    queryFn: ({ signal }) =>
      api.get<{ pendingEmbeddings: number; providerCount: number }>(
        `/api/v1/workspaces/${workspaceId}/overview`,
        signal,
      ),
    enabled: Boolean(workspaceId),
    staleTime: 60_000,
  });

  useEffect(() => {
    const q = params.get("q");
    if (q) {
      setQuery(q);
      setSearchQuery(q);
      setTab("search");
      void runSearch(q);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const build = async () => {
    if (!workspaceId) return;
    if (!query.trim()) {
      setError("Informe uma consulta para montar o contexto.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const value = await api.post<ContextResult>(
        `/api/v1/workspaces/${workspaceId}/context`,
        {
          query: query.trim(),
          projectId: projectId || null,
          limit,
          maxTokens,
          includePrivate: true,
          categories: categories.size > 0 ? [...categories] : undefined,
        },
      );
      setResult(value);
    } catch (errorValue) {
      setError(errorMessage(errorValue));
    } finally {
      setBusy(false);
    }
  };

  const runSearch = async (value?: string) => {
    if (!workspaceId) return;
    const term = (value ?? searchQuery).trim();
    if (!term) {
      setSearchError("Informe um termo de busca.");
      return;
    }
    setSearchBusy(true);
    setSearchError(null);
    try {
      const response = await api.post<SearchResponse>(
        `/api/v1/workspaces/${workspaceId}/search`,
        {
          query: term,
          projectId: projectId || undefined,
          mode: searchMode,
          limit: 20,
          includeArchived: false,
          includeNeedsReview: true,
        },
      );
      setSearchResult(response);
      setParams((current) => {
        const next = new URLSearchParams(current);
        next.set("q", term);
        return next;
      }, { replace: true });
    } catch (errorValue) {
      setSearchError(errorMessage(errorValue));
    } finally {
      setSearchBusy(false);
    }
  };

  const pending = overviewQuery.data?.pendingEmbeddings ?? 0;
  const providers = overviewQuery.data?.providerCount ?? 0;

  const contextTokens = result?.estimatedTokens ?? 0;
  const budgetPercent = result ? Math.min(100, Math.round((contextTokens / result.budget) * 100)) : 0;

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <span className="page-eyebrow">Inteligência</span>
          <h1>Recall</h1>
          <p className="page-description">
            Monte contexto com orçamento de tokens ou inspecione a busca híbrida antes de enviar
            dados a um agente.
          </p>
        </div>
      </header>

      <Tabs
        items={[
          { id: "context", label: "Contexto" },
          { id: "search", label: "Busca híbrida" },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === "context" ? (
        <div className="recall-layout">
          <section className="panel recall-form-panel">
            <div className="panel-head">
              <div>
                <h2>Parâmetros do contexto</h2>
                <p>Somente memórias visíveis para você entram no pacote.</p>
              </div>
            </div>
            <div className="form-grid">
              <Field label="Consulta" hint="Descreva a tarefa ou pergunta do agente.">
                <Textarea
                  rows={4}
                  value={query}
                  maxLength={2000}
                  placeholder="Ex.: Quais decisões e restrições devo considerar para implementar o endpoint de busca?"
                  onChange={(event) => setQuery(event.target.value)}
                />
              </Field>
              <div className="form-row">
                <Field label="Projeto" optional>
                  <Select value={projectId} onChange={(event) => setProjectId(event.target.value)}>
                    <option value="">Todo o workspace</option>
                    {(projectsQuery.data ?? []).map((project) => (
                      <option key={project.id} value={project.id}>
                        {project.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Orçamento">
                  <div className="range-field">
                    <input
                      type="range"
                      min={256}
                      max={16_000}
                      step={256}
                      value={maxTokens}
                      onChange={(event) => setMaxTokens(Number(event.target.value))}
                    />
                    <span>{formatNumber(maxTokens)} tokens</span>
                  </div>
                </Field>
              </div>
              <div className="form-row">
                <Field label="Máximo de memórias">
                  <Input
                    type="number"
                    min={1}
                    max={50}
                    value={limit}
                    onChange={(event) => setLimit(Number(event.target.value))}
                  />
                </Field>
                <div className="field">
                  <span className="field-label">Categorias</span>
                  <div className="chip-select">
                    {ALL_CATEGORIES.map((category) => {
                      const active = categories.has(category);
                      return (
                        <button
                          key={category}
                          type="button"
                          className={cn("chip-toggle", active && "is-active")}
                          onClick={() => {
                            const next = new Set(categories);
                            if (active) next.delete(category);
                            else next.add(category);
                            setCategories(next);
                          }}
                        >
                          <span style={{ background: CATEGORY_META[category].color }} />
                          {CATEGORY_META[category].label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {pending > 0 ? (
                <InlineNote tone="info">
                  {formatNumber(pending)} memórias aguardam geração de embeddings. A busca
                  semântica pode usar fallback textual.{" "}
                  {providers === 0 ? (
                    <Link to="/integrations" className="text-link">
                      Configurar provedor
                    </Link>
                  ) : null}
                </InlineNote>
              ) : null}
              {error ? <InlineNote tone="danger">{error}</InlineNote> : null}

              <div className="form-actions">
                <Button
                  variant="primary"
                  icon={<Wand2 size={15} />}
                  loading={busy}
                  onClick={build}
                >
                  Montar contexto
                </Button>
              </div>
            </div>
          </section>

          <section className="panel recall-result-panel">
            <div className="panel-head">
              <div>
                <h2>Pacote de contexto</h2>
                <p>Texto delimitado e marcado como dados não confiáveis.</p>
              </div>
              {result ? (
                <div className="panel-head-actions">
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Copy size={14} />}
                    onClick={async () => {
                      await copyText(result.contextText);
                      toast.success("Contexto copiado");
                    }}
                  >
                    Copiar
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Download size={14} />}
                    onClick={() =>
                      downloadText(result.contextText, "aether-context.md", "text/markdown")
                    }
                  >
                    Baixar
                  </Button>
                </div>
              ) : null}
            </div>
            {busy ? (
              <Skeleton lines={10} />
            ) : result ? (
              <>
                <div className="context-stats">
                  <div>
                    <span>Tokens estimados</span>
                    <strong>{formatNumber(result.estimatedTokens)}</strong>
                  </div>
                  <div>
                    <span>Orçamento</span>
                    <strong>{formatNumber(result.budget)}</strong>
                  </div>
                  <div>
                    <span>Memórias</span>
                    <strong>{result.memories.length}</strong>
                  </div>
                  <div>
                    <span>Omitidas</span>
                    <strong>{result.omittedCount}</strong>
                  </div>
                </div>
                <div className="budget-bar">
                  <div style={{ width: `${budgetPercent}%` }} />
                </div>
                {result.truncated ? (
                  <InlineNote tone="warning">
                    O contexto foi truncado para respeitar o orçamento. Aumente o limite ou refine
                    a consulta.
                  </InlineNote>
                ) : null}
                <pre className="context-output">{result.contextText}</pre>
                <div className="context-memory-list">
                  <h3>Memórias incluídas</h3>
                  {result.memories.map((item) => (
                    <button
                      key={item.memory.id}
                      type="button"
                      className="context-memory-row"
                      onClick={() => setDetail(item.memory)}
                    >
                      <div>
                        <strong>{item.memory.title}</strong>
                        <span>{item.explain.reason}</span>
                      </div>
                      <Badge tone="info">{Math.round(item.score * 100)}%</Badge>
                      <span className="muted small">{item.estimatedTokens} tk</span>
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <EmptyState
                icon={<Sparkles size={22} />}
                title="Nenhum contexto montado"
                description="Preencha a consulta e clique em “Montar contexto”. O resultado mostra exatamente o que seria enviado ao agente."
              />
            )}
          </section>
        </div>
      ) : (
        <div className="page-stack">
          <div className="toolbar">
            <div className="search-field">
              <Search size={16} />
              <Input
                value={searchQuery}
                placeholder="Buscar em memórias, projetos e atividade…"
                onChange={(event) => setSearchQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") void runSearch();
                }}
              />
            </div>
            <div className="toolbar-actions">
              <Select
                value={searchMode}
                aria-label="Modo de busca"
                onChange={(event) =>
                  setSearchMode(event.target.value as "hybrid" | "text" | "semantic")
                }
              >
                <option value="hybrid">Híbrida</option>
                <option value="text">Texto</option>
                <option value="semantic">Semântica</option>
              </Select>
              <Button
                variant="primary"
                icon={<Search size={14} />}
                loading={searchBusy}
                onClick={() => void runSearch()}
              >
                Buscar
              </Button>
            </div>
          </div>

          {searchError ? <InlineNote tone="danger">{searchError}</InlineNote> : null}

          {searchBusy ? (
            <Skeleton lines={8} />
          ) : searchResult ? (
            <>
              <div className="search-meta">
                <Badge tone="info">{searchResult.mode}</Badge>
                <span>
                  {searchResult.total} resultados em {searchResult.elapsedMs} ms
                </span>
                <Badge tone={searchResult.semanticAvailable ? "success" : "warning"}>
                  {searchResult.semanticAvailable ? "semântica ativa" : "fallback textual"}
                </Badge>
              </div>
              {searchResult.results.length === 0 ? (
                <div className="panel">
                  <EmptyState
                    title="Nenhum resultado"
                    description="Tente outro termo, remova filtros de projeto ou verifique se as memórias estão em revisão."
                  />
                </div>
              ) : (
                <div className="search-results">
                  {searchResult.results.map((resultItem) => (
                    <button
                      key={resultItem.memory.id}
                      type="button"
                      className="search-result"
                      onClick={() => setDetail(resultItem.memory)}
                    >
                      <div className="search-result-score">
                        <strong>{Math.round(resultItem.score * 100)}</strong>
                        <span>score</span>
                      </div>
                      <div className="search-result-body">
                        <div className="search-result-head">
                          <CategoryBadge category={resultItem.memory.category} />
                          <strong>{resultItem.memory.title}</strong>
                          <span className="muted small">
                            {relativeTime(resultItem.memory.updatedAt)}
                          </span>
                        </div>
                        <p>{truncate(resultItem.memory.content, 260)}</p>
                        <div className="explain-row">
                          <Badge>texto {resultItem.explain.textScore.toFixed(2)}</Badge>
                          <Badge>semântica {resultItem.explain.semanticScore.toFixed(2)}</Badge>
                          <Badge>importância {resultItem.explain.importanceScore.toFixed(2)}</Badge>
                          <span className="muted small">{resultItem.explain.reason}</span>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="panel">
              <EmptyState
                icon={<Search size={22} />}
                title="Busca unificada"
                description="Use linguagem natural. O resultado inclui explicação de cada componente do score."
              />
            </div>
          )}
        </div>
      )}

      <MemoryDetailModal
        open={Boolean(detail)}
        memory={detail}
        onClose={() => setDetail(null)}
        onEdit={(memory) => {
          setDetail(null);
          window.location.assign(`/memories?edit=${memory.id}`);
        }}
      />
    </div>
  );
}
