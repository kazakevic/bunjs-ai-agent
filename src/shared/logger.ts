type Level = "debug" | "info" | "warn" | "error";

export type Logger = {
  debug(msg: string, meta?: Record<string, unknown>): void;
  info(msg: string, meta?: Record<string, unknown>): void;
  warn(msg: string, meta?: Record<string, unknown>): void;
  error(msg: string, meta?: Record<string, unknown>): void;
};

export function createLogger(level: Level = "info"): Logger {
  const rank: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };
  const min = rank[level];
  const log = (lvl: Level, msg: string, meta?: Record<string, unknown>) => {
    if (rank[lvl] < min) return;
    const line = { ts: new Date().toISOString(), lvl, msg, ...meta };
    const out = lvl === "error" || lvl === "warn" ? console.error : console.log;
    out(JSON.stringify(line));
  };
  return {
    debug: (m, meta) => log("debug", m, meta),
    info: (m, meta) => log("info", m, meta),
    warn: (m, meta) => log("warn", m, meta),
    error: (m, meta) => log("error", m, meta),
  };
}
