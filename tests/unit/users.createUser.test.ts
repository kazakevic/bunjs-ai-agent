import { describe, expect, it } from "bun:test";
import { createUser } from "../../src/modules/users/application/createUser";
import { createMemoryUsersRepo } from "../../src/modules/users/infrastructure/usersRepo.memory";

const deps = (fixedNow = new Date("2026-01-01T00:00:00Z")) => ({
  users: createMemoryUsersRepo(),
  newId: () => "00000000-0000-0000-0000-000000000001",
  now: () => fixedNow,
});

describe("createUser", () => {
  it("creates a user with normalized email", async () => {
    const d = deps();
    const user = await createUser(d, { email: "  Alice@Example.COM ", name: "Alice" });
    expect(user.email).toBe("alice@example.com");
    expect(user.name).toBe("Alice");
    expect(user.id).toBe("00000000-0000-0000-0000-000000000001");
  });

  it("rejects duplicate email", async () => {
    const d = deps();
    await createUser(d, { email: "a@b.com", name: "A" });
    await expect(createUser(d, { email: "a@b.com", name: "Another" })).rejects.toThrow(/already registered/);
  });

  it("rejects invalid email", async () => {
    const d = deps();
    await expect(createUser(d, { email: "nope", name: "X" })).rejects.toThrow(/Invalid email/);
  });
});
