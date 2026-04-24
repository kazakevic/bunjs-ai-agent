# ---- Base ----
FROM oven/bun:1 AS base
WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    bash \
    curl \
    git \
    ca-certificates \
  && rm -rf /var/lib/apt/lists/*

SHELL ["/bin/bash", "-c"]

# ---- Dev ----
FROM base AS dev
EXPOSE 3000
CMD ["bun", "--hot", "src/index.ts"]

# ---- Dependencies ----
FROM base AS deps
COPY package.json bun.lockb* ./
RUN bun install --frozen-lockfile 2>/dev/null || bun install

# ---- Build ----
FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN bun build src/index.ts --compile --outfile=server

# ---- Production ----
FROM gcr.io/distroless/cc-debian12 AS production
WORKDIR /app
COPY --from=build /app/server ./server
EXPOSE 3000
CMD ["./server"]
