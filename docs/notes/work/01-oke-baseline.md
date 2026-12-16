# Slice 01: OKE baseline

## Goal
Namespaces with Pod Security labels, quotas and limits, default-deny NetworkPolicies and the per-service allows
(SDD 4.2 catalogue), F5 `VirtualServer`s, External Secrets resources. Client-side validation only; human commands.

## Acceptance criteria
- [x] Namespaces `tms-dev|uat|prod` with Pod Security `restricted`: `oke/namespaces/`.
- [x] ResourceQuota and LimitRange: `oke/tms-baseline/templates/quota.yaml`.
- [x] Default-deny NetworkPolicy for the namespace: `oke/tms-baseline/templates/networkpolicy.yaml`.
- [x] Explicit allows per service: already in each chart, see the table. Not copied here. Gap: `tms-web` has no chart.
- [x] `VirtualServer`: `tms-web` in the baseline (off until the host is named); Strapi admin and Elsa Studio are in their charts.
- [x] External Secrets: Harbor pull secret in the baseline; store name, kind and API version are Helm values.
- [x] Human commands with `kubectl config use-context` first: `oke/README.md`.
- [ ] `kubeconform` and `--dry-run=client` output. Not run: `kubeconform` is not installed, `kubectl` and `helm` are denied to agents.

## Design
- Namespaces are plain manifests (cluster-scoped, fixed names, applied by a cluster admin). Everything else is the
  chart `oke/tms-baseline`, one release per namespace, installed before any service.
- The baseline default-deny selects every pod, both directions. A pod with no policy of its own reaches nothing.
- Per-service allows stay in the chart that owns the workload (one owner, no drift):

| Catalogue entry (SDD 4.2) | Allow lives in | Ingress from | Egress (plus DNS) |
|---|---|---|---|
| task, sla, rules, reporting, workflow | `tms-service-lib` | Gravitee gateway pods, 8080 | postgres, rabbitmq, gravitee, entra, graviteeAm, otel |
| org | `tms-service-lib` | same | the above plus graph |
| collaboration | `tms-service-lib` | same | the above plus redis |
| notification | `tms-service-lib` | same | the above plus redis, smtp |
| integration | `tms-service-lib` | same | the above plus ews, apim |
| file | `tms-service-lib` | same | the above plus objectStorage, clamav |
| audit | `tms-service-lib` | same | the above plus objectStorage |
| migration jobs | `tms-service-lib` | none | postgres |
| strapi-cms | `strapi-cms` chart | its own policy | its own policy |
| elsa-studio | `elsa-studio` chart | its own policy | its own policy |
| tms-web | no chart yet | - | - |

- Egress target addresses (`global.egress.*` in `tms-services/deploy/helm/env/<env>.yaml`) are empty for PostgreSQL,
  RabbitMQ, Redis, object storage, SMTP, EWS, Graph, ClamAV, Gravitee AM, Entra and APIM. An empty target renders no
  rule, so that traffic stays denied. The addresses are not in any document; see open questions.
- Quota (proposed). Each service pod: app 100m/256Mi requests, 1 CPU/512Mi limits; OPA sidecar 20m/64Mi, 200m/128Mi.
  Production at HPA maximum is 33 service pods: 3.96 CPU and 10.3 Gi requests, 39.6 CPU and 20.6 Gi limits. Adding
  strapi-cms (2), elsa-studio (1), tms-web (2), migration jobs and rolling-update surge gives the production quota:
  8 CPU / 20 Gi requests, 64 CPU / 40 Gi limits, 60 pods. Dev and UAT run base replicas (23 service pods):
  4 CPU / 12 Gi requests, 40 CPU / 24 Gi limits, 40 pods. LoadBalancer and NodePort services: 0.
- LimitRange: default 50m/128Mi requests and 500m/256Mi limits for a container that sets none; maximum 2 CPU / 2 Gi
  per container (largest in the charts today: strapi-cms 1 CPU / 1 Gi).
- Harbor pull secret: `ExternalSecret` `harbor-robot-pull` (the name the CMS and Elsa Studio charts already show),
  type `kubernetes.io/dockerconfigjson`, OCI Vault entry `<env>-<vaultKey>`. Renders only when `harborPull.vaultKey` is set.
- The vault OCID is not a value in this chart: an `ExternalSecret` names the store, and the store (already on the
  cluster) holds the vault reference.
- PodDisruptionBudgets, topology spread and `terminationGracePeriodSeconds: 45` are in `tms-service-lib` already.

## QA
Run 2026-11-16. No `helm`, `kubeconform` or `kubectl` available to the agent, so the check was: put the values files
plus sample values (for the fields that are empty by design) into the templates by text substitution and parse the
result with js-yaml. The templates use only `.Values` references, `required`, `quote` and one `if` per file.
```
ok  nonprod.yaml tms-dev
ok  nonprod.yaml tms-uat
ok  prod.yaml tms-prod
ok  rendered dev
ok  rendered uat
prod pull key prod-tms-harbor-pull ClusterSecretStore
prod quota {"requests.cpu":"8","requests.memory":"20Gi","limits.cpu":"64","limits.memory":"40Gi","pods":"60","services.loadbalancers":"0","services.nodeports":"0"}
ok  rendered prod
ExternalSecret/harbor-robot-pull NetworkPolicy/default-deny ResourceQuota/tms-quota LimitRange/tms-limits VirtualServer/tms-web
gated: true
bad 0
tms-services/deploy/helm/tms-service-lib NetworkPolicy: 1 file(s)
tms-cms/deploy/helm/strapi-cms NetworkPolicy: 1 file(s)
tms-elsa-studio/deploy/helm/elsa-studio NetworkPolicy: 1 file(s)
```
Sample values in that run (`ClusterSecretStore`, `external-secrets.io/v1`, `tms-harbor-pull`, a test host) are not
SERA values and are not in the chart.
Not checked: real Helm rendering, Kubernetes schema validation, CRD field validation. Commands: `oke/README.md`.

## Security
- No `Secret` resource and no credential in `oke/` (grep `kind: Secret`: 0).
- Default deny is namespace-wide, so a new workload without a policy fails closed.
- Pod Security `restricted` is enforced at the namespace, not only audited.
- Risk: installing the baseline into a namespace that already runs pods without their own policy cuts them off. The
  README has the check to run first.
- Open: `tms-service-lib` sets no `imagePullSecrets`. If the Harbor `tms` project is private, service pods cannot pull.
  Logged in `platform-requests.md`.
