---
description: "tms-platform slice 07: TMS TLS ends on the OCI load balancer (OCI Certificates); no wildcard key in TMS namespaces"
---
# 07-tls-on-oci-lb
Fresh session. Owner decision 2026-11-21 (`docs/notes/decisions.md`, security review M3 in `../tms-services/docs/notes/reviews/2026-11-21-security.md`). Read `docs/notes/cluster-facts.md` (including "Added 2026-11-21 (evening)"), `oke/tms-baseline/`, and `../tms-elsa-studio/deploy/helm/elsa-studio/templates/ingress.yaml` (Studio already uses the OCI native ingress).

ASK first (AskUserQuestion), record in `docs/notes/decisions.md`:
- A. Which OCI native ingress class serves tms-web: one of the existing nonprod classes (`oci-native-ingress-internal`, `-internal-apim`, `-internal-dev`), a new one shared with Elsa Studio, or a new one for tms-web? Is it private (IngressClassParameters `isPrivate: true`)?
- B. The OCI Certificates certificate OCID per environment (or say they are not created yet; then values stay empty and nothing renders).

Then build:
1. Remove the `tls-ingress-cert` ExternalSecret and the tms-web VirtualServer from `oke/tms-baseline`. No TMS namespace may hold the wildcard key.
2. tms-web is served by an Ingress for the chosen OCI native class, with TLS from the OCI Certificates certificate. Take the annotation or field that names the certificate from the installed OCI native ingress controller's documentation or CRDs (`kubectl get crd | grep ingress.oraclecloud`, `kubectl explain ...` are a person's step); never guess a name. Mark it unverified until a person confirms it. Empty class or certificate = no Ingress rendered (fails closed). Only a 443 listener, or 80 redirects to 443 (review L7). Body size 51 MB and 300 s timeouts as before (find the controller's equivalents; if none, record the gap). Health check on the tms-web probe path.
3. Put it where it belongs: if the Ingress lives in the tms-web chart, do not edit tms-web; write the exact change needed in `docs/notes/platform-requests.md` ("For tms-web"), including that its NetworkPolicy ingress source becomes the LB subnet CIDR instead of the nginx-f5 namespace.
4. Same for Elsa Studio: it uses `tls-ingress-cert` (`values.yaml`); write the change (certificate OCID instead of the Secret) in `platform-requests.md` ("For tms-elsa-studio").
5. RBAC (M3, still useful): document in `docs/notes/runbook.md` the check that only ESO and controllers can `get secrets` in `tms-<env>`.

Offline checks only (helm and kubectl are denied); real command output in `docs/notes/progress.md`; do not push.