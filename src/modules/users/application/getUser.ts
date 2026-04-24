import { NotFoundError } from "../../../shared/errors";
import type { User, UserId } from "../domain/user";
import type { UsersRepo } from "../ports/usersRepo";

export type GetUserDeps = { users: UsersRepo };

export async function getUser(deps: GetUserDeps, id: UserId): Promise<User> {
  const user = await deps.users.findById(id);
  if (!user) throw new NotFoundError("User", id);
  return user;
}
