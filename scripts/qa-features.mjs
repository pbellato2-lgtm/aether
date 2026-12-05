import assert from "node:assert/strict";

const base = process.env.AETHER_API_URL ?? "http://127.0.0.1:4000";
const origin = process.env.AETHER_WEB_ORIGIN ?? "http://localhost:5173";
const cookies = new Map();

function storeCookies(response) {
  for (const raw of response.headers.getSetCookie?.() ?? []) {
    const pair = raw.split(";", 1)[0];
    const index = pair.indexOf("=");
    if (index > 0) cookies.set(pair.slice(0, index), pair.slice(index + 1));
  }
}

function cookieHeader() {
  return [...cookies.entries()].map(([key, value]) => `${key}=${value}`).join("; ");
}

async function request(method, path, body, extraHeaders = {}) {
  const headers = { accept: "application/json", ...extraHeaders };
  if (cookies.size > 0) headers.cookie = cookieHeader();
  if (body !== undefined) headers["content-type"] = "application/json";
  if (!["GET", "HEAD", "OPTIONS"].includes(method)) headers.origin = origin;
  const csrf = cookies.get("aether_csrf");
  if (csrf && !["GET", "HEAD", "OPTIONS"].includes(method)) {
    headers["x-csrf-token"] = csrf;
  }
  const response = await fetch(`${base}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  storeCookies(response);
  const text = await response.text();
  let payload = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = text;
  }
  return { status: response.status, payload, headers: response.headers };
}

async function ok(method, path, body, extraHeaders) {
  const result = await request(method, path, body, extraHeaders);
  if (result.status >= 400) {
    throw new Error(`${method} ${path} -> ${result.status}: ${JSON.stringify(result.payload)}`);
  }
  return result.payload;
}

const stamp = Date.now();
const report = { steps: [], cleanup: [] };
let workspaceId = null;
let projectId = null;
let exportId = null;
let providerId = null;
let apiKeyId = null;
let localKeyId = null;
const memoryIds = new Set();

try {
  const local = await request("POST", "/api/v1/auth/local");
  assert.equal(local.status, 200, "auth/local deve responder 200");
  const session = await ok("GET", "/api/v1/auth/session");
  workspaceId = session.workspace.id;
  assert.ok(workspaceId, "workspace local ausente");

  const project = await ok("POST", `/api/v1/workspaces/${workspaceId}/projects`, {
    name: `QA Features ${stamp}`,
    description: "Projeto temporário do QA de import/export e provedores.",
    icon: "sparkles",
    color: "#3b9de0",
    tags: ["qa", "features"],
    visibility: "workspace",
  });
  projectId = project.id;
  report.steps.push({ step: "create project", id: projectId });

  const marker = `QA export marker ${stamp}`;
  const seed = await ok("POST", `/api/v1/workspaces/${workspaceId}/memories`, {
    projectId,
    category: "decision",
    title: `QA export ${stamp}`,
    content: `${marker}: memória criada para validar exportação JSON, Markdown e CSV.`,
    tags: ["qa", "export"],
    importance: 3,
    visibility: "workspace",
    status: "active",
    confirmCreate: true,
    allowConflict: true,
  });
  const seedId = seed.memory?.id ?? seed.id;
  memoryIds.add(seedId);
  report.steps.push({ step: "create seed memory", id: seedId });

  const exported = await ok("POST", `/api/v1/workspaces/${workspaceId}/exports`, {
    scope: "project",
    format: "json",
    projectId,
  });
  exportId = exported.id;
  assert.equal(exported.status, "completed", "exportação não concluiu");
  assert.ok(exported.memoryCount >= 1, "exportação sem memórias");
  assert.ok(exported.fileName, "exportação sem nome de arquivo");
  report.steps.push({
    step: "export project json",
    id: exportId,
    memoryCount: exported.memoryCount,
    sizeBytes: exported.sizeBytes,
  });

  const download = await request(
    "GET",
    `/api/v1/workspaces/${workspaceId}/exports/${exportId}/download`,
  );
  assert.equal(download.status, 200, `download da exportação -> ${download.status}`);
  const exportedText =
    typeof download.payload === "string" ? download.payload : JSON.stringify(download.payload);
  assert.ok(exportedText.includes(marker), "download não contém a memória exportada");
  assert.ok(exportedText.includes("aetherExport"), "download não é um bundle Aether");
  report.steps.push({
    step: "download export",
    contentType: download.headers.get("content-type"),
    bytes: exportedText.length,
  });

  const exports = await ok("GET", `/api/v1/workspaces/${workspaceId}/exports`);
  assert.ok(exports.some((item) => item.id === exportId), "lista de exportações sem o job criado");
  report.steps.push({ step: "list exports", count: exports.length });

  const importText = `# QA import ${stamp}\n\nMemória importada de Markdown pelo QA em ${new Date().toISOString()}.\n`;
  const preview = await ok("POST", `/api/v1/workspaces/${workspaceId}/imports`, {
    format: "markdown",
    fileName: `qa-preview-${stamp}.md`,
    content: importText,
    projectId,
    dryRun: true,
    skipDuplicates: true,
  });
  assert.equal(preview.status, "preview", "dry-run não retornou preview");
  assert.equal(preview.total, 1, "preview deveria ter 1 item");
  assert.equal(preview.preview.length, 1, "preview sem itens");
  report.steps.push({ step: "import dry-run", status: preview.status, total: preview.total });

  const imported = await ok("POST", `/api/v1/workspaces/${workspaceId}/imports`, {
    format: "markdown",
    fileName: `qa-import-${stamp}.md`,
    content: importText,
    projectId,
    dryRun: false,
    skipDuplicates: true,
  });
  assert.equal(imported.status, "completed", "importação não concluiu");
  assert.equal(imported.created, 1, "importação deveria criar 1 memória");
  report.steps.push({
    step: "import markdown",
    status: imported.status,
    created: imported.created,
    total: imported.total,
  });

  const imports = await ok("GET", `/api/v1/workspaces/${workspaceId}/imports`);
  assert.ok(imports.some((item) => item.id === preview.id), "lista de imports sem o preview");
  assert.ok(imports.some((item) => item.id === imported.id), "lista de imports sem o import real");
  report.steps.push({ step: "list imports", count: imports.length });

  const search = await ok("POST", `/api/v1/workspaces/${workspaceId}/search`, {
    query: `QA import ${stamp}`,
    mode: "text",
    limit: 10,
    includeArchived: false,
    includeNeedsReview: true,
  });
  const importedMemory = search.results.find(
    (item) =>
      item.memory.title.includes(`QA import ${stamp}`) ||
      item.memory.content.includes(`QA import ${stamp}`),
  );
  assert.ok(importedMemory, "busca não encontrou a memória importada");
  memoryIds.add(importedMemory.memory.id);
  report.steps.push({ step: "search imported memory", total: search.total });

  const provider = await ok("POST", `/api/v1/workspaces/${workspaceId}/providers`, {
    name: `QA Ollama ${stamp}`,
    kind: "ollama",
    baseUrl: "http://127.0.0.1:59999",
    chatModel: "llama3.2",
    capabilities: ["chat"],
    enabled: true,
  });
  providerId = provider.id;
  assert.equal(provider.status, "unverified", "provedor novo deveria começar sem status verificado");
  report.steps.push({ step: "create provider", id: providerId, kind: provider.kind });

  const providerTest = await ok(
    "POST",
    `/api/v1/workspaces/${workspaceId}/providers/${providerId}/test`,
    { kind: "ollama", capability: "chat" },
  );
  assert.equal(providerTest.ok, false, "Ollama inexistente não deveria conectar");
  assert.ok(providerTest.message.length > 0, "falha do provedor sem mensagem");
  report.steps.push({
    step: "provider test failure is real",
    ok: providerTest.ok,
    message: providerTest.message.slice(0, 120),
  });

  const providers = await ok("GET", `/api/v1/workspaces/${workspaceId}/providers`);
  const listedProvider = providers.find((item) => item.id === providerId);
  assert.ok(listedProvider, "lista de provedores sem o provedor criado");
  assert.equal(listedProvider.status, "error", "status do provedor deveria refletir a falha");
  report.steps.push({ step: "provider status persisted", status: listedProvider.status });

  const readKey = await ok("POST", `/api/v1/workspaces/${workspaceId}/api-keys`, {
    name: `QA read-only ${stamp}`,
    scopes: ["memory:read"],
  });
  apiKeyId = readKey.key.id;
  assert.ok(readKey.secret, "segredo da chave não retornado");
  const bearer = { authorization: `Bearer ${readKey.secret}` };

  const readList = await request(
    "GET",
    `/api/v1/workspaces/${workspaceId}/memories?pageSize=5`,
    undefined,
    bearer,
  );
  assert.equal(readList.status, 200, `chave read-only não leu memórias: ${readList.status}`);

  const writeDenied = await request(
    "POST",
    `/api/v1/workspaces/${workspaceId}/memories`,
    { content: "QA não deveria gravar com chave read-only.", confirmCreate: true },
    bearer,
  );
  assert.equal(writeDenied.status, 403, "chave read-only conseguiu gravar memória");
  report.steps.push({ step: "api key read scope", read: readList.status, write: writeDenied.status });

  const mcpHeaders = {
    ...bearer,
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
  };
  const init = await request(
    "POST",
    "/mcp",
    {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "aether-qa-features", version: "0.1.0" },
      },
    },
    mcpHeaders,
  );
  assert.equal(init.status, 200, `MCP initialize -> ${init.status}`);

  const mcpWrite = await request(
    "POST",
    "/mcp",
    {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: {
        name: "memory_write",
        arguments: { content: "QA MCP write denied.", confirmCreate: true },
      },
    },
    mcpHeaders,
  );
  assert.equal(mcpWrite.status, 200, `MCP tools/call -> ${mcpWrite.status}`);
  const mcpWriteText = typeof mcpWrite.payload === "string" ? mcpWrite.payload : JSON.stringify(mcpWrite.payload);
  assert.ok(mcpWriteText.includes("memory:write"), "MCP não negou o escopo memory:write");
  report.steps.push({ step: "mcp scope enforcement", writeDenied: true });

  const localKey = await ok("POST", `/api/v1/workspaces/${workspaceId}/api-keys/local`);
  localKeyId = localKey.key.id;
  assert.ok(localKey.secret.startsWith("aeth_sk_"), "chave local sem segredo válido");
  assert.equal(localKey.key.name, "MCP local", "nome inesperado para a chave de instância");
  assert.deepEqual(localKey.key.scopes.sort(), ["memory:delete", "memory:read", "memory:write", "projects:read", "projects:write"].sort());
  const localInit = await request(
    "POST",
    "/mcp",
    {
      jsonrpc: "2.0",
      id: 3,
      method: "initialize",
      params: {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "aether-qa-local-key", version: "0.1.0" },
      },
    },
    {
      authorization: `Bearer ${localKey.secret}`,
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
  );
  assert.equal(localInit.status, 200, `MCP com chave local -> ${localInit.status}`);
  report.steps.push({ step: "local instance key", scopes: localKey.key.scopes.length });
} finally {
  for (const memoryId of memoryIds) {
    const deleted = await request("DELETE", `/api/v1/memories/${memoryId}`);
    report.cleanup.push({ resource: `memory ${memoryId}`, status: deleted.status });
    const purged = await request("DELETE", `/api/v1/memories/${memoryId}/purge`, {
      confirmation: "EXCLUIR",
    });
    report.cleanup.push({ resource: `memory purge ${memoryId}`, status: purged.status });
  }
  if (projectId) {
    const deleted = await request("DELETE", `/api/v1/projects/${projectId}`, {
      confirmation: "EXCLUIR",
    });
    report.cleanup.push({ resource: "project", status: deleted.status });
  }
  if (providerId && workspaceId) {
    const deleted = await request(
      "DELETE",
      `/api/v1/workspaces/${workspaceId}/providers/${providerId}`,
    );
    report.cleanup.push({ resource: "provider", status: deleted.status });
  }
  if (apiKeyId && workspaceId) {
    const revoked = await request(
      "DELETE",
      `/api/v1/workspaces/${workspaceId}/api-keys/${apiKeyId}`,
    );
    report.cleanup.push({ resource: "api key", status: revoked.status });
  }
  if (localKeyId && workspaceId) {
    const revoked = await request(
      "DELETE",
      `/api/v1/workspaces/${workspaceId}/api-keys/${localKeyId}`,
    );
    report.cleanup.push({ resource: "local instance key", status: revoked.status });
  }
}

console.log(JSON.stringify(report, null, 2));
