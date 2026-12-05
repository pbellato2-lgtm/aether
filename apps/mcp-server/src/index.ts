#!/usr/bin/env node
import "dotenv/config";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  createAetherMcpServer,
  createHttpMemoryClient,
  resolveIdentity,
} from "@aether/mcp";

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(
      `${name} não está definido. Configure a variável de ambiente antes de iniciar o servidor MCP.`,
    );
  }
  return value;
}

async function main(): Promise<void> {
  const baseUrl = (process.env.AETHER_API_URL ?? "http://127.0.0.1:3210").trim();
  const apiKey = required("AETHER_API_KEY");
  const expectedWorkspace = process.env.AETHER_WORKSPACE_ID?.trim() || null;

  const identity = await resolveIdentity(baseUrl, apiKey);
  if (expectedWorkspace && expectedWorkspace !== identity.workspaceId) {
    throw new Error(
      "AETHER_WORKSPACE_ID não corresponde ao workspace da chave de API informada.",
    );
  }

  const client = createHttpMemoryClient({
    baseUrl,
    apiKey,
    workspaceId: identity.workspaceId,
  });
  const server = createAetherMcpServer(client, identity);
  const transport = new StdioServerTransport();

  const shutdown = async (): Promise<void> => {
    await server.close();
    process.exit(0);
  };
  process.once("SIGINT", () => void shutdown());
  process.once("SIGTERM", () => void shutdown());

  await server.connect(transport);
  process.stderr.write(
    `Aether MCP (STDIO) conectado à API ${baseUrl} no workspace ${identity.workspaceId}.\n`,
  );
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : "Erro desconhecido.";
  process.stderr.write(`Falha ao iniciar o Aether MCP: ${message}\n`);
  process.exit(1);
});
