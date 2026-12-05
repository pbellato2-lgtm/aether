import { chromium } from "playwright";

const web = "http://localhost:5173";
const report = { checks: [], errors: [] };

function check(name, ok, detail) {
  report.checks.push({ name, ok, detail });
}

const browser = await chromium.launch({
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"],
});
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
await context.addInitScript(() => {
  localStorage.setItem("aether.onboarding.completed", "1");
});
const page = await context.newPage();
page.on("console", (message) => {
  if (message.type() === "error") report.errors.push(`console: ${message.text()}`);
});
page.on("pageerror", (error) => report.errors.push(`pageerror: ${error.message}`));

await page.goto(`${web}/`, { waitUntil: "networkidle" });
await page.waitForTimeout(900);
const demoId = await page.evaluate(async () => {
  const response = await fetch("/api/v1/workspaces", {
    headers: { accept: "application/json" },
    credentials: "same-origin",
  });
  const workspaces = await response.json();
  return workspaces.find((workspace) => workspace.isDemo)?.id ?? null;
});
if (!demoId) throw new Error("workspace de demonstração ausente");
await page.evaluate((id) => localStorage.setItem("aether.workspace", id), demoId);
await page.goto(`${web}/knowledge`, { waitUntil: "networkidle" });
await page.waitForTimeout(4500);

check("canvas montado", (await page.locator(".knowledge-canvas canvas").count()) === 1);
const counts = (await page.locator(".ks-counts").innerText()).replace(/\s+/g, " ");
check("contagens do grafo", counts.includes("5 ilhas") && counts.includes("23 memórias"), counts);

// busca de memória
await page.getByLabel("Buscar memória no Knowledge Space").fill("Orbit");
await page.waitForTimeout(400);
const results = page.locator(".ks-search-results button");
check("busca retorna resultados", (await results.count()) > 0, `resultados: ${await results.count()}`);
if ((await results.count()) > 0) {
  const resultText = (await results.first().innerText()).replace(/\s+/g, " ");
  await results.first().click();
  await page.waitForTimeout(900);
  const panelTitle = await page.locator(".ks-panel h2").first().innerText().catch(() => "");
  check("seleção por busca abre painel", panelTitle.length > 0, { resultText, panelTitle });
  await page.getByRole("button", { name: "Fechar painel" }).click();
  await page.waitForTimeout(300);
  check("fechar painel", (await page.locator(".ks-panel").count()) === 0);
}

// seleção por clique em ilha
const viewerBox = await page.locator(".knowledge-viewer").boundingBox();
const spots = [
  [0.2, 0.56],
  [0.78, 0.65],
  [0.42, 0.38],
  [0.68, 0.4],
  [0.42, 0.86],
  [0.43, 0.68],
  [0.75, 0.52],
  [0.22, 0.5],
  [0.42, 0.31],
  [0.66, 0.31],
];
let islandTitle = "";
if (viewerBox) {
  for (const [fx, fy] of spots) {
    await page.mouse.click(viewerBox.x + viewerBox.width * fx, viewerBox.y + viewerBox.height * fy);
    await page.waitForTimeout(900);
    if ((await page.locator(".ks-panel").count()) > 0) {
      const panelType = await page
        .locator(".ks-panel-head")
        .first()
        .innerText()
        .catch(() => "");
      const title = (await page.locator(".ks-panel h2").first().innerText().catch(() => "")).trim();
      if (panelType.toUpperCase().includes("PROJETO") && title) {
        islandTitle = title;
        break;
      }
      await page.getByRole("button", { name: "Fechar painel" }).click();
      await page.waitForTimeout(300);
    }
  }
}
check("seleção por clique em ilha", islandTitle.length > 0, islandTitle);
if (islandTitle) {
  const hasButton = await page
    .getByRole("button", { name: /Abrir projeto|Ver memórias/ })
    .count();
  check("painel de projeto com ação", hasButton > 0);
  await page.getByRole("button", { name: "Fechar painel" }).click();
}

// filtros
const projectFilter = page.getByLabel("Filtrar por projeto");
await projectFilter.selectOption({ label: "Nimbus Agent" });
await page.waitForTimeout(1800);
const filteredCounts = (await page.locator(".ks-counts").innerText()).replace(/\s+/g, " ");
check("filtro por projeto", filteredCounts.includes("1 ilha") && filteredCounts.includes("7 memórias"), filteredCounts);
await projectFilter.selectOption({ label: "Todos os projetos" });
await page.waitForTimeout(1600);
const categoryFilter = page.getByLabel("Filtrar por categoria");
await categoryFilter.selectOption("decision");
await page.waitForTimeout(1600);
const categoryValue = await categoryFilter.inputValue();
await page.locator(".knowledge-viewer").screenshot({
  path: "C:/Users/bella/AppData/Local/Temp/opencode/shots/knowledge-category.png",
});
check("filtro por categoria", categoryValue === "decision");
await categoryFilter.selectOption("all");
await page.waitForTimeout(1600);

