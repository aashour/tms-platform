# progress
**All slices 00 to 06 authored.** Open items: `open-questions.md`; cross-project needs: `platform-requests.md`.
- Roadmap: `docs/notes/BUILD-ORDER.md`. Do not skip ahead.

## 00-layout (2026-11-16) authored, helm proof pending
- Root and per-folder READMEs; umbrella chart `deploy/tms-umbrella` depending on the 11 service charts, `strapi-cms`, `elsa-studio` by path.
- Checked offline (js-yaml): 13 dependencies resolve, names and versions match, values parse. Output in `work/00-layout.md`.
- Not run: `helm lint`, `helm template` (denied to agents). A person runs the commands in `deploy/README.md`.

## 01-oke-baseline (2026-11-16) authored, cluster-tool proof pending
- `oke/namespaces/` (PSS restricted) and chart `oke/tms-baseline` (quota, LimitRange, default-deny, Harbor pull ExternalSecret, tms-web VirtualServer).
- Per-service allows stay in the service charts; table in `work/01-oke-baseline.md`. Gap: tms-web has no chart.
- Checked offline by value substitution and YAML parse (output in the brief). Not run: chart lint/render, kubeconform, client dry-run; commands in `oke/README.md`.
- Open: egress addresses, hostnames, ingress class, store kind, quota sign-off (`open-questions.md`).

## 02-gravitee (2026-11-17) generator done, cluster check pending
- `gravitee/generate.mjs` + tests (6/6), OAuth2 plans per caller (`callers.yaml`), policy chain and shared templates, pipeline template `pipelines/templates/gravitee-generate-and-apply.yml`.
- Sample run: 10 APIs, 13 applications, 23 subscriptions; sla-service output in `work/02-gravitee.md`. Bearer stripped only with `X-User-Token` (SDD 5.5 over the rules file).
- Kinds checked against GKO 4.11.x repo, not the cluster (`kubectl` denied). Real env values empty; generator refuses until filled.

## 03-pipelines-and-harbor (2026-11-17) authored, expansion check pending
- Templates: code-scan, image-build-scan-push, helm-deploy (migration via the chart hook), elsa-workflow-publish; Gravitee template gets the release-branch guard.
- `harbor/projects.yaml`: project `tms` (private, scan on push, immutable tags), robots `tms-ci-push`, `tms-pull-<env>` (system level); vault entry names only.
- Checked offline (parse, declared and used parameters, no hard-coded connections); output in `work/03-pipelines-and-harbor.md`. Not run: yamllint, Azure DevOps expansion.

## 04-observability (2026-11-17) authored, tool validation pending
- Collector (OTLP to Elastic and Prometheus, redaction, count connector for audit and Muamalat log lines), platform PrometheusRule, Alertmanager routes, dashboard uid `tms-platform` (Elsa health).
- All 7 required alerts covered with tms-services rules; faulted Elsa needs a workflow-service metric (platform-requests.md).
- Checked offline (wiring, labels, metric names, UIDs); output in `work/04-observability.md`. Not run: promtool, otelcol validate, amtool (not installed).

## 05-runbook-dr (2026-11-17) done
- `docs/notes/runbook.md`: environment map, install order, Azure DevOps setup, rollback, certificates, secret rotation, incidents and alert sections, DR (proposed RPO 15 min / RTO 4 h).
- Finding: after a restore `GET /audit/verify` returns a stale stored row and the daily job skips the same day; runbook says wait for a fresh `ok`; on-demand verify requested from tms-services.
- Checked: all alert runbook links resolve. No cluster command run.

## 06-cluster-values (2026-11-21) authored, cluster check pending
- `oke/tms-baseline` 0.2.0: ESO `external-secrets.io/v1` + `ClusterSecretStore`; new ExternalSecret `tls-ingress-cert` (Vault `sera-wildcard-tls-crt`/`-key`, `kubernetes.io/tls`, 1h); VirtualServer `nginx-f5`, upstream `tms-web:80`, body 51m, read/send 300s, no TLS redirect. `web.host` still empty.
- `gravitee/generate.mjs`: endpoint `sharedConfigurationOverride.http.readTimeout` 300000 (`tms-file`), 120000 (`tms-collab`); field shape from the APIM docs (v4 endpoint override), cluster `kubectl explain` is a person's step.
- Gravitee namespace `gravitee-apim` in README and runbook. tms-web egress CIDRs, prod upgrade to 4.11.15, prod mTLS NLB, gateway request timeout: `platform-requests.md`. Hub JWT plan left out, reason in `open-questions.md`. BFF scopes: pending in `decisions.md`.
- Checks run 2026-11-21:
```
$ cd gravitee && node --test
ℹ tests 7
ℹ pass 7
ℹ fail 0
$ node render06.mjs   # values substituted into the two templates, parsed with js-yaml (sample web.host)
dev VirtualServer: class=nginx-f5 tls=tls-ingress-cert redirect=false upstream=tms-web:80 body=51m read=300s send=300s
dev ExternalSecret: external-secrets.io/v1 tls-ingress-cert store=ClusterSecretStore/oci-vault type=kubernetes.io/tls refresh=1h sera-wildcard-tls-crt->tls.crt sera-wildcard-tls-key->tls.key
(uat and prod identical)
```
- Not run: `helm lint`/`template`, kubeconform, server dry run (commands in `oke/README.md`).

