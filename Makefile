.PHONY: init start stop restart build logs bash shell install dev clean nuke test lint format add add-dev cli migrate agent help

init: ## Initialize the project (first time setup)
	docker compose build
	docker compose run --rm --name my-agent-init app bun init --react=shadcn
	docker compose run --rm --name my-agent-install app bun install
	@echo "✅ Project initialized. Run 'make start' to begin."

start: ## Start all services
	docker compose up -d

stop: ## Stop all services
	docker compose down

restart: ## Restart all services
	docker compose restart

build: ## Rebuild Docker images
	docker compose build --no-cache

logs: ## Tail logs from all services
	docker compose logs -f

bash: ## Open a bash shell in the app container
	docker compose exec app bash

shell: bash ## Alias for bash

dev: ## Start in dev mode with hot reload (attached)
	docker compose up

install: ## Install dependencies
	docker compose run --rm --name my-agent-install app bun install

add: ## Add a package (usage: make add p=<package>)
	docker compose run --rm --name my-agent-add app bun add $(p)

add-dev: ## Add a dev package (usage: make add-dev p=<package>)
	docker compose run --rm --name my-agent-add-dev app bun add -d $(p)

cli: ## Run a CLI command (usage: make cli args="create-user a@b.com Alice")
	docker compose exec app bun src/interfaces/cli/index.ts $(args)

migrate: ## Apply SQL migrations
	docker compose exec app bun src/interfaces/cli/index.ts migrate

agent: ## Run the learning agent loop (usage: make agent args="What time is it in Tokyo?")
	docker compose exec app bun src/agent/loop.ts "$(args)"

agent-repl: ## Run the agent in interactive REPL mode
	docker compose exec -it app bun src/agent/loop.ts

agent-resume: ## Resume the saved session in REPL mode
	docker compose exec -it app bun src/agent/loop.ts --resume

test: ## Run tests
	docker compose exec app bun test

lint: ## Run linter
	docker compose exec app bun run lint

format: ## Run formatter
	docker compose exec app bun run format

clean: ## Stop containers and remove volumes
	docker compose down -v

nuke: ## Full reset: remove containers, volumes, images
	docker compose down -v --rmi all
	@echo "🧹 Everything removed. Run 'make init' to start fresh."

help: ## Show this help
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | sort | awk 'BEGIN {FS = ":.*?## "}; {printf "\033[36m%-15s\033[0m %s\n", $$1, $$2}'

.DEFAULT_GOAL := help
