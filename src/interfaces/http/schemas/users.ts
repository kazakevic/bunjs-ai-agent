import { ValidationError } from "../../../shared/errors";

export type CreateUserBody = { email: string; name: string };

export function parseCreateUserBody(raw: unknown): CreateUserBody {
  if (!raw || typeof raw !== "object") throw new ValidationError("Body must be a JSON object");
  const { email, name } = raw as Record<string, unknown>;
  if (typeof email !== "string") throw new ValidationError("`email` must be a string");
  if (typeof name !== "string") throw new ValidationError("`name` must be a string");
  return { email, name };
}
