# Relatório de testes

Data da execução: **05/12/2026**  
Ambiente: Windows, Node.js **v26.13.1**, npm **11.20.0**, Playwright **1.65.2**, Vitest **5.1.2**, Vite **8.4.1**.

## Resumo

| Verificação | Resultado |
| --- | --- |
| `npm run typecheck` | Passou, sem erros |
| `npm test` | 2 arquivos, 14 testes, todos passaram |
| `npm run build:api` | Passou (API, MCP e worker) |
| `npm run build:web` | Passou (aviso de chunk 3D > 500 kB) |
| `npm run db:migrate` | Passou em banco embarcado limpo |
| `qa-api.mjs` | Passou, incluindo MCP e cleanup |
| `qa-security.mjs` | Passou |
| `qa-features.mjs` | Passou |
| Catálogo + conexão em lote | Passou por API e UI; 40 entradas, 14 locais, 26 nuvem |
| `qa-ui.mjs` | 14 checks, 0 erros de console, 0 respostas >= 400 |
| `qa-pages.mjs` | 15 rotas, 0 erros, 0 respostas >= 400 |
| `qa-theme.mjs` | Passou, 0 erros |
| `qa-knowledge.mjs` | 19 checks, 0 erros |
| `qa-crud.mjs` | 9 etapas, 0 erros, cleanup 204 |
| `qa-remote.mjs` / `qa-remote-visual.mjs` | Passaram em execução anterior; não reexecutados nesta rodada |
| Screenshots | `qa-ui`, `qa-theme` e fluxo de catálogo |

## Build e tipagem

```text
npm run typecheck
> tsc -p tsconfig.json --noEmit
(sem saída — sucesso)
```

```text
npm run build:web
✓ 2951 modules transformed
apps/web/dist/assets/index-*.css   230.77 kB │ gzip:  44.16 kB
apps/web/dist/assets/index-*.js    689.65 kB │ gzip: 194.22 kB
apps/web/dist/assets/knowledge-canvas-*.js  956.24 kB │ gzip: 253.51 kB
✓ built in 0.91s
```

```text
npm run build:api
apps/api/dist/index.js         390.63 KB
apps/mcp-server/dist/index.js   40.88 KB
apps/worker/dist/index.js      389.71 KB
Build success
```

O aviso de chunk acima de 500 kB é não bloqueante e corresponde ao viewer 3D, carregado sob demanda.

## Testes unitários

```text
npm test
Test Files  2 passed (2)
Tests       14 passed (14)
Duration    491ms
```

Cobertura atual em `tests/security.test.ts`:

- `isLoopbackHostname` aceita loopback e rejeita hosts de rede/públicos;
- `isLoopbackProviderUrl` reconhece `localhost`, `127.0.0.0/8` e `::1`, e rejeita nuvem/LAN;
- `assertSafeProviderUrl` permite loopback para `openai_compatible`, bloqueia LAN privada sem `allowPrivateNetwork`, bloqueia metadados, credenciais na URL, protocolos não HTTP e URLs inválidas, inclusive endereços IPv4 mapeados em IPv6;
- hash e verificação de senha com Argon2id;
- formato, prefixo e hash de API keys;
- comparação em tempo constante;
- lista de senhas comuns.

Cobertura em `tests/knowledge-layout.test.ts`:

- cada memória gera uma casa com largura, profundidade, altura e telhado positivos;
- o piso da casa coincide com o topo da ilha e a posição fica dentro do raio da vila;
- a fachada aponta para fora do centro da ilha;
- o layout é determinístico e a importância amplia a construção;
- apenas relações `related` entre memórias existentes viram links.

## QA de API

`node scripts/qa-api.mjs` validou:

- `POST /api/v1/auth/local` → 200, workspace **My Aether Space**;
- sessão local com usuário e workspace corretos;
- visão geral com 0 memórias e 0 projetos no estado limpo;
- criação de projeto e memória;
- busca textual com 1 resultado;
- montagem de contexto com 1 memória e orçamento heurístico;
- atualização de memória para versão 2;
- criação de API key;
- MCP `initialize`, `tools/list` e `memory_search` → 200;
- MCP sem chave → 401;
- cleanup de memória, purge, projeto e chave → 204.

## QA de segurança

`node scripts/qa-security.mjs` validou:

| Verificação | Resultado |
| --- | --- |
| `Host: evil.example` | 403 |
| `POST /auth/local` com origem cruzada | 403 |
| Sessão local | 200 |
| `authRequired` no modo local | `false` |
| Mutação sem CSRF | 403 |
| Mutação com origem cruzada | 403 |
| Mutação válida | 200 |
| Headers `nosniff` e `strict-origin-when-cross-origin` | Presentes |

O teste de Host usa requisição HTTP bruta, porque clientes como `fetch`/curl normalizam o cabeçalho `Host`.

## QA de recursos

`node scripts/qa-features.mjs` validou:

