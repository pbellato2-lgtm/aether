# Fotos de divulgação do Aether

Capturas geradas a partir da aplicação real com Playwright em `1600 × 1000` (desktop, DPR 1.5) e `390 × 844` (mobile, DPR 1.5). Nenhuma tela foi montada à parte.

- As telas de **Visão geral**, **Knowledge Space**, **Projetos** e **Memórias** usam o workspace **Demonstração · Code Nexus** (23 memórias e 4 projetos sintéticos).
- As telas de **Integrações** e **Aparência** usam **My Aether Space**, com 12 provedores locais conectados.
- O catálogo marca 14 entradas locais como conectadas porque `llama.cpp` e `TabbyAPI` compartilham endpoint com `LocalAI` e `Text generation web UI`; o workspace mantém 12 registros.
- Nenhuma chave, token ou dado pessoal aparece nas imagens.

## Arquivos

| Arquivo | Tema | Uso sugerido |
| --- | --- | --- |
| `knowledge-space-light.png` | Claro | Hero do README, post de lançamento, Product Hunt |
| `knowledge-space-dark.png` | Escuro | Post de lançamento, comparação de temas |
| `knowledge-space-detail-light.png` | Claro | Mostrar o painel de memória e os detalhes |
| `knowledge-space-detail-dark.png` | Escuro | Mostrar o painel de memória e os detalhes |
| `overview-light.png` | Claro | Dashboard com métricas e memórias recentes |
| `overview-dark.png` | Escuro | Comparação de temas |
| `integrations-page.png` | Claro | Provedores de IA conectados no workspace |
| `integrations-catalog.png` | Claro | Catálogo com 40 opções e conexões locais marcadas |
| `integrations-providers.png` | Claro | Grade completa dos 12 provedores do workspace |
| `integrations-dark.png` | Escuro | Integrações no tema escuro |
| `appearance-light.png` | Claro | Preferências de tema, desempenho e movimento |
| `appearance-dark.png` | Escuro | Preferências no tema escuro |
| `mcp.png` | Claro | Servidor MCP, endpoint e configuração de clientes |
| `developers.png` | Claro | API REST, SDK TypeScript e snippets |
| `projects.png` | Claro | Projetos como contexto |
| `memories.png` | Claro | Lista de memórias com categorias e status |
| `mobile-overview.png` | Claro | Divulgação mobile |
| `mobile-knowledge.png` | Claro | Knowledge Space mobile |
| `mobile-integrations.png` | Claro | Integrações mobile |

## Formatos

- Desktop: `2400 × 1500` (16:10), exceto os recortes de catálogo/provedores (`1938 × 1289` e `1938 × 1256`).
- Mobile: `585 × 1266` (`mobile-overview` e `mobile-integrations`) e `585 × 1296` (`mobile-knowledge`).

## Regenerar

Com a API em `http://127.0.0.1:4000` e o Vite em `http://localhost:5173`:

```bash
node scripts/marketing.mjs
```

O script autentica no modo local, valida que o workspace de demonstração tem 23 memórias e que **My Aether Space** tem 12 provedores, e então grava as capturas neste diretório.
