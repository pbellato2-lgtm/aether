import assert from "node:assert/strict";
import { mkdir, stat } from "node:fs/promises";
import { chromium } from "playwright";

const web = process.env.AETHER_WEB_URL ?? "http://localhost:5173";
const api = process.env.AETHER_API_URL ?? "http://127.0.0.1:4000";
const out = "docs/marketing";
await mkdir(out, { recursive: true });

const cookies = new Map();
function store(response) {
  for (const raw of response.headers.getSetCookie?.() ?? []) {
    const pair = raw.split(";", 1)[0];
    const index = pair.indexOf("=");
    if (index > 0) cookies.set(pair.slice(0, index), pair.slice(index + 1));
  }
}
function cookieHeader() {
  return [...cookies.entries()].map(([key, value]) => `${key}=${value}`).join("; ");
}
async function apiRequest(method, path, body) {
  const headers = { accept: "application/json" };
  if (cookies.size) headers.cookie = cookieHeader();
  if (body !== undefined) headers["content-type"] = "application/json";
  if (!["GET", "HEAD"].includes(method)) headers.origin = web;
  const csrf = cookies.get("aether_csrf");
  if (csrf) headers["x-csrf-token"] = csrf;
  const response = await fetch(`${api}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  store(response);
  const text = await response.text();
  return { status: response.status, payload: text ? JSON.parse(text) : null };
}

await apiRequest("POST", "/api/v1/auth/local");
await apiRequest("PATCH", "/api/v1/auth/profile", { onboardingCompleted: true });

const workspaces = await apiRequest("GET", "/api/v1/workspaces");
const myWorkspace = workspaces.payload.find((workspace) => workspace.name === "My Aether Space");
const demoWorkspace = workspaces.payload.find((workspace) => workspace.isDemo);
assert.ok(myWorkspace, "workspace My Aether Space ausente");
assert.ok(demoWorkspace, "workspace de demonstração ausente");

const providers = await apiRequest(
  "GET",
  `/api/v1/workspaces/${myWorkspace.id}/providers`,
);
assert.equal(providers.payload.length, 12, "esperava 12 provedores locais conectados");

const browser = await chromium.launch({
  args: [
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-webgl",
    "--ignore-gpu-blocklist",
  ],
});

const files = [];
async function capture(page, name, options = {}) {
  await page.mouse.move(0, 0);
  await page.waitForTimeout(350);
  const path = `${out}/${name}.png`;
  await page.screenshot({ path, ...options });
  const info = await stat(path);
  files.push({ name, bytes: info.size });
  console.log(`ok ${name}.png (${Math.round(info.size / 1024)} kB)`);
}

async function gotoWorkspace(page, workspaceId, path) {
  await page.evaluate((id) => localStorage.setItem("aether.workspace", id), workspaceId);
  await page.goto(`${web}${path}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1200);
}

async function newPage(workspaceId, theme, viewport = { width: 1600, height: 1000 }) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1.5 });
  await context.addInitScript(
    ({ id, mode }) => {
      if (!localStorage.getItem("aether.workspace")) {
        localStorage.setItem("aether.workspace", id);
      }
      localStorage.setItem("aether.onboarding.completed", "1");
      localStorage.setItem("aether.theme", mode);
    },
    { id: workspaceId, mode: theme },
  );
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  return { context, page, errors };
}

