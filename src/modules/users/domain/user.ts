import { ValidationError } from "../../../shared/errors";

export type UserId = string & { readonly __brand: "UserId" };

export type User = {
  id: UserId;
  email: string;
  name: string;
  createdAt: Date;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function makeUser(input: { id: string; email: string; name: string; createdAt?: Date }): User {
  const email = input.email.trim().toLowerCase();
  const name = input.name.trim();
  if (!EMAIL_RE.test(email)) throw new ValidationError(`Invalid email: ${input.email}`);
  if (name.length < 1) throw new ValidationError("Name must not be empty");
  if (name.length > 100) throw new ValidationError("Name must be <= 100 chars");
  return {
    id: input.id as UserId,
    email,
    name,
    createdAt: input.createdAt ?? new Date(),
  };
}
