# Platform requests from tms-services

2026-10-30. Source: SDD section 5.7, AD-16.

## OPA sidecar (TMS scope only, open source, no purchase)
- OPA is open source (Apache 2.0). No licence, no commercial management plane.
- Mirror the pinned OPA image into Harbor.
- Inject the sidecar in the TMS service Helm charts only. No shared or central OPA.
- Small resource requests and limits.
- Run non-root with a read-only root filesystem.
- Decision logs go to stdout and the existing logging.
- Cybersecurity reviews it as any new component.
- Pin one OPA 1.x version and use the same version in CI and in the sidecar image, so a policy that passes in CI behaves the same in the pod.
- The sidecar listens on 127.0.0.1 only and exposes no containerPort and no Service. The OPA Data API has no authentication and must stay pod-local (security review of r5-03).

## Gravitee edge policy
- A policy that calls `POST /tms-org/v1/rbac/check` at runtime and fails closed. Spec (proposal): `gravitee-edge-rbac-policy.proposed.md`.

## CI: Rego policy tests
- Add a pipeline step in the tms-services Azure DevOps pipeline that runs `opa test policy/ -v` and fails the build on any failure.
- Use the same pinned OPA 1.x version as the sidecar image.
- Today the tests run only on a developer machine (27 of 27 pass).

## RabbitMQ: one account per service (04a M3)
- Create a separate RabbitMQ user for each TMS service. Each may publish only to its own exchange and consume only its own queues, with no wildcard permissions.
- Today sla-service accepts events from any publisher on the broker. Per-service accounts make the event source trustworthy.
- Credentials go in the existing secret store, one secret per service.

## From tms-platform slice 01 (2026-11-16): changes needed in other sub-projects
- tms-services: `tms-service-lib` sets no `imagePullSecrets`. If the Harbor `tms` project is private, add a value for it (the baseline creates the secret `harbor-robot-pull` in each namespace).
- tms-web: no Helm chart yet. It needs one with its own NetworkPolicy (ingress from the F5 ingress controller only; egress to Gravitee, Redis, Entra, DNS). The baseline default-deny blocks it until then. The baseline holds its `VirtualServer` and needs the service name and port.
- tms-services: the empty `global.egress.*` targets in `deploy/helm/env/<env>.yaml` need the real addresses (see `open-questions.md`); the platform has no source for them yet.

## From tms-platform slice 04 (2026-11-17): observability
- tms-services (workflow-service): emit a gauge `tms.workflow.faulted_instances` (Prometheus `tms_workflow_faulted_instances`), the number of Elsa instances in Faulted state. Alert `TmsElsaFaultedInstances` never fires until it exists.
- tms-services: add a `team` label to every rule in `deploy/observability/prometheus-rules.yaml` (rules/observability.md: every alert has an owner team). Until then those alerts go to the default `tms-services` receiver.
- tms-services (audit-service, integration-service): the collector counts log lines today ("Audit chain broken", "Daily audit verify/anchor failed", "failed with ...; retrying on the next round", "Closure reply for task ... failed"). Keep those messages unchanged, or replace them with counters `tms.audit.chain_broken`, `tms.audit.verify_failed`, `tms.moamalat.sync_failed` and tell the platform.

## From tms-platform slice 05 (2026-11-17): DR audit verification
- tms-services (audit-service): after a database restore there is no way to get a fresh chain verification the same day. `GET /audit/verify` returns the latest stored row (restored with the backup), and `DailyAuditJob` runs only when no verification exists for the current Riyadh day. SDD 11.3 needs a recorded verification of the restored chain. Proposal: an Auditor or System Admin endpoint that runs `AuditVerifier.VerifyAsync` now (audited), or a verify at startup.
- tms-services: `docs/notes/runbook.md` "Disaster recovery" says to run `GET /audit/verify` after a restore; that reads a stale result. Point it at `tms-platform/docs/notes/runbook.md` section 8 or fix it with the endpoint above.

