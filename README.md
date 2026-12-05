# Aether

<p align="center">
  <img src="docs/marketing/knowledge-space-light.png" alt="Knowledge Space do Aether: projetos como ilhas e memórias como casas em uma cena 3D" width="100%" />
</p>

<p align="center">
  <strong>Memória universal para agentes de IA.</strong><br />
  Memórias, projetos, relações e contexto em um workspace pesquisável — com API REST, SDK TypeScript e servidor MCP.
</p>

<p align="center">
  <img alt="Licença Apache-2.0" src="https://img.shields.io/badge/licen%C3%A7a-Apache--2.0-blue" />
  <img alt="Node.js 22 ou superior" src="https://img.shields.io/badge/node-%3E%3D22-339933" />
  <img alt="Self-hosted" src="https://img.shields.io/badge/deploy-self--hosted-6b46c1" />
  <img alt="Open source" src="https://img.shields.io/badge/open%20source-sim-22c55e" />
</p>

O Aether é uma infraestrutura open source de memória compartilhada para agentes de IA. Em vez de espalhar contexto entre prompts, arquivos e conversas, você mantém um acervo versionado e pesquisável que qualquer agente compatível com MCP pode consultar.

A interface é self-hosted e usa uma direção visual própria: superfícies claras, tipografia **Geist**, um único acento e um viewer 3D real. Projetos aparecem como ilhas, memórias como casas e construções nas vilas, e as relações registradas no banco viram conexões. Nenhum asset, textura, modelo ou logo de Minecraft/The Aether é usado.

## Galeria

### Visão geral

<table>
  <tr>
    <td width="50%">
      <img src="docs/marketing/overview-light.png" alt="Visão geral do Aether no tema claro" />
      <p align="center"><sub>Tema claro</sub></p>
    </td>
    <td width="50%">
      <img src="docs/marketing/overview-dark.png" alt="Visão geral do Aether no tema escuro" />
      <p align="center"><sub>Tema escuro</sub></p>
    </td>
  </tr>
</table>

### Knowledge Space

<p align="center">
  <img src="docs/marketing/knowledge-space-detail-light.png" alt="Memória selecionada no Knowledge Space, com painel de detalhe e ilhas 3D" width="100%" />
</p>

O viewer 3D é navegável: arraste para orbitar, use scroll para zoom, clique para selecionar e `Esc` para fechar o painel. A cena é gerada a partir dos dados reais do workspace, com casas por categoria, praças, caminhos e conexões.

### Integrações

<table>
  <tr>
    <td width="50%">
      <img src="docs/marketing/integrations-page.png" alt="Provedores de IA conectados no workspace" />
      <p align="center"><sub>Provedores do workspace</sub></p>
    </td>
    <td width="50%">
      <img src="docs/marketing/integrations-catalog.png" alt="Catálogo com 40 opções de provedores e conexões locais marcadas" />
      <p align="center"><sub>Catálogo de provedores</sub></p>
    </td>
  </tr>
</table>

### Aparência

<table>
  <tr>
    <td width="50%">
      <img src="docs/marketing/appearance-light.png" alt="Preferências de aparência no tema claro" />
      <p align="center"><sub>Claro</sub></p>
    </td>
    <td width="50%">
      <img src="docs/marketing/appearance-dark.png" alt="Preferências de aparência no tema escuro" />
      <p align="center"><sub>Escuro</sub></p>
    </td>
  </tr>
</table>

### Agentes e API

<table>
  <tr>
    <td width="50%">
      <img src="docs/marketing/mcp.png" alt="Página de Servidores MCP do Aether" />
      <p align="center"><sub>Servidor MCP</sub></p>
    </td>
    <td width="50%">
      <img src="docs/marketing/developers.png" alt="Página de Desenvolvedores com exemplos de API e SDK" />
      <p align="center"><sub>API REST e SDK</sub></p>
    </td>
  </tr>
</table>

### Mobile

<table>
  <tr>
    <td width="33%"><img src="docs/marketing/mobile-overview.png" alt="Visão geral do Aether no mobile" /></td>
    <td width="33%"><img src="docs/marketing/mobile-knowledge.png" alt="Knowledge Space no mobile" /></td>
    <td width="33%"><img src="docs/marketing/mobile-integrations.png" alt="Integrações no mobile" /></td>
  </tr>
</table>

As fotos acima foram geradas a partir da aplicação real. O pacote completo, com telas de projetos, memórias, temas e variações, está em [`docs/marketing/`](docs/marketing/).

## Recursos

