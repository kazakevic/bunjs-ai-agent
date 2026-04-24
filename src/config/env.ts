export type Env = {
  nodeEnv: "development" | "production" | "test";
  port: number;
  databaseUrl: string | undefined;
};

export function loadEnv(): Env {
  const nodeEnv = (process.env.NODE_ENV ?? "development") as Env["nodeEnv"];
  const port = Number(process.env.PORT ?? 3000);
  if (!Number.isInteger(port) || port <= 0) throw new Error(`Invalid PORT: ${process.env.PORT}`);

  return {
    nodeEnv,
    port,
    databaseUrl: process.env.DATABASE_URL,
  };
}
