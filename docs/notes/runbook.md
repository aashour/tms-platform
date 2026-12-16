# tms-platform runbook

For people operating TMS on OKE. Agents never run these commands. Every cluster command block starts with
`kubectl config use-context`: Helm and kubectl act on the current context. Replace `<...>` with the real value; the
values that are still unknown are listed in `open-questions.md`.

Service-level procedures (deploy and promote, migrations, per-service rollback, service alerts) are in
`../tms-services/docs/notes/runbook.md`. This runbook covers the platform and links there.

## 1. Environment map
| Environment | Cluster (SDD 11.1) | Namespace | Kube context | Purpose |
|---|---|---|---|---|
| DEV | OKE non-production, me-jeddah-1 | `tms-dev` | `<nonprod-context>` | Integration of feature work |
| UAT | OKE non-production | `tms-uat` | `<nonprod-context>` | Business acceptance, load and security tests, Muamalat test instance |
| PROD | OKE production | `tms-prod` | `<prod-context>` | Live service |
| DR | OKE DR cluster, secondary region | `tms-prod` | `<dr-context>` | Warm standby, releases at zero replicas |

| Component | Where | Defined in |
|---|---|---|
| Namespaces, quota, default deny, pull secret, `tms-web` Ingress (OCI native, TLS on the LB) | each `tms-<env>` | `oke/` |
| TMS services (11), Strapi CMS, Elsa Studio | each `tms-<env>` | sub-project charts; whole environment: `deploy/tms-umbrella` |
| Gravitee APIM 4.11.15 and GKO | namespace `gravitee-apim`, GKO in `gravitee-system` (GKO watch namespace per `gravitee/env/<env>.yaml`) | `gravitee/` (generated in the pipeline) |
| Images | `harbor.sera.gov.sa/tms/*`, proxy `harbor.sera.gov.sa/dockerhub/*` | `harbor/projects.yaml` |
| OTel Collector | namespace `observability` | `observability/otel/collector.yaml` |
| Alerts, dashboards | Prometheus, Alertmanager, Grafana | `observability/`, `tms-services/deploy/observability/` |
| Secrets | OCI Vault, entries `<env>-<name>`, through External Secrets store `oci-vault` | `ExternalSecret` resources only |

