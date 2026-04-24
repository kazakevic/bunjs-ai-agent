import { randomUUID } from "node:crypto";
import { loadEnv } from "./config/env";
import { startHttpServer } from "./interfaces/http/server";
import { createMemoryUsersRepo } from "./modules/users/infrastructure/usersRepo.memory";
import { createLogger } from "./shared/logger";

const env = loadEnv();
const logger = createLogger(env.nodeEnv === "development" ? "debug" : "info");

const users = createMemoryUsersRepo();

const server = startHttpServer({
  port: env.port,
  isDev: env.nodeEnv !== "production",
  logger,
  users,
  newId: randomUUID,
  now: () => new Date(),
});

logger.info("server started", { url: server.url.toString(), env: env.nodeEnv });