// Tema claro
{
  const { context, page, errors } = await newPage(demoWorkspace.id, "light");
  await page.goto(web, { waitUntil: "networkidle" });
  await page.waitForTimeout(1400);
  const metric = await page.locator(".overview-metric").first().innerText();
  assert.ok(metric.includes("23"), `visão geral sem as 23 memórias: ${metric}`);
  await capture(page, "overview-light");

  await page.goto(`${web}/knowledge`, { waitUntil: "networkidle" });
  await page.waitForTimeout(5000);
  assert.equal(await page.locator(".knowledge-canvas canvas").count(), 1);
  await capture(page, "knowledge-space-light");

  await page.getByLabel("Buscar memória no Knowledge Space").fill("Orbit");
  await page.waitForTimeout(500);
  const results = page.locator(".ks-search-results button");
  assert.ok((await results.count()) > 0, "busca do Knowledge Space sem resultado");
  await results.first().click();
  await page.waitForTimeout(1200);
  assert.ok((await page.locator(".ks-panel h2").count()) > 0, "painel da memória não abriu");
  await capture(page, "knowledge-space-detail-light");

  await gotoWorkspace(page, demoWorkspace.id, "/projects");
  await capture(page, "projects");

  await gotoWorkspace(page, demoWorkspace.id, "/memories");
  await capture(page, "memories");

  await gotoWorkspace(page, myWorkspace.id, "/integrations");
  await page.waitForTimeout(500);
  await capture(page, "integrations-page");

  const grid = page.locator(".provider-grid");
  assert.equal(await grid.count(), 1, "grade de provedores ausente");
  await grid.screenshot({ path: `${out}/integrations-providers.png` });
  files.push({ name: "integrations-providers", bytes: (await stat(`${out}/integrations-providers.png`)).size });
  console.log("ok integrations-providers.png");

  const catalog = page.locator(".catalog-panel");
  await catalog.scrollIntoViewIfNeeded();
  await page.getByRole("button", { name: "Locais", exact: true }).click();
  await page.waitForTimeout(500);
  await catalog.screenshot({ path: `${out}/integrations-catalog.png` });
  files.push({
    name: "integrations-catalog",
    bytes: (await stat(`${out}/integrations-catalog.png`)).size,
  });
  console.log("ok integrations-catalog.png");

  await gotoWorkspace(page, myWorkspace.id, "/appearance");
  await capture(page, "appearance-light");

  await gotoWorkspace(page, myWorkspace.id, "/mcp");
  await capture(page, "mcp");

  await gotoWorkspace(page, demoWorkspace.id, "/developers");
  await capture(page, "developers");

  assert.deepEqual(errors, [], `erros no tema claro: ${errors.join(" | ")}`);
  await context.close();
}

// Tema escuro
{
  const { context, page, errors } = await newPage(demoWorkspace.id, "dark");
  await page.goto(web, { waitUntil: "networkidle" });
  await page.waitForTimeout(1400);
  await capture(page, "overview-dark");

  await page.goto(`${web}/knowledge`, { waitUntil: "networkidle" });
  await page.waitForTimeout(5000);
  await capture(page, "knowledge-space-dark");

  await page.getByLabel("Buscar memória no Knowledge Space").fill("Atlas");
  await page.waitForTimeout(500);
  const results = page.locator(".ks-search-results button");
  if ((await results.count()) > 0) {
    await results.first().click();
    await page.waitForTimeout(1200);
  }
  await capture(page, "knowledge-space-detail-dark");

  await gotoWorkspace(page, myWorkspace.id, "/integrations");
  await capture(page, "integrations-dark");

  await gotoWorkspace(page, myWorkspace.id, "/appearance");
  await capture(page, "appearance-dark");

  assert.deepEqual(errors, [], `erros no tema escuro: ${errors.join(" | ")}`);
  await context.close();
}

// Mobile
{
  const { context, page, errors } = await newPage(demoWorkspace.id, "light", {
    width: 390,
    height: 844,
  });
  await page.goto(web, { waitUntil: "networkidle" });
  await page.waitForTimeout(1400);
  await capture(page, "mobile-overview");

  await page.goto(`${web}/knowledge`, { waitUntil: "networkidle" });
  await page.waitForTimeout(5000);
  await capture(page, "mobile-knowledge", { fullPage: true });

  await gotoWorkspace(page, myWorkspace.id, "/integrations");
  await capture(page, "mobile-integrations");

  assert.deepEqual(errors, [], `erros no mobile: ${errors.join(" | ")}`);
  await context.close();
}

await browser.close();
console.log(JSON.stringify({ files }, null, 2));
