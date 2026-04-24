// Thin DB client abstraction. Swap the implementation for `postgres`, `drizzle-orm`, or `bun:sqlite`.
// For now this is a noop stub so the scaffold compiles without external deps.
//
// Example real wiring (once `postgres` is installed):
//
//   import postgres from "postgres";
//   export const sql = postgres(env.databaseUrl!);
//   export type DB = typeof sql;

export type DB = {
  query<T = unknown>(text: string, params?: unknown[]): Promise<T[]>;
  close(): Promise<void>;
};

export function createDb(databaseUrl: string | undefined): DB {
  if (!databaseUrl) {
    return {
      query: async () => {
        throw new Error("DATABASE_URL not set — wire a real DB client in src/db/client.ts");
      },
      close: async () => {},
    };
  }
  throw new Error("Real DB client not implemented — install `postgres` and wire it here");
}
