<!-- Auto-generated template: update with repo-specific examples when code is present -->
# Copilot / AI agent instructions (concise)

Purpose
- Short, executable guidance so an AI agent can quickly discover project shape, build/test flows, and repo-specific conventions.

Quick status (scan 2025-09-20)
- This repository currently contains no source code or manifests — only this instructions file. Treat this as a "discovery-first" repo: run the discovery commands below or point me to the project subfolder to populate concrete examples.

Essential discovery steps (ordered)
1. Look for language manifests at repo root: `package.json`, `pyproject.toml`, `requirements.txt`, `go.mod`, `Cargo.toml`, `pom.xml`.
2. Inspect `README.md` and `.github/workflows/*.yml` for custom build/test steps.
3. Search for entrypoints: `src/`, `cmd/`, `bin/`, `__main__.py`, or `index.js`.
4. Search for env/integration indicators: `.env`, `DATABASE_URL`, `AWS_`, `GCP_`, `REDIS_`.

Quick discovery commands (run at repo root)
```zsh
ls -la package.json pyproject.toml requirements.txt go.mod Cargo.toml README.md .github/workflows || true
rg --hidden "package.json|pyproject.toml|requirements.txt|go.mod|README.md|Dockerfile" || true
``` 

How to act after discovery
- If `package.json` found: open `package.json` and prefer `npm ci` (or `pnpm install` / `yarn` if lockfile present), then inspect `scripts` for `build`, `test`, `start` targets.
- If Python files / `requirements.txt`: create a venv and run `pytest` if tests exist.
- If `Dockerfile` but no local scripts: prefer building in Docker for parity.

Project-specific notes (edit after scan)
- Replace this section with concrete file paths and single-line examples (e.g., "API server: `cmd/api/main.go` — run `go run ./cmd/api`", or "Web app: `client/` — runs with `npm run dev`").

What to update when editing this file
- Add a one-line "Quick status" timestamp when you update.
- Add 2–3 example commands for build/test/debug (copyable) and point to the files that contain the main entrypoints.

Integration checklist for PRs
- Verify environment variables used in code are documented in `.env.example` or `README.md`.
- If adding runtime deps, update the manifest (`package.json` / `requirements.txt` / `pyproject.toml`) and add one test covering behavior.

Next actions for the AI agent
1. If you want a targeted update, run the discovery commands above and paste any found manifests or `README.md` here.
2. Or tell me the source folder path to scan and I will extract concrete examples and replace placeholders.

---
This file was auto-created because no AI guidance or source files were present during the scan. Replace placeholders with repo-specific examples to make agents immediately productive.