## From tms-web web-10 (2026-11-17): web ingress, file streaming, hub, egress
- tms-web now has its chart at `tms-web/deploy/helm/tms-web` (release `tms-web`, Service `tms-web`, port 80, container port 3000) and no VirtualServer of its own. Set `web.service: tms-web` and `web.port: 80` in `oke/tms-baseline/values-<env>.yaml`. It is in the umbrella (`deploy/tms-umbrella`, off by default, `fullnameOverride: tms-web`).
- Baseline VirtualServer `tms-web`, upstream `web` (`oke/tms-baseline/templates/virtualserver.yaml`): set `client-max-body-size: 51m`, `read-timeout: 300s`, `send-timeout: 300s`. Reason: file bytes (up to 50 MB) now stream through the BFF to file-service (NR-07, no pre-signed URLs); the NGINX default body size is 1m.
- Gravitee API `tms-file`: endpoint `http.readTimeout: 300000` (ms). The generator sets no timeout, so the 10 s default cuts uploads and downloads. Upstream and BFF both use 300 s.
- Gravitee API `tms-collaboration`: endpoint `http.readTimeout` above the SignalR long-poll wait (at least 120000 ms). Chat now uses LongPolling (token in the header, never in the URL); a 10 s timeout breaks every poll.
- Q1, hub path `/tms-collab/hubs/tasks`: the browser sends `Authorization: Bearer <hub token>` signed by tms-web (`HUB_TOKEN_ISSUER: tms-web`, its JWK in OCI Vault `<env>-tms-web-hub-token-jwk`). The OAuth2 (AM) plans reject that token. Need: a JWT plan on that path that validates the hub token against the tms-web public key and forwards `Authorization` untouched (no `X-User-Token` on these calls, so the strip step already skips them). The browser calls APIM cross-origin: CORS for the web host, methods GET/POST, request header `Authorization`, `X-Requested-With`, credentials off. Chat fails closed until then; never fall back to WS/SSE (token in the query string).
- Q2, AM client `tms-web-bff`: the BFF token request sends no `scope` (`tms-web/src/lib/auth.ts`). The plans require an API-level scope (`tms-<api>`). Either grant those scopes to `tms-web-bff` as AM default scopes, or confirm the scope list and the BFF will send it (one-line change).
- Egress (tms-web `values.yaml` `networkPolicy.httpsEgressCidrs`, today `0.0.0.0/0` on 443, security Medium): send the CIDRs for (a) the Gravitee gateway the BFF calls (`GRAVITEE_BASE_URL`, `https://apim.sera.gov.sa`), (b) the Gravitee AM token endpoint, (c) Entra ID (`login.microsoftonline.com`), or the egress proxy if Entra goes through it as `tms-services/deploy/helm/env/<env>.yaml` says (then also the proxy URL; Node fetch does not use a proxy unless configured). If the BFF can call the in-cluster gateway (`gravitee` namespace, 8082) like the services, say so and the chart will use a namespace rule instead.
- Redis for tms-web: the chart allows namespace `redis` port 6379; the services expect managed Redis on 6380 with TLS by CIDR. Confirm which, and the address.
- tms-web values still marked CHANGE: F5 ingress controller namespace, web host (`BFF_BASE_URL` = baseline `web.host`, open-questions 2026-11-16).