- criação de projeto e memória de teste;
- exportação JSON de projeto com download real;
- conteúdo exportado contendo `aetherExport` e a memória marcadora;
- listagem de exportações;
- importação Markdown em dry-run (`preview`, 1 item);
- importação Markdown real (`completed`, 1 criado);
- listagem de imports;
- busca da memória importada;
- criação de provedor Ollama sem servidor;
- teste de conexão retornando `ok: false` com mensagem real;
- status `error` persistido no provedor;
- chave read-only: leitura 200, escrita 403;
- MCP negando `memory_write` sem escopo;
- chave de instância local com 5 escopos e MCP 200;
- cleanup de memórias, projeto, provedor e chaves.

## QA do catálogo e conexão em lote

O fluxo foi validado diretamente contra a API local e pela interface, com cleanup real ao final.

API (`POST /api/v1/workspaces/:workspaceId/providers/bulk`):

- 3 itens enviados: 1 provedor local novo, 1 duplicata do mesmo `kind + baseUrl` e 1 provedor de nuvem sem chave;
- resposta `200` com `connected: 1`, `skipped: 1`, `failed: 1`;
- provedor local criado com `hasApiKey: false`, URL preservada e status `unverified`;
- duplicata recusada com “Este endpoint já está conectado neste workspace.”;
- item de nuvem sem chave recusado com “Informe a API key do provedor.”;
- remoção do provedor de teste respondeu `204`.

Interface (`/integrations`):

- 40 cartões no catálogo; filtro **Locais** (sem chave) com 14 entradas, incluindo LiteLLM, e **Nuvem** com 26;
- busca por “gemini” reduz o catálogo a 1 cartão;
- seleção de vLLM exibe a barra fixa **Conectar selecionadas**;
- modal permite editar nome, URL, modelo, dimensões e capacidades;
- conexão de vLLM sem chave criou o provedor, exibiu “conectado” no resultado e no cartão e persistiu `chatModel` personalizado;
- OpenAI sem chave manteve o botão **Conectar** desabilitado e exibiu “Informe a API key para conectar.”;
- o provedor de teste foi removido via API ao final, deixando o workspace com 0 provedores;
- 0 erros de console e 0 respostas >= 400 durante o fluxo.

Screenshots geradas:

- `integrations-catalog.png`;
- `integrations-selection.png`;
- `integrations-bulk.png`;
- `integrations-catalog-dark.png`;
- `integrations-catalog-mobile.png`;
- `integrations-selection-mobile.png`;
- `integrations-bulk-mobile.png`.

## QA de UI

`node scripts/qa-ui.mjs` passou 14 verificações:

- onboarding na primeira execução;
- abertura local sem login;
- demonstração com 23 memórias;
- troca e persistência de tema;
- desempenho e qualidade do viewer;
- movimento reduzido;
- restauração de aparência;
- alternância de tema pela topbar;
- navegação para `/mcp`;
- Knowledge Space com canvas, busca e seleção;
- aba Aparência em Configurações;
- `/login` redirecionando no modo local;
- layout mobile;
- `prefers-reduced-motion`.

Resultado: `errors: []`, `badResponses: []`.

## Varredura de páginas

`node scripts/qa-pages.mjs` percorreu 15 rotas:

`/`, `/memories`, `/projects`, `/review`, `/recall`, `/graph`, `/knowledge`, `/data`, `/developers`, `/integrations`, `/mcp`, `/activity`, `/appearance`, `/settings`, `/system`.

Resultado:

- todas as rotas com heading principal;
- nenhum estado de erro;
- 0 erros de console;
- 0 erros de página;
- 0 respostas HTTP >= 400;
- `/login` no modo local redirecionou para `/`.

## QA de tema e aparência

`node scripts/qa-theme.mjs` validou:

- tema escuro aplicado e persistido em `aether.theme`;
- retorno ao tema claro pela topbar;
- qualidade do viewer 3D em `full` persistida em `aether.appearance.v1`;
- movimento reduzido aplicado;
- reset para `balanced` / `balanced` / `system`;
- botão primário branco sobre azul `rgb(95, 124, 240)`;
- 0 erros de console.

## QA do Knowledge Space

`node scripts/qa-knowledge.mjs` passou 19 checks:

- canvas 3D montado;
- contagens reais: **5 ilhas, 23 memórias, 0 relações**;
- busca de memória com resultado;
- seleção por busca abrindo o painel;
- fechamento do painel;
- seleção por clique em ilha;
- painel de projeto com ação;
- filtro por projeto: **1 ilha, 7 memórias**;
- filtro por categoria;
- qualidade do viewer persistida;
- pausa e retomada;
- reset de câmera sem erro;
- hover de casa com label de categoria;
- entrada e saída de tela cheia;
- mobile sem overflow horizontal;
- canvas no mobile;
- filtros ocultos no mobile;
- painel mobile dentro da tela.

O projeto **Nimbus Agent** tem 8 memórias no projeto, mas o viewer mostra 7 porque a consulta do grafo inclui apenas memórias com status `active`; a memória em `needs_review` não entra na cena.

## QA de CRUD pela interface

`node scripts/qa-crud.mjs` passou 9 etapas:

