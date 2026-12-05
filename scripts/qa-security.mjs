import assert from "node:assert/strict";
import http from "node:http";

const base = process.env.AETHER_API_URL ?? "http://127.0.0.1:4000";
const origin = process.env.AETHER_WEB_ORIGIN ?? "http://localhost:5173";
const url = new URL(base);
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

function rawRequest({ method = "GET", path, headers = {}, body }) {
  return new Promise((resolve, reject) => {
    const request = http.request(
      {
        hostname: url.hostname,
        port: url.port,
        path,
        method,
        headers,
      },
      (response) => {
        let data = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => {
          data += chunk;
        });
        response.on("end", () => {
          resolve({ status: response.statusCode ?? 0, headers: response.headers, body: data });
        });
      },
    );
    request.on("error", reject);
    if (body !== undefined) request.write(body);
    request.end();
  });
}

async function request(method, path, body, extraHeaders = {}) {
  const headers = { accept: "application/json", ...extraHeaders };
  if (cookies.size > 0) headers.cookie = cookieHeader();
  if (body !== undefined) headers["content-type"] = "application/json";
  if (!["GET", "HEAD", "OPTIONS"].includes(method) && !headers.origin) {
    headers.origin = origin;
  }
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

const report = { checks: [] };

const badHost = await rawRequest({
  path: "/api/v1/system/meta",
  headers: { host: "evil.example", accept: "application/json" },
});
assert.equal(badHost.status, 403, "Host não-loopback deveria ser bloqueado");
report.checks.push({ check: "Host header", status: badHost.status });

const crossOrigin = await request("POST", "/api/v1/auth/local", undefined, {
  origin: "http://evil.example",
});
assert.equal(crossOrigin.status, 403, "Origem cruzada deveria ser bloqueada");
report.checks.push({ check: "cross-origin local session", status: crossOrigin.status });

const local = await request("POST", "/api/v1/auth/local");
assert.equal(local.status, 200, "sessão local deveria abrir");
assert.ok(cookies.get("aether_session"), "cookie de sessão ausente");
assert.ok(cookies.get("aether_csrf"), "cookie CSRF ausente");
report.checks.push({
  check: "local session",
  status: local.status,
  workspace: local.payload.workspace.name,
});

const meta = await request("GET", "/api/v1/system/meta");
assert.equal(meta.payload.authRequired, false, "modo local não deveria exigir login");
report.checks.push({ check: "local meta", authRequired: meta.payload.authRequired });

const sessionCookies = cookieHeader();
const noCsrf = await fetch(`${base}/api/v1/auth/profile`, {
  method: "PATCH",
  headers: {
    accept: "application/json",
    cookie: sessionCookies,
    origin,
    "content-type": "application/json",
  },
  body: JSON.stringify({ name: "Bella Nexus" }),
});
assert.equal(noCsrf.status, 403, "mutação sem CSRF deveria ser bloqueada");
report.checks.push({ check: "mutation without CSRF", status: noCsrf.status });

const crossOriginMutation = await fetch(`${base}/api/v1/auth/profile`, {
  method: "PATCH",
  headers: {
    accept: "application/json",
    cookie: sessionCookies,
    origin: "http://evil.example",
    "content-type": "application/json",
    "x-csrf-token": cookies.get("aether_csrf"),
  },
  body: JSON.stringify({ name: "Bella Nexus" }),
});
assert.equal(crossOriginMutation.status, 403, "mutação de origem cruzada deveria ser bloqueada");
report.checks.push({ check: "cross-origin mutation", status: crossOriginMutation.status });

const validMutation = await request("PATCH", "/api/v1/auth/profile", { name: "Bella Nexus" });
assert.equal(validMutation.status, 200, "mutação legítima deveria passar");
report.checks.push({ check: "valid mutation", status: validMutation.status });

const headers = await request("GET", "/api/v1/system/health");
assert.equal(headers.headers.get("x-content-type-options"), "nosniff");
assert.equal(headers.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
report.checks.push({ check: "security headers", ok: true });

console.log(JSON.stringify(report, null, 2));
