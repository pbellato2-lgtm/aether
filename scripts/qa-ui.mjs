import assert from "node:assert/strict";
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";

const web = "http://localhost:5173";
const api = "http://127.0.0.1:4000";
const out = "docs/screenshots";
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

const report = { checks: [], errors: [] };

await apiRequest("POST", "/api/v1/auth/local");
await apiRequest("PATCH", "/api/v1/auth/profile", { onboardingCompleted: false });
const workspaces = await apiRequest("GET", "/api/v1/workspaces");
const demoId = workspaces.payload.find((workspace) => workspace.isDemo)?.id;
assert.ok(demoId, "workspace de demonstração ausente");

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();
page.on("console", (message) => {
  if (message.type() === "error") report.errors.push(`console: ${message.text()}`);
});
page.on("pageerror", (error) => report.errors.push(`pageerror: ${error.message}`));
const badResponses = [];
page.on("response", (response) => {
  if (response.status() >= 400) {
    badResponses.push(`${response.status()} ${response.request().method()} ${response.url()}`);
  }
});

async function dismissOnboarding() {
  const skip = page.getByRole("button", { name: "Pular por agora" });
  if (await skip.count()) {
    await skip.click();
    await page.waitForTimeout(600);
  }
}

await page.goto(web, { waitUntil: "networkidle" });
await page.waitForTimeout(900);
const onboardingVisible = await page.getByText("Bem-vindo ao Aether.").count();
assert.ok(onboardingVisible > 0, "onboarding não apareceu na primeira abertura");
await page.screenshot({ path: `${out}/onboarding-desktop.png`, fullPage: true });
report.checks.push({ check: "onboarding first run", ok: true });
await dismissOnboarding();

const heading = (await page.locator("h1").first().textContent())?.trim();
assert.equal(heading, "Visão geral");
const passwordInputs = await page.locator('input[type="password"]').count();
assert.equal(passwordInputs, 0, "login não deveria aparecer no modo local");
report.checks.push({ check: "local opens without login", ok: true });

await page.selectOption(".workspace-switcher select", {
  label: "Demonstração · Code Nexus (demonstração)",
});
await page.waitForTimeout(1600);
const demoMemories = await page.locator(".overview-metric").first().innerText();
assert.ok(demoMemories.includes("23"), "demo sem memórias");
await page.screenshot({ path: `${out}/overview-populated.png`, fullPage: true });
report.checks.push({
  check: "demo workspace populated",
  ok: true,
  stat: demoMemories.replace(/\n/g, " | "),
});

await page.selectOption(".workspace-switcher select", { label: "My Aether Space" });
await page.waitForTimeout(1200);

await page.goto(`${web}/appearance`, { waitUntil: "networkidle" });
await page.waitForTimeout(500);
const themeGroup = page.locator('[aria-label="Tema da interface"]');
await themeGroup.getByRole("radio", { name: /Escuro/ }).click();
await page.waitForTimeout(500);
let theme = await page.evaluate(() => document.documentElement.dataset.theme);
assert.equal(theme, "dark");
await page.reload({ waitUntil: "networkidle" });
await page.waitForTimeout(600);
theme = await page.evaluate(() => document.documentElement.dataset.theme);
assert.equal(theme, "dark", "tema não persistiu");
report.checks.push({ check: "theme switch + persistence", ok: true });

const performanceGroup = page.locator(".settings-section", {
  hasText: "Desempenho da interface",
});
await performanceGroup.getByRole("radio", { name: /Economia/ }).click();
await page.waitForTimeout(400);
let performance = await page.evaluate(
  () => document.documentElement.dataset.aetherPerformance,
);
assert.equal(performance, "light");

