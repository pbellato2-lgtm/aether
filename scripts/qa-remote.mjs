import assert from "node:assert/strict";

const base = process.env.AETHER_REMOTE_API_URL ?? "http://127.0.0.1:4100";
const origin = process.env.AETHER_REMOTE_WEB_ORIGIN ?? "http://localhost:4100";
const stamp = Date.now();
const email = `qa-remote-${stamp}@aether.local`;
const password = "Remote!Aether2026";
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

async function request(method, path, body) {
  const headers = { accept: "application/json", origin };
  if (cookies.size > 0) headers.cookie = cookieHeader();
  if (body !== undefined) headers["content-type"] = "application/json";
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
  return { status: response.status, payload };
}

const report = { checks: [] };
let registered = false;

try {
  const meta = await request("GET", "/api/v1/system/meta");
  assert.equal(meta.status, 200);
  assert.equal(meta.payload.deploymentMode, "remote");
  assert.equal(meta.payload.authRequired, true);
  assert.equal(meta.payload.localWorkspaceName, null);
  report.checks.push({
    check: "remote meta",
    deploymentMode: meta.payload.deploymentMode,
    authRequired: meta.payload.authRequired,
  });

  const local = await request("POST", "/api/v1/auth/local");
  assert.equal(local.status, 404, "modo remoto não deveria expor /auth/local");
  report.checks.push({ check: "local route hidden", status: local.status });

  const anonymous = await request("GET", "/api/v1/auth/session");
  assert.equal(anonymous.status, 401, "sessão anônima deveria ser 401");
  report.checks.push({ check: "anonymous session", status: anonymous.status });

  const register = await request("POST", "/api/v1/auth/register", {
    name: "Remote QA",
    email,
    password,
    workspaceName: `Remote QA ${stamp}`,
  });
  assert.equal(register.status, 201, `registro -> ${register.status}`);
  assert.equal(register.payload.user.email, email);
  assert.equal(register.payload.workspace.role, "owner");
  assert.ok(cookies.get("aether_session"), "cookie de sessão remota ausente");
  assert.ok(cookies.get("aether_csrf"), "cookie CSRF remoto ausente");
  registered = true;
  report.checks.push({
    check: "remote register",
    status: register.status,
    workspace: register.payload.workspace.name,
  });

  const session = await request("GET", "/api/v1/auth/session");
  assert.equal(session.status, 200);
  assert.equal(session.payload.authType, "session");
  assert.equal(session.payload.workspace.name, `Remote QA ${stamp}`);
  report.checks.push({ check: "remote session", workspace: session.payload.workspace.name });

  const login = await request("POST", "/api/v1/auth/login", { email, password });
  assert.equal(login.status, 200);
  assert.equal(login.payload.user.email, email);
  report.checks.push({ check: "remote login", status: login.status });

  const badLogin = await request("POST", "/api/v1/auth/login", {
    email,
    password: "wrong-password",
  });
  assert.equal(badLogin.status, 401);
  report.checks.push({ check: "remote bad login", status: badLogin.status });
} finally {
  if (registered) {
    const deleted = await request("DELETE", "/api/v1/auth/account", {
      password,
      confirmation: "EXCLUIR",
    });
    report.cleanup = { resource: "remote account", status: deleted.status };
    if (deleted.status === 204) {
      const after = await request("GET", "/api/v1/auth/session");
      report.checks.push({ check: "deleted account session", status: after.status });
    }
  }
}

console.log(JSON.stringify(report, null, 2));
