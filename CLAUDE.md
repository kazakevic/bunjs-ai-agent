# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Critical Rules

- **All code runs inside Docker.** Never run `bun` directly on the host — always use `make` targets, which exec into the `app` container.
- **Never start the Bun server as an OS process.** Use `make start` / `make dev`.
- **Never kill processes via `kill`/`pkill`/`killall`.** Ask the user first.
- **Always read `docs/INDEX.md` first** before working on a feature — it's the single source of truth for project docs.

## Common Commands

| Command | What it does |
|---------|--------------|
| `make init` | First-time setup: builds image, runs `bun init --react=shadcn`, installs deps |
| `make start` | Start services detached |
| `make dev` | Start attached with hot reload (`bun --hot`) |
| `make stop` / `make restart` | Lifecycle |
| `make bash` | Shell into the `app` container |
| `make logs` | Tail compose logs |
| `make test` | `bun test` inside container |
| `make lint` / `make format` | `bun run lint` / `bun run format` |
| `make add p=<pkg>` | Add a runtime dep |
| `make add-dev p=<pkg>` | Add a dev dep |
| `make clean` | Down + remove volumes |
| `make nuke` | Full reset (containers, volumes, images) |

Run a single test: `docker compose exec app bun test <path/to/file.test.ts>`.

## Architecture

Docker-first Bun project with a multi-stage `Dockerfile`:

- **`base`** — `oven/bun:1` + bash/curl/git.
- **`dev`** — used by `compose.yaml`; source is bind-mounted, `node_modules` lives in a named volume to avoid host/container arch conflicts. Entrypoint: `bun --hot src/index.ts`.
- **`deps` → `build` → `production`** — production path compiles to a single binary (`bun build --compile`) shipped on distroless.

`compose.yaml` exposes port `3000` (override via `PORT` env). `.env` is loaded by compose and gitignored; keep `.env.example` in sync whenever a new variable is introduced.

The frontend stack (after `make init`) is React + Tailwind + shadcn/ui scaffolded by `bun init --react=shadcn`.

## Documentation Workflow

- When adding a feature, create a doc under `docs/` (nest by domain, e.g. `docs/auth/login.md`).
- Each feature doc: what it does, key files, endpoints, gotchas.
- Register every new doc in `docs/INDEX.md` with a one-line headline.

## Frontend Conventions (from user globals)

- Password inputs must include a show/hide toggle.
- Search inputs must wire `Cmd+K` (Mac) / `/` (Windows) as a keyboard shortcut.
