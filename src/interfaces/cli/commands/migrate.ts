import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { DB } from "../../../db/client";
import type { Logger } from "../../../shared/logger";

const MIGRATIONS_DIR = new URL("../../../db/migrations/", import.meta.url).pathname;

export async function migrateCommand(db: DB, logger: Logger): Promise<void> {
  const files = (await readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith(".sql")).sort();
  for (const f of files) {
    const sql = await readFile(join(MIGRATIONS_DIR, f), "utf8");
    logger.info("applying migration", { file: f });
    await db.query(sql);
  }
  logger.info("migrations complete", { count: files.length });
}
