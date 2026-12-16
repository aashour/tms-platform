---
description: "tms-platform slice 08: the whole TMS platform running locally from one docker-compose file"
---
# 08-local-compose
Fresh session. Goal: one command, `docker compose -f local/docker-compose.yml up -d --build` from `tms-platform/`, brings up the full TMS platform on a developer machine, and a smoke script proves it works. DEV ONLY: nothing here is used in any environment.

Read first, and reuse instead of rewriting: `../tms-services/deploy/local/docker-compose.yml` (+ `initdb/`, `.env.example`), `../tms-cms/deploy/local/docker-compose.yml`, `../tms-elsa-studio/deploy/local/docker-compose.yml` (elsa-server stub, mock-oidc), `../tms-web/docker-compose.yml`, each repo's `Dockerfile`, the auth setup in `../tms-services/src/BuildingBlocks` (how services accept the user token and the system bearer, and any dev token mode), `../tms-web/src/lib/config.ts` (`MOCKS`), `docs/notes/cluster-facts.md`, `.claude/rules/*.md`.

ASK first (AskUserQuestion, one question each), record the answers in `docs/notes/decisions.md`, never assume:
- A. Gateway: (1) a small reverse proxy (Caddy or NGINX) that serves the same `/tms-<svc>/v1/...` paths as Gravitee and passes `Authorization` and `X-User-Token` (recommended: light, and the services still check every token); or (2) real Gravitee APIM 4.11.15 + AM in compose with the `gravitee/generate.mjs` output (heavy: MongoDB, Elasticsearch, operator kinds not available without Kubernetes).
- B. Identity: (1) one mock OIDC issuer for the user sign-in (Entra stand-in) and a second for client credentials (Gravitee AM stand-in), with test users per org role, and the services and BFF pointed at them by configuration only (recommended); or (2) the services' existing dev token mode, if it exists, with tms-web `MOCKS=on`.
- C. External systems: (1) local stand-ins: Mailpit for SMTP, WireMock stubs for Moamalat (from `../tms-services/docs/api/moamalat-openapi.json`), Microsoft Graph (directory and manager) and EWS (recommended); or (2) leave them unset, so those features stay off.

Then build:
1. `local/docker-compose.yml`, one file, project name `tms-local`:
   - Infrastructure: PostgreSQL (one database and role per service, Strapi and Elsa included, from the existing initdb), RabbitMQ, Redis, MinIO with buckets (file working store, the DMS archive bucket with object lock, Strapi media), ClamAV, OPA sidecar equivalent (one OPA per service is not needed locally; follow how tms-services compose already does it and say so), OTel collector, plus the answers to A, B and C.
   - Application: the 11 tms-services images (`../tms-services/Dockerfile`, `--build-arg SERVICE=<Name>`), each with a one-shot migration container before it (`/app/efbundle`), `depends_on` with `condition: service_healthy` / `service_completed_successfully`; Strapi (`../tms-cms`), Elsa Studio with the elsa-server stub (`../tms-elsa-studio`), tms-web (`../tms-web`).
   - Wiring by environment variables only, using the services' real configuration keys (read them from the code and `deploy/helm/env/dev.yaml`; do not invent keys). No code changes in other repos: if something cannot run locally without one, list it in `docs/notes/platform-requests.md` under "For local compose" and leave that part off.
   - Healthchecks on every long-running container; pinned image versions (tags with exact versions; digests where the repo already pins one); every port bound to `127.0.0.1`; named volumes; one network.
2. `local/.env.example` with every variable and DEV ONLY placeholder values (no real secret, never copy from Vault). `local/.env` is gitignored.
3. Seed: Strapi content seed (`SEED_TARGET=dev`), an RBAC seed so each test user has its org role, and a few Moamalat stub items.
4. `local/smoke.ps1` (PowerShell 5.1, ASCII only): waits for health, signs in as a test user through the BFF, creates a task, reads it back, checks a notification appears, uploads a small file and gets Clean from ClamAV, runs `POST /audit/verify`; prints PASS/FAIL per step and exits 1 on a failure.
5. `local/README.md`: prerequisites (Docker Desktop memory: say how much the stack needs, measured), start, stop, reset (`down -v`), the test users and their roles, URLs per UI, and known gaps.
6. Prove it: run `docker compose config` (must parse), `up -d --build`, wait, `docker compose ps` (all healthy), and `local/smoke.ps1`. Paste the real output into `docs/notes/progress.md`. If a step fails, fix the compose file; do not change other repos.

Out of scope: Kubernetes, Helm, the GKO operator, Gravitee AM real configuration, production values. Do not push.