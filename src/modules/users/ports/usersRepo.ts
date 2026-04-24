import type { User, UserId } from "../domain/user";

export type UsersRepo = {
  findById(id: UserId): Promise<User | null>;
  findByEmail(email: string): Promise<User | null>;
  save(user: User): Promise<void>;
  list(limit?: number): Promise<User[]>;
};
