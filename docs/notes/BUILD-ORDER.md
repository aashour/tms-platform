# tms-platform build order

0. 00-layout: folders, README, shared conventions, umbrella chart skeleton
1. 01-oke-baseline: namespaces, PSS, quotas, default-deny NetworkPolicies, VirtualServers, ESO resources
2. 02-gravitee: GKO generator (OpenAPI -> CRDs) run by the pipeline, plan and policy-chain templates (strip gateway token)
3. 03-pipelines-and-harbor: shared Azure DevOps templates, Harbor project definitions
4. 04-observability: OTel Collector, Prometheus rules, Alertmanager routes, Grafana dashboards
5. 05-runbook-dr: runbook, DR notes, restore verification

Run one slice per chat: `/NN-name`. Each slice ends with real command output in `docs/notes/progress.md`.

6. 06-cluster-values: apply docs/notes/cluster-facts.md (ingress class, certificate, Gravitee labels and timeouts, web values)
7. 07-tls-on-oci-lb: TMS TLS on the OCI load balancer with OCI Certificates; wildcard key removed from TMS namespaces (review M3)

8. 08-local-compose: the whole platform on one docker-compose file for developers (DEV ONLY)