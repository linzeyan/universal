# universal — Solar System, Milky Way and observable universe in one WebGL scene.
#
#   make setup    install tools and dependencies
#   make run      start the dev server
#   make check    everything CI gates on; run before push or tag

SHELL := /bin/bash
PORT  ?= 5173

.DEFAULT_GOAL := help
.PHONY: help setup run build build-web open test lint fmt check clean

help: ## Show this help
	@grep -E '^[a-zA-Z0-9_-]+:.*?## ' $(MAKEFILE_LIST) \
		| awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-12s\033[0m %s\n", $$1, $$2}'

setup: ## Install tools and dependencies
	pnpm install --frozen-lockfile
	git config core.hooksPath .githooks

run: ## Start the Vite dev server
	pnpm exec vite --port $(PORT)

build: ## Build the single-file offline page into dist/index.html
	pnpm exec vite build

build-web: ## Build the multi-file site for GitHub Pages into dist-web/
	pnpm exec vite build --mode web

open: build ## Build and open dist/index.html (works from file://)
	open dist/index.html

test: ## Unit tests (astronomy math)
	node --test 'test/*.test.js'

# The last line lets .githooks/pre-push skip a tree that already passed.
lint: ## Format check
	pnpm exec prettier --check .
	@git diff --quiet HEAD && git rev-parse 'HEAD^{tree}' >"$$(git rev-parse --git-path lint-ok)" || true

fmt: ## Format in place
	pnpm exec prettier --write .

check: lint test build build-web ## Everything CI gates on

clean: ## Remove build output
	rm -rf dist dist-web