## 2. First install of an environment (order matters)
1. Namespaces (cluster admin, after `kubectl config use-context <context>`): `kubectl apply -f oke/namespaces/<nonprod|prod>.yaml`.
2. Baseline, one release per namespace: commands in `oke/README.md`. It applies default deny, so install it before any workload.
3. OCI Vault entries for the environment exist (`<env>-tms-harbor-pull`, each service's secrets, `<env>-tms-apim-gko-token`, `<env>-tms-am-introspection-client-id|secret`).
4. Gravitee: the `gravitee-generate-and-apply` pipeline for the environment (after `gravitee/env/<env>.yaml` is filled).
5. Services: each sub-project pipeline, or the umbrella chart for a whole environment (`deploy/README.md`).
6. Observability: collector, rules and dashboards (`observability/README.md`).

## 3. Azure DevOps setup (platform team, needs approval; agents never do this)
- Environments, created with their checks **before** the first run (a missing environment is created without approval):
  `tms-dev`, `tms-uat` (business sign-off), `tms-prod` (CAB approval), `gravitee-dev|uat|prod`, `elsa-dev|uat|prod`.
  PROD environments: approval by the CAB group, branch control on `refs/heads/master`.
- Service connections: Docker registry `harbor-tms` (robot `tms-ci-push`), Kubernetes `oke-tms-dev`, `oke-tms-uat`,
  `oke-tms-prod`, and one for the GKO cluster per environment.
- Variable group linked to the vault for the Elsa API key. `changeRecord` is set at queue time for prod publishes.

## 4. Deploy and rollback
Normal path: the pipelines (`pipelines/README.md`). The same image digest is promoted dev, uat, prod.

Roll back one service (the schema stays; see the tms-services runbook before crossing a release that dropped something):
```bash
kubectl config use-context <context>
```
```bash
helm history <service>-service -n tms-<env>
```
```bash
helm rollback <service>-service <revision> -n tms-<env> --wait
```
Or re-run the pipeline of the earlier commit: it promotes that run's digest.

Roll back Gravitee: re-run `gravitee-generate-and-apply` from the earlier commit. GKO makes APIM match the resources.
Roll back the baseline: `helm rollback tms-baseline <revision> -n tms-<env>`.

## 5. Certificate renewal
<a id="certificate-renewal"></a>
Alerts `TmsCertificateExpiry` (21 days) and `TmsCertificateExpiryCritical` (7 days). TLS ends on the OCI load balancer
with an OCI Certificates certificate (decision M3); the key never enters the cluster and there is no cert-manager.
1. Check what is served now:
   ```bash
   openssl s_client -connect <host>:443 -servername <host> </dev/null 2>/dev/null | openssl x509 -noout -enddate -subject
   ```
2. Renew or import the new certificate version in OCI Certificates (console: Identity and Security, Certificates).
3. The load balancer listener names the certificate by OCID (`web.certificateOcid`, Elsa Studio `ingress.certificateOcid`),
   so a new version of the same certificate needs no chart change. A new certificate (new OCID) needs the values changed
   and the charts upgraded. The strapi-cms admin VirtualServer still names a namespace Secret until its move
   (`platform-requests.md`, slice 07).
4. Repeat step 1 and check the new end date.

### Who can read secrets in `tms-<env>` (review M3)
Only External Secrets and the controllers that need them may `get`/`list` Secrets in a TMS namespace. Check each
namespace on each cluster after every RBAC change and before go-live:
```bash
kubectl config use-context <context>
```
List every RoleBinding and ClusterRoleBinding whose role grants Secrets (namespaced or cluster-wide):
```bash
kubectl get rolebinding -n tms-dev -o wide
```
```bash
kubectl get clusterrolebinding -o wide
```
For each subject found, confirm it is expected:
```bash
kubectl auth can-i get secrets -n tms-dev --as=system:serviceaccount:<namespace>:<serviceaccount>
```
Expected `yes`: the External Secrets controller service account, and system controllers (kube-controller-manager).
Anything else (a CI service account, a person's group, an app service account) is a finding: remove the binding or
narrow the role. Since slice 07 no TMS namespace holds the wildcard key; check that too:
```bash
kubectl -n tms-dev get secret --field-selector type=kubernetes.io/tls
```
Repeat for `tms-uat` and, on the production context, `tms-prod`.

## 6. Secret rotation
All secrets are OCI Vault entries read by External Secrets (refresh every hour). To rotate one:
1. Create the new value: Harbor robot (Regenerate secret), Gravitee AM client (renew secret), APIM service account
   token, database or RabbitMQ password (create the new one before revoking the old one).
2. Add it as a new version of the OCI Vault entry `<env>-<name>`.
3. Force the sync instead of waiting up to an hour:
   ```bash
   kubectl config use-context <context>
   ```
   ```bash
   kubectl annotate externalsecret <name> -n <namespace> force-sync=$(date +%s) --overwrite
   ```
4. Pods read secrets as environment variables at start, so restart the users of that Secret:
   ```bash
   kubectl rollout restart deployment/<service> -n tms-<env>
   ```
5. Revoke the old value. For the pull secret, check a new pod can still pull before revoking.

| Secret | OCI Vault entry | Used by |
|---|---|---|
| Harbor push robot | `tms-harbor-ci-push` | Azure DevOps connection `harbor-tms` (update the connection too) |
| Harbor pull robots | `<env>-tms-harbor-pull` | `harbor-robot-pull` in each namespace |
| GKO to APIM token | `<env>-tms-apim-gko-token` | ManagementContext `tms-<env>-apim` |
| AM introspection client | `<env>-tms-am-introspection-client-id`, `-client-secret` | ApiResource `tms-am-introspection` |
| Service secrets | `<env>-tms-<svc>-*` | each service chart (`secrets:` in its values.yaml) |

## 7. Incident basics
<a id="incident-basics"></a>
1. Look at the `tms-platform` dashboard (firing alerts, Elsa health) and `tms-services` (lag, queues, latency).
2. Find what changed: the last pipeline runs and `helm history` for the releases in the namespace.
3. If a deploy caused it, roll back (section 4) first, then investigate.
4. Logs and traces are in Elastic by `service.name` and `X-Correlation-Id`. Tokens, URLs with query strings and headers
   are removed by the collector, so ask the user for the correlation id, not for a token.
5. Pods not ready (after `kubectl config use-context <context>`): `kubectl get pods -n tms-<env>` and `kubectl describe pod <pod> -n tms-<env>`. A pod that cannot
   reach something is usually the default deny: check its chart's egress targets for the environment.
6. `TmsCollectorDown`: every other alert is blind. Check `kubectl get pods -n observability` first (same context step).

### Muamalat sync failing
<a id="muamalat-sync-failing"></a>
integration-service retries each round every 30 seconds. Repeated failures mean Gravitee, TIBCO or Muamalat is down,
or the Gravitee token is refused. Check integration-service logs for the exception type, then Gravitee's analytics for
the Muamalat API. Tasks are not lost: polling resumes from the last period, and closure replies stay queued.

### Elsa faulted instances
<a id="elsa-faulted-instances"></a>
Inspect the instance in Elsa Studio (production Studio is read-only, SDD 7.8). Fix the cause (usually a downstream
service), then retry or cancel the instance under a change record. Workflow definition changes go through Git and
the `elsa-workflow-publish` pipeline only.

### Audit chain broken
<a id="audit-chain-broken"></a>
`TmsAuditChainBroken` is a possible tampering incident (SDD 9.1). Do not change the database. Tell Security and the
Auditor at once; `GET /tms-audit/v1/audit/verify` (Auditor role) shows the first broken sequence number. The locked
anchors in object storage are the reference. `TmsAuditVerifyNotRun` means the daily job could not run (database or
object storage unreachable); fix the reachability, the job retries every hour.

## 8. Disaster recovery (SDD 11.3)
Targets are **proposed, not yet accepted** by the Governor's Office: availability 99.9 % monthly, **RPO 15 minutes**,
**RTO 4 hours**. Mechanism: cross-region database backup copy or replica, object storage cross-region replication,
Helm releases pre-installed in the DR cluster at zero replicas.

### Fail over
1. Declare the incident and freeze deploys to PROD.
2. Database: promote the DR replica, or restore the cross-region backup to the latest point in time. Note the restore
   point; it decides the data loss (must be within 15 minutes).
3. Object storage: check the replicated buckets in the DR region (files, the audit anchor bucket with its retention lock).
4. Point the DR environment at the DR endpoints: the egress targets and connection secrets in OCI Vault (DR region).
5. Scale up, task-service and workflow-service first:
   ```bash
   kubectl config use-context <dr-context>
   ```
   ```bash
   kubectl scale deployment --all -n tms-prod --replicas=2
   ```
   Then let each HPA and chart value take over with a normal `helm upgrade` from the pipeline (DR service connection).
6. Gravitee: point the APIM backends at the DR cluster (run `gravitee-generate-and-apply` with the DR environment file),
   and switch DNS or the OCI Load Balancer to the DR ingress.
7. **Verify the audit chain before declaring TMS up** (below).
8. Record times: incident start, restore point, service up. RTO is measured from incident start.

### Audit chain restore verification
The check must run on the **restored** data, not be read from it.
1. Call `GET /tms-audit/v1/audit/verify` as an Auditor. It returns the latest stored verification. Compare its
   `verifiedAt` with the restore time: a result from before the restore came back with the backup and proves nothing.
2. A fresh verification runs only when the daily job finds no verification for the current Riyadh day. After a
   restore on the same day, none runs until the next day, and there is no endpoint to start one. Until tms-services
   adds one (platform-requests.md), do not declare the audit trail verified: record "audit verification pending" in
   the incident, and check `verifiedAt` the next day.
3. A fresh result must have `ok: true`. The check compares the chain with the latest good anchor in the locked bucket.
   If the restore point is older than that anchor (an anchor written in the last minutes before the disaster), the
   check reports a break at the first missing sequence number. Compare that number with the anchor's `recordCount` in
   the bucket before treating it as tampering: lost tail records within the RPO are data loss, not tampering, and
   still go in the incident report.

### DR test (twice a year)
Run the fail-over steps on the DR cluster with a copy of production data, without switching users. Record: restore
point, time to service up, the audit verification result with its `verifiedAt` after the restore, and any step that
did not work. File the record with the change record of the test.

### Fail back
Repeat the fail-over in the other direction once the primary region is healthy, in a planned window, and scale the DR
releases back to zero.
