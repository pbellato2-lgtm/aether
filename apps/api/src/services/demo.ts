import { randomUUID } from "node:crypto";
import { AetherError, type Workspace } from "@aether/core";
import type { Repositories } from "@aether/db";
import type { AppConfig } from "../config.js";
import { AccessService } from "./access.js";
import { ActivityService } from "./activity.js";
import type { MemoryService } from "./memories.js";
import type { Principal } from "./types.js";

interface DemoProjectSeed {
  key: string;
  name: string;
  description: string;
  icon: string;
  color: string;
  tags: string[];
}

interface DemoMemorySeed {
  project: string | null;
  category:
    | "semantic"
    | "episodic"
    | "procedural"
    | "preference"
    | "decision"
    | "task"
    | "observation";
  title: string;
  content: string;
  tags: string[];
  importance: number;
  visibility: "private" | "project" | "workspace";
  pinned?: boolean;
  confirmCreate?: boolean;
}

const PROJECTS: DemoProjectSeed[] = [
  {
    key: "atlas",
    name: "Atlas Platform",
    description: "Plataforma interna de dados e automações usada como vitrine de memória de engenharia.",
    icon: "layers",
    color: "#2F57FF",
    tags: ["plataforma", "typescript", "postgresql"],
  },
  {
    key: "nimbus",
    name: "Nimbus Agent",
    description: "Agente de suporte com memória compartilhada entre sessões e ferramentas.",
    icon: "sparkles",
    color: "#7C3AED",
    tags: ["agente", "mcp", "ollama"],
  },
  {
    key: "orbit",
    name: "Orbit Design System",
    description: "Sistema de design e diretrizes de interface para produtos internos.",
    icon: "palette",
    color: "#0EA5E9",
    tags: ["design", "react", "acessibilidade"],
  },
  {
    key: "lab",
    name: "Lab Notes",
    description: "Experimentos, incidentes e aprendizados do time, sem dados de clientes reais.",
    icon: "flask-conical",
    color: "#F59E0B",
    tags: ["pesquisa", "incidentes"],
  },
];

