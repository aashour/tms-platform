---
paths:
  - "oke/**"
  - "deploy/**"
---
# OKE manifest rules (SDD §9.3, §11)
- Namespaces `tms-dev|uat|prod` with Pod Security `restricted` labels, ResourceQuota and LimitRange.
- Default-deny NetworkPolicy first. Allows: ingress to public-facing services only from the Gravitee gateway; each service egress only to its own DB, RabbitMQ, Redis, MinIO, Gravitee, SMTP as needed; DNS egress explicit. Elsa Studio: internal ingress only.
- Ingress: TLS ends on an OCI load balancer with an OCI Certificates certificate (owner decision M3, 2026-11-21): `Ingress` for an OCI native ingress class with the `oci-native-ingress.oraclecloud.com/certificate-ocid` annotation. No TMS namespace holds the wildcard key (no `kubernetes.io/tls` Secret). Do not write community-nginx annotations or cert-manager/Let's Encrypt issuers.
- Replicas and disruption: PodDisruptionBudgets keep >=2 pods of task-service and workflow-service; topology spread across availability/fault domains; `terminationGracePeriodSeconds: 45` for workflow-service.
- Secrets via External Secrets Operator (**available**, backed by OCI Vault); only `ExternalSecret` resources in git, never `Secret` data. The store is named **`oci-vault`** (confirm its kind with `kubectl get clustersecretstore,secretstore -A`); take its name and the vault OCID as Helm values and give the human the command to read the served ESO API version. Do not guess either.
- Never apply anything. Provide `helm template`/dry-run commands and the exact apply command with `kubectl config use-context` first.