## 07-tls-on-oci-lb (2026-11-22) authored, cluster check pending
- Owner answers (2026-11-22, `decisions.md`): tms-web gets its own new OCI native ingress class, private (`isPrivate: true`); OCI Certificates certificates not created yet.
- `oke/tms-baseline` 0.3.0: removed the `tls-ingress-cert` ExternalSecret and the tms-web VirtualServer; new `Ingress` `tms-web` (`templates/ingress.yaml`, renamed from `virtualserver.yaml`): OCI native class `web.ingressClassName`, TLS by `certificate-ocid` = `web.certificateOcid`, `https-listener-port: "443"` only (L7), `backend-tls-enabled: "false"`, `listener-connection-idle-timeout: "300"`, health check HTTP `/readyz` 200. Renders nothing unless host, class and certificate are all set. Annotation keys from the controller's GitHub docs, UNVERIFIED on the cluster.
- Gaps recorded (`platform-requests.md`): no body-size annotation (51m was on the VirtualServer; the BFF and file-service enforce 50 MB); read/send 300 s become one idle timeout.
- Requests written: platform team (class, certificate, checks), tms-web (NetworkPolicy ingress from the LB subnet CIDR), tms-elsa-studio (certificate OCID instead of `tls-ingress-cert`), tms-cms (admin VirtualServer still needs a wildcard Secret).
- Runbook: section 5 for certificates by OCID; RBAC check "Who can read secrets in `tms-<env>`" (M3). `oke/README.md`, `.claude/rules/oke.md`, `README.md`, `cluster-facts.md`, `open-questions.md` updated.
- Checks run 2026-11-22:
```
$ node render07.mjs .   # scratchpad script: ingress.yaml rendered with values-<env>.yaml, parsed with js-yaml
dev as committed: no Ingress rendered
uat as committed: no Ingress rendered
prod as committed: no Ingress rendered
any one of host/class/certificate empty: no Ingress rendered
sample: networking.k8s.io/v1 Ingress class=tms-web-sample host=tms-dev.example backend=tms-web:80
  certificate-ocid=ocid1.certificate.oc1..sample
  https-listener-port=443
  backend-tls-enabled=false
  listener-connection-idle-timeout=300
  healthcheck-protocol=HTTP
  healthcheck-path=/readyz
  healthcheck-return-code=200
templates: externalsecret.yaml ingress.yaml networkpolicy.yaml quota.yaml
```
- Not run: `helm lint`/`template`, kubeconform, server dry run, controller version and annotation check (commands in `oke/README.md`).

## 08-local-compose (2026-11-27) authored, run proof pending
- Owner answers (2026-11-25, `decisions.md`): Caddy gateway on the Gravitee paths; real Entra (mock OIDC not possible by configuration, see `platform-requests.md`); real SMTP, EWS, Moamalat and Graph, no stand-ins.
- `local/`: `docker-compose.yml` (project `tms-local`; 11 services with migration job and OPA in the service's network namespace, tms-web, Strapi, Elsa Studio with stub server, PostgreSQL, RabbitMQ, Redis, MinIO, ClamAV, OTel collector, Caddy), `Caddyfile`, `initdb/02-extra.sh` (Strapi and Elsa databases), `smoke.ps1`, `README.md`.
- Checks run 2026-11-27 (Docker 29.9.3, 8 GB, 8 CPUs):
```
$ docker compose -f local/docker-compose.yml config -q
config rc=0
```
- First `up -d --build` (2026-11-25) failed in the parallel build: `target rules: failed to receive status: rpc error: code = Unavailable desc = error reading from server: EOF`. README now builds two at a time.
- Not run: the sequential build, `up -d`, `ps` health and `smoke.ps1` (build command not approved in the 2026-11-27 session). The smoke test also needs a real Entra token and the developer's credentials in `local/.env`.
- Not committed: `local/.env.example` (the session could not read it under the `.env*` deny rule, so it was not checked for secrets); add it after a human check.
