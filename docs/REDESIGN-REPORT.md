# Relatório de redesign — Aether premium

## Objetivo

Transformar o Aether em um produto visualmente próprio, minimalista e funcional, sem reconstruir a engine. O redesign preserva banco, API, MCP, SDK, dados, rotas e funcionalidades existentes, e concentra a mudança em três frentes:

- uma interface clara, silenciosa e consistente;
- um viewer 3D real como ferramenta de navegação;
- um Knowledge Space alimentado apenas por projetos, memórias e relações reais.

## Princípios

1. **Clareza antes de decoração.** A maior parte da interface é clara, com uma única cor de destaque. Gradientes, vidro, sombras profundas e badges decorativas foram removidos.
2. **Hierarquia por tipografia e espaço.** Títulos, labels e metadados se diferenciam por peso, tamanho e cor, não por caixas empilhadas.
3. **Uma cena, não um fundo.** O céu, as ilhas e as nuvens existem dentro do viewer 3D, onde ajudam a ler projetos e memórias. Não há atmosfera celestial global atrás do conteúdo.
4. **Nada é inventado.** Contadores, ilhas, memórias, relações, saúde, integrações e atividade vêm da API e do banco.
5. **Movimento é opcional.** `prefers-reduced-motion`, pausa explícita e qualidade reduzida controlam a cena.
6. **Originalidade.** Marca, ilhas, rochas, vegetação e nuvens são geometria e textura geradas em runtime. Nenhum asset, modelo ou logo de Minecraft/The Aether é usado.

## Sistema visual

### Tipografia

- **Geist Variable** para interface e títulos; **Geist Mono Variable** para dados técnicos, atalhos e labels.
- Corpo em 14 px, títulos com peso 620 e `letter-spacing` negativo curto.
- Escala tokenizada de `--text-2xs` a `--text-lg`; `text-wrap: balance` em títulos e `pretty` em parágrafos.
- Labels em maiúsculas ficam restritos a contextos técnicos, com tamanho e contraste controlados.

### Cor e superfícies

- Tema claro como padrão: fundo `#f5f7fb`, painéis `#ffffff`, tinta `#172033` e acento azul `#3f63e0`.
- Tema escuro opcional: fundo `#0a0f18`, painéis `#101620`, tinta `#eef2f9` e acento `#5f7cf0`.
- Bordas de 1 px, raios entre 5 px e 14 px e sombras curtas. O conteúdo não depende de `backdrop-filter`.
- Acento único em links, foco, seleção e ações primárias. Cores semânticas aparecem apenas em status e categorias.

### Layout e navegação

- Sidebar de 236 px com três grupos e sete destinos: **Visão geral**, **Memória**, **Projetos**, **Knowledge Space**, **Integrações**, **Desenvolvedores** e **Configurações**.
- Revisão, Recall, Dados, Servidores MCP, Atividade, Aparência e Sistema continuam acessíveis por rota direta e pela command palette (`Ctrl/Cmd + K`).
- Topbar com breadcrumb, busca, alternância de tema, status da instância e menu de revisão.
- Mobile usa drawer, topbar compacta e conteúdo em coluna única, sem overflow horizontal.

## Viewer 3D

O viewer fica em `apps/web/src/components/knowledge-canvas.tsx` e é carregado em um chunk separado (`knowledge-canvas`). A cena usa Three.js 0.187 com React Three Fiber e Drei.

### Geometria e atmosfera

- Cada projeto vira uma ilha low-poly com rocha irregular, topo gramado, árvores, borda colorida e detritos flutuantes.
- Memórias são casas instanciadas sobre as ilhas: corpo, telhado, porta, janela, chaminé e volume de hit testing usam `InstancedMesh`. Categoria define proporções e telhado; importância define o porte.
- A vila é determinística: distribuição em ângulo dourado, casas viradas para fora, praça com lanterna em ilhas com três ou mais memórias e caminho em anel a partir de quatro.
- Relações reais do banco viram linhas ancoradas no topo das casas; a seleção destaca as conexões do item.
- Céu em domo com gradiente, estrelas, lua, aurora em shader, nuvens em sprites aditivos e névoa.
- Iluminação combina ambiente, hemisférica, três direcionais e uma luz pontual; o modo completo habilita sombras.

