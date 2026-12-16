# Gravitee edge policy: TMS API-level RBAC check

Status: PROPOSAL for the platform team (tms-services brief 02, item 7). 2026-10-31.
Sources: tms-services `docs/sdd/SDD.md` §5.1, §5.4, §5.5, §5.7, AD-14 to AD-16;
`docs/api/org-service-rbac.proposed.md` §3; Requirements Revision 5 (NR-05, NR-07).

The behaviour below is binding. The policy names in "Suggested Gravitee building blocks" are only a
suggestion: the platform team picks the policies that work in the installed Gravitee version.

## What the policy decides
For every request that carries `X-User-Token`, the edge asks org-service one question: may this
user reach this API? The check is skipped only when the request has no `X-User-Token` header (a
system call, SDD §5.5). The edge does not decide which operations or resources the user may use.
The OPA sidecar in each service pod decides that.

A request carries one or two tokens (SDD §5.1, §5.5):

| Header | Token | Who checks it at the edge |
| --- | --- | --- |
| `Authorization: Bearer` | Gravitee AM token of the calling application (client credentials). Never an Entra token | The API's Gravitee plan, including the API-level scope (AD-14). The plan trusts the Gravitee AM issuer and keys only, so an Entra token as the bearer is rejected with `401` |
| `X-User-Token` | Entra ID token of the person (or OBO token). Never a Gravitee AM token | This policy |

## Enabling
Enable this policy **per API, and only after org-service maps that API** (see API names). org-service
returns `allow: false` for an API it does not know, so enabling it on an unmapped API denies every user.

## Flow (per request, after the plan has accepted the bearer token)
1. **Is the `X-User-Token` header present?**
   - **Absent:** a system call (SDD §5.5). The plan has already verified the Gravitee AM bearer and
     its API-level scope. Make no `/rbac/check` call and forward the request **with the bearer**, so
     the service can check the operation scope. This is the only case that skips the check.
   - **Present but empty or whitespace-only:** deny with `401`. Never treat it as absent.
   - **Present:** strip the gateway bearer before forwarding (SDD §5.1) and continue. From here the
     check always runs; there is no other skip.
2. **Pick the issuer by its `iss` claim, then verify the token fully.** Reading `iss` before
   verification only chooses which keys and rules apply. Nothing is trusted until step 3 has passed.
   **Any issuer other than Entra, including the Gravitee AM issuer: deny with `401`.**
3. **Entra token** (`iss` = `https://login.microsoftonline.com/{tenantId}/v2.0`):
   - Signature checked against the Entra JWKS
     (`https://login.microsoftonline.com/{tenantId}/discovery/v2.0/keys`, cached and refreshed on an
     unknown `kid`). Accept RS256 only. Reject `alg: none` and every HS* algorithm.
   - `iss` equals the tenant issuer exactly.
   - `aud` equals the TMS API audience. This is the same value the services use for
     `Entra:Audience`, the app ID URI `api://<tms-api-client-id>`.
   - `exp` is present and in the future, and `nbf` (if present) is in the past. Allow at most
     60 seconds of clock skew, the same as the services.
   - Only after all of the checks above pass, read `oid` from the verified claims. If `oid` is
     missing or empty, deny with `401`. Never read `oid` from an unverified decode, and never from
     a request header, query string or body.
   - Go to step 4.
4. **Call the check:**
   ```
   POST https://apim.sera.gov.sa/tms-org/v1/rbac/check
   Authorization: Bearer <edge's Gravitee AM client-credentials token, scope tms-org:rbac.check>
   Content-Type:  application/json

   { "oid": "<oid from step 3>", "api": "<API name, see API names>" }
   ```
   - The call has no `X-User-Token`, so it is a system call (step 1) and never triggers a check
     itself. The same holds for the sidecars' `/rbac/snapshot` and `/rbac/version` calls.
   - Credentials go in headers only, never in the URL or query string (NR-07). The edge client
     secret is held in OCI Vault.
   - org-service checks the edge token like any other system call (signature, issuer, audience,
     expiry, and the `tms-org:rbac.check` scope). The edge gets no shortcut because it is the edge.
   - Use a call timeout of **2 seconds**. Do not retry within the same request.
5. **Decide. The request is allowed only when the response is HTTP `200` and its JSON body has
   `allow` equal to the boolean `true`.** Every other outcome is a deny:
   - `200` with `{"allow": false}` → `403`.
   - `200` where `allow` is missing, not a boolean, `"true"` as a string, or the body is not JSON
     → `403`.
   - Any status other than `200` (`401`, `403`, `422`, `5xx`, and also `3xx` and `204`) → `503`.
   - Timeout, connection error or TLS error → `503`.

   A `503` here is still a deny. The upstream service is never called.
6. **On allow,** forward the request with `X-User-Token` (the bearer was stripped in step 1). The
   token is still sent, because the service validates `X-User-Token` again (SDD §5.4: services
   never trust a permission they cannot verify). The edge must not add an identity or role header for the service to trust. Any such
   header the client sends, such as `X-Tms-Oid` or `X-Tms-Roles`, is removed.

The edge never logs either token. It logs the decision, `oid`, `api`, the check's status code and
its latency.

## Revocation window: 60 seconds (SDD §5.7)
A revoked permission must stop working within 60 seconds of the change in org-service.
- The edge does not subscribe to RBAC events and does not keep a copy of the matrix.
- **No decision cache is needed.** The simplest compliant setup calls `/rbac/check` on every
  request.
