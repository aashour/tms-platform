# Local TMS platform (slice 08)

DEV ONLY. The whole platform on one machine: 11 services (each with a migration job and an OPA sidecar), tms-web, Strapi,
Elsa Studio, PostgreSQL, RabbitMQ, Redis, MinIO, ClamAV, an OTel collector and a Caddy gateway.
Owner decisions are in `docs/notes/decisions.md` (2026-11-25): reverse proxy as gateway, real Entra sign-in, real Moamalat,
Graph, EWS and SMTP. There are no stand-ins for those, so you need your own non-prod credentials.

## Prerequisites
- Docker Desktop with Compose v2. Memory: not measured yet. With 8 GB given to Docker Desktop, building all images in
  parallel crashed BuildKit (`failed to receive status: rpc error: code = Unavailable desc = error reading from server: EOF`).
  Build two at a time first: `COMPOSE_PARALLEL_LIMIT=2 COMPOSE_BAKE=false docker compose -f local/docker-compose.yml build`.
- Network access to `login.microsoftonline.com`, `api-nonprod.sera.gov.sa`, `mail.sera.gov.sa` (VPN if needed).
- An Entra app registration for the BFF with redirect URI `http://localhost:3000/api/auth/callback`, plus the Gravitee AM clients
  (one per service, `tms-<service>`, and `tms-web-bff`).

## Start
```bash
cp local/.env.example local/.env      # fill every empty value; see the comments in the file
docker compose -f local/docker-compose.yml up -d --build
docker compose -f local/docker-compose.yml ps
```

Generate the values `.env.example` cannot invent (run from `tms-platform/`):
```bash
# Hub key pair: paste the two lines into HUB_TOKEN_PRIVATE_JWK and HUB_TOKEN_JWKS
node -e "const j=require('../tms-web/node_modules/jose');(async()=>{const k=await j.generateKeyPair('ES256',{extractable:true});const p=await j.exportJWK(k.privateKey);const u=await j.exportJWK(k.publicKey);const kid=await j.calculateJwkThumbprint(u);p.kid=u.kid=kid;u.alg='ES256';u.use='sig';console.log(JSON.stringify(p));console.log(JSON.stringify({keys:[u]}))})()"
# SESSION_SECRET / CSRF_SECRET: any 32+ random characters. CHAT_ENCRYPTION_KEY: base64 of 32 random bytes.
openssl rand -base64 32
```

## Stop and reset
```bash
docker compose -f local/docker-compose.yml down        # keeps data
docker compose -f local/docker-compose.yml down -v     # deletes every volume (databases, buckets, ClamAV signatures)
```

## URLs (all on 127.0.0.1)
| What | URL |
| --- | --- |
| tms-web (sign in with Entra) | http://localhost:3000 |
| Gateway, same paths as Gravitee | http://localhost:8080/tms-task/v1/... |
| Strapi admin | http://localhost:1337/admin |
| Elsa Studio (own mock OIDC; any user name, claims `{"groups":["dev-workflow-admins"]}`) | http://localhost:5001 |
| MinIO console | http://localhost:9001 |
| RabbitMQ console | http://localhost:15672 |
| PostgreSQL | localhost:5432 |

## Users and roles
Sign-in is real Entra, so the users are your directory users. Roles are app-managed (AD-13):
- `SUPER_ADMIN_OID` (your Entra object id) gets `super_admin` at the first org-service migration.
- Sign in as that user, then assign the org roles (Governor's Office, Sector Head, Department Manager, Section Head,
  Employee, System Admin, Auditor) to other directory users through org-service (`/tms-org/v1/...`). There is no seed for them.
- The 60-second revocation window applies: a new assignment reaches each OPA through the broker event or the 30 s version poll.

## Smoke test
Interactive Entra sign-in cannot be scripted, so give the script an Entra access token for `TMS_API_SCOPE`
(for example `az account get-access-token --scope <TMS_API_SCOPE> --query accessToken -o tsv`):
```powershell
.\local\smoke.ps1 -UserToken <token>
```
It prints PASS or FAIL per step and exits 1 on a failure. It creates a real task, uploads a small file, and the notification
step can send real mail through the configured SMTP relay: use a non-prod mailbox.

## Known gaps
- Cannot run without your real credentials: every service fails its start-up validation while the `.env` values are empty.
- Strapi: the notification templates need `CMS_API_TOKEN`, a read-only API token you create in the Strapi admin after the first start,
  then `docker compose ... up -d notification`. Notification-service waits for Strapi to be healthy.
- Only `super_admin` is seeded; see Users and roles.
- Health probes use `/healthz` (liveness). `/readyz` stays red until RBAC data has reached the OPA sidecar.
- The collaboration hub is reachable at `/tms-collab/hubs/...` through the gateway; the BFF mints the hub token with the key in `.env`.
- The OTel collector has no healthcheck (no shell in the image).
- Images are pinned by tag, except MinIO (digest). Pin the others by digest when Harbor mirrors them.
- More notes: `docs/notes/platform-requests.md`, section "For local compose".
