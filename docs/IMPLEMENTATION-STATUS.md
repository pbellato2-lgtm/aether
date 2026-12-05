# Status de implementação

Atualizado em **05/12/2026**.

## Visão geral

O redesign premium, o viewer 3D real e o Knowledge Space baseado em dados estão implementados e validados. A engine de memória, o banco, a API, o MCP, o SDK, os provedores, a importação/exportação, as permissões, o histórico e as configurações existentes foram preservados.

O estado final do workspace local padrão **My Aether Space** é limpo:

- 0 memórias;
- 0 projetos.

A demonstração **Demonstração · Code Nexus** permanece populada com 23 memórias, 4 projetos, 5 ilhas no viewer e 11 itens de revisão. As conexões exibidas vêm das relações reais retornadas pela API; a demo atual não possui relações explícitas entre memórias.

## Requisitos

| Requisito | Status | Evidência |
| --- | --- | --- |
| Interface clara, minimalista e premium | Implementado | `styles/premium.css`, screenshots |
| Uma única cor de destaque e superfícies com hairlines | Implementado | Tokens `--accent`, `--border`; sem vidro no conteúdo |
| Tipografia Geist e Geist Mono | Implementado | `main.tsx`, `premium.css`; pacotes antigos removidos |
| Sidebar com sete destinos principais | Implementado | `components/layout.tsx` |
| Páginas secundárias por rota e command palette | Implementado | Revisão, Recall, Dados, MCP, Atividade, Aparência, Sistema |
| Dashboard com dados reais | Implementado | `pages/overview.tsx`, QA UI |
| Viewer 3D real com Three.js, R3F e Drei | Implementado | `components/knowledge-canvas.tsx` |
| Projetos como ilhas e memórias como casas | Implementado | `lib/knowledge.ts`, `IslandBuildings`, QA Knowledge |
| Relações reais como conexões | Implementado | `LinkField`, endpoint de grafo da API |
| Ilhas low-poly com rochas, vegetação e detritos | Implementado | `Island`, `Tree`, geometrias geradas |
| Céu, estrelas, lua, aurora, nuvens e névoa | Implementado | `SkyDome`, `Stars`, `Moon`, `Aurora`, `CloudField` |
| Iluminação e sombras por qualidade | Implementado | `Scene`, `QUALITY` |
| Câmera com damping, zoom, pan e reset animado | Implementado | `CameraRig`, `OrbitControls` |
| Seleção por clique e hover de casa | Implementado | `IslandBuildings`, `.ks-hover-label` |
| Busca, filtros por projeto e categoria | Implementado | `pages/knowledge.tsx`, QA Knowledge |
| Painel de detalhe com ações reais | Implementado | `.ks-panel` |
| Qualidade do viewer persistida | Implementado | `aether.appearance.v1`, QA UI/Knowledge |
| Pausa, reset e tela cheia | Implementado | Toolbar do viewer; `Esc` fecha painel e fullscreen |
| Fallback 2D sem WebGL | Implementado | `KnowledgeFallback` |
| Responsivo em desktop, notebook e mobile | Implementado | QA UI, QA Knowledge, screenshots |
| Estado vazio de workspace e de projeto filtrado | Implementado | `knowledge-empty`, saída para todos os projetos |
| Contagens pluralizadas | Implementado | “1 ilha”, “1 memória”, “1 relação” |
| Tema claro/escuro e preferências | Implementado | `/appearance`, Configurações, topbar |
| `prefers-reduced-motion` | Implementado | QA UI, QA Theme |
| Modo local sem login | Implementado | QA UI, QA API, QA Security |
| Catálogo de 40 provedores com busca, filtros e estado conectado | Implementado | `lib/provider-catalog.ts`, `provider-catalog-panel.tsx` |
| Conexão de várias IAs em uma única operação | Implementado | `POST /api/v1/workspaces/:workspaceId/providers/bulk`, `ProviderService.createMany` |
| Provedores locais em loopback sem API key | Implementado | `url-safety.ts`, `openai.ts`, `ProviderService` |
| Engine, banco, busca, projetos, MCP, API e SDK preservados | Implementado | QA API/Features; nenhuma tabela removida |
| MCP HTTP e chave de instância local | Implementado | QA API/Features |
| TypeScript strict e Apache-2.0 | Implementado | `tsconfig.json`, `package.json`, build |
| Documentação coerente com o design atual | Implementado | `README.md`, `docs/*` |

