export type HealthStatus = {
  status: "ok" | "degraded";
  uptimeSec: number;
  timestamp: string;
  version: string;
};

const startedAt = Date.now();

export function checkHealth(version = process.env.APP_VERSION ?? "dev"): HealthStatus {
  return {
    status: "ok",
    uptimeSec: Math.floor((Date.now() - startedAt) / 1000),
    timestamp: new Date().toISOString(),
    version,
  };
}