const MEMORIES: DemoMemorySeed[] = [
  {
    project: "atlas",
    category: "decision",
    title: "PostgreSQL como banco principal do Atlas",
    content:
      "Decidimos usar PostgreSQL 16 como banco principal do Atlas. A escolha considera transações, JSONB para metadados e a extensão pgvector para busca semântica. O ambiente local usa PGlite durante os testes; produção exige PostgreSQL com as extensões vector e pg_trgm habilitadas.",
    tags: ["postgresql", "pgvector", "arquitetura"],
    importance: 5,
    visibility: "workspace",
    pinned: true,
  },
  {
    project: "atlas",
    category: "procedural",
    title: "Como rodar as migrações do Atlas",
    content:
      "Para aplicar migrações, execute `npm run db:migrate` com DATABASE_URL configurada. As migrações são aditivas e registradas em schema_migrations. Nunca altere uma migração já aplicada: crie uma nova. Em desenvolvimento com PGlite, o banco fica em .data/pglite.",
    tags: ["postgresql", "migrações", "operação"],
    importance: 4,
    visibility: "project",
  },
  {
    project: "atlas",
    category: "task",
    title: "Pendências antes do release 0.2",
    content:
      "- [ ] Adicionar testes de carga na busca híbrida\n- [ ] Documentar política de retenção da lixeira\n- [ ] Revisar limites de rate limit para importação\n- [ ] Validar restore de backup em PostgreSQL real",
    tags: ["release", "tarefas"],
    importance: 4,
    visibility: "project",
    pinned: true,
  },
  {
    project: "atlas",
    category: "episodic",
    title: "Incidente de conexões esgotadas no pool",
    content:
      "Corrigimos um incidente em que o pool de conexões do PostgreSQL esgotava durante importações grandes. A causa era um loop que abria transações aninhadas sem limite. A solução foi processar importações em lotes de 500 itens e reutilizar uma única transação por lote. Aprendemos a monitorar pg_stat_activity antes de aumentar o pool.",
    tags: ["postgresql", "incidente", "performance"],
    importance: 4,
    visibility: "workspace",
  },
  {
    project: "atlas",
    category: "preference",
    title: "Convenção de commits do time",
    content:
      "Prefiro commits no formato Conventional Commits em português, com escopo curto: `feat(memory): adiciona deduplicação`. Nunca use mensagens genéricas como 'ajustes' ou 'wip'. Sempre referencie a issue quando existir.",
    tags: ["git", "convenções"],
    importance: 3,
    visibility: "workspace",
  },
  {
    project: "atlas",
    category: "semantic",
    title: "Contrato de resposta da API de memórias",
    content:
      "A API de memórias usa JSON com os campos id, title, content, category, tags, importance, visibility, status, verification, sourceType e version. Erros seguem o formato { error: { code, message, details?, requestId? } }. Atualizações exigem expectedVersion para controle otimista; divergência retorna 409 VERSION_CONFLICT.",
    tags: ["api", "typescript", "contratos"],
    importance: 5,
    visibility: "project",
  },
  {
    project: "nimbus",
    category: "decision",
    title: "Memória do agente separada por workspace",
    content:
      "Decidimos que o Nimbus Agent nunca mistura memórias de workspaces diferentes. Cada chamada MCP informa o workspace e o servidor aplica o isolamento no SQL antes de qualquer ranking. Chaves de API pertencem a um único workspace e não podem consultar outro.",
    tags: ["mcp", "segurança", "isolamento"],
    importance: 5,
    visibility: "workspace",
    pinned: true,
  },
  {
    project: "nimbus",
    category: "procedural",
    title: "Configurar o Nimbus no OpenCode",
    content:
      "Para usar o Aether no OpenCode, adicione um servidor MCP local com command `npx` e args `-y @aether/mcp-server`, além das variáveis AETHER_API_URL e AETHER_API_KEY. Para HTTP, use o endpoint /mcp com Authorization: Bearer. As ferramentas expostas incluem memory_search, memory_write, memory_get e context_build.",
    tags: ["mcp", "opencode", "integração"],
    importance: 4,
    visibility: "project",
  },
  {
    project: "nimbus",
    category: "semantic",
    title: "Limite de contexto do Nimbus",
    content:
      "O orçamento padrão de contexto do Nimbus é 4.000 tokens estimados. A estimativa usa caracteres divididos por quatro e é rotulada como heurística na resposta. Memórias com conflito aberto não entram no contexto padrão. Cada bloco de memória é delimitado e marcado como dado não confiável para reduzir risco de prompt injection.",
    tags: ["contexto", "segurança", "tokens"],
    importance: 5,
    visibility: "project",
  },
  {
    project: "nimbus",
    category: "episodic",
    title: "Teste com Ollama local",
    content:
      "Testamos o Nimbus com Ollama em 127.0.0.1:11434 usando os modelos llama3.1 para chat e nomic-embed-text para embeddings. A validação do provedor confirmou chat e embeddings. O adaptador bloqueia URLs privadas por padrão, mas libera Ollama local explicitamente.",
    tags: ["ollama", "embeddings", "teste"],
    importance: 4,
    visibility: "workspace",
  },
  {
    project: "nimbus",
    category: "task",
    title: "Próximos passos do conector Cursor",
    content:
      "- [ ] Validar transporte Streamable HTTP no Cursor\n- [ ] Documentar escopos mínimos recomendados\n- [ ] Adicionar exemplo de configuração por projeto\n- [ ] Testar reconexão após expiração de chave",
    tags: ["cursor", "mcp", "tarefas"],
    importance: 3,
    visibility: "project",
  },
  {
    project: "nimbus",
    category: "observation",
    title: "Latência de busca híbrida",
    content:
      "Observamos que a busca textual responde em menos de 30 ms em uma base de 10 mil memórias no PGlite. A busca híbrida depende da latência do provedor de embeddings; com Ollama local, o tempo adicional ficou entre 40 e 120 ms. Esses números são de um ambiente de desenvolvimento e não representam produção.",
    tags: ["performance", "busca"],
    importance: 3,
    visibility: "workspace",
  },
  {
    project: "nimbus",
    category: "semantic",
    title: "Cache de sessões",
    content:
      "Decidimos usar Redis para cache de sessões e rate limiting distribuído no Nimbus. O Redis não guarda memórias de longo prazo; é apenas cache efêmero com TTL de 30 minutos.",
    tags: ["redis", "cache"],
    importance: 3,
    visibility: "project",
  },
  {
    project: "nimbus",
    category: "observation",
    title: "Cache de sessões sem Redis",
    content:
      "Não usamos Redis neste projeto. O cache de sessões é feito em PostgreSQL com uma tabela de sessões e TTL, porque o volume atual não justifica mais um serviço. O rate limiting é local por processo.",
    tags: ["redis", "cache", "postgresql"],
    importance: 3,
    visibility: "project",
  },
  {
    project: "orbit",
    category: "preference",
    title: "Diretrizes visuais do Orbit",
    content:
      "Prefiro interfaces densas, com tipografia Inter, contraste alto e bordas de 1px. Use azul apenas para ações primárias e mantenha o restante da paleta neutro. Nunca use gradientes decorativos em telas de dados. Animações devem durar entre 120 e 200 ms e respeitar prefers-reduced-motion.",
    tags: ["design", "css", "acessibilidade"],
    importance: 4,
    visibility: "workspace",
    pinned: true,
  },
  {
    project: "orbit",
    category: "decision",
    title: "Componentes sem dependência de UI kit",
    content:
      "Decidimos construir os componentes do Orbit com React e CSS próprio, sem um UI kit pesado. Isso reduz dependências e facilita acessibilidade. Ícones vêm do lucide-react. Componentes precisam de estados de foco visível, carregamento, vazio e erro documentados.",
    tags: ["react", "css", "componentes"],
    importance: 4,
    visibility: "project",
  },
  {
    project: "orbit",
    category: "procedural",
    title: "Checklist de acessibilidade",
    content:
      "Antes de aprovar uma tela: navegue apenas com teclado; verifique foco visível; confirme labels em todos os campos; teste contraste mínimo 4.5:1 para texto; garanta que ícones decorativos tenham aria-hidden; valide mensagens de erro associadas via aria-describedby; teste com leitor de tela quando possível.",
    tags: ["acessibilidade", "checklist"],
    importance: 5,
    visibility: "project",
  },
  {
    project: "orbit",
    category: "task",
    title: "Revisar estados vazios do dashboard",
    content:
      "- [ ] Criar estado vazio para busca sem resultados\n- [ ] Criar estado de erro para falha de provedor\n- [ ] Revisar texto de onboarding\n- [ ] Adicionar skeleton para lista de memórias",
    tags: ["dashboard", "tarefas", "interface"],
    importance: 3,
    visibility: "project",
  },
  {
    project: "orbit",
    category: "semantic",
    title: "Paleta de cores acessível",
    content:
      "A paleta base do Orbit usa #0B0D12 para fundo, #F5F7FA para texto principal, #2F57FF para ação primária e #E5484D para erros. Texto secundário usa #9AA4B2. O modo claro usa #FFFFFF e #111827. Nenhuma combinação deve depender apenas de cor para transmitir estado.",
    tags: ["design", "cores", "acessibilidade"],
    importance: 4,
    visibility: "workspace",
  },
  {
    project: "lab",
    category: "episodic",
    title: "Aprendizado sobre deduplicação",
    content:
      "Resolvemos um caso de duplicatas falsas na deduplicação. Memórias curtas como 'usar pnpm' tinham similaridade alta com praticamente qualquer preferência. A correção foi exigir um mínimo de palavras e combinar similaridade textual com sobreposição de tags e categoria. O limiar de duplicata forte ficou em 0,92.",
    tags: ["deduplicação", "busca", "algoritmo"],
    importance: 4,
    visibility: "workspace",
  },
  {
    project: "lab",
    category: "observation",
    title: "PGlite é útil, mas não é produção",
    content:
      "Observamos que PGlite acelera testes de integração porque roda PostgreSQL em WASM no mesmo processo. Porém ele não substitui um PostgreSQL real para testes de concorrência, RLS, backup e extensões específicas. A recomendação é usar PGlite em testes unitários e PostgreSQL real no CI de integração.",
    tags: ["pglite", "postgresql", "testes"],
    importance: 5,
    visibility: "workspace",
    pinned: true,
  },
  {
    project: "lab",
    category: "procedural",
    title: "Reproduzir falha de embedding",
    content:
      "Para reproduzir uma falha de embedding: remova o provedor padrão de embeddings, crie uma memória e aguarde o worker. A memória fica com embeddingState pendente e a saúde indica a configuração ausente. Configure Ollama com nomic-embed-text, solicite reindexação e confirme que os jobs foram concluídos.",
    tags: ["embeddings", "worker", "diagnóstico"],
    importance: 3,
    visibility: "project",
  },
  {
    project: "lab",
    category: "decision",
    title: "Sem dados reais no ambiente de demonstração",
    content:
      "Decidimos que o workspace de demonstração contém apenas dados sintéticos, marcados com sourceType demo. Nenhum dado de cliente, credencial ou memória real é copiado para a demo. O banner de demonstração permanece visível e o workspace é separado dos demais.",
    tags: ["demo", "privacidade", "segurança"],
    importance: 5,
    visibility: "workspace",
  },
  {
    project: null,
    category: "preference",
    title: "Formato de resposta para o usuário",
    content:
      "Prefiro respostas curtas, técnicas e sem bajulação. Use listas quando os itens forem independentes e prosa quando a conexão entre ideias importar. Nunca declare que algo foi testado sem executar o teste. Mostre o diff ou o trecho relevante em vez de repetir arquivos inteiros.",
    tags: ["comunicação", "preferências"],
    importance: 4,
    visibility: "private",
  },
  {
    project: null,
    category: "semantic",
    title: "O que é o Aether",
    content:
      "O Aether é uma infraestrutura open source de memória compartilhada para agentes de IA. Ele armazena memórias semânticas, episódicas, procedurais, preferências, decisões, tarefas e observações; oferece busca híbrida, montagem de contexto com orçamento de tokens, MCP e API REST. É self-hosted, licenciado sob Apache 2.0 e não exige APIs pagas quando usado com Ollama local.",
    tags: ["aether", "memória", "open-source"],
    importance: 5,
    visibility: "workspace",
    pinned: true,
  },
  {
    project: null,
    category: "preference",
    title: "Estilo de código do projeto",
    content:
      "Prefiro TypeScript estrito, sem any implícito, com nomes claros e funções pequenas. Comentários apenas para explicar o porquê. Erros de entrada são validados com Zod na borda; erros de domínio usam AetherError. Nunca registre conteúdo de memória em logs ou na tabela de atividade.",
    tags: ["typescript", "código", "convenções"],
    importance: 4,
    visibility: "workspace",
  },
];

