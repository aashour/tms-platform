---
description: "tms-platform: apply the cluster facts (ingress, certificate, Gravitee labels and timeouts, tms-web values)"
---
# 06-cluster-values
Run it in a fresh session. Read `docs/notes/cluster-facts.md` first; it is the source for every value below. Never write a value that file does not give: leave it empty and list it in `docs/notes/open-questions.md`.

1. `oke/tms-baseline` values: `web.ingressClassName: nginx-f5`, `web.service: tms-web`, `web.port: 80`. The tms-web VirtualServer gets `client-max-body-size: 51m`, `read-timeout: 300s`, `send-timeout: 300s`, and `tls.redirect.enable: false` (the OCI LB terminates TLS and sends HTTP to port 80; a redirect loops). Add to the baseline, per `tms-<env>` namespace, the ExternalSecret `tls-ingress-cert` exactly as the existing namespaces have it: ClusterSecretStore `oci-vault`, Vault keys `sera-wildcard-tls-crt` -> `tls.crt` and `sera-wildcard-tls-key` -> `tls.key`, target type `kubernetes.io/tls`, refresh 1h, API `external-secrets.io/v1`.
2. Gravitee: wherever this repo selects the gateway (grep `gravitee`, `gatewayPodLabels`), use namespace `gravitee-apim`, the three `app.kubernetes.io/*` labels, and pod port 8082 for ingress from the gateway (the Service ports 82 and 443 are not what NetworkPolicy matches). Egress from TMS pods to Gravitee is the OKE LB subnet on 443 (owner 2026-11-21): nonprod `10.100.168.0/24`, prod `10.100.160.0/24`. In the tms-web chart, add that subnet to `networkPolicy.httpsEgressCidrs` for each environment (it is in `../tms-web`; record the change needed in `docs/notes/platform-requests.md`, do not edit tms-web).
3. `gravitee/generate.mjs`: endpoint `http.readTimeout` 300000 ms for `tms-file` and at least 120000 ms for `tms-collaboration`. Test the new fields. Target Gravitee 4.11.15 (owner 2026-11-21). Prod read 4.11.10: add to `docs/notes/platform-requests.md` that prod is upgraded to 4.11.15 before TMS deploys there, and that the prod NLB serves `gateway-mtls` pods (client certificate question). The field check (`kubectl explain`) stays a person's step.
4. Hub token path `/tms-collab/hubs/tasks` (tms-web Q1): add a JWT plan only from the 4.11 docs, marked unverified until the schema is read on the cluster; or leave it out and record why. Do not guess field names.
5. tms-web BFF scopes (Q2): record the decision needed in `docs/notes/decisions.md`; grant nothing without the owner.

Out of scope: egress addresses, Vault entries, RabbitMQ accounts (people with cluster access; keep them in `docs/notes/platform-requests.md`).
Rules: `.claude/rules/*.md`; offline checks only (helm and kubectl are denied); end with real command output in `docs/notes/progress.md`; do not push.