## From tms-platform slice 06 (2026-11-21): cluster values
- tms-web (`tms-web/deploy/helm/tms-web`, `networkPolicy.httpsEgressCidrs`): add the OKE LB subnet in front of Gravitee, port 443 (owner 2026-11-21): dev and uat `10.100.168.0/24`, prod `10.100.160.0/24`, in the per-environment values. Not done here (tms-platform does not edit tms-web). The other CIDRs from web-10 (AM token endpoint, Entra or the egress proxy) are still open.
- Platform (cluster owners): upgrade prod Gravitee APIM from 4.11.10 (read 2026-11-21) to 4.11.15 before TMS deploys there. TMS targets 4.11.15.
- Platform (cluster owners): the prod NLB `gravitee-apim-gateway-nlb` (10.100.160.33:443) selects the `gateway-mtls` pods. Confirm which prod hostname and gateway the TMS services and the BFF call, and whether that path asks for a client certificate.
- Platform (cluster owners): the generator sets endpoint `http.readTimeout` 300000 ms (`tms-file`) and 120000 ms (`tms-collab`). The gateway-wide request timeout (APIM gateway `http.requestTimeout`) also cuts a request; read it on each cluster and raise it above 300000 ms if it is lower. Then confirm the field on both versions: `kubectl explain apiv4definitions.spec.endpointGroups.endpoints.sharedConfigurationOverride`.

## From the 2026-11-21 security review (tms-services/docs/notes/reviews/2026-11-21-security.md)
- M3: the baseline copies the `*.sera.gov.sa` private key into every `tms-<env>` namespace. Limit `get/list secrets` there to the ingress controller and ESO and audit that RBAC. Owner decision 2026-11-21: end TLS on the OCI load balancer with an OCI Certificates certificate, so the key never enters the cluster (slice 07-tls-on-oci-lb). The RBAC limit still applies while any namespace holds the wildcard.
- M2: for Elsa Studio's new OCI native ingress class: private load balancer (IngressClassParameters `isPrivate: true`), its subnet, and an NSG admitting only the internal admin network. Confirm before Studio's `className` is set.
- L6: give the Gravitee load balancer reserved IPs (nonprod 10.100.168.52, prod 10.100.160.33) as /32 for tms-services egress instead of the whole LB subnet, once confirmed; confirm the prod subnet on the prod context.
- L7: confirm the tms-web load balancer has only a 443 listener, or redirects 80 to 443.

## From tms-platform slice 07-tls-on-oci-lb (2026-11-22): TLS on the OCI load balancer
`oke/tms-baseline` 0.3.0 no longer renders the `tls-ingress-cert` ExternalSecret or the tms-web VirtualServer. It renders an
`Ingress` `tms-web` for a new private OCI native ingress class, with TLS from an OCI Certificates certificate
(annotation `oci-native-ingress.oraclecloud.com/certificate-ocid`, unverified on the cluster). No TMS namespace holds the
wildcard key after the upgrade (decision M3, 2026-11-21; class choice 2026-11-22).

### For the platform team (cluster owners)
- Create the tms-web OCI native ingress class per cluster: `IngressClass` with controller `oci.oraclecloud.com/native-ingress-controller`, and `IngressClassParameters` (`ingress.oraclecloud.com/v1beta1`) with `isPrivate: true`, its own `subnetId` and `loadBalancerName`. Send back the class name (baseline `web.ingressClassName`) and the LB subnet CIDR (tms-web NetworkPolicy, below).
- Create an OCI Certificates certificate per environment for the tms-web host, imported or issued in OCI Certificates (the key stays there). Send back the OCID (baseline `web.certificateOcid`). Give the controller's principal the IAM policy its docs require to read that certificate ("Principal Credential Setup"; not read here).
- Confirm on the installed controller (1.4.6 or later): `certificate-ocid`, `https-listener-port: "443"` (no 80 listener, review L7), `backend-tls-enabled: "false"`, `listener-connection-idle-timeout: "300"`, `healthcheck-protocol`/`-path`/`-return-code`. Commands in `oke/README.md`.
- Gap: the controller has no request-body-size annotation (the old VirtualServer set `client-max-body-size: 51m`). The OCI LB sets no body cap of its own that we know of; the 50 MB limit is enforced by the tms-web BFF (413/411, `tms-web/src/lib/upload.ts`) and file-service. Confirm the OCI LB does not cut a 50 MB request body.
- Gap: the old `read-timeout`/`send-timeout` (300 s) become one listener idle timeout (300 s); the controller has no separate backend read timeout.
- After the baseline upgrade, check no `kubernetes.io/tls` Secret is left in `tms-<env>` (`oke/README.md`).

