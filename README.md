# tms-platform

Platform configuration for SERA TMS on OKE: cluster baseline, API gateway, registry, pipelines, observability.
Authoring only. Nothing here is applied by an agent; a person runs the commands.

| Folder | Holds |
|---|---|
| `deploy/` | Umbrella Helm chart `tms-umbrella` (whole environment in one release) |
| `oke/` | Namespaces, Pod Security, quotas, NetworkPolicies, the tms-web `Ingress`, External Secrets |
| `gravitee/` | Generator that turns the service OpenAPI files into GKO resources, plus its templates |
| `harbor/` | Harbor project and robot-account definitions (no credentials) |
| `pipelines/` | Shared Azure DevOps YAML templates |
| `observability/` | OTel Collector config, Prometheus rules, Alertmanager routes, Grafana dashboards |
| `docs/` | Notes (`docs/notes/`), pointer to the SDD (`docs/sdd/INDEX.md`) |

Each folder has a `README.md` with its lint command. Build order: `docs/notes/BUILD-ORDER.md`. State: `docs/notes/progress.md`.

## Conventions
- Namespaces `tms-dev`, `tms-uat`, `tms-prod`. Gravitee APIM runs in `gravitee-apim` (gateway pod port 8082), the collector in `observability`.
- Images come from Harbor (`harbor.sera.gov.sa/tms/<service>`) and deploy by digest, never by tag.
- Secrets are OCI Vault entries named `<env>-<name>`, read through External Secrets (store `oci-vault`). No `Secret` data in git.
- TLS ends on an OCI load balancer (OCI native ingress) with an OCI Certificates certificate by OCID; no TMS namespace holds the wildcard key. No community-nginx annotations, no cert-manager.
- Every cluster command a person runs starts with `kubectl config use-context <context>`. Helm acts on the current context.
- Requirements Revision 5 is binding: `../plugins/sera-tms/rules/requirements-r5.md`.
