import assert from "node:assert/strict";
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";

const web = "http://localhost:5173";
const out = "docs/screenshots";
await mkdir(out, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
await context.addInitScript(() => {
  localStorage.setItem("aether.onboarding.completed", "1");
});
const page = await context.newPage();
const errors = [];
page.on("console", (message) => {
  if (message.type() === "error") errors.push(message.text());
});
page.on("pageerror", (error) => errors.push(error.message));

await page.goto(web, { waitUntil: "networkidle" });
await page.waitForTimeout(900);
const switcher = page.locator(".workspace-switcher select");
if (await switcher.count()) {
  await switcher.selectOption({
    label: "Demonstração · Code Nexus (demonstração)",
  });
  await page.waitForTimeout(1200);
}

await page.goto(`${web}/appearance`, { waitUntil: "networkidle" });
await page.waitForTimeout(500);
const themeGroup = page.locator('[aria-label="Tema da interface"]');
await themeGroup.getByRole("radio", { name: /Escuro/ }).click();
await page.waitForTimeout(600);
let state = await page.evaluate(() => ({
  theme: document.documentElement.dataset.theme,
  storedTheme: localStorage.getItem("aether.theme"),
}));
assert.equal(state.theme, "dark");
assert.equal(state.storedTheme, "dark");
await page.screenshot({ path: `${out}/appearance-dark.png`, fullPage: true });

await page.goto(web, { waitUntil: "networkidle" });
await page.waitForTimeout(900);
await page.screenshot({ path: `${out}/overview-dark.png`, fullPage: true });
const buttonStyle = await page.locator(".button-primary").first().evaluate((element) => {
  const style = getComputedStyle(element);
  return { color: style.color, background: style.backgroundColor };
});
console.log(JSON.stringify({ buttonStyle }, null, 2));

await page.getByRole("button", { name: /Ativar tema claro/ }).click();
await page.waitForTimeout(600);
state = await page.evaluate(() => ({
  theme: document.documentElement.dataset.theme,
  storedTheme: localStorage.getItem("aether.theme"),
}));
assert.equal(state.theme, "light");
assert.equal(state.storedTheme, "light");
await page.screenshot({ path: `${out}/overview-light.png`, fullPage: true });

await page.goto(`${web}/appearance`, { waitUntil: "networkidle" });
await page.waitForTimeout(500);
const qualityGroup = page.locator(".settings-section", { hasText: "Qualidade do viewer 3D" });
await qualityGroup.getByRole("radio", { name: /Completo/ }).click();
await page.waitForTimeout(400);
const motionGroup = page.locator(".settings-section", { hasText: "Movimento" });
await motionGroup.getByRole("radio", { name: /Reduzido/ }).click();
await page.waitForTimeout(500);
state = await page.evaluate(() => ({
  viewer: document.documentElement.dataset.aetherViewer,
  motion: document.documentElement.dataset.aetherMotion,
  stored: JSON.parse(localStorage.getItem("aether.appearance.v1") ?? "{}"),
}));
assert.equal(state.viewer, "full");
assert.equal(state.motion, "reduced");
assert.equal(state.stored.viewerQuality, "full");
assert.equal(state.stored.motion, "reduced");
await page.screenshot({ path: `${out}/appearance-preferences.png`, fullPage: true });

await page.getByRole("button", { name: "Restaurar padrões" }).click();
await page.waitForTimeout(600);
state = await page.evaluate(() => ({
  performance: document.documentElement.dataset.aetherPerformance,
  viewer: document.documentElement.dataset.aetherViewer,
  motion: document.documentElement.dataset.aetherMotion,
  stored: JSON.parse(localStorage.getItem("aether.appearance.v1") ?? "{}"),
}));
assert.equal(state.performance, "balanced");
assert.equal(state.viewer, "balanced");
assert.equal(state.motion, "full");
assert.equal(state.stored.viewerQuality, "balanced");
assert.equal(state.stored.motion, "system");

assert.deepEqual(errors, [], "erros de console ou de página");
console.log(JSON.stringify({ ok: true, errors }, null, 2));
await browser.close();