- If a cache is needed for latency:
  - Cache only `allow: true` decisions, keyed on `(oid, api)`. Never key on the token. Never cache
    a deny, an error or a timeout.
  - TTL is **at most 30 seconds**. This leaves room inside the 60-second window for clock drift
    between edge nodes. A TTL of 60 seconds or more is out of spec.
  - Each gateway node has its own cache. Nothing is shared across environments.
- `/rbac/check` responses carry `Cache-Control: no-store`. Any HTTP-level response cache must
  respect that. The only allowed cache is the decision cache described above.

## API names (`api` field)
The value is the API context path without the version, so one constant per Gravitee API:

| Gravitee API (context path) | `api` | org-service status |
| --- | --- | --- |
| `/tms-task/v1` | `tms-task` | mapped |
| `/tms-audit/v1` | `tms-audit` | mapped |
| `/tms-org/v1` | `tms-org` | mapped |
| `/tms-sla/v1`, `/tms-file/v1`, `/tms-integration/v1`, `/tms-reporting/v1`, `/tms-rules/v1`, notification, collaboration | `tms-sla`, `tms-file`, … | **not mapped yet** |

org-service returns `allow: false` for an API name it doesn't know. **Do not enable this policy on
an API until that API is mapped in org-service** (see Enabling). If you do, every user is denied on
that API. tms-services tracks this as an open point.

## Scopes (AD-14: one scope per API and operation)
The naming is proposed and needs confirmation.

| Scope | Granted to (Gravitee AM client) | Used for |
| --- | --- | --- |
| `tms-org:rbac.check` | the edge policy's own client only (proposed name `tms-edge`) | `POST /tms-org/v1/rbac/check` |
| `tms-org:rbac.read` | each TMS service client (sidecar subscriber) | `GET /tms-org/v1/rbac/snapshot`, `GET /tms-org/v1/rbac/version` |
| `tms-<api>:<operation>` (e.g. `tms-task:tasks.write`) | calling service clients, for system actions | step 1 (no `X-User-Token`), checked by the plan. Defined per API as each one is published |
| API-level scope only (e.g. `tms-task`) | the BFF's client (user path) | lets the plan accept the BFF's bearer on user requests, which always carry `X-User-Token` |

The edge client holds `tms-org:rbac.check` and nothing else. No client except the edge's gets
`tms-org:rbac.check`.

**The BFF's client gets API-level scopes only, never a system-operation scope** (`tms-<api>:<operation>`,
`tms-org:rbac.*`). The BFF only acts for a person, so it never needs one. If a BFF request ever
arrives without `X-User-Token` (a BFF bug, SSRF or compromise), the skip in step 1 makes it a system
call. It then gets `403` at the service on every route: services accept a system caller only on
routes that require an operation scope, and every other route is user-only by default.

## Suggested Gravitee building blocks (platform to confirm)
- **JWT validation** for `X-User-Token`, with one configuration: Entra only (step 3). Any other issuer,
  including Gravitee AM, is `401` (step 2). The AM token is validated only by the plan, as the bearer.
  Check that the installed JWT policy can read a header other than `Authorization`. If it can't, a
  small Groovy or custom policy step is needed.
- **HTTP Callout** for step 4. Set exit-on-error with the error condition "status is not 200, or
  `allow` is not true". Set the error status as in step 5 and do not forward the callout body.
- **Cache** (optional) only as described in the revocation section.
- **Transform headers** to remove client-supplied `X-Tms-*` headers.

## Tests the platform team should run before enabling
1. Valid Entra token with an assigned role → `200` from upstream.
2. Same user with the role revoked in org-service → denied within 60 seconds.
3. Expired token, wrong `aud`, wrong `iss`, bad signature, or `alg: none` → `401`, no callout made.
4. org-service down or slow (over 2 seconds) → `503`, upstream not called.
5. `/rbac/check` returns `200 {"allow": "true"}` (string) → `403`.
6. Client sends `X-Tms-Oid` → header removed before upstream.
7. No `X-User-Token`, Gravitee AM bearer with the right scope → forwarded with the bearer, no
   callout. With the wrong scope → rejected by the plan.
8. A BFF call with a valid Entra `X-User-Token` is **always** checked: the callout is made on every
   such request, whatever the API, path or method, and a `200 {"allow": false}` gives `403` with
   upstream not called. This includes requests to `/tms-org/v1/rbac/*`.
9. A Gravitee AM token sent in `X-User-Token` (valid signature, right scope) → `401`, no callout,
   upstream not called.
10. The policy is enabled only on APIs marked "mapped" in API names; an unmapped API has it off.
11. An Entra token (valid, right audience) sent as the `Authorization: Bearer` → `401` from the plan,
    upstream not called.
12. `X-User-Token` present but empty, or whitespace only → `401`, no callout, upstream not called.
13. The BFF's Gravitee AM client holds no `tms-<api>:<operation>` or `tms-org:rbac.*` scope: check its
    client configuration in Gravitee AM. A request with the BFF's bearer and no `X-User-Token` to a
    system route → `403` from the service.

## Open points
- Confirm the scope names and the edge client name (`tms-edge`).
- Confirm the `api` name format (context path without version), and map the remaining APIs in
  org-service before the policy is enabled on them.
- Decided 2026-10-31 (SDD §5.5 updated): a system call carries no `X-User-Token` and is checked by
  the plan's scope only; the OPA sidecar still checks the operation. Done in tms-services (R5-03
  task 3, 2026-10-31): the services read the system token from the forwarded bearer when there is no
  `X-User-Token`, and return `401` for an AM token, or an empty value, in `X-User-Token`.
- Check timeout (2 seconds) and cache TTL (at most 30 seconds, or none) against measured
  org-service latency.
