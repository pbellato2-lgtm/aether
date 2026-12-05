import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  Upload,
} from "lucide-react";
import type { ExportJob, ImportReport, Project } from "@aether/core";
import { api, downloadFile, errorMessage, saveBlob } from "../lib/api";
import { formatBytes, formatDateTime, formatNumber, pluralize } from "../lib/format";
import { useApp, useToast } from "../app/state";
import {
  Badge,
  Button,
  Checkbox,
  EmptyState,
  ErrorState,
  Field,
  InlineNote,
  Input,
  Select,
  Skeleton,
  Textarea,
} from "../components/ui";

const FORMAT_ICONS = {
  json: <FileJson size={15} />,
  markdown: <FileText size={15} />,
  md: <FileText size={15} />,
  txt: <FileText size={15} />,
  csv: <FileSpreadsheet size={15} />,
} as const;

export function DataPage() {
  const { workspaceId } = useApp();
  const toast = useToast();
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [importFormat, setImportFormat] = useState<"json" | "markdown" | "txt" | "csv">("json");
  const [importContent, setImportContent] = useState("");
  const [importProject, setImportProject] = useState("");
  const [dryRun, setDryRun] = useState(false);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [importResult, setImportResult] = useState<ImportReport | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const [exportScope, setExportScope] = useState<"workspace" | "project" | "history">("workspace");
  const [exportFormat, setExportFormat] = useState<"json" | "markdown" | "csv">("json");
  const [exportProject, setExportProject] = useState("");
  const [exportError, setExportError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);

  const projectsQuery = useQuery({
    queryKey: ["projects", workspaceId],
    queryFn: ({ signal }) =>
      api.get<Project[]>(`/api/v1/workspaces/${workspaceId}/projects`, signal),
    enabled: Boolean(workspaceId),
    staleTime: 60_000,
  });

  const importsQuery = useQuery({
    queryKey: ["imports", workspaceId],
    queryFn: ({ signal }) =>
      api.get<ImportReport[]>(`/api/v1/workspaces/${workspaceId}/imports`, signal),
    enabled: Boolean(workspaceId),
  });

  const exportsQuery = useQuery({
    queryKey: ["exports", workspaceId],
    queryFn: ({ signal }) =>
      api.get<ExportJob[]>(`/api/v1/workspaces/${workspaceId}/exports`, signal),
    enabled: Boolean(workspaceId),
  });

  const importMutation = useMutation({
    mutationFn: () =>
      api.post<ImportReport>(`/api/v1/workspaces/${workspaceId}/imports`, {
        format: importFormat,
        content: importContent,
        fileName: fileRef.current?.files?.[0]?.name,
        projectId: importProject || null,
        dryRun,
        skipDuplicates,
      }),
    onSuccess: (report) => {
      setImportResult(report);
      setImportError(null);
      if (!dryRun) {
        void queryClient.invalidateQueries();
        toast.success(
          "Importação concluída",
          `${report.created} criadas, ${report.skippedDuplicates} duplicadas, ${report.failed} falhas.`,
        );
      }
    },
    onError: (error) => setImportError(errorMessage(error)),
  });

  const exportMutation = useMutation({
    mutationFn: () =>
      api.post<ExportJob>(`/api/v1/workspaces/${workspaceId}/exports`, {
        scope: exportScope,
        format: exportFormat,
        projectId: exportScope === "project" ? exportProject : undefined,
      }),
    onSuccess: (job) => {
      setExportError(null);
      void queryClient.invalidateQueries();
      toast.success("Exportação criada", `${job.memoryCount} memórias · ${formatBytes(job.sizeBytes)}`);
    },
    onError: (error) => setExportError(errorMessage(error)),
  });

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 2_000_000) {
      setImportError("O arquivo excede o limite de 2 MB.");
      return;
    }
    const text = await file.text();
    setImportContent(text);
    const extension = file.name.split(".").pop()?.toLowerCase();
    if (extension === "json") setImportFormat("json");
    else if (extension === "md" || extension === "markdown") setImportFormat("markdown");
    else if (extension === "csv") setImportFormat("csv");
    else if (extension === "txt") setImportFormat("txt");
  };

  const download = async (job: ExportJob) => {
    setDownloading(job.id);
    try {
      const { blob, fileName } = await downloadFile(
        `/api/v1/workspaces/${workspaceId}/exports/${job.id}/download`,
      );
      saveBlob(blob, fileName ?? job.fileName ?? `aether-export.${job.format === "markdown" ? "md" : job.format}`);
      toast.success("Download iniciado");
    } catch (error) {
      toast.failure(error);
    } finally {
      setDownloading(null);
    }
  };

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <span className="page-eyebrow">Portabilidade</span>
          <h1>Importar e exportar</h1>
          <p className="page-description">
            Seus dados são seus. Importe JSON, Markdown, TXT ou CSV e exporte qualquer escopo sem
            lock-in.
          </p>
        </div>
      </header>

      <div className="data-grid">
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>
                <ArrowDownToLine size={16} /> Importar memórias
              </h2>
              <p>Até 500 memórias por arquivo. Duplicatas podem ser ignoradas.</p>
            </div>
          </div>
          <div className="form-grid">
            <div className="form-row">
              <Field label="Formato">
                <Select
                  value={importFormat}
                  onChange={(event) =>
                    setImportFormat(event.target.value as typeof importFormat)
                  }
                >
                  <option value="json">JSON</option>
                  <option value="markdown">Markdown</option>
                  <option value="txt">Texto</option>
                  <option value="csv">CSV</option>
                </Select>
              </Field>
              <Field label="Projeto de destino" optional>
                <Select
                  value={importProject}
                  onChange={(event) => setImportProject(event.target.value)}
                >
                  <option value="">Sem projeto</option>
                  {(projectsQuery.data ?? []).map((project) => (
                    <option key={project.id} value={project.id}>
                      {project.name}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>

            <Field label="Arquivo" hint="O conteúdo é lido no navegador; nada é enviado antes de você confirmar.">
              <div className="file-drop">
                <input
                  ref={fileRef}
                  type="file"
                  accept=".json,.md,.markdown,.txt,.csv,application/json,text/markdown,text/plain,text/csv"
                  onChange={(event) => void handleFile(event.target.files?.[0])}
                />
                <Upload size={20} />
                <span>Selecionar arquivo ou colar abaixo</span>
                <small>JSON, Markdown, TXT ou CSV · máximo 2 MB</small>
              </div>
            </Field>

            <Field label="Conteúdo" hint={`${importContent.length.toLocaleString("pt-BR")} caracteres`}>
              <Textarea
                rows={8}
                value={importContent}
                placeholder={
                  importFormat === "json"
                    ? '[{"title":"...","content":"...","category":"semantic","tags":["..."],"importance":3}]'
                    : "# Título\n\nConteúdo da memória…"
                }
                onChange={(event) => setImportContent(event.target.value)}
              />
            </Field>

            <div className="checkbox-stack">
              <Checkbox
                label="Simular importação (dry run)"
                description="Valida e mostra a prévia sem gravar nada."
                checked={dryRun}
                onChange={(event) => setDryRun(event.target.checked)}
              />
              <Checkbox
                label="Ignorar duplicatas"
                description="Memórias com alta similaridade não são importadas."
                checked={skipDuplicates}
                onChange={(event) => setSkipDuplicates(event.target.checked)}
              />
            </div>

            {importError ? <InlineNote tone="danger">{importError}</InlineNote> : null}

            <div className="form-actions">
              <Button
                variant="primary"
                icon={<ArrowDownToLine size={15} />}
                loading={importMutation.isPending}
                disabled={!importContent.trim()}
                onClick={() => importMutation.mutate()}
              >
                {dryRun ? "Validar importação" : "Importar memórias"}
              </Button>
            </div>
          </div>

          {importResult ? (
            <div className="import-result">
              <div className="import-result-head">
                <div>
                  <h3>
                    {importResult.status === "preview" ? "Prévia da importação" : "Resultado"}
                  </h3>
                  <p>
                    {importResult.format.toUpperCase()} · {importResult.fileName}
                  </p>
                </div>
                <Badge
                  tone={
                    importResult.status === "completed"
                      ? "success"
                      : importResult.status === "failed"
                        ? "danger"
                        : "info"
                  }
                >
                  {importResult.status}
                </Badge>
              </div>
              <div className="import-stats">
                <div>
                  <span>Total</span>
                  <strong>{formatNumber(importResult.total)}</strong>
                </div>
                <div>
                  <span>Criadas</span>
                  <strong>{formatNumber(importResult.created)}</strong>
                </div>
                <div>
                  <span>Duplicadas</span>
                  <strong>{formatNumber(importResult.skippedDuplicates)}</strong>
                </div>
                <div>
                  <span>Falhas</span>
                  <strong>{formatNumber(importResult.failed)}</strong>
                </div>
              </div>
              {importResult.errors.length > 0 ? (
                <InlineNote tone="danger" title="Erros">
                  <ul>
                    {importResult.errors.map((error, index) => (
                      <li key={index}>{error}</li>
                    ))}
                  </ul>
                </InlineNote>
              ) : null}
              <div className="preview-table">
                {importResult.preview.map((item) => (
                  <div key={item.index} className="preview-row">
                    <span className="preview-index">{item.index}</span>
                    <div>
                      <strong>{item.title}</strong>
                      <span>{item.contentPreview}</span>
                    </div>
                    {item.duplicateOf ? <Badge tone="warning">duplicada</Badge> : null}
                    {item.error ? <Badge tone="danger">{item.error}</Badge> : null}
                    <Badge>{item.category}</Badge>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </section>

        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>
                <ArrowUpFromLine size={16} /> Exportar
              </h2>
              <p>Pacotes gerados no servidor e disponíveis para download.</p>
            </div>
          </div>
          <div className="form-grid">
            <Field label="Escopo">
              <Select
                value={exportScope}
                onChange={(event) =>
                  setExportScope(event.target.value as typeof exportScope)
                }
              >
                <option value="workspace">Workspace completo</option>
                <option value="project">Um projeto</option>
                <option value="history">Histórico de versões</option>
              </Select>
            </Field>
            {exportScope === "project" ? (
              <Field label="Projeto">
                <Select
                  value={exportProject}
                  onChange={(event) => setExportProject(event.target.value)}
                >
                  <option value="">Selecione…</option>
                  {(projectsQuery.data ?? []).map((project) => (
                    <option key={project.id} value={project.id}>
                      {project.name}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : null}
            <Field label="Formato">
              <Select
                value={exportFormat}
                onChange={(event) =>
                  setExportFormat(event.target.value as typeof exportFormat)
                }
              >
                <option value="json">JSON estruturado</option>
                <option value="markdown">Markdown legível</option>
                <option value="csv">CSV para planilhas</option>
              </Select>
            </Field>
            {exportError ? <InlineNote tone="danger">{exportError}</InlineNote> : null}
            <div className="form-actions">
              <Button
                variant="primary"
                icon={<ArrowUpFromLine size={15} />}
                loading={exportMutation.isPending}
                disabled={exportScope === "project" && !exportProject}
                onClick={() => exportMutation.mutate()}
              >
                Gerar exportação
              </Button>
            </div>
            <InlineNote tone="info">
              Exportações incluem conteúdo, metadados, tags, categorias e versões quando o escopo
              é histórico. Segredos de provedores e chaves de API nunca são exportados.
            </InlineNote>
          </div>
        </section>
      </div>

      <div className="data-grid">
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Histórico de importações</h2>
              <p>Validações e importações desta workspace.</p>
            </div>
          </div>
          {importsQuery.isLoading ? (
            <Skeleton lines={4} />
          ) : importsQuery.isError ? (
            <ErrorState error={importsQuery.error} onRetry={() => void importsQuery.refetch()} />
          ) : (importsQuery.data?.length ?? 0) === 0 ? (
            <EmptyState title="Nenhuma importação" description="Os relatórios aparecem após o primeiro envio." compact />
          ) : (
            <div className="history-list">
              {importsQuery.data?.map((report) => (
                <button
                  key={report.id}
                  type="button"
                  className="history-row"
                  onClick={() => setImportResult(report)}
                >
                  <span className="history-icon">{FORMAT_ICONS[report.format]}</span>
                  <div>
                    <strong>{report.fileName}</strong>
                    <span>
                      {pluralize(report.created, "criada", "criadas")} ·{" "}
                      {pluralize(report.skippedDuplicates, "duplicada", "duplicadas")} ·{" "}
                      {formatDateTime(report.createdAt)}
                    </span>
                  </div>
                  <Badge
                    tone={
                      report.status === "completed"
                        ? "success"
                        : report.status === "failed"
                          ? "danger"
                          : "info"
                    }
                  >
                    {report.status}
                  </Badge>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Histórico de exportações</h2>
              <p>Arquivos prontos para baixar.</p>
            </div>
          </div>
          {exportsQuery.isLoading ? (
            <Skeleton lines={4} />
          ) : exportsQuery.isError ? (
            <ErrorState error={exportsQuery.error} onRetry={() => void exportsQuery.refetch()} />
          ) : (exportsQuery.data?.length ?? 0) === 0 ? (
            <EmptyState title="Nenhuma exportação" description="Gere o primeiro pacote acima." compact />
          ) : (
            <div className="history-list">
              {exportsQuery.data?.map((job) => (
                <div key={job.id} className="history-row">
                  <span className="history-icon">{FORMAT_ICONS[job.format]}</span>
                  <div>
                    <strong>
                      {job.fileName ?? `Exportação ${job.format} · ${job.scope}`}
                    </strong>
                    <span>
                      {formatNumber(job.memoryCount)} memórias · {formatBytes(job.sizeBytes)} ·{" "}
                      {formatDateTime(job.createdAt)}
                    </span>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={<Download size={13} />}
                    loading={downloading === job.id}
                    disabled={job.status !== "completed"}
                    onClick={() => void download(job)}
                  >
                    Baixar
                  </Button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