## Backend local

- `AppConfig.deploymentMode` com default `local`.
- `AETHER_LOCAL_WORKSPACE_NAME` com default `My Aether Space`.
- `localWorkspaceId` fixo: `a7e3f2c8-4b19-4f6d-8e2a-6c5d7b9a1e20`.
- `AuthService.ensureLocalIdentity()` cria/reutiliza usuário e workspace.
- `POST /api/v1/auth/local` valida loopback e emite cookies/CSRF.
- `GET /api/v1/auth/session` prioriza o workspace local.
- Rotas de login/cadastro/recuperação/verificação/convites/exclusão usam `remoteOnly`.
- `buildApp` valida `Host` loopback e origem das mutações.
- `InstanceMeta` expõe `deploymentMode`, `authRequired` e `localWorkspaceName`.

## Catálogo de provedores e conexão em lote

- O catálogo tipado em `apps/web/src/lib/provider-catalog.ts` tem **40 entradas**: 14 sem exigência de chave (incluindo LiteLLM) e 26 que exigem chave (nuvem, laboratório ou gateway).
- Cada entrada declara `kind`, URL base, modelos, dimensões de embedding, capacidades, categoria, documentação e se exige chave.
- A maioria usa o adaptador `openai_compatible` já existente; nenhuma migration ou novo `ProviderKind` foi necessária.
- O painel em `/integrations` oferece busca, filtros (Todos, Locais, Nuvem, Chat, Embeddings), seleção múltipla e estado **conectado** derivado dos provedores reais do workspace.
- Com ao menos um item selecionado, uma barra fixa renderizada via portal oferece **Conectar selecionadas**. No mobile ela permanece dentro da viewport.
- O modal em lote permite editar nome, URL, modelos, dimensões e capacidades por provedor, exige chave apenas para entradas de nuvem e valida cada item antes do envio.
- `POST /api/v1/workspaces/:workspaceId/providers/bulk` é create-only, aceita de 1 a 40 itens e retorna `connected`, `skipped` ou `failed` por item.
- Duplicatas são detectadas por `kind + baseUrl` normalizado; a mesma URL em outro kind não é considerada duplicata.
- O endpoint responde `200` mesmo com falhas parciais; o resultado por item informa o motivo.
- As conexões são criadas como `unverified`. O teste real continua manual pelo botão **Testar** do cartão do provedor.
- Provedores `openai_compatible` em loopback podem ser criados e usados sem chave. `openai`, `anthropic` e `gemini` continuam exigindo chave.
- Loopback (`localhost`, `127.0.0.0/8`, `::1`) é permitido para qualquer kind. LAN privada continua bloqueada sem `AETHER_ALLOW_PRIVATE_PROVIDER_URLS`; endereços de metadados são sempre bloqueados.

## Frontend

- `AppProvider` carrega meta, cria sessão local e expõe `isLocal`, `bootError` e `retryBoot`.
- `api.ts` recupera sessão local automaticamente em 401.
- Rotas de auth são restritas por `RemoteOnly`.
- `premium.css` é carregado por último e substitui a linguagem visual anterior sem remover classes existentes.
- Tema claro é o padrão; o escuro é aplicado por `data-theme="dark"`.
- A topbar alterna o tema e informa o estado da instância.
- A command palette (`Ctrl/Cmd + K`) mantém acesso às páginas fora da sidebar.
- `OnboardingOverlay` é opcional, persistido em `aether.onboarding.completed`.

## Knowledge Space

