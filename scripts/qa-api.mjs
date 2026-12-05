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

const report = { steps: [], cleanup: [] };
let workspaceId = null;
let projectId = null;
let memoryId = null;
let apiKeyId = null;

try {
  const local = await request("POST", "/api/v1/auth/local");
  assert.equal(local.status, 200, "auth/local deve responder 200");
  assert.ok(cookies.get("aether_session"), "cookie de sessão local ausente");
  assert.ok(cookies.get("aether_csrf"), "cookie CSRF ausente");
  report.steps.push({
    step: "local session",
    status: local.status,
    workspace: local.payload.workspace.name,
    workspaceId: local.payload.workspace.id,
  });

  const session = await ok("GET", "/api/v1/auth/session");
  assert.equal(session.workspace.name, "My Aether Space");
  assert.equal(session.authType, "session");
  workspaceId = session.workspace.id;
  report.steps.push({ step: "session", user: session.user.email, workspace: session.workspace.name });

  const overview = await ok("GET", `/api/v1/workspaces/${workspaceId}/overview`);
  for (const key of ["memoryCount", "projectCount", "integrationCount", "searchCount", "health"]) {
    assert.ok(key in overview, `overview sem ${key}`);
  }
  report.steps.push({ step: "overview", memories: overview.memoryCount, projects: overview.projectCount });

  const project = await ok("POST", `/api/v1/workspaces/${workspaceId}/projects`, {
    name: `QA Celestial ${Date.now()}`,
    description: "Projeto temporário criado pelo QA automatizado do redesign celestial.",
    icon: "sparkles",
    color: "#3b9de0",
    tags: ["qa", "redesign"],
    visibility: "workspace",
  });
  projectId = project.id;
  report.steps.push({ step: "create project", id: project.id });

  const memory = await ok("POST", `/api/v1/workspaces/${workspaceId}/memories`, {
    projectId,
    category: "decision",
    title: "QA: direção visual celestial",
    content:
      "O Aether usa céu vivo, três camadas de nuvens, ilhas flutuantes originais e vidro translúcido. " +
      "Esta memória foi criada pelo QA automatizado para validar o fluxo completo.",
    tags: ["qa", "design", "celestial"],
    importance: 4,
    visibility: "workspace",
    status: "active",
    confirmCreate: true,
    allowConflict: true,
  });
  memoryId = memory.memory?.id ?? memory.id;
  assert.ok(memoryId, "id da memória não retornado");
  const version = memory.memory?.version ?? memory.version ?? 1;
  report.steps.push({ step: "create memory", id: memoryId, version });

  const search = await ok("POST", `/api/v1/workspaces/${workspaceId}/search`, {
    query: "direção visual celestial",
    mode: "text",
    limit: 5,
    includeArchived: false,
    includeNeedsReview: true,
  });
  assert.ok(search.results.some((item) => item.memory.id === memoryId), "busca não achou a memória");
  report.steps.push({ step: "search", total: search.total, mode: search.mode });

  const context = await ok("POST", `/api/v1/workspaces/${workspaceId}/context`, {
    query: "qual é a direção visual do Aether?",
    projectId,
    limit: 5,
    maxTokens: 1200,
    includePrivate: true,
  });
  assert.ok(Array.isArray(context.memories), "contexto sem memórias");
  report.steps.push({ step: "context", memories: context.memories.length, tokens: context.tokenEstimate });

  const updated = await ok("PATCH", `/api/v1/memories/${memoryId}`, {
    title: "QA: direção visual celestial (revisada)",
    expectedVersion: version,
    changeNote: "Ajuste do QA",
  });
  report.steps.push({
    step: "update memory",
    version: updated.memory?.version ?? updated.version,
  });

  const key = await ok("POST", `/api/v1/workspaces/${workspaceId}/api-keys`, {
    name: `QA MCP ${Date.now()}`,
    scopes: ["memory:read", "memory:write", "memory:delete", "projects:read", "projects:write"],
  });
  apiKeyId = key.key.id;
  assert.ok(key.secret, "segredo da chave não retornado");
  report.steps.push({ step: "create api key", prefix: key.key.prefix });

  const mcpHeaders = {
    authorization: `Bearer ${key.secret}`,
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
  };
  const init = await request("POST", "/mcp", {
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "aether-qa", version: "0.1.0" },
    },
  }, mcpHeaders);
  assert.equal(init.status, 200, `MCP initialize -> ${init.status}`);
  const initText = typeof init.payload === "string" ? init.payload : JSON.stringify(init.payload);
  assert.ok(initText.includes("aether"), "MCP initialize sem serverInfo aether");
  report.steps.push({ step: "mcp initialize", status: init.status });

  const tools = await request("POST", "/mcp", {
    jsonrpc: "2.0",
    id: 2,
    method: "tools/list",
    params: {},
  }, mcpHeaders);
  assert.equal(tools.status, 200, `MCP tools/list -> ${tools.status}`);
  const toolsText = typeof tools.payload === "string" ? tools.payload : JSON.stringify(tools.payload);
  assert.ok(toolsText.includes("memory_search"), "MCP tools/list sem memory_search");
  report.steps.push({ step: "mcp tools/list", status: tools.status });

  const mcpSearch = await request("POST", "/mcp", {
    jsonrpc: "2.0",
    id: 3,
    method: "tools/call",
    params: { name: "memory_search", arguments: { query: "direção visual", mode: "text", limit: 3 } },
  }, mcpHeaders);
  assert.equal(mcpSearch.status, 200, `MCP tools/call -> ${mcpSearch.status}`);
  report.steps.push({ step: "mcp memory_search", status: mcpSearch.status });

  const denied = await request("POST", "/mcp", {
    jsonrpc: "2.0",
    id: 4,
    method: "tools/list",
    params: {},
  }, { "content-type": "application/json", accept: "application/json, text/event-stream" });
  assert.equal(denied.status, 401, "MCP sem chave deve responder 401");
  report.steps.push({ step: "mcp without key", status: denied.status });
} finally {
  if (memoryId) {
    const deleted = await request("DELETE", `/api/v1/memories/${memoryId}`);
    report.cleanup.push({ resource: "memory", status: deleted.status });
    const purged = await request("DELETE", `/api/v1/memories/${memoryId}/purge`, {
      confirmation: "EXCLUIR",
    });
    report.cleanup.push({ resource: "memory purge", status: purged.status });
  }
  if (projectId) {
    const deleted = await request("DELETE", `/api/v1/projects/${projectId}`, {
      confirmation: "EXCLUIR",
    });
    report.cleanup.push({ resource: "project", status: deleted.status });
  }
  if (apiKeyId && workspaceId) {
    const revoked = await request(
      "DELETE",
      `/api/v1/workspaces/${workspaceId}/api-keys/${apiKeyId}`,
    );
    report.cleanup.push({ resource: "api key", status: revoked.status });
  }
}

console.log(JSON.stringify(report, null, 2));