- criar memória;
- buscar a memória criada;
- abrir o detalhe;
- editar a memória;
- mover para a lixeira e restaurar;
- criar projeto;
- abrir o projeto;
- confirmar o projeto no filtro do Knowledge Space;
- filtrar um projeto vazio e sair pelo botão **Ver todos os projetos**.

Resultado: `errors: []`, `badResponses: []`. Cleanup real via API:

```text
memória purge 204
projeto purge 204
```

## Migrações

```text
AETHER_DATA_DIR=.data-migrate-test npm run db:migrate
{
  "database": "embedded",
  "applied": ["001_initial.sql"],
  "skipped": []
}
```

O diretório temporário foi removido após a verificação.

## Screenshots

As capturas atuais em `docs/screenshots` foram geradas pelos QAs e pelo fluxo de catálogo:

- `qa-ui.mjs`: onboarding, overview populada, aparência reduzida, overview escura/clara, MCP, Knowledge Space desktop, Configurações · Aparência, mobile (overview, menu, Knowledge, aparência);
- `qa-theme.mjs`: aparência escura e preferências;
- fluxo de catálogo: `integrations-catalog.png`, `integrations-selection.png`, `integrations-bulk.png`, `integrations-catalog-dark.png`, `integrations-catalog-mobile.png`, `integrations-selection-mobile.png` e `integrations-bulk-mobile.png`.

O script temporário do fluxo de catálogo foi removido após a execução; as capturas permanecem como evidência.

O script antigo de screenshots e as capturas do design anterior (`*-mystic`, `graph-desktop`, `overview-desktop` etc.) foram removidos para não manter evidência enganosa. As capturas do modo remoto também foram removidas porque eram do design anterior e o fluxo remoto não foi reexecutado nesta rodada.

## Limpeza de dados de QA

Após os testes:

- workspace local padrão **My Aether Space**: 0 memórias, 0 projetos, 0 provedores;
- demonstração **Demonstração · Code Nexus**: 23 memórias, 4 projetos, 5 ilhas no viewer e 11 itens de revisão;
- recursos criados por QA (memórias, projetos, exports/imports, provedores de teste e API keys) foram removidos via API com respostas 204.

O QA de CRUD criou e removeu memória e projeto, mas deixou eventos de atividade na demonstração. Por isso, a demo foi recriada após os testes de CRUD; os QAs de UI, tema e Knowledge foram reexecutados contra o novo workspace. A atividade atual contém apenas o evento de criação da demo e as memórias de seed.

## Modo remoto (execução anterior)

Em execução anterior, uma API remota isolada em `127.0.0.1:4100` validou:

- `deploymentMode: remote`, `authRequired: true`, `localWorkspaceName: null`;
- `POST /api/v1/auth/local` → 404;
- sessão anônima → 401;
- registro → 201 e workspace com papel `owner`;
- login válido → 200; login inválido → 401;
- exclusão de conta → 204 e sessão subsequente → 401;
- UI de login e overview remotos com 0 erros de página.

Essa execução não foi repetida nesta rodada porque exigia subir uma segunda API e banco isolado. O caminho remoto continua fora do fluxo local padrão.

## Limitações e riscos não cobertos

- Docker, PostgreSQL externo e Ollama real não estão instalados nesta máquina. O teste de Ollama cobre o caminho de falha real e a persistência de status, não uma conexão bem-sucedida.
- SMTP não está configurado; recuperação de senha e verificação de e-mail não foram testadas de ponta a ponta.
- RLS (Row Level Security) não está implementada; o isolamento é aplicado na camada de serviços/repositórios.
- O modo remoto foi testado em HTTP local; TLS, proxy reverso e cookies `Secure` reais dependem do deploy.
- Não há testes de regressão visual por pixel; as screenshots são evidência manual.
- A conexão em lote cria provedores como `unverified` e não testa as chaves; a validação real é manual pelo botão **Testar**.
- O chunk 3D excede 500 kB e gera aviso do Vite; não bloqueia a entrega.

## Reprodução

Com API em `127.0.0.1:4000` e Vite em `localhost:5173`:

```bash
npm run typecheck
npm test
npm run build:api
npm run build:web
npm run db:migrate
node scripts/qa-api.mjs
node scripts/qa-security.mjs
node scripts/qa-features.mjs
node scripts/qa-pages.mjs
node scripts/qa-ui.mjs
node scripts/qa-theme.mjs
node scripts/qa-knowledge.mjs
node scripts/qa-crud.mjs
```

O modo remoto exige uma API separada. O build web é servido pela própria API:

```powershell
npm run build:web
$env:AETHER_DEPLOYMENT_MODE="remote"
$env:PORT="4100"
$env:HOST="127.0.0.1"
$env:AETHER_DATA_DIR="...\.data-remote"
$env:AETHER_PUBLIC_URL="http://localhost:4100"
node apps/api/dist/index.js
```

Em outro terminal:

```powershell
node scripts/qa-remote.mjs
node scripts/qa-remote-visual.mjs
```
