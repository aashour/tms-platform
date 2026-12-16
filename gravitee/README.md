# gravitee

Generator for the Gravitee Kubernetes Operator (GKO) resources of TMS, for APIM 4.11.15. Rules: `.claude/rules/gravitee.md`.
The pipeline runs it (`pipelines/templates/gravitee-generate-and-apply.yml`). The generated resources are a pipeline
artifact. They are never committed.

| Path | Holds |
|---|---|
| `generate.mjs` | Reads `../tms-services/docs/api/<service>-service.yaml`, writes one multi-document YAML file |
| `generate.test.mjs` | Tests for the generator (`node --test`) |
| `callers.yaml` | Calling applications: Gravitee AM client id and the scopes each one needs per API |
| `am-scopes.mjs` | A person runs it: creates the scopes from `callers.yaml` in one Gravitee AM domain and gives each client its scopes as Default scopes (`apis: all` = `tms-<api>:*` per API; idempotent, `--dry-run`, bearer from `GRAVITEE_AM_TOKEN`) |
| `templates/flows.yaml` | Policy chain on every API: rate limit, remove client `X-Tms-*` headers, strip the bearer on user requests, correlation id |
| `templates/plan.yaml` | OAuth2 plan (Gravitee AM introspection), one per caller per API |
| `templates/shared.yaml` | ManagementContext, `oauth2-am-resource` ApiResource, and the ExternalSecrets for their credentials |
| `env/<env>.yaml` | Non-secret inputs per environment. Empty values must be filled; the generator refuses to run with any empty value |

What it emits per environment: one `ApiV4Definition` per service contract, one `Application` per caller, one
`Subscription` per caller and API, plus the shared resources. Kinds and fields are checked against the GKO 4.11.x
CRDs and examples (`docs/notes/decisions.md`, 2026-11-17).

## Tokens on the way to the service
- The OAuth2 plan validates the gateway bearer (`Authorization`) by Gravitee AM introspection, and checks the caller's scopes.
- With `X-User-Token` (a user request): the flow removes `Authorization`; `X-User-Token` goes to the service untouched.
- Without `X-User-Token` (a system call, SDD 5.5): the bearer goes to the service, which checks the operation scope.
- Client-sent `X-Tms-Oid` and `X-Tms-Roles` are always removed.

## Run and test (from `tms-platform/gravitee`)
```bash
npm ci --ignore-scripts
```
```bash
node --test
```
```bash
node generate.mjs --env env/dev.yaml --api-dir ../../tms-services/docs/api --out gko-dev.yaml
```

## Check against the cluster (a person runs these)
Confirm the installed GKO serves the kinds the generator uses:
```bash
kubectl config use-context <gko-cluster-context>
```
```bash
kubectl get crd | grep gravitee
```
Expected, at least: `apiv4definitions`, `apiresources`, `applications`, `managementcontexts`, `subscriptions` (all `gravitee.io`). Then:
```bash
kubectl apply --dry-run=server -f gko-dev.yaml
```

## Not generated here
- The edge RBAC check policy (`docs/notes/gravitee-edge-rbac-policy.proposed.md`): its JWT and HTTP Callout policy settings are not yet confirmed against the installed policies.
- Muamalat: published once by the APIM team as a shared product (SDD 8.3). TMS only subscribes.
- Strapi published-content API: no OpenAPI contract for it in `tms-services/docs/api`.
