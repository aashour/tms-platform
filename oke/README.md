# oke

Cluster baseline for TMS. Rules: `.claude/rules/oke.md`. A person runs every command here; agents never apply.

| Path | Holds |
|---|---|
| `namespaces/nonprod.yaml` | `tms-dev`, `tms-uat` with Pod Security `restricted` |
| `namespaces/prod.yaml` | `tms-prod` (production and DR clusters) |
| `tms-baseline/` | Helm chart, one release per namespace: ResourceQuota, LimitRange, default-deny NetworkPolicy, the Harbor pull `ExternalSecret`, the `tms-web` `Ingress` (OCI native ingress, TLS on the OCI LB) |

The allows for each service are in that service's chart (`tms-service-lib`, `strapi-cms`, `elsa-studio`), next to the
workload they belong to. The baseline denies everything else in the namespace.

## Before the first install: read these from the cluster
Replace `<context>` with the kube context of the target cluster. Helm acts on the current context.
```bash
kubectl config use-context <context>
```
`values.yaml` holds the nonprod reads of 2026-11-21 (`docs/notes/cluster-facts.md`): `ClusterSecretStore`, `external-secrets.io/v1`.
Prod was not checked: run these on the production context and override with `--set` if they differ.

Store kind (`ClusterSecretStore` or `SecretStore`) for `externalSecrets.storeKind`:
```bash
kubectl get clustersecretstore,secretstore -A
```
Served ESO API version for `externalSecrets.apiVersion`:
```bash
kubectl get crd externalsecrets.external-secrets.io -o jsonpath='{.spec.versions[?(@.served==true)].name}'
```
The tms-web OCI native ingress class for `web.ingressClassName` (controller `oci.oraclecloud.com/native-ingress-controller`)
and its parameters (`isPrivate: true`, the LB subnet):
```bash
kubectl get ingressclass -o custom-columns=NAME:.metadata.name,CONTROLLER:.spec.controller,PARAMS:.spec.parameters.name
```
```bash
kubectl get ingressclassparameters.ingress.oraclecloud.com -A -o yaml
```
The `tms-web` Ingress annotations are UNVERIFIED (taken from the controller's GettingStarted.md on GitHub, 2026-11-22).
Confirm the installed controller version (1.4.6 or later for `listener-connection-idle-timeout`) and that its docs for
that version list `certificate-ocid`, `https-listener-port`, `backend-tls-enabled`, `listener-connection-idle-timeout`
and `healthcheck-*`:
```bash
kubectl get deploy -A -l app.kubernetes.io/name=oci-native-ingress-controller -o jsonpath='{..image}'
```
Then record the result in `docs/notes/cluster-facts.md`.

## Lint (no cluster needed; run from `tms-platform/`)
```bash
helm lint oke/tms-baseline -f oke/tms-baseline/values-dev.yaml
```
```bash
helm template tms-baseline oke/tms-baseline --namespace tms-dev -f oke/tms-baseline/values-dev.yaml | kubeconform -strict -ignore-missing-schemas -summary
```
```bash
kubeconform -strict -summary oke/namespaces/
```
Repeat the first two with `uat` and `prod`. `-ignore-missing-schemas` skips the CRD kind (`ExternalSecret`); the server
dry-run below checks it.

## Dry run, then apply
Order: namespaces, then the baseline, then the services.
```bash
kubectl config use-context <context>
```
```bash
kubectl apply --dry-run=client -f oke/namespaces/nonprod.yaml
```
```bash
kubectl apply -f oke/namespaces/nonprod.yaml
```
```bash
helm upgrade --install tms-baseline oke/tms-baseline --namespace tms-dev -f oke/tms-baseline/values-dev.yaml --set web.host=<tms-web host> --set web.ingressClassName=<class> --set web.certificateOcid=<ocid> --dry-run=server
```
Run the same command without `--dry-run=server` to apply. For `tms-uat` change the namespace and values file; for
production use `oke/namespaces/prod.yaml`, `tms-prod` and `values-prod.yaml` on the production context.
Without `web.host`, `web.ingressClassName` or `web.certificateOcid` the chart renders no Ingress. Chart 0.3.0 no longer
renders the `tls-ingress-cert` ExternalSecret; upgrading from 0.2.0 deletes it, and ESO deletes its Secret (creation policy
`Owner`). Check that no wildcard Secret is left in the namespace (expect no output):
```bash
kubectl -n tms-dev get secret --field-selector type=kubernetes.io/tls
```
After the Ingress is applied, check the LB has a 443 listener and no 80 listener (review L7):
```bash
kubectl -n tms-dev get ingress tms-web -o wide
```
```bash
oci lb load-balancer get --load-balancer-id <LB OCID from the IngressClass> --query 'data.listeners.*.{name:name,port:port,protocol:protocol}' --output table
```

The default-deny policy cuts off any pod that has no policy of its own. In a namespace that already runs workloads,
check first that each one has a NetworkPolicy:
```bash
kubectl get networkpolicy,pods -n tms-dev --show-labels
```
