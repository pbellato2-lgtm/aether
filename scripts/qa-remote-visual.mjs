import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = process.env.AETHER_REMOTE_API_URL ?? "http://127.0.0.1:4100";
const stamp = Date.now();
const email = `remote-visual-${stamp}@aether.local`;
const password = "Remote!Visual2026";

const register = await fetch(`${base}/api/v1/auth/register`, {
  method: "POST",
  headers: { "content-type": "application/json", origin: base },
  body: JSON.stringify({ name: "Remote Nexus", email, password, workspaceName: "Remote Space" }),
});
assert.equal(register.status, 201, `registro remoto -> ${register.status}`);
const created = await register.json();

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const errors = [];
const bad = [];
page.on("console", (message) => {
  if (message.type() === "error") errors.push(message.text());
});
page.on("pageerror", (error) => errors.push(error.message));
page.on("response", (response) => {
  if (response.status() >= 400) bad.push(`${response.status()} ${response.request().method()} ${response.url()}`);
});

await page.goto(`${base}/`, { waitUntil: "networkidle" });
await page.waitForTimeout(1000);
assert.ok(page.url().includes("/login"), "modo remoto deveria redirecionar para login");
await page.evaluate(
  () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve)))),
);
await page.waitForTimeout(300);

const heading = page.locator(".auth-card h2", { hasText: "Entrar no Aether" });
const submit = page.getByRole("button", { name: "Entrar", exact: true });
const emailInput = page.locator("#login-email");
const passwordInput = page.locator("#login-password");
for (const [name, locator] of [
  ["título", heading],
  ["e-mail", emailInput],
  ["senha", passwordInput],
  ["botão Entrar", submit],
]) {
  assert.ok(await locator.isVisible(), `${name} deveria estar visível no login remoto`);
}
await page.screenshot({ path: "docs/screenshots/remote-login.png" });

await page.fill("#login-email", email);
await page.fill("#login-password", password);
await submit.click();
await page.waitForURL((url) => url.pathname === "/", { timeout: 20000 });
await page.waitForTimeout(1200);
const skip = page.getByRole("button", { name: "Pular por agora" });
if (await skip.count()) {
  await skip.click();
  await page.waitForTimeout(500);
}
assert.equal(await page.locator("h1").first().textContent(), "Conhecimento em órbita.");
assert.ok((await page.locator(".workspace-switcher").innerText()).includes("Remote Space"));
await page.evaluate(
  () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve)))),
);
await page.waitForTimeout(300);
await page.screenshot({ path: "docs/screenshots/remote-overview.png" });

const expected = bad.filter(
  (entry) => entry.startsWith("401 GET") && entry.includes("/api/v1/auth/session"),
);
const unexpected = bad.filter((entry) => !expected.includes(entry));
console.log(
  JSON.stringify({ ok: true, workspaceId: created.workspace.id, errors, expected401: expected, unexpected }, null, 2),
);
await browser.close();
