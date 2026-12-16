# Slice 02: Gravitee GKO generator

## Goal
A generator under `gravitee/` that reads `../tms-services/docs/api/<service>.yaml` and emits GKO resources (one API per
service, plans per calling application, the policy chain), templates for plans and the ManagementContext reference,
and a pipeline step that runs it and validates the output. Show how the gateway token is stripped and the user-token
header preserved.

## Acceptance criteria
- [x] Generator `gravitee/generate.mjs` with tests (`node --test`, 6 of 6 pass).
- [x] One `ApiV4Definition` per service contract (10), an OAuth2 plan per caller, policy chain from the rules.
- [x] Templates: `templates/plan.yaml`, `templates/flows.yaml`, `templates/shared.yaml` (ManagementContext, AM resource, ExternalSecrets).
- [x] Pipeline template `pipelines/templates/gravitee-generate-and-apply.yml`: generate, server dry run, gated apply.
- [x] Sample output for one service (below).
- [x] Token handling shown (below and in `gravitee/README.md`).
- [ ] Installed GKO kinds listed from the cluster. Not run (`kubectl` denied). Kinds were checked against the GKO 4.11.x
  repository instead; the person runs `kubectl get crd | grep gravitee` before the first pipeline run.

## Decisions
- Plan type: OAuth2 plan with the `oauth2-am-resource` (Gravitee AM introspection). Chosen by the user 2026-11-17.
- **SDD over rules.** `.claude/rules/gravitee.md` says the gateway `Authorization` header is always stripped. SDD 5.5
  (updated 2026-10-31) and the edge proposal say: strip it only when `X-User-Token` is present; a system call keeps the
  bearer so the service can check the operation scope. The generator follows the SDD. Logged in `open-questions.md`.
- The plan keeps `propagateAuthHeader: true`; a `transform-headers` step with condition
  `{#request.headers['X-User-Token'] != null}` removes `Authorization`. Nothing touches `X-User-Token`.
- Plans: `checkRequiredScopes: true`, `modeStrict: false` (the token needs at least one listed scope). BFF: API-level
  scope on every API. Services: `tms-org:rbac.read`, `tms-org:directory.read` (scopes the services check today).
  workflow-service also `tms-sla:calendar.read`, `tms-sla:escalation.read`. Edge client: `tms-org:rbac.check` only.
- Upstream: `http://<service>.<tms-env>.svc.cluster.local:80` (Service port 80 in `tms-service-lib`).
- No values invented: APIM and AM URLs, GKO namespace, ESO kind and version, BFF client id and rate limit are empty in
  `env/<env>.yaml`, and the generator refuses to emit until they are set.

## Not in this slice
- Edge RBAC check policy: needs the JWT policy to read `X-User-Token` and an HTTP Callout configuration, neither
  confirmed against the installed policies. The services already check `X-User-Token` and run OPA.
- Muamalat shared product (published by the APIM team, SDD 8.3) and the Strapi read-only product (no contract).

## QA
Run 2026-11-17.
```
$ node --test
✔ one API per service contract, each with the BFF plan on its API-level scope only
✔ bearer is stripped only when X-User-Token is present; X-User-Token is never touched
✔ only the edge client gets tms-org:rbac.check; the BFF gets no operation scope
✔ every plan has a matching Application and Subscription
✔ no credential value in the output: only secret references
✔ refuses to emit while an env value is empty
ℹ tests 6
ℹ pass 6
ℹ fail 0

$ node generate.mjs --env <sample env> --api-dir ../../tms-services/docs/api --out gko-sample.yaml
{"ExternalSecret":2,"ManagementContext":1,"ApiResource":1,"ApiV4Definition":10,"Application":13,"Subscription":23}

$ node generate.mjs --env env/dev.yaml --api-dir ../../tms-services/docs/api --out x.yaml
generate: env values not set: namespace, managementContext.baseUrl, managementContext.environmentId, managementContext.organizationId, am.serverUrl, am.securityDomain, am.version, externalSecrets.apiVersion, externalSecrets.storeKind, bffClientId, rateLimit.limit, rateLimit.periodTime, rateLimit.periodTimeUnit
exit 1
```
The sample env (namespace `gravitee`, `example.test` URLs, rate limit 100/s) is test data, not SERA values.
The pipeline template parses as YAML (jobs generate, validate, apply). Azure DevOps template expansion was not run.

