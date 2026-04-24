import { ConflictError } from "../../../shared/errors";
import { makeUser, type User } from "../domain/user";
import type { UsersRepo } from "../ports/usersRepo";

export type CreateUserDeps = {
  users: UsersRepo;
  newId: () => string;
  now: () => Date;
};

export type CreateUserInput = { email: string; name: string };

export async function createUser(deps: CreateUserDeps, input: CreateUserInput): Promise<User> {
  const existing = await deps.users.findByEmail(input.email.trim().toLowerCase());
  if (existing) throw new ConflictError(`Email already registered: ${input.email}`);

  const user = makeUser({
    id: deps.newId(),
    email: input.email,
    name: input.name,
    createdAt: deps.now(),
  });
  await deps.users.save(user);
  return user;
}