const qualityGroup = page.locator(".settings-section", { hasText: "Qualidade do viewer 3D" });
await qualityGroup.getByRole("radio", { name: /Completo/ }).click();
await page.waitForTimeout(400);
let viewerQuality = await page.evaluate(() => document.documentElement.dataset.aetherViewer);
assert.equal(viewerQuality, "full");
let stored = await page.evaluate(() => localStorage.getItem("aether.appearance.v1"));
assert.ok(stored?.includes('"viewerQuality":"full"'), "qualidade 3D não persistiu");
report.checks.push({ check: "performance + viewer quality", ok: true });

const motionGroup = page.locator(".settings-section", { hasText: "Movimento" });
await motionGroup.getByRole("radio", { name: /Reduzido/ }).click();
await page.waitForTimeout(400);
let motion = await page.evaluate(() => document.documentElement.dataset.aetherMotion);
assert.equal(motion, "reduced");
await page.screenshot({ path: `${out}/appearance-reduced.png`, fullPage: true });
report.checks.push({ check: "reduced motion", ok: true });

await page.getByRole("button", { name: "Restaurar padrões" }).click();
await page.waitForTimeout(500);
performance = await page.evaluate(() => document.documentElement.dataset.aetherPerformance);
viewerQuality = await page.evaluate(() => document.documentElement.dataset.aetherViewer);
motion = await page.evaluate(() => document.documentElement.dataset.aetherMotion);
assert.equal(performance, "balanced");
assert.equal(viewerQuality, "balanced");
assert.equal(motion, "full");
report.checks.push({ check: "appearance reset", ok: true });

await page.goto(web, { waitUntil: "networkidle" });
await page.waitForTimeout(700);
await page.screenshot({ path: `${out}/overview-dark.png`, fullPage: true });
await page.getByRole("button", { name: /Ativar tema claro/ }).click();
await page.waitForTimeout(500);
theme = await page.evaluate(() => document.documentElement.dataset.theme);
assert.equal(theme, "light");
await page.screenshot({ path: `${out}/overview-light.png`, fullPage: true });
report.checks.push({ check: "theme toggle", ok: true });

await page.goto(`${web}/mcp`, { waitUntil: "networkidle" });
await page.waitForTimeout(700);
const mcpHeading = (await page.locator("h1").first().textContent())?.trim();
assert.equal(mcpHeading, "Servidores MCP");
assert.ok(
  (await page.getByText("Chave de instância local").count()) > 0,
  "painel de chave de instância local ausente",
);
assert.ok(!badResponses.some((entry) => entry.includes("405") && entry.includes("/mcp")), "405 em /mcp");
await page.screenshot({ path: `${out}/mcp-desktop.png`, fullPage: true });
report.checks.push({ check: "mcp page navigation", ok: true });

await page.goto(web, { waitUntil: "networkidle" });
await page.waitForTimeout(600);
await page.selectOption(".workspace-switcher select", {
  label: "Demonstração · Code Nexus (demonstração)",
});
await page.waitForTimeout(1200);
await page.goto(`${web}/graph`, { waitUntil: "networkidle" });
await page.waitForTimeout(4000);
assert.ok(
  (await page.locator(".knowledge-canvas canvas").count()) > 0,
  "Knowledge Space sem canvas 3D",
);
const counts = await page.locator(".ks-counts").innerText();
assert.ok(counts.includes("5 ilhas") && counts.includes("23 memórias"), "contagens do grafo erradas");
await page.getByLabel("Buscar memória no Knowledge Space").fill("Orbit");
await page.waitForTimeout(400);
await page.locator(".ks-search-results button").first().click();
await page.waitForTimeout(900);
assert.ok((await page.locator(".ks-panel h2").count()) > 0, "seleção não abriu painel");
await page.screenshot({ path: `${out}/knowledge-desktop.png`, fullPage: true });
report.checks.push({ check: "knowledge viewer + search + select", ok: true });