export interface DemoState {
  workspace: Workspace;
  created: boolean;
  projectCount: number;
  memoryCount: number;
}

export class DemoService {
  constructor(
    private readonly repos: Repositories,
    private readonly config: AppConfig,
    private readonly access: AccessService,
    private readonly activity: ActivityService,
    private readonly memories: MemoryService,
  ) {}

  private async findDemoWorkspace(principal: Principal): Promise<Workspace | null> {
    const workspaces = await this.repos.workspaces.listForUser(principal.user.id);
    return workspaces.find((workspace) => workspace.isDemo) ?? null;
  }

  async ensure(principal: Principal): Promise<DemoState> {
    if (principal.authType === "api_key") {
      throw AetherError.forbidden("A demonstração exige uma sessão de navegador.");
    }
    if (!this.config.demoEnabled) {
      throw AetherError.forbidden("A demonstração está desabilitada nesta instância.");
    }
    const existing = await this.findDemoWorkspace(principal);
    if (existing) {
      const projects = await this.repos.projects.listForUser(existing.id, principal.user.id, true);
      const counts = await this.repos.memories.counts(existing.id, principal.user.id);
      return {
        workspace: existing,
        created: false,
        projectCount: projects.length,
        memoryCount: counts.active,
      };
    }
    const workspace = await this.repos.workspaces.create({
      id: randomUUID(),
      name: `Demonstração · ${this.config.communityName}`,
      ownerId: principal.user.id,
      isDemo: true,
    });
    const projectIds = new Map<string, string>();
    for (const project of PROJECTS) {
      const created = await this.repos.projects.create({
        id: randomUUID(),
        workspaceId: workspace.id,
        name: project.name,
        description: project.description,
        icon: project.icon,
        color: project.color,
        tags: project.tags,
        visibility: "workspace",
        createdBy: principal.user.id,
      });
      projectIds.set(project.key, created.id);
    }
    let memoryCount = 0;
    for (const seed of MEMORIES) {
      const projectId = seed.project ? (projectIds.get(seed.project) ?? null) : null;
      try {
        await this.memories.create(principal, workspace.id, {
          projectId,
          category: seed.category,
          title: seed.title,
          content: seed.content,
          tags: seed.tags,
          importance: seed.importance,
          visibility: seed.visibility,
          status: "active",
          verification: "user_confirmed",
          sourceType: "demo",
          sourceRef: "demo-seed-v1",
          metadata: { demo: true },
          pinned: seed.pinned ?? false,
          confirmCreate: true,
          allowConflict: seed.confirmCreate ?? false,
        });
        memoryCount += 1;
      } catch {
        // A single seed failure must not invalidate the rest of the demo workspace.
      }
    }
    await this.activity.log({
      workspaceId: workspace.id,
      userId: principal.user.id,
      actorType: "system",
      action: "demo.seeded",
      resourceType: "workspace",
      resourceId: workspace.id,
      metadata: { projectCount: PROJECTS.length, memoryCount },
    });
    const refreshed = await this.repos.workspaces.findForUser(workspace.id, principal.user.id);
    return {
      workspace: refreshed ?? workspace,
      created: true,
      projectCount: projectIds.size,
      memoryCount,
    };
  }

  async reset(principal: Principal): Promise<DemoState> {
    if (!this.config.demoEnabled) {
      throw AetherError.forbidden("A demonstração está desabilitada nesta instância.");
    }
    const existing = await this.findDemoWorkspace(principal);
    if (existing) {
      if (existing.ownerId !== principal.user.id) {
        throw AetherError.forbidden("Somente o proprietário pode recriar esta demonstração.");
      }
      await this.repos.workspaces.delete(existing.id);
    }
    return this.ensure(principal);
  }

  async remove(principal: Principal): Promise<void> {
    const existing = await this.findDemoWorkspace(principal);
    if (!existing) throw AetherError.notFound("Workspace de demonstração");
    if (existing.ownerId !== principal.user.id) {
      throw AetherError.forbidden("Somente o proprietário pode remover esta demonstração.");
    }
    await this.repos.workspaces.delete(existing.id);
    await this.activity.log({
      workspaceId: existing.id,
      userId: principal.user.id,
      actorType: "user",
      action: "demo.removed",
      resourceType: "workspace",
      resourceId: existing.id,
    });
  }
}