### Câmera e interação

- `OrbitControls` com damping, rotação, zoom e pan; alvo limitado ao volume da cena.
- Distância inicial calculada pelo tamanho real do grafo: `max(11,5, bounds × 1,45)` no desktop e `max(11,5, bounds × 2,2)` no mobile.
- Botão de reset anima posição e alvo com easing cúbico em 0,7 s.
- Clique em ilha ou casa abre o painel; clique no vazio limpa a seleção; `Esc` fecha o painel e sai da tela cheia.
- Hover de casa mostra um label DOM sobre o canvas, sem `Html` do Drei; a casa cresce levemente.
- A casa selecionada cresce, ganha anel no chão, luz pontual e um marcador luminoso sobre o telhado.
- No mobile, labels de ilha e lua são ocultados, a qualidade máxima é rebaixada para equilibrada, o campo de visão sobe para 58° e os filtros ficam recolhidos.

### Qualidade e desempenho

| Modo | Estrelas | Nuvens | Sombras | DPR | Aurora |
| --- | ---: | ---: | --- | ---: | --- |
| Economia | 280 | 5 | Não | 1 | Não |
| Equilibrado | 760 | 9 | Não | 1,5 | Sim |
| Completo | 1500 | 14 | Sim | 2 | Sim |

A qualidade do viewer é independente do modo de desempenho da interface, persiste em `aether.appearance.v1` e pode ser alterada dentro do próprio toolbar.

## Knowledge Space

A página `/knowledge` usa dados reais e layout determinístico:

- projetos ativos como ilhas; memórias ativas como casas e construções;
- busca por título e categoria, com seleção direta pelo resultado;
- filtros por projeto e categoria;
- painel de detalhe com categoria, projeto, importância, conteúdo, tags e ações reais;
- contagens pluralizadas de ilhas, memórias e relações;
- legenda, dica de interação e hover de memória;
- pausa, restauração da câmera, tela cheia e qualidade;
- fallback 2D acessível quando WebGL não está disponível;
- estado vazio próprio para workspace sem projetos e para projeto sem memórias, com saída do filtro;
- responsividade validada em desktop, notebook e mobile.

## Catálogo de integrações

A página `/integrations` ganhou um catálogo operacional sem alterar os adaptadores existentes:

- 40 provedores tipados, com 14 opções locais e 26 de nuvem, laboratório ou gateway;
- busca por nome, fornecedor, descrição, URL ou modelo e filtros por locais, nuvem, chat e embeddings;
- cartões indicam modelos, endpoint, documentação e estado **conectado**;
- seleção múltipla com barra fixa **Conectar selecionadas**, renderizada via portal para não ser afetada por transforms do layout;
- modal em lote com edição de nome, URL, modelos, dimensões e capacidades, validação por item e resultado individual;
- endpoint `POST /api/v1/workspaces/:workspaceId/providers/bulk` create-only, com detecção de duplicata por `kind + baseUrl` e limite de 40 itens;
- provedores locais em loopback não exigem chave; entradas de nuvem exigem API key;
- conexões criadas ficam como `unverified` até o teste manual no cartão.

## Visão geral

O dashboard foi simplificado sem perder dados:

- quatro métricas clicáveis: memórias ativas, projetos, integrações e revisão;
- memórias recentes com categoria, projeto e tempo relativo;
- saúde da memória, armazenamento, embeddings pendentes e banco;
- CTA do Knowledge Space com contagem real de ilhas e memórias;
- projetos ativos e atividade recente;
- estado vazio com ações para criar memória, criar projeto ou abrir a demonstração.

## Aparência e movimento