// qualidade
const quality = page.getByLabel("Qualidade do viewer");
await quality.selectOption("full");
await page.waitForTimeout(800);
const storedQuality = await page.evaluate(() => {
  const raw = localStorage.getItem("aether.appearance.v1");
  return raw ? JSON.parse(raw).viewerQuality : null;
});
check("qualidade persiste", storedQuality === "full", storedQuality);
await quality.selectOption("balanced");
await page.waitForTimeout(500);

// pausa / reset / teclado
await page.getByRole("button", { name: "Pausar movimento" }).click();
await page.waitForTimeout(200);
check(
  "pausar movimento",
  (await page.getByRole("button", { name: "Retomar movimento" }).count()) === 1,
);
await page.getByRole("button", { name: "Retomar movimento" }).click();
await page.getByRole("button", { name: "Restaurar câmera" }).click();
await page.waitForTimeout(1200);
await page.keyboard.press("Escape");
check("reset sem erro", report.errors.length === 0, report.errors.slice(0, 3));

// hover de memória por varredura
let hoverText = "";
if (viewerBox) {
  const zones = [
    [450, 540, 570, 670],
    [630, 680, 800, 790],
    [1070, 590, 1150, 680],
  ];
  outer: for (const [x0, y0, x1, y1] of zones) {
    for (let x = x0; x <= x1; x += 9) {
      for (let y = y0; y <= y1; y += 9) {
        await page.mouse.move(x, y);
        await page.waitForTimeout(18);
        const label = page.locator(".ks-hover-label");
        if ((await label.count()) > 0) {
          hoverText = (await label.innerText()).replace(/\s+/g, " ");
          break outer;
        }
      }
    }
  }
}
check("hover de casa", hoverText.length > 0, hoverText);

// fullscreen
await page.getByRole("button", { name: "Tela cheia" }).click();
await page.waitForTimeout(1000);
const fullscreenOn = await page.evaluate(() => Boolean(document.fullscreenElement));
check("entrar em tela cheia", fullscreenOn);
if (fullscreenOn) {
  await page.keyboard.press("Escape");
  await page.waitForTimeout(700);
  const fullscreenOff = await page.evaluate(() => !document.fullscreenElement);
  check("sair de tela cheia", fullscreenOff);
}

// mobile
const mobile = await browser.newContext({ viewport: { width: 390, height: 844 } });
await mobile.addInitScript((id) => {
  localStorage.setItem("aether.workspace", id);
  localStorage.setItem("aether.onboarding.completed", "1");
}, demoId);
const mpage = await mobile.newPage();
mpage.on("console", (message) => {
  if (message.type() === "error") report.errors.push(`mobile console: ${message.text()}`);
});
mpage.on("pageerror", (error) => report.errors.push(`mobile pageerror: ${error.message}`));
await mpage.goto(`${web}/knowledge`, { waitUntil: "networkidle" });
await mpage.waitForTimeout(4500);
const overflow = await mpage.evaluate(() => ({
  scrollWidth: document.documentElement.scrollWidth,
  innerWidth: window.innerWidth,
}));
check("mobile sem overflow horizontal", overflow.scrollWidth <= overflow.innerWidth + 1, overflow);
check("mobile tem canvas", (await mpage.locator(".knowledge-canvas canvas").count()) === 1);
check("mobile oculta filtros", !(await mpage.locator(".ks-filters").isVisible()));
await mpage.getByLabel("Buscar memória no Knowledge Space").fill("Atlas");
await mpage.waitForTimeout(400);
const mresults = mpage.locator(".ks-search-results button");
if ((await mresults.count()) > 0) {
  await mresults.first().click();
  await mpage.waitForTimeout(1200);
  const panel = mpage.locator(".ks-panel");
  const visible = await panel.isVisible().catch(() => false);
  const box = await panel.boundingBox().catch(() => null);
  check(
    "mobile painel cabe na tela",
    visible && Boolean(box) && box.y >= 0 && box.y + box.height <= 845 && box.width <= 391,
    box,
  );
} else {
  check("mobile busca com resultado", false);
}

console.log(JSON.stringify(report, null, 2));
await browser.close();
