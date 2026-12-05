import type { Principal } from "../services/types.js";
import type { AppServices } from "../services/index.js";

declare module "fastify" {
  interface FastifyRequest {
    principal: Principal | null;
  }
  interface FastifyInstance {
    services: AppServices;
  }
}

export interface RouteContext {
  principal: Principal;
}
