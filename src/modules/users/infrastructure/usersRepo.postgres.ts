// Postgres adapter — fill in once the `postgres` package is installed and `db/client.ts` is wired.
// Kept as a stub so the scaffold compiles.

import type { User, UserId } from "../domain/user";
import type { UsersRepo } from "../ports/usersRepo";
import type { DB } from "../../../db/client";

export function createPostgresUsersRepo(_db: DB): UsersRepo {
  const notImplemented = () => {
    throw new Error("Postgres users repo not implemented — wire it in src/modules/users/infrastructure/usersRepo.postgres.ts");
  };
  return {
    async findById(_id: UserId): Promise<User | null> { notImplemented(); },
    async findByEmail(_email: string): Promise<User | null> { notImplemented(); },
    async save(_user: User): Promise<void> { notImplemented(); },
    async list(_limit?: number): Promise<User[]> { notImplemented(); },
  };
}
