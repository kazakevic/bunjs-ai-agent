import { createUser } from "../../../modules/users/application/createUser";
import { getUser } from "../../../modules/users/application/getUser";
import { listUsers } from "../../../modules/users/application/listUsers";
import type { UserId } from "../../../modules/users/domain/user";
import type { UsersRepo } from "../../../modules/users/ports/usersRepo";
import { parseCreateUserBody } from "../schemas/users";

export type UsersControllerDeps = {
  users: UsersRepo;
  newId: () => string;
  now: () => Date;
};

export function makeUsersController(deps: UsersControllerDeps) {
  return {
    collection: {
      async GET(_req: Request): Promise<Response> {
        const all = await listUsers({ users: deps.users });
        return Response.json({ users: all });
      },
      async POST(req: Request): Promise<Response> {
        const body = parseCreateUserBody(await req.json());
        const user = await createUser(deps, body);
        return Response.json(user, { status: 201 });
      },
    },
    byId: async (req: Bun.BunRequest<"/api/users/:id">): Promise<Response> => {
      const user = await getUser({ users: deps.users }, req.params.id as UserId);
      return Response.json(user);
    },
  };
}
