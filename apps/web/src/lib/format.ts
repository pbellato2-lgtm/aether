export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function relativeTime(value: string | null | undefined): string {
  if (!value) return "—";
  const timestamp = new Date(value).getTime();
  if (Number.isNaN(timestamp)) return "—";
  const diff = Date.now() - timestamp;
  const minutes = Math.round(diff / 60_000);
  if (Math.abs(minutes) < 1) return "agora";
  if (Math.abs(minutes) < 60) return `${minutes} min atrás`;
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return `${hours} h atrás`;
  const days = Math.round(hours / 24);
  if (Math.abs(days) < 30) return `${days} d atrás`;
  return formatDate(value);
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat("pt-BR").format(value);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const exponent = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / 1024 ** exponent;
  return `${value.toFixed(value >= 10 || exponent === 0 ? 0 : 1)} ${units[exponent]}`;
}

export function duration(seconds: number): string {
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

export function pluralize(count: number, singular: string, plural: string): string {
  return `${formatNumber(count)} ${count === 1 ? singular : plural}`;
}

export function copyText(text: string): Promise<void> {
  return navigator.clipboard.writeText(text);
}

export function downloadText(content: string, fileName: string, type = "text/plain"): void {
  const blob = new Blob([content], { type: `${type};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function actionLabel(action: string): string {
  const labels: Record<string, string> = {
    "memory.created": "Memória criada",
    "memory.updated": "Memória atualizada",
    "memory.trashed": "Memória movida para a lixeira",
    "memory.restored": "Memória restaurada",
    "memory.purged": "Memória excluída",
    "memory.version_restored": "Versão restaurada",
    "memory.conflict_resolved": "Conflito resolvido",
    "memory.suggestion_created": "Sugestão criada",
    "memory.suggestion_approved": "Sugestão aprovada",
    "memory.suggestion_rejected": "Sugestão rejeitada",
    "memory.relation_created": "Relação criada",
    "memory.relation_removed": "Relação removida",
    "project.created": "Projeto criado",
    "project.updated": "Projeto atualizado",
    "project.archived": "Projeto arquivado",
    "project.purged": "Projeto excluído",
    "workspace.created": "Workspace criado",
    "workspace.updated": "Workspace atualizado",
    "auth.login": "Login realizado",
    "auth.local_session": "Sessão local iniciada",
    "auth.logout": "Sessão encerrada",
    "auth.password_changed": "Senha alterada",
    "search.performed": "Consulta realizada",
    "workspace.local_provisioned": "Workspace local preparado",
    "context.snapshot_created": "Snapshot criado",
    "provider.created": "Provedor criado",
    "provider.updated": "Provedor atualizado",
    "provider.deleted": "Provedor removido",
    "api_key.created": "Chave de API criada",
    "api_key.revoked": "Chave de API revogada",
    "import.completed": "Importação concluída",
    "export.created": "Exportação criada",
    "demo.seeded": "Demonstração criada",
  };
  return labels[action] ?? action;
}
