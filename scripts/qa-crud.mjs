import { chromium } from "playwright";

const web = "http://localhost:5173";
const stamp = Date.now();
const memoryTitle = `QA memória ${stamp}`;
const projectName = `QA projeto ${stamp}`;
const report = { steps: [], errors: [], badResponses: [], cleanup: null };

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
await context.addInitScript(() => {
  localStorage.setItem("aether.onboarding.completed", "1");
});

function track(page) {
  page.on("console", (message) => {
    if (message.type() === "error") report.errors.push(`console: ${message.text()}`);
  });
  page.on("pageerror", (error) => report.errors.push(`pageerror: ${error.message}`));
  page.on("response", async (response) => {
    if (response.status() < 400 || !response.url().includes("/api/")) return;
    report.badResponses.push({
      status: response.status(),
      method: response.request().method(),
      url: response.url(),
      body: (await response.text().catch(() => "")).slice(0, 600),
    });
  });
}

const page = await context.newPage();
track(page);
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

async function step(name, fn) {
  try {
    await fn();
    report.steps.push({ step: name, ok: true });
  } catch (error) {
    report.steps.push({ step: name, ok: false, error: String(error).slice(0, 500) });
  }
}

await step("criar memória", async () => {
  await page.goto(`${web}/memories`, { waitUntil: "networkidle" });
  await page.waitForTimeout(900);
  await page.getByRole("button", { name: "Nova memória" }).first().click();
  await page
    .getByPlaceholder("Ex.: Decisão de arquitetura do índice vetorial")
    .fill(memoryTitle);
  await page
    .getByPlaceholder("Registre o fato, decisão, procedimento ou preferência que deve persistir entre agentes…")
    .fill("Memória criada pelo QA automatizado para validar o fluxo real de CRUD. Pode apagar.");
  await page.getByRole("button", { name: "Criar memória" }).click();
  await page.getByText("Memória criada").waitFor({ timeout: 15000 });
});

await step("buscar memória criada", async () => {
  await page.getByLabel("Buscar memórias").fill(memoryTitle);
  await page.getByText(memoryTitle).first().waitFor({ timeout: 15000 });
});

await step("abrir detalhe", async () => {
  await page.getByText(memoryTitle).first().click();
  await page.getByRole("dialog").waitFor({ timeout: 8000 });
  await page.getByRole("button", { name: "Fechar", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "hidden", timeout: 5000 });
});

await step("editar memória", async () => {
  await page
    .locator(".memory-row", { hasText: memoryTitle })
    .getByRole("button", { name: "Editar memória" })
    .click();
  const content = page.getByPlaceholder(
    "Registre o fato, decisão, procedimento ou preferência que deve persistir entre agentes…",
  );
  await content.fill(`${await content.inputValue()} Editado pelo QA.`);
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  await page.getByText("Memória atualizada").waitFor({ timeout: 15000 });
});

await step("lixeira e restauração", async () => {
  await page
    .locator(".memory-row", { hasText: memoryTitle })
    .getByRole("button", { name: "Mover para a lixeira" })
    .click();
  await page.getByRole("button", { name: "Mover para a lixeira" }).last().click();
  await page.getByText("Memória movida para a lixeira").waitFor({ timeout: 15000 });
  await page.getByRole("button", { name: "Lixeira", exact: true }).click();
  await page.getByText(memoryTitle).first().waitFor({ timeout: 15000 });
  await page
    .locator(".memory-row", { hasText: memoryTitle })
    .getByRole("button", { name: "Restaurar memória" })
    .click();
  await page.getByText("Memória restaurada").waitFor({ timeout: 15000 });
});

await step("criar projeto", async () => {
  await page.goto(`${web}/projects`, { waitUntil: "networkidle" });
  await page.waitForTimeout(800);
  await page.getByRole("button", { name: "Novo projeto" }).first().click();
  await page.getByLabel("Nome", { exact: true }).fill(projectName);
  await page.getByRole("button", { name: "Criar projeto" }).last().click();
  await page.getByText(projectName).first().waitFor({ timeout: 15000 });
});

await step("abrir projeto", async () => {
  await page.locator(".project-card", { hasText: projectName }).click();
  await page.getByRole("heading", { name: projectName }).waitFor({ timeout: 15000 });
});

await step("knowledge lista o projeto", async () => {
  await page.goto(`${web}/knowledge`, { waitUntil: "networkidle" });
  await page.waitForTimeout(3000);
  const options = await page
    .getByLabel("Filtrar por projeto")
    .locator("option")
    .allInnerTexts();
  if (!options.includes(projectName)) throw new Error("projeto ausente no filtro");
});

await step("filtro de projeto vazio tem saída", async () => {
  await page.getByLabel("Filtrar por projeto").selectOption({ label: projectName });
  await page.waitForTimeout(1600);
  await page
    .getByRole("heading", { name: "Este projeto ainda não tem memórias" })
    .waitFor({ timeout: 10000 });
  await page.getByRole("button", { name: "Ver todos os projetos" }).click();
  await page.locator(".ks-counts").waitFor({ timeout: 10000 });
});

// limpeza real via API com o mesmo contexto autenticado
report.cleanup = await page.evaluate(
  async ({ workspaceId, memoryTitle, projectName }) => {
    const csrf = document.cookie
      .split(";")
      .map((item) => item.trim())
      .find((item) => item.startsWith("aether_csrf="))
      ?.slice("aether_csrf=".length);
    const headers = {
      accept: "application/json",
      "x-csrf-token": decodeURIComponent(csrf ?? ""),
    };
    const result = { memories: [], project: null };
    for (const trashed of ["", "&trashed=true"]) {
      const listed = await (
        await fetch(
          `/api/v1/workspaces/${workspaceId}/memories?query=${encodeURIComponent(memoryTitle)}${trashed}&pageSize=50`,
          { headers, credentials: "same-origin" },
        )
      ).json();
      for (const memory of listed.items ?? []) {
        if (result.memories.some((item) => item.id === memory.id)) continue;
        await fetch(`/api/v1/memories/${memory.id}`, {
          method: "DELETE",
          headers,
          credentials: "same-origin",
        });
        const purge = await fetch(`/api/v1/memories/${memory.id}/purge`, {
          method: "DELETE",
          headers: { ...headers, "content-type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({ confirmation: "EXCLUIR" }),
        });
        result.memories.push({ id: memory.id, purge: purge.status });
      }
    }
    const projects = await (
      await fetch(`/api/v1/workspaces/${workspaceId}/projects`, {
        headers,
        credentials: "same-origin",
      })
    ).json();
    const project = projects.find((item) => item.name === projectName);
    if (project) {
      const purge = await fetch(`/api/v1/projects/${project.id}`, {
        method: "DELETE",
        headers: { ...headers, "content-type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ confirmation: "EXCLUIR" }),
      });
      result.project = { id: project.id, purge: purge.status };
    }
    return result;
  },
  { workspaceId: demoId, memoryTitle, projectName },
);

console.log(JSON.stringify(report, null, 2));
await browser.close();
