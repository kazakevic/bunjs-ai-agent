import { randomUUID } from "node:crypto";
import { loadEnv } from "../../config/env";
import { createDb } from "../../db/client";
import { createMemoryUsersRepo } from "../../modules/users/infrastructure/usersRepo.memory";
import { createLogger } from "../../shared/logger";
import { createUserCommand } from "./commands/createUser";
import { migrateCommand } from "./commands/migrate";

async function main() {
  const env = loadEnv();
  const logger = createLogger(env.nodeEnv === "development" ? "debug" : "info");
  const [cmd, ...rest] = process.argv.slice(2);

  switch (cmd) {
    case "create-user": {
      const users = createMemoryUsersRepo();
      await createUserCommand({ users, newId: randomUUID, now: () => new Date() }, rest);
      break;
    }
    case "migrate": {
      const db = createDb(env.databaseUrl);
      await migrateCommand(db, logger);
      await db.close();
      break;
    }
    case undefined:
    case "help":
    case "--help":
    case "-h":
      console.log(`Usage: bun src/interfaces/cli/index.ts <command> [...args]

Commands:
  create-user <email> <name>   Create a user
  migrate                      Apply SQL migrations from src/db/migrations/
  help                         Show this help
`);
      break;
    default:
      console.error(`Unknown command: ${cmd}`);
      process.exit(2);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
