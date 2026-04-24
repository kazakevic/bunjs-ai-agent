# Architecture

## Overview

my-agent is a React + Tailwind + shadcn/ui application running on Bun inside Docker.

## Stack

- **Runtime**: Bun
- **Frontend**: React, Tailwind CSS, shadcn/ui
- **Containerization**: Docker + Docker Compose
- **Package Manager**: Bun

## Project Structure

```
src/
├── components/    # Reusable UI components
├── pages/         # Page-level components / routes
├── lib/           # Shared utilities and helpers
├── hooks/         # Custom React hooks
└── index.ts       # Application entry point
```

## Key Decisions

| Decision | Rationale |
|----------|-----------|
| Docker-first development | Consistent environment across all machines |
| Bun runtime | Fast startup, native TS, built-in bundler |
| shadcn/ui | Copy-paste components, full ownership, Tailwind-native |

## Deployment

- **Dev**: `make dev` — hot reload via `bun --hot`
- **Production**: Multi-stage Docker build → single compiled binary on distroless
