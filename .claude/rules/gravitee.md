---
paths:
  - "gravitee/**"
---
# Gravitee rules (SDD §5, §8)
- Target **Gravitee APIM 4.11.15**, managed through the **Gravitee Kubernetes Operator (GKO)**. API resources are **generated inside the pipeline** from `../tms-services/docs/api/<service>.yaml` (one API per service) and are **not hand-written or committed**. This repo holds the generator and the shared inputs (policy chain, plan and application templates, ManagementContext reference), never the generated output. Plans per **calling application** (BFF and each service), authenticated with Gravitee AM bearer tokens (client credentials, one AM client per caller).
- Policy chain: validate gateway token -> rate limit -> **strip the gateway `Authorization` header before the upstream only when the request carries `X-User-Token` (a user action)** -> pass the user-token header (`X-User-Token`) untouched. A system action has no `X-User-Token`: the calling service's own Gravitee AM bearer is its only token, so keep `Authorization` for the upstream (SDD 5.5, 2026-10-31). A Gravitee AM token inside `X-User-Token` is rejected at the edge (401) -> add correlation id. APIM never validates or replaces the user token.
- Strapi content: a read-only API product for published content only. Muamalat: publish the API **once** as a shared product (SDD §8.3 Reuse), not per project.
- Verify every GKO kind, field and policy name against the **installed** CRDs, not from memory (human command, context first: `kubectl get crd | grep gravitee` then `kubectl explain <kind>.spec`) and the 4.11 docs. Record the kinds actually used in `docs/notes/decisions.md`. The ManagementContext points at the APIM management API through a credential held in a Secret from External Secrets; never in git.
- No client secrets or tokens in git; reference by name. Do not call a management API.
