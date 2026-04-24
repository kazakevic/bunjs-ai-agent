import { AppError } from "../../../shared/errors";
import type { Logger } from "../../../shared/logger";

export function toErrorResponse(err: unknown, logger: Logger): Response {
  if (err instanceof AppError) {
    logger.warn("handled error", { code: err.code, status: err.status, msg: err.message });
    return Response.json({ error: { code: err.code, message: err.message } }, { status: err.status });
  }
  const message = err instanceof Error ? err.message : "Internal error";
  logger.error("unhandled error", { msg: message });
  return Response.json({ error: { code: "INTERNAL", message: "Internal server error" } }, { status: 500 });
}

export function withErrors<Args extends unknown[]>(
  handler: (...args: Args) => Promise<Response>,
  logger: Logger,
): (...args: Args) => Promise<Response> {
  return async (...args) => {
    try {
      return await handler(...args);
    } catch (e) {
      return toErrorResponse(e, logger);
    }
  };
}
