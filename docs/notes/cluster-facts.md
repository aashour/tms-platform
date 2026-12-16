# Cluster facts (read from the clusters, 2026-11-21)

Source: read-only `kubectl get` on `context-oke-nonprod` and `context-oke-prod` (context passed per call, current context not changed), plus the SERA infra skills (nginx-f5-operations, harbor-registry, oci-infrastructure). Not checked: `context-oke-mgnt`, `context-oke-dr`. Nothing was written to any cluster.

## Confirmed on the clusters
| Fact | Nonprod | Prod |
|---|---|---|
| ESO store | ClusterSecretStore `oci-vault`, Valid, ReadWrite (also `kubernetes-backend`) | ClusterSecretStore `oci-vault`, Valid |
| ESO API version | `external-secrets.io/v1` | not checked |
| Wildcard certificate | ExternalSecret `tls-ingress-cert` in each namespace that serves TLS: store `oci-vault`, Vault keys `sera-wildcard-tls-crt` -> `tls.crt` and `sera-wildcard-tls-key` -> `tls.key`, target type `kubernetes.io/tls`, refresh 1h | not checked |
| Ingress classes | `nginx-f5`, `oci-native-ingress-internal`, `oci-native-ingress-internal-apim`, `oci-native-ingress-internal-dev` (plus per-app classes). **No `nginx-internal`.** | not checked |
| Gravitee APIM namespace | `gravitee-apim` | `gravitee-apim` |
| Gravitee version | 4.11.15 (chart apim-4.12.19) | **4.11.10** (chart apim-4.11.10) |
| Gateway Service | `gravitee-apim-gateway`, ClusterIP, port 82 -> **targetPort 8082** | `gravitee-apim-gateway`, NodePort, port 443 -> **targetPort 8082**; also `gravitee-apim-gateway-nlb` LoadBalancer 10.100.160.33:443 (component `gateway-mtls`) |
| Gateway pod labels | `app.kubernetes.io/component=gateway`, `app.kubernetes.io/instance=gravitee-apim`, `app.kubernetes.io/name=apim` | same |
| Gravitee AM namespace | `gravitee-am` | not checked |
| GKO | `gko-controller-manager` in `gravitee-system`; CRDs `managementcontexts.gravitee.io`, `apiv4definitions.gravitee.io` | not checked |
| Prometheus Operator | `prometheusrules.monitoring.coreos.com` exists (Rancher monitoring, `cattle-monitoring-system`) | not checked |
| Redis | namespaces `redis-system`, `redis-cluster`; nginx-f5 TCP listeners 6379 and 6380 (skill) | `redis-cache` 6379 in `gravitee-apim` (Gravitee's own) |
| TMS namespaces | none yet | not checked |

## What this means for the repos
- NetworkPolicy matches the **pod** port, so egress and ingress rules for Gravitee use **8082** in every environment. The Service ports (82, 443) do not matter for NetworkPolicy.
- `tms-services/deploy/helm/env/*.yaml` use namespace `gravitee`. It must be `gravitee-apim`. The port 8082 there is correct.
- The services reach Gravitee through external hostnames (for example `https://api-nonprod.sera.gov.sa`) that resolve to an OKE load balancer, so a namespace egress rule does not match. **Owner answer 2026-11-21:** egress is the OKE LB subnet. From OCI: nonprod `sn-vcn-nonprod-jed-oke-nonprod-lb` = `10.100.168.0/24` (nginx-f5 LB 10.100.168.52); prod `sn-vcn-prod-jed-oke-lb` = `10.100.160.0/24` (Gravitee NLB 10.100.160.33). Port 443. Ingress from the gateway pods to the services still uses namespace `gravitee-apim` and the pod labels.
- Prod check before go-live: `gravitee-apim-gateway-nlb` selects the `gateway-mtls` pods, so calls through it may need a client certificate. Confirm which prod hostname and gateway the TMS services call.
- **Owner answer 2026-11-21:** the Gravitee version for TMS is 4.11.15. Prod read 4.11.10 on 2026-11-21, so prod is upgraded to 4.11.15 before TMS deploys there (platform action).

## From the skills (not verified by this session)
- F5 controller: namespace `nginx-f5-system`, class `nginx-f5`. Use a VirtualServer (not an Ingress with `spec.tls`) when a host must answer on 80 and 443; the OCI LB terminates TLS and sends HTTP to port 80, so `tls.redirect.enable: true` loops in that setup. The TLS secret must be in the VirtualServer's namespace. Annotation prefix `nginx.org/`; `proxy-buffering` must be `"False"`.
- Harbor: `https://harbor.sera.gov.sa`; project `tmp-stream` is public. The TMS design uses a private project `tms` with robot accounts; not checked. Pulls use the bearer-token flow on 443.
- OCI: region `me-jeddah-1`, tenancy namespace `axyka957ewls`.

## Still open (needs a person)
- GKO field-level schema (`kubectl explain apiv4definitions.spec`) on both versions; AM resource version.
- Which ingress class serves the internal admin network (for Elsa Studio).
- Prod: ingress classes, certificate delivery, ESO version, GKO.
- Egress addresses for PostgreSQL, RabbitMQ, SMTP, EWS, Graph, ClamAV and the AM token endpoint; TMS hostnames. Gravitee is answered above.

## Added 2026-11-21 (evening)
- `nginx-f5-lb` (nonprod, 10.100.168.52, OCI LB type `lb`) carries no `oci-load-balancer-ssl-ports` or TLS-secret annotation, so its 443 listener is most likely TCP and TLS ends at nginx with `tls-ingress-cert`. Inferred from the Service annotations; the listener itself was not read (the LB is not in the subnet's compartment). This contradicts the infra skill's note that the OCI LB ends TLS.
- Owner decision M3: TMS TLS ends on an OCI load balancer with an OCI Certificates certificate (`decisions.md`).

## Added 2026-11-22 (slice 07, from the controller's GitHub docs, not from the cluster)
- OCI native ingress controller (oracle/oci-native-ingress-controller, GettingStarted.md on main): controller `oci.oraclecloud.com/native-ingress-controller`; `IngressClassParameters` `ingress.oraclecloud.com/v1beta1` (`compartmentId`, `subnetId`, `loadBalancerName`, `isPrivate`, `min/maxBandwidthMbps`). Ingress annotations under `oci-native-ingress.oraclecloud.com/`: `certificate-ocid` (listener TLS from OCI Certificates; all hosts count as TLS), `backend-tls-enabled`, `http-listener-port`, `https-listener-port`, `listener-connection-idle-timeout` (seconds, 1-7200, from 1.4.6), `healthcheck-protocol|port|path|return-code|...`, `listener-ssl-config`, `protocol`, `policy`. No request-body-size and no redirect annotation. Installed version and served CRDs: not checked.