- **Memória versionada:** texto, categoria, projeto, tags, fixação, histórico e estado de revisão.
- **Busca híbrida:** combina busca textual com embeddings quando um provedor está configurado.
- **Projetos como contexto:** agrupe memórias por iniciativa e transfira contexto consolidado entre agentes.
- **Knowledge Space 3D:** ilhas, vilas, casas e conexões reais em uma cena Three.js navegável, com fallback 2D acessível.
- **MCP nativo:** ferramentas e recursos para Claude Code, OpenCode, Cursor e clientes compatíveis.
- **Provedores flexíveis:** 40 opções entre servidores locais, laboratórios, nuvens e gateways; locais em loopback não exigem chave.
- **Self-hosted de verdade:** PGlite no desenvolvimento, PostgreSQL + pgvector em produção, sem dependência de SaaS.
- **Aparência configurável:** tema claro/escuro, desempenho, qualidade do viewer e preferência de movimento.

## Stack

- **API:** Fastify 5, Zod, TypeScript strict
- **Banco:** PGlite embarcado no desenvolvimento/testes; PostgreSQL + pgvector em produção
- **Web:** React 19, Vite, React Router, TanStack Query
- **Viewer 3D:** Three.js 0.187, React Three Fiber 9 e Drei 10, carregado sob demanda
- **MCP:** SDK oficial `@modelcontextprotocol/sdk`
- **Monorepo:** npm workspaces (`apps/*`, `packages/*`)

## Requisitos

- Node.js 22 ou superior
- npm 10 ou superior

## Início rápido (modo local)

```bash
npm install
npm run dev
```

Abra `http://localhost:5173`.

No modo local:

- não existe tela de login, cadastro ou recuperação de senha;
- o workspace **My Aether Space** é criado automaticamente e persistido no banco;
- a API escuta apenas `127.0.0.1` por padrão;
- o onboarding é opcional e pode ser pulado;
- o tema claro é o padrão;
- a demonstração **Demonstração · Code Nexus** pode ser carregada pelo estado vazio da visão geral.

O banco embarcado fica em `.data/pglite`. Para começar do zero, pare a API e remova `.data/` (isso apaga os dados locais).

## Modos de execução

| Modo | Autenticação | Escuta padrão | Uso |
| --- | --- | --- | --- |
| `local` (padrão) | Automática, sem formulário | `127.0.0.1` | Uso pessoal na mesma máquina |
| `remote` | Obrigatória (sessão/cookies) | `0.0.0.0` | Instância exposta na rede ou internet |

### Ativar o modo remoto

```bash
AETHER_DEPLOYMENT_MODE=remote \
HOST=0.0.0.0 \
AETHER_PUBLIC_URL=https://aether.example.com \
AETHER_ENCRYPTION_KEY=<chave-de-32-bytes> \
npm run start
```

Em produção:

- use HTTPS e um proxy reverso com TLS;
- defina `AETHER_ENCRYPTION_KEY` (64 caracteres hex ou 32 bytes em base64);
- use `DATABASE_URL` e `AETHER_DATABASE_MODE=postgres` para PostgreSQL real;
- o primeiro usuário cadastrado vira administrador;
- `/api/v1/auth/local` fica indisponível;
- recuperação de senha e verificação de e-mail exigem SMTP configurado.

O modo remoto mantém login, cadastro, sessões, convites, verificação de e-mail e exclusão de conta. O modo local não exibe essas rotas.

## Segurança no modo local

- A API valida o cabeçalho `Host` e aceita apenas loopback (`127.0.0.1`, `::1`, `localhost` e subdomínios `.localhost`).
- Requisições de mutação com `Origin` de outro site são rejeitadas.
- Cookies de sessão usam `HttpOnly`, `SameSite=Lax` e CSRF token.
- O servidor recusa iniciar em modo local com `HOST` não-loopback.
- A chave de instância MCP é gerada sob demanda e não exige senha, mas continua limitada ao workspace e aos escopos.

Para expor a instância na rede, use explicitamente `AETHER_DEPLOYMENT_MODE=remote` com autenticação.

## MCP

O endpoint HTTP é `POST /mcp` e usa Bearer token:

```bash
claude mcp add --transport http aether http://localhost:5173/mcp \
  --header "Authorization: Bearer <SUA_CHAVE>"
```

No modo local, abra **Servidores MCP** (`/mcp`) e use **Chave de instância local** para gerar uma chave com todos os escopos. O segredo é exibido uma única vez; gerar outra chave revoga a anterior.

O transporte é stateless: cada requisição carrega a credencial e o workspace. Para STDIO, compile o monorepo com `npm run build` e execute `npm run start:mcp` com `AETHER_API_URL` e `AETHER_API_KEY`.

## Interface

A sidebar principal tem sete destinos:

- **Workspace:** Visão geral, Memória, Projetos.
- **Inteligência:** Knowledge Space.
- **Plataforma:** Integrações, Desenvolvedores, Configurações.