- `lib/knowledge.ts` transforma `GraphData` em uma cena determinística de ilhas, memórias e links.
- O layout posiciona projetos em um anel ao redor do centro e distribui as memórias em vila sobre o topo de cada ilha, com ângulo dourado e semente determinística; o mesmo workspace sempre gera a mesma cena.
- `knowledge-canvas.tsx` é importado com `lazy()` e gera o chunk `knowledge-canvas`.
- `IslandBuildings` usa `InstancedMesh` para corpo, telhado, porta, janela, chaminé e hit testing. O perfil da categoria define largura, profundidade, altura e telhado; a importância define o porte.
- Casas ficam no chão e são orientadas para fora do centro. Ilhas com três ou mais memórias ganham praça central com lanterna; com quatro ou mais, um caminho em anel. As árvores ocupam a borda.
- Busca e filtros escurecem construções que não correspondem; hover e seleção ampliam levemente a casa. A seleção adiciona anel no chão, luz pontual e marcador sobre o telhado.
- `LinkField` desenha apenas relações reais e ancora as linhas no topo das casas; a seleção destaca as conexões do item.
- Labels de ilha usam `CanvasTexture` e `Sprite`, sem `Html` do Drei.
- O viewer detecta WebGL e cai para o fallback 2D quando indisponível.
- O mobile usa câmera mais aberta, oculta labels de ilha e lua, rebaixa `full` para `balanced` e mantém o painel dentro da tela.
- Filtro de projeto sem memórias não prende o usuário: o estado vazio oferece criar memória e voltar a todos os projetos.

## Aparência

- Tema Claro/Escuro.
- Desempenho da interface: Economia, Equilibrado, Completo.
- Qualidade do viewer 3D: Economia, Equilibrado, Completo.
- Movimento: Seguir o sistema, Reduzido, Completo.
- Persistência em `aether.theme` e `aether.appearance.v1`.
- Reset restaura `balanced`, `balanced` e `system`.
- `prefers-reduced-motion` é respeitado mesmo quando a preferência é “Seguir o sistema”.

## MCP

- HTTP stateless em `POST /mcp`.
- API key com escopos; Bearer token obrigatório.
- `POST /api/v1/workspaces/:workspaceId/api-keys/local` gera a chave de instância local.
- A chave tem os 5 escopos, é exibida uma única vez, revoga a anterior ao gerar outra e funciona no MCP HTTP.
- Página `/mcp` inclui o painel **Chave de instância local** e snippet pronto.
- STDIO continua disponível via `apps/mcp-server`.

## Segurança

- Loopback por padrão.
- Loopback permitido para qualquer kind de provedor; LAN privada exige `AETHER_ALLOW_PRIVATE_PROVIDER_URLS`.
- Endereços de metadados (`169.254.169.254`, `100.100.100.200`) são sempre bloqueados, inclusive em IPv4 mapeado para IPv6.
- Provedores remotos exigem HTTPS em produção.
- Validação de `Host` e `Origin`.
- CSRF em mutações.
- Cookies `HttpOnly`/`SameSite=Lax`.
- Headers `nosniff` e `strict-origin-when-cross-origin`.
- CSP restritiva.
- Rate limit global configurável.
- Nenhuma administração exposta no modo local.

## Qualidade

Execução final em 05/12/2026:

- `npm run typecheck`: passou.
- `npm test`: 2 arquivos, 14 testes, todos passaram.
- `npm run build:api`: passou; API 390,63 kB, MCP 40,88 kB e worker 389,71 kB.
- `npm run build:web`: passou; CSS 230,77 kB (44,16 kB gzip), main 689,65 kB (194,22 kB gzip) e `knowledge-canvas` 956,24 kB (253,51 kB gzip).
- `qa-api.mjs`: passou, incluindo MCP e cleanup.
- `qa-security.mjs`: passou.
- `qa-features.mjs`: passou, incluindo exportação, importação, provedor Ollama e escopos.
- Fluxo de catálogo e conexão em lote: validado por API e UI, incluindo duplicata, item sem chave e provedor local sem chave.
- `qa-ui.mjs`: 14 checks, 0 erros de console e 0 respostas >= 400.
- `qa-pages.mjs`: 15 rotas, 0 erros e 0 respostas >= 400.
- `qa-theme.mjs`: passou, 0 erros.
- `qa-knowledge.mjs`: 19 checks, 0 erros.
- `qa-crud.mjs`: 9 etapas, 0 erros e cleanup 204.
- `qa-remote.mjs` e `qa-remote-visual.mjs`: já passaram em API remota isolada em execução anterior; não foram reexecutados nesta rodada.

O aviso de chunk acima de 500 kB permanece e é esperado pelo chunk 3D sob demanda.

## Arquivos relevantes

- `apps/web/src/components/knowledge-canvas.tsx`
- `apps/web/src/pages/knowledge.tsx`
- `apps/web/src/lib/knowledge.ts`
- `apps/web/src/pages/overview.tsx`
- `apps/web/src/pages/appearance.tsx`
- `apps/web/src/app/appearance.tsx`
- `apps/web/src/app/state.tsx`
- `apps/web/src/components/layout.tsx`
- `apps/web/src/components/memory.tsx`
- `apps/web/src/lib/provider-catalog.ts`
- `apps/web/src/components/provider-catalog-panel.tsx`
- `apps/web/src/pages/integrations.tsx`
- `apps/api/src/services/providers.ts`
- `apps/api/src/routes/providers.ts`
- `packages/providers/src/url-safety.ts`
- `packages/providers/src/openai.ts`
- `packages/core/src/types.ts`
- `packages/core/src/schemas.ts`
- `apps/web/src/styles/premium.css`
- `apps/web/src/main.tsx`
- `apps/api/src/services/demo.ts`
- `apps/api/src/routes/demo.ts`
- `scripts/qa-api.mjs`
- `scripts/qa-security.mjs`
- `scripts/qa-features.mjs`
- `scripts/qa-ui.mjs`
- `scripts/qa-pages.mjs`
- `scripts/qa-theme.mjs`
- `scripts/qa-knowledge.mjs`
- `scripts/qa-crud.mjs`
- `scripts/qa-remote.mjs`
- `scripts/qa-remote-visual.mjs`
- `README.md`
- `docs/REDESIGN-REPORT.md`
- `docs/TEST-REPORT.md`

## Limitações e pendências reais

1. **RLS não implementada.** O isolamento por workspace é aplicado nos serviços/repositórios, não por Row Level Security no PostgreSQL.
2. **Docker/PostgreSQL externo não testados nesta máquina.** O caminho `DATABASE_URL` existe, mas não foi validado contra um PostgreSQL real.
3. **Ollama real não testado.** O QA cobre a falha de conexão e o status persistido; não há servidor Ollama instalado.
4. **SMTP não configurado.** Recuperação de senha e verificação de e-mail não foram testadas de ponta a ponta.
5. **TLS/proxy reverso não testados.** O modo remoto foi validado em HTTP local.
6. **Sem regressão visual por pixel.** As screenshots são geradas por Playwright e verificadas manualmente.
7. **Bundle web acima de 500 kB.** O chunk 3D é carregado sob demanda, mas o Vite ainda emite aviso.
8. **Conexão em lote não testa as chaves.** As entradas são criadas como `unverified`; a validação real depende do botão **Testar** em cada cartão.

## Próximos passos recomendados

- Implementar RLS no PostgreSQL e testes de isolamento multi-tenant.
- Adicionar teste de integração com PostgreSQL real e Docker Compose.
- Adicionar teste de conexão bem-sucedida com Ollama.
- Configurar SMTP em staging e testar recuperação/verificação.
- Adicionar regressão visual por pixel para os temas claro/escuro e mobile.
- Avaliar compressão adicional ou subdivisão do chunk 3D.