### For tms-web (`tms-web/deploy/helm/tms-web`; tms-platform does not edit it)
- `templates/networkpolicy.yaml`: the ingress source becomes the tms-web LB subnet, not the ingress controller namespace. The OCI native LB sends straight to the pod IP on 3000. Replace the `namespaceSelector` rule with:
  ```yaml
  {{- range .Values.networkPolicy.ingressFromCidrs }}
  {{- if or (eq . "0.0.0.0/0") (lt (atoi (last (splitList "/" .))) 24) }}
  {{- fail (printf "networkPolicy.ingressFromCidrs: %s is wider than /24; use the tms-web LB subnet only" .) }}
  {{- end }}
        - ipBlock: { cidr: {{ . }} }
  {{- end }}
  ```
  (same guard as Elsa Studio), keep the `helm test` podSelector and port 3000.
- `values.yaml`: replace `networkPolicy.ingressControllerNamespace: nginx-ingress` with `networkPolicy.ingressFromCidrs: []` (`# CHANGE: the tms-web OCI native ingress LB subnet CIDR; empty = no ingress traffic`), and set it per environment once the platform team sends the CIDR.
- `values.yaml` line 28: the comment becomes "The Ingress is owned by tms-platform (oke/tms-baseline, OCI native ingress, Service tms-web port 80); this chart has none."
- The pod must still answer `/readyz` with 200 (the LB health check path) and trust `X-Forwarded-Proto: https` from the LB, as before.

### For tms-elsa-studio (`tms-elsa-studio/deploy/helm/elsa-studio`)
- `values.yaml`: `ingress.tlsSecret: tls-ingress-cert` no longer exists in any `tms-<env>` (baseline 0.3.0). Replace it with `ingress.certificateOcid: ""` (`# CHANGE per environment: OCI Certificates certificate OCID`), set per environment.
- `templates/ingress.yaml`: render only when `className` and `certificateOcid` are both set; drop `spec.tls`; add the annotations `oci-native-ingress.oraclecloud.com/certificate-ocid: {{ $in.certificateOcid | quote }}`, `oci-native-ingress.oraclecloud.com/https-listener-port: "443"` and `oci-native-ingress.oraclecloud.com/backend-tls-enabled: "false"` (pod gets HTTP, as today). Same unverified status as the baseline.
- Studio keeps its own class (owner 2026-11-22: tms-web gets a separate class), still `isPrivate: true` (M2).

### For tms-cms (`tms-cms/deploy/helm/strapi-cms`)
- Done in tms-cms (slice 06-m3-admin-tls, owner 2026-11-25): the admin VirtualServer and `wildcard-tls` are gone; the admin uses its own private OCI native ingress class with a certificate OCID, like Elsa Studio. `adminIngress.className`, `adminIngress.certificateOcid` and `networkPolicy.ingressFromCidrs` stay empty in every `values-<env>.yaml`, so no Ingress renders yet.
- Requests to the platform team, per environment (dev, uat, prod):
  - A tms-cms private OCI native IngressClass (`IngressClassParameters` `isPrivate: true`), separate from Elsa Studio's and tms-web's. Give tms-cms the class name.
  - Its load balancer subnet (/24 or narrower) with an NSG that admits only the internal admin network on 443. Give tms-cms the subnet CIDR (`networkPolicy.ingressFromCidrs`).
  - An OCI Certificates certificate for the admin host (`cms-admin[-<env>]`, internal DNS) and its OCID; plus the internal DNS record to the LB.
  - Confirm on the cluster the annotation keys (`certificate-ocid`, `https-listener-port`, `backend-tls-enabled`) and that the LB routes only the Ingress host.

