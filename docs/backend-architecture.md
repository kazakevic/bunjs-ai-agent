# Backend Architecture

Lightweight hexagonal (ports & adapters) with a light DDD flavor.

## Layers

```
src/
├── modules/<context>/
│   ├── domain/           # pure entities, value objects, domain errors
│   ├── application/      # use-cases (one file = one function)
│   ├── ports/            # interfaces the application depends on
│   └── infrastructure/   # adapters implementing ports (db, http clients, ...)
├── interfaces/           # entry points (thin — call use-cases)
│   ├── http/             # controllers, schemas, middleware, server bootstrap
│   ├── cli/              # CLI commands
│   └── workers/          # queue consumers / cron
├── db/                   # client, migrations, seeds
├── shared/               # Result, errors, logger (cross-context primitives)
├── config/               # env parsing
└── index.ts              # composition root — wires adapters → use-cases → interfaces
```

## Rules

- `domain/` imports nothing from `infrastructure/` or `interfaces/`.
- Controllers/CLI commands do no business logic: parse input → call use-case → format output.
- One use-case = one file = one exported function, receives `deps` as first arg.
- Ports live with the module that owns them, not in `shared/`.
- Swap adapters in `src/index.ts` (e.g. `memory` → `postgres`) — nothing else changes.

## Example request flow

`POST /api/users` → `interfaces/http/controllers/users.ts` → `parseCreateUserBody` → `modules/users/application/createUser` → `UsersRepo.save` (adapter) → `Response.json`.

## Swapping the memory repo for Postgres

1. `make add p=postgres`
2. Wire a real client in `src/db/client.ts`.
3. Implement `src/modules/users/infrastructure/usersRepo.postgres.ts`.
4. In `src/index.ts` replace `createMemoryUsersRepo()` with `createPostgresUsersRepo(db)`.

## Testing layout

- `tests/unit/` — domain + application, no I/O, use in-memory adapters.
- `tests/integration/` — real adapters (DB, HTTP clients).
- `tests/e2e/` — full HTTP round-trips against a running server.