await page.getByRole("button", { name: "Fechar painel" }).click();
await page.selectOption(".workspace-switcher select", { label: "My Aether Space" });
await page.waitForTimeout(800);
await page.goto(`${web}/settings`, { waitUntil: "networkidle" });
await page.waitForTimeout(500);
await page.getByRole("tab", { name: "Aparência" }).click();
await page.waitForTimeout(400);
assert.ok((await page.locator(".theme-choice").count()) > 0, "aba aparência sem seletor de tema");
assert.ok((await page.locator(".preference-options").count()) > 0, "aba aparência sem preferências");
await page.screenshot({ path: `${out}/settings-appearance.png`, fullPage: true });
report.checks.push({ check: "settings appearance tab", ok: true });

await page.goto(`${web}/login`, { waitUntil: "networkidle" });
await page.waitForTimeout(800);
assert.ok(page.url().endsWith("/"), `/login não redirecionou: ${page.url()}`);
assert.equal(await page.locator('input[type="password"]').count(), 0);
report.checks.push({ check: "login redirect in local mode", ok: true });

const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
await mobileContext.addInitScript((id) => {
  localStorage.setItem("aether.workspace", id);
  localStorage.setItem("aether.onboarding.completed", "1");
}, demoId);
const mobile = await mobileContext.newPage();
mobile.on("console", (message) => {
  if (message.type() === "error") report.errors.push(`mobile console: ${message.text()}`);
});
mobile.on("pageerror", (error) => report.errors.push(`mobile pageerror: ${error.message}`));
await mobile.goto(web, { waitUntil: "networkidle" });
await mobile.waitForTimeout(800);
const mobileSkip = mobile.getByRole("button", { name: "Pular por agora" });
if (await mobileSkip.count()) {
  await mobileSkip.click();
  await mobile.waitForTimeout(400);
}
await mobile.screenshot({ path: `${out}/overview-mobile.png`, fullPage: true });
await mobile.getByRole("button", { name: "Abrir menu" }).click();
await mobile.waitForTimeout(500);
await mobile.screenshot({ path: `${out}/overview-mobile-menu.png` });
await mobile.keyboard.press("Escape");
await mobile.goto(`${web}/knowledge`, { waitUntil: "networkidle" });
await mobile.waitForTimeout(3500);
const mobileOverflow = await mobile.evaluate(() => ({
  scrollWidth: document.documentElement.scrollWidth,
  innerWidth: window.innerWidth,
}));
assert.ok(mobileOverflow.scrollWidth <= mobileOverflow.innerWidth + 1, "overflow horizontal no mobile");
await mobile.screenshot({ path: `${out}/knowledge-mobile.png`, fullPage: true });
await mobile.goto(`${web}/appearance`, { waitUntil: "networkidle" });
await mobile.waitForTimeout(700);
await mobile.screenshot({ path: `${out}/appearance-mobile.png`, fullPage: true });
report.checks.push({ check: "mobile layout", ok: true });

const reducedContext = await browser.newContext({
  viewport: { width: 1280, height: 900 },
  reducedMotion: "reduce",
});
const reduced = await reducedContext.newPage();
await reduced.goto(web, { waitUntil: "networkidle" });
await reduced.waitForTimeout(800);
const reducedSkip = reduced.getByRole("button", { name: "Pular por agora" });
if (await reducedSkip.count()) {
  await reducedSkip.click();
  await reduced.waitForTimeout(400);
}
const systemMotion = await reduced.evaluate(
  () => document.documentElement.dataset.aetherMotion,
);
assert.equal(systemMotion, "reduced", "prefers-reduced-motion não aplicado");
report.checks.push({ check: "prefers-reduced-motion", ok: true });

await apiRequest("PATCH", "/api/v1/auth/profile", { onboardingCompleted: true });
assert.deepEqual(badResponses, [], "respostas HTTP >=400 durante a navegação");
assert.deepEqual(report.errors, [], "erros de console ou de página");
report.badResponses = badResponses;
console.log(JSON.stringify(report, null, 2));
await browser.close();