## Owner answers 2026-11-25
- Gravitee AM: give client `tms-web-bff` the API-level scopes of every TMS API it calls (`gravitee/callers.yaml`) as default scopes.
- DMS archive (D-06): a MinIO tenant on the prod cluster for production and on the management cluster for non-production (MinIO Operator). Send back per environment: S3 endpoint, bucket name, region string, TLS CA, and an access key pair in OCI Vault for archive-service writes only. Also needed: which MinIO image SERA uses (MinIO stopped free public images; tms-services tests use a pinned Chainguard digest), and whether the bucket gets object lock (see tms-services slice 11).
- Alertmanager: one address (distribution list) for "all the admins", replacing the `.invalid` placeholders in `observability/prometheus/alertmanager.yaml`; and the sender and SMTP relay account.
- DMS archive bucket (owner 2026-11-25): object lock in governance mode, default retention 1 year. MinIO enables object lock only when the bucket is created (it also turns on versioning), so create the archive bucket with object lock from the start, per environment.
## For local compose (slice 08)
Found while building `local/`. No code change was made in other repos; each item is left off or worked around in compose.
- tms-web and the services hard-code `https://login.microsoftonline.com/<tenant>` (tms-web `src/lib/auth.ts:41,121`; tms-services `EntraOptions.Authority`). A mock OIDC issuer therefore cannot replace Entra by configuration. Owner chose real Entra (2026-11-25). A configurable authority in both repos would allow a mock.
- `RbacSubscriber:OpaBaseUrl` must be loopback (`AuthorizationExtensions.cs:37`). Compose runs one OPA per service, sharing the service's network namespace (`network_mode: service:<svc>`), not one OPA for all.
- The service images are chiseled (no shell, no curl). Compose copies a static busybox into a `tools_data` volume for health probes. A built-in `--healthcheck` switch in the image would remove this.
- `HubToken:Jwks` is required by collaboration-service at start, and comes from the BFF's key (`HUB_TOKEN_PRIVATE_JWK`). Compose takes both from `.env`; the README gives the command that creates the pair.
- The org-service RBAC seed creates only `super_admin` (`Org:SuperAdminOid`). Users with the other org roles must be assigned through the org API after signing in; there is no seed for them.
- Context path for collaboration is `tms-collab`, and the BFF calls `/tms-collab/hubs/tasks` (no `/v1`); the Caddyfile maps both. Gravitee's generator should be checked for the same.
- Moamalat contract differs from the repo (owner paste, 2026-11-26, Moamalat UAT doc section 3.5 and 4): `POST https://api-nonprod.sera.gov.sa/moamalat/v1/GetInboxItems` takes the signed-in user's Entra ID token in the JSON body field `token` (plus paging and filter fields), and answers `{statusCode, message, data.inbox[]}`. The OAuth token call sends Client_Id and Client_Secret as HTTP Basic, `grant_type=client_credentials`, form-urlencoded. `tms-services/docs/api/moamalat-openapi.json`, requirements-r5.md (`GET /task/correspondences-retrieval`, no id token) and `Moamalat.cs` (background poll, own `maak` client, no user token) do not match. Needs an owner decision and a change in tms-services (integration-service must receive the ID token from the BFF and send it in the body); not done in this slice. The paste holds a real user's ID token: treat it as expired and do not commit it.

## Moamalat user sessions (owner 2026-11-27, tms-services slice 13)
- integration-service reads the BFF's Entra client secret (Vault `<env>-tms-web-entra-client-secret`) to redeem users' refresh tokens. Rotate it for tms-web and integration-service together.
- New Vault entry per environment: `<env>-tms-integration-session-key` (AES-256 key for the stored refresh tokens; keep the previous version during rotation).
- integration-service egress to `login.microsoftonline.com` on 443 (through the egress proxy if Entra goes through it).
- The GetInboxItems document in the claude.ai Project holds a real (expired) user ID token in its sample request; ask the TIBCO team to replace it with a placeholder.