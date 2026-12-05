import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = process.env.AETHER_WEB_URL ?? "http://localhost:5173";
const routes = [
  ["/", "Visão geral"],
  ["/memories", "Memórias"],
  ["/projects", "Projetos"],
  ["/review", "Revisão"],
  ["/recall", "Recall"],
  ["/graph", "Knowledge Space"],
  ["/knowledge", "Knowledge Space"],
  ["/data", "Importar e exportar"],
  ["/developers", "Desenvolvedores"],
  ["/integrations", "Integrações"],
  ["/mcp", "Servidores MCP"],
  ["/activity", "Atividade"],
  ["/appearance", "Aparência"],
  ["/settings", "Configurações"],
  ["/system", "Sistema"],
];

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
await context.addInitScript(() => {
  localStorage.setItem("aether.onboarding.completed", "1");
});
const page = await context.newPage();
const consoleErrors = [];
const pageErrors = [];
const badResponses = [];

page.on("console", (message) => {
  if (message.type() === "error") consoleErrors.push(message.text());
});
page.on("pageerror", (error) => pageErrors.push(error.message));
page.on("response", (response) => {
  if (response.status() >= 400) {
    badResponses.push(`${response.status()} ${response.request().method()} ${response.url()}`);
  }
});

const results = [];

await page.goto(`${base}/`, { waitUntil: "networkidle" });
await page.waitForTimeout(900);
assert.equal(await page.locator('input[type="password"]').count(), 0, "login visível no modo local");

for (const [path, expected] of routes) {
  const beforeErrors = consoleErrors.length;
  const beforeBad = badResponses.length;
  await page.goto(`${base}${path}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(path === "/knowledge" || path === "/graph" ? 2800 : 700);
  const heading = (await page.locator("h1").first().textContent().catch(() => ""))?.trim() ?? "";
  const errorState = await page.locator(".error-state").count();
  const pageErrorsBefore = pageErrors.length;
  results.push({
    path,
    expected,
    heading,
    matches: heading === expected,
    errorState,
    consoleErrors: consoleErrors.length - beforeErrors,
    pageErrors: pageErrors.length - pageErrorsBefore,
    badResponses: badResponses.length - beforeBad,
  });
}

await page.goto(`${base}/login`, { waitUntil: "networkidle" });
await page.waitForTimeout(500);
const loginRedirect = page.url();

const report = {
  loginRedirect,
  routes: results,
  consoleErrors,
  pageErrors,
  badResponses,
};
console.log(JSON.stringify(report, null, 2));

assert.equal(pageErrors.length, 0, "erros de página");
assert.equal(consoleErrors.length, 0, "erros de console");
assert.equal(badResponses.length, 0, "respostas HTTP >= 400");
assert.equal(loginRedirect, `${base}/`, "login local deveria redirecionar para a raiz");
assert.ok(
  results.every((item) => item.heading.length > 0),
  "rota sem heading principal",
);
assert.ok(
  results.every((item) => item.matches),
  `heading divergente: ${results
    .filter((item) => !item.matches)
    .map((item) => `${item.path} → ${item.heading} (esperado ${item.expected})`)
    .join(", ")}`,
);
assert.ok(
  results.every((item) => item.errorState === 0),
  "rota com estado de erro",
);

await browser.close();
