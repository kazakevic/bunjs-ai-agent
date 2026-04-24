import type { User } from "../domain/user";
import type { UsersRepo } from "../ports/usersRepo";

export type ListUsersDeps = { users: UsersRepo };

export async function listUsers(deps: ListUsersDeps, limit = 50): Promise<User[]> {
  return deps.users.list(limit);
}
