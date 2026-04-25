import { serve } from "bun";
import index from "../../index.html";
import type { UsersRepo } from "../../modules/users/ports/usersRepo";
import type { Logger } from "../../shared/logger";
import { healthController } from "./controllers/health";
import { makeUsersController } from "./controllers/users";
import { withErrors } from "./middleware/errorHandler";
import {
  makeAgentWsHandler,
  newAgentWsData,
  type AgentWsData,
} from "./agentWs";

export type ServerDeps = {
  port: number;
  isDev: boolean;
  logger: Logger;
  users: UsersRepo;
  newId: () => string;
  now: () => Date;
};

export function startHttpServer(deps: ServerDeps) {
  const wrap = <A extends unknown[]>(fn: (...a: A) => Promise<Response>) => withErrors(fn, deps.logger);
  const usersCtrl = makeUsersController(deps);
  const agentWs = makeAgentWsHandler();

  return serve({
    port: deps.port,
    routes: {
      "/*": index,

      "/api/health": { GET: wrap(healthController.GET) },

      "/api/users": {
        GET: wrap(usersCtrl.collection.GET),
        POST: wrap(usersCtrl.collection.POST),
      },
      "/api/users/:id": {
        GET: wrap(usersCtrl.byId),
      },

      "/ws/agent": (req, server) => {
        const ok = server.upgrade<AgentWsData>(req, {
          data: newAgentWsData(),
        });
        if (ok) return undefined as unknown as Response;
        return new Response("upgrade failed", { status: 400 });
      },

      // Demo routes from the template — kept for now.
      "/api/hello": {
        async GET() {
          return Response.json({ message: "Hello, world!", method: "GET" });
        },
        async PUT() {
          return Response.json({ message: "Hello, world!", method: "PUT" });
        },
      },
      "/api/hello/:name": async (req) => {
        return Response.json({ message: `Hello, ${req.params.name}!` });
      },
    },

    websocket: agentWs,

    development: deps.isDev && { hmr: true, console: true },
  });
}
