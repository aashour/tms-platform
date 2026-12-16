# decisions

- 2026-10-08: repo configured with Copilot instructions, prompts and notes (this pack). SDD stays in `tms-services`; a pointer lives in `docs/sdd/INDEX.md`.
- 2026-10-08: Gravitee APIM/AM version is **4.11.15**, managed through **GKO**; API resources are generated inside the pipeline (stated by Ahmed).
- 2026-10-08: External Secrets Operator is available; the store is named `oci-vault`; OCI Vault OCID `ocid1.vault.oc1.me-jeddah-1.fvvdce2faah42.abvgkljr3nmmzdesv7h4ugaexxad72oecuws27ll3f724mbw3sqxvn5nfvhq` (stated by Ahmed). Use it as a Helm value, not hard-coded.

2026-10-12 Â· Requirements Revision 5 applied (tms/requirements-update-2026-10-12.md) Â· supersedes earlier revisions Â· see .claude/rules/requirements-r5.md
2026-10-12 Â· Sign-in: Entra ID cloud (OIDC, PKCE); token issuance `https://api-nonprod.sera.gov.sa/auth/token` (non-prod) Â· D-1
2026-10-12 Â· Mail: Exchange on-prem via EWS, service account with impersonation of signed-in user, on user action only Â· D-3 / NR-02
2026-10-12 Â· Graph: directory read only (manager, directReports); never for mail Â· D-2 / NR-03
2026-10-12 Â· Notifications: SMTP relay mail.sera.gov.sa:587, STARTTLS, authenticated Â· D-4 / NR-04
2026-10-12 Â· Calendar: internal only Â· D-5
2026-10-12 Â· Roles app-managed; initial role super_admin seeded from configuration Â· D-6 / NR-05 / AD-13
2026-10-12 Â· TMS is system of record for tasks, permissions and audit Â· D-7
2026-10-12 Â· No credentials in URL query strings Â· D-8 / NR-07
2026-10-12 Â· Moamalat (CTS) integration in scope: main source of tasks; via Gravitee APIM with client credentials; TIBCO BW not in the TMS path
2026-10-12 Â· Moamalat services base URL (non-prod env): https://api-nonprod.sera.gov.sa/moamalat/v1 Â· configuration only
2026-10-12 Â· Open: tms.system scope is TMS-defined, not an Entra app role (assumed); confirm with identity team

2026-10-12 - Moamalat clarified (v2): poll period is in hours; TMS uses only the Gravitee OAuth bearer, no Muamalat JWT or client-id/secret-key headers; TIBCO BW sits behind Gravitee as the ESB, invisible to TMS (AD-5, NR-08)


2026-10-30 - D-S2 closed: permissions enforced at the Gravitee edge (runtime call to org-service) and by an OPA sidecar per pod, to keep services loosely coupled (AD-15, AD-16).
2026-10-30 - D-S3 closed: RBAC is part of org-service. Changes publish only the changed role or assignment as an event; sidecars subscribe through the broker.
2026-10-30 - Assumption: 60 second revocation window; sidecar without a current matrix denies everything. OPA is not running at SERA and needs platform delivery and a Cybersecurity review.

2026-10-30 - Confirmed (RBAC v4.1): 60 second revocation window, 30-second version check, edge API-level check, event names RoleChanged and UserRoleAssignmentChanged.

2026-10-30 - OPA simplified (RBAC v4.2): open source, no purchase, TMS scope only, sidecars in TMS pods, decision logs to stdout.

2026-11-16 - Umbrella chart `deploy/tms-umbrella` depends on the sub-projects' charts by monorepo path and is for whole-environment installs (new environment, DR). Per-service releases stay the day-to-day path; the two are not mixed in one namespace.

2026-11-17 - Gravitee plans are OAuth2 plans with the `oauth2-am-resource` (Gravitee AM introspection), one per calling application per API (chosen by the user).
2026-11-17 - GKO kinds used by the generator, checked against the gravitee-kubernetes-operator 4.11.x branch (CRDs and examples), all `gravitee.io/v1alpha1`: ApiV4Definition, ApiResource, Application, Subscription, ManagementContext. Also ExternalSecret for their credentials. Still to confirm on the cluster with `kubectl get crd | grep gravitee`.
2026-11-17 - The gateway bearer is removed only on requests with `X-User-Token` (SDD 5.5, edge proposal); system calls keep it. This overrides the "always strip" wording in `.claude/rules/gravitee.md`.
2026-11-21 - PENDING (owner): tms-web BFF scopes (tms-web Q2). The BFF token request sends no `scope`; every plan requires `tms-<api>`. Options: (a) grant the API-level scopes to AM client `tms-web-bff` as default scopes, or (b) the BFF requests the scope list explicitly. Nothing granted until the owner decides; `gravitee/callers.yaml` already gives the BFF API-level scopes only.

2026-11-21 - TLS for TMS ends on an OCI load balancer with a certificate from OCI Certificates (owner, security review M3). No TMS namespace holds the *.sera.gov.sa private key. tms-web and Elsa Studio are served by the OCI native ingress controller, not the shared nginx-f5 (whose Service has no SSL annotations, so its load balancer passes TLS through to nginx, which holds the wildcard). Slice 07-tls-on-oci-lb.
2026-11-22 - tms-web gets its own new OCI native ingress class (owner): a private load balancer (IngressClassParameters `isPrivate: true`), separate from Elsa Studio's class. OCI Certificates certificates are not created yet: `web.certificateOcid` stays empty per environment and the baseline renders no Ingress until it is set. Slice 07-tls-on-oci-lb.
2026-11-22 - The baseline Ingress takes its annotation keys (`certificate-ocid`, `https-listener-port`, `backend-tls-enabled`, `listener-connection-idle-timeout`, `healthcheck-*`, all under `oci-native-ingress.oraclecloud.com/`) from the controller's GettingStarted.md on GitHub (main, read 2026-11-22). UNVERIFIED on the cluster until a person runs the checks in `oke/README.md`.

2026-11-25 - tms-web BFF scopes (owner, closes the 2026-11-21 PENDING entry): the API-level scopes are granted to Gravitee AM client `tms-web-bff` as default scopes. The BFF keeps sending no `scope`.
2026-11-25 - DR targets accepted (owner): RPO 15 min, RTO 4 h (runbook section 8).
2026-11-25 - Alert recipients (owner): all the admins. Alertmanager needs one address for them (a distribution list of the TMS administrators); the address is still to be given.
2026-11-25 - DMS archive store (owner, tms-services D-06): MinIO on the cluster. Production: a MinIO tenant on the prod cluster. Non-production: a MinIO tenant on the management cluster.
2026-11-25 - Slice 08-local-compose, owner answers. A (gateway): small reverse proxy serving the Gravitee paths `/tms-<svc>/v1/...`, passing `Authorization` and `X-User-Token`; services still check every token. B (identity): two mock OIDC issuers (user sign-in as Entra stand-in; client credentials as Gravitee AM stand-in), test users per org role, configuration only. C (external systems): REAL integration, no stubs, for email (SMTP, EWS), Moamalat and Microsoft Graph. Compose passes endpoint and credential variables from `local/.env` (gitignored, filled by the developer; `.env.example` holds empty placeholders). No Mailpit or WireMock. Consequence: the smoke steps that touch those systems need the developer's own credentials and network access, and can send real mail or write to real Moamalat non-prod.