- Tema Claro/Escuro, alternável pela topbar e pela página de aparência.
- Desempenho da interface em Economia, Equilibrado e Completo.
- Qualidade do viewer 3D separada.
- Movimento em Seguir o sistema, Reduzido e Completo.
- Persistência em `aether.theme` e `aether.appearance.v1`.
- `prefers-reduced-motion` pausa ilhas, nuvens, estrelas, aurora e auto-rotação.

## Acessibilidade e desempenho

- Controles do viewer têm `aria-label` e foco visível.
- Painel, toolbar e resultados de busca são navegáveis por teclado.
- Contraste ajustado nos dois temas.
- O canvas tem fallback textual/2D com os mesmos dados.
- O chunk 3D só é baixado quando o Knowledge Space é aberto.
- O modo Economia reduz estrelas, nuvens e DPR, desliga aurora e sombras.
- Mobile reduz labels, lua e qualidade para manter a leitura e o toque.

## Evidências visuais

Capturas em viewport desktop 1440×1000 e mobile 390×844. O workspace local estava limpo; a demonstração foi usada para telas com dados.

### Visão geral

![Visão geral clara](screenshots/overview-light.png)

![Visão geral escura](screenshots/overview-dark.png)

![Visão geral da demonstração](screenshots/overview-populated.png)

### Knowledge Space

![Knowledge Space no desktop](screenshots/knowledge-desktop.png)

![Knowledge Space no mobile](screenshots/knowledge-mobile.png)

### Aparência

![Preferências de aparência](screenshots/appearance-preferences.png)

![Aparência no tema escuro](screenshots/appearance-dark.png)

![Aparência no mobile](screenshots/appearance-mobile.png)

### Integrações

![Catálogo de provedores](screenshots/integrations-catalog.png)

![Seleção para conexão em lote](screenshots/integrations-selection.png)

![Modal de conexão em lote](screenshots/integrations-bulk.png)

![Catálogo no tema escuro](screenshots/integrations-catalog-dark.png)

![Catálogo no mobile](screenshots/integrations-catalog-mobile.png)

![Seleção no mobile](screenshots/integrations-selection-mobile.png)

![Conexão em lote no mobile](screenshots/integrations-bulk-mobile.png)

### Outras telas

![Onboarding](screenshots/onboarding-desktop.png)

![Servidores MCP](screenshots/mcp-desktop.png)

![Aparência em Configurações](screenshots/settings-appearance.png)

![Visão geral mobile](screenshots/overview-mobile.png)

![Menu mobile](screenshots/overview-mobile-menu.png)

## Limitações conhecidas

- Não há regressão visual por pixel; as capturas são geradas por Playwright e verificadas manualmente.
- O bundle do viewer 3D tem cerca de 953 kB (253 kB gzip) e gera aviso do Vite; ele é carregado sob demanda.
- O modo Completo usa sombras e DPR 2; em GPUs integradas, o modo Equilibrado ou Economia é recomendado.
- O modo remoto foi validado em HTTP local; TLS/proxy reverso depende do ambiente de deploy.
- Docker, PostgreSQL externo, Ollama real e SMTP não estavam disponíveis nesta máquina; os caminhos de erro foram testados, mas não as conexões reais.

## Arquivos principais

- `apps/web/src/components/knowledge-canvas.tsx`
- `apps/web/src/pages/knowledge.tsx`
- `apps/web/src/lib/knowledge.ts`
- `apps/web/src/pages/overview.tsx`
- `apps/web/src/pages/appearance.tsx`
- `apps/web/src/app/appearance.tsx`
- `apps/web/src/app/state.tsx`
- `apps/web/src/components/layout.tsx`
- `apps/web/src/components/celestial.tsx`
- `apps/web/src/lib/provider-catalog.ts`
- `apps/web/src/components/provider-catalog-panel.tsx`
- `apps/web/src/pages/integrations.tsx`
- `apps/api/src/services/providers.ts`
- `apps/api/src/routes/providers.ts`
- `apps/web/src/styles/premium.css`
- `apps/web/src/styles/base.css`
- `apps/web/src/main.tsx`
