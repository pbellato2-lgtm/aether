import type { FastifyInstance } from "fastify";
import type { AuthHooks } from "../http/auth.js";
import type { AppServices } from "../services/index.js";

interface DemoRouteDeps {
  services: AppServices;
  hooks: AuthHooks;
}

export async function registerDemoRoutes(
  app: FastifyInstance,
  deps: DemoRouteDeps,
): Promise<void> {
  const { services, hooks } = deps;
  const guard = { preHandler: [hooks.authenticate, hooks.sessionOnly] };

  app.post("/api/v1/demo", guard, async (request, reply) => {
    const state = await services.demo.ensure(request.principal!);
    return reply.status(state.created ? 201 : 200).send(state);
  });

  app.post("/api/v1/demo/reset", guard, async (request, reply) => {
    return reply.send(await services.demo.reset(request.principal!));
  });

  app.delete("/api/v1/demo", guard, async (request, reply) => {
    await services.demo.remove(request.principal!);
    return reply.status(204).send();
  });
}