Sample output for sla-service (API, its subscriptions, and the workflow-service application):
```yaml
apiVersion: gravitee.io/v1alpha1
kind: ApiV4Definition
metadata:
  name: tms-sla
  namespace: gravitee
spec:
  contextRef:
    name: tms-dev-apim
    namespace: gravitee
  name: tms-sla
  description: TMS sla-service
  version: 0.1.0-draft
  type: PROXY
  listeners:
    - type: HTTP
      paths:
        - path: /tms-sla/v1
      entrypoints:
        - type: http-proxy
          qos: AUTO
  endpointGroups:
    - name: sla-service
      type: http-proxy
      endpoints:
        - name: sla-service
          type: http-proxy
          inheritConfiguration: false
          configuration:
            target: http://sla-service.tms-dev.svc.cluster.local:80
          secondary: false
  flowExecution:
    mode: DEFAULT
    matchRequired: false
  resources:
    - ref:
        name: tms-am-introspection
        namespace: gravitee
  flows:
    - name: tms-chain
      enabled: true
      selectors:
        - type: HTTP
          path: /
          pathOperator: STARTS_WITH
      request:
        - name: Rate limit
          enabled: true
          policy: rate-limit
          configuration:
            async: false
            addHeaders: true
            rate:
              useKeyOnly: false
              key: ''
              limit: 100
              periodTime: 1
              periodTimeUnit: SECONDS
        - name: Remove client identity headers
          description: The edge never forwards an identity or role header a client sent (edge proposal, step 6).
          enabled: true
          policy: transform-headers
          configuration:
            scope: REQUEST
            removeHeaders:
              - X-Tms-Oid
              - X-Tms-Roles
        - name: Strip gateway token on user requests
          description: 'SDD 5.1 and 5.5: with X-User-Token the bearer is removed and X-User-Token passes untouched. Without it the call is a system call and the bearer is forwarded, so the service can check the operation scope.'
          enabled: true
          policy: transform-headers
          condition: '{#request.headers[''X-User-Token''] != null}'
          configuration:
            scope: REQUEST
            removeHeaders:
              - Authorization
        - name: Correlation id
          description: Adds X-Correlation-Id when the caller sent none; an existing one passes untouched.
          enabled: true
          policy: transform-headers
          condition: '{#request.headers[''X-Correlation-Id''] == null}'
          configuration:
            scope: REQUEST
            addHeaders:
              - name: X-Correlation-Id
                value: '{#request.id}'
      response: []
  plans:
    tms-web-bff:
      name: tms-web-bff
      description: OAuth2 plan for tms-web-bff (Gravitee AM client credentials)
      mode: STANDARD
      security:
        type: OAUTH2
        configuration:
          oauthResource: tms-am-introspection
          extractPayload: false
          checkRequiredScopes: true
          modeStrict: false
          requiredScopes:
            - tms-sla
          propagateAuthHeader: true
      characteristics: []
      comment_required: false
      status: PUBLISHED
      type: API
      tags: []
      flows: []
    tms-workflow:
      name: tms-workflow
      description: OAuth2 plan for tms-workflow (Gravitee AM client credentials)
      mode: STANDARD
      security:
        type: OAUTH2
        configuration:
          oauthResource: tms-am-introspection
          extractPayload: false
          checkRequiredScopes: true
          modeStrict: false
          requiredScopes:
            - tms-sla:calendar.read
            - tms-sla:escalation.read
          propagateAuthHeader: true
      characteristics: []
      comment_required: false
      status: PUBLISHED
      type: API
      tags: []
      flows: []
---
apiVersion: gravitee.io/v1alpha1
kind: Subscription
metadata:
  name: tms-web-bff--tms-sla
  namespace: gravitee
spec:
  api:
    name: tms-sla
  application:
    name: tms-web-bff
  plan: tms-web-bff
---
apiVersion: gravitee.io/v1alpha1
kind: Subscription
metadata:
  name: tms-workflow--tms-sla
  namespace: gravitee
spec:
  api:
    name: tms-sla
  application:
    name: tms-workflow
  plan: tms-workflow
---
apiVersion: gravitee.io/v1alpha1
kind: Application
metadata:
  name: tms-workflow
  namespace: gravitee
spec:
  contextRef:
    name: tms-dev-apim
    namespace: gravitee
  name: tms-workflow
  description: TMS caller tms-workflow (Gravitee AM client)
  settings:
    app:
      type: service
      clientId: tms-workflow
```

## Security
- No credential in git or in the output: the ManagementContext uses `auth.secretRef`, the AM resource uses
  `[[ secret ... ]]` references; both Secrets come from OCI Vault through External Secrets.
- The apply step is a deployment job on environment `gravitee-<env>` (approvals there) and never runs for a pull request.
- Caller without an entry in `callers.yaml` gets no plan, so the gateway refuses it.
