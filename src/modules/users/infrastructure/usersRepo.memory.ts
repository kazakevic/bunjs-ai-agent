import type { User, UserId } from "../domain/user";
import type { UsersRepo } from "../ports/usersRepo";

export function createMemoryUsersRepo(): UsersRepo {
  const byId = new Map<UserId, User>();

  return {
    async findById(id) {
      return byId.get(id) ?? null;
    },
    async findByEmail(email) {
      const needle = email.trim().toLowerCase();
      for (const u of byId.values()) if (u.email === needle) return u;
      return null;
    },
    async save(user) {
      byId.set(user.id, user);
    },
    async list(limit = 50) {
      return [...byId.values()]
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .slice(0, limit);
    },
  };
}
