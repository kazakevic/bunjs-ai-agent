import { createUser as createUserUseCase } from "../../../modules/users/application/createUser";
import type { UsersRepo } from "../../../modules/users/ports/usersRepo";

export type CreateUserCliDeps = {
  users: UsersRepo;
  newId: () => string;
  now: () => Date;
};

export async function createUserCommand(deps: CreateUserCliDeps, argv: string[]): Promise<void> {
  const [email, name] = argv;
  if (!email || !name) {
    console.error("Usage: cli create-user <email> <name>");
    process.exit(2);
  }
  const user = await createUserUseCase(deps, { email, name });
  console.log(JSON.stringify(user, null, 2));
}
