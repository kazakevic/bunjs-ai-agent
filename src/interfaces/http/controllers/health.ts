import { checkHealth } from "../../../modules/health/application/checkHealth";

export const healthController = {
  async GET(_req: Request): Promise<Response> {
    return Response.json(checkHealth());
  },
};