Revisão, Recall, Dados, Servidores MCP, Atividade, Aparência e Sistema continuam disponíveis por rota direta e pela command palette (`Ctrl/Cmd + K`).

### Visão geral

O dashboard usa dados reais da API: memórias ativas, projetos, integrações, itens de revisão, saúde da memória, armazenamento, embeddings pendentes, memórias recentes, atividade e acesso ao Knowledge Space. O workspace vazio mostra ações reais para criar memória, criar projeto ou abrir a demonstração.

### Integrações

A página `/integrations` reúne o catálogo de provedores e as conexões do workspace:

- 40 opções entre servidores locais, laboratórios, nuvens e gateways;
- busca por nome, fornecedor ou modelo e filtros por locais, nuvem, chat e embeddings;
- seleção múltipla com barra **Conectar selecionadas**;
- modal para revisar nome, URL, modelos, dimensões e capacidades antes de conectar;
- conexões em lote via `POST /api/v1/workspaces/:workspaceId/providers/bulk`, com resultado por provedor;
- provedores locais em loopback não exigem API key; provedores de nuvem exigem;
- conexões novas ficam como `unverified` até o teste manual no cartão do provedor.

As chaves são criptografadas em repouso e nunca retornam pela API. Duplicatas são detectadas por `kind + baseUrl`.

### Knowledge Space

A página `/knowledge` é um viewer 3D navegável:

- cada projeto ativo é uma ilha e cada memória é uma casa na vila, com formato, altura, telhado e cor por categoria;
- as construções ficam no chão, orientadas para fora do centro; a importância define o porte da casa;
- ilhas com três ou mais memórias ganham praça central com lanterna e, com quatro ou mais, um caminho em anel;
- as conexões vêm das relações reais do banco e ancoram no topo das casas;
- arraste para orbitar, use scroll para zoom, clique para selecionar e `Esc` para fechar o painel ou sair da tela cheia;
- busca por memória, filtros por projeto e categoria, painel de detalhe com ação para abrir o projeto ou ver as memórias;
- controles de pausa, restauração da câmera, tela cheia e qualidade do viewer;
- ilhas, vilas, árvores, nuvens, estrelas, lua, aurora, névoa e iluminação em uma cena Three.js;
- fallback 2D acessível quando WebGL não está disponível;
- layout compacto no mobile, com filtros e qualidade recolhidos e painel dentro da tela.

O viewer é carregado em um chunk separado (`knowledge-canvas`), então o restante da aplicação não paga o custo do Three.js no primeiro carregamento.

## Aparência

A página **Aparência** (`/appearance`) e a aba de aparência em **Configurações** oferecem:

- tema **Claro** e **Escuro**, alternável também pela topbar;
- desempenho **Economia**, **Equilibrado** e **Completo**;
- qualidade do viewer 3D independente do restante da interface;
- movimento **Seguir o sistema**, **Reduzido** e **Completo**;
- restauração dos padrões;
- persistência em `localStorage` (`aether.theme` e `aether.appearance.v1`) com aplicação imediata;
- respeito a `prefers-reduced-motion`.

## Scripts

| Comando | Descrição |
| --- | --- |
| `npm run dev` | API + Vite em modo desenvolvimento |
| `npm run dev:api` | Apenas a API |
| `npm run dev:web` | Apenas o frontend |
| `npm run build` | Build da API e do frontend |
| `npm run start` | API compilada |
| `npm run typecheck` | TypeScript sem emitir |
| `npm test` | Testes Vitest |
| `npm run db:migrate` | Aplica migrações no banco configurado |
| `node scripts/marketing.mjs` | Regenera as fotos de divulgação em `docs/marketing/` |

Os scripts de QA em `scripts/` cobrem API, segurança, recursos, UI, páginas, tema, Knowledge Space, CRUD pela interface e modo remoto. Veja `docs/TEST-REPORT.md`.

## Estrutura

```text
apps/
  api/            Fastify, rotas, serviços, MCP HTTP
  web/            React, páginas, viewer 3D e estilos
  mcp-server/     Servidor MCP STDIO
  worker/         Worker de embeddings
packages/
  core/           Schemas, tipos e contratos
  db/             Banco, migrações e repositórios
  mcp/            Ferramentas e recursos MCP
  providers/      Adaptadores de provedores
  sdk/            SDK TypeScript
database/         Migrações SQL
docs/             Relatórios, screenshots e fotos de divulgação
scripts/          QA, marketing e utilitários
```

## Documentação

- [Galeria de divulgação](docs/marketing/)
- [Relatório de redesign](docs/REDESIGN-REPORT.md)
- [Relatório de testes](docs/TEST-REPORT.md)
- [Status de implementação](docs/IMPLEMENTATION-STATUS.md)

## Licença

Apache-2.0. Mantido pela comunidade **Code Nexus**.
