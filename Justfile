# task runner -- cmd.exe on Windows, bash on unix; Bun does the work.
[windows]
set shell := ["cmd.exe", "/c"]
[unix]
set shell := ["bash", "-c"]

# List recipes.
default:
    @just --list

# Install dev dependencies (TypeScript, Bun's types).
[group('setup')]
install:
    bun install

# Bundle into dist/justgo-badminton-fill.user.js (open that file in the browser to install or update it locally).
[group('build')]
build:
    bun run build.ts

# Build, then serve the script at http://127.0.0.1:8123/justgo-badminton-fill.user.js for the userscript manager.
[group('build')]
serve: build
    bun run serve.ts

# Example and property tests of the pure core (src/domain.ts).
[group('qa')]
test:
    bun test

# Lint + format check with Biome (the TS equivalent of ruff check + ruff format). `just lint --write` fixes.
[group('qa')]
lint *args:
    bunx biome check {{args}} .

# Format with Biome (120 columns, 2-space indent).
[group('qa')]
format:
    bunx biome format --write .

# Type-check with tsc.
[group('qa')]
typecheck:
    bunx tsc --noEmit

# Lint, type-check, test and build.
[group('qa')]
qa: lint typecheck test build
