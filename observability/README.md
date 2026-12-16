# observability

Observability as code for TMS (SDD 11.4). Rules: `.claude/rules/observability.md`.

| Path | Holds |
|---|---|
| `otel/collector.yaml` | OTel Collector (contrib): OTLP in; logs and traces to Elastic; metrics to Prometheus (`:8889`); strips full URLs, query strings and headers; counts the audit and Muamalat failure log lines |
| `prometheus/tms-platform-rules.yaml` | `PrometheusRule`: Muamalat sync, faulted Elsa instances, audit chain, certificate expiry, collector down |
| `prometheus/alertmanager.yaml` | Routes by `team` and `severity`; mail through `mail.sera.gov.sa:587` |
| `grafana/tms-platform.json` | Dashboard uid `tms-platform`: firing alerts, Elsa health, Muamalat, audit chain, certificates |

The service-level alerts and dashboard are in `tms-services/deploy/observability/` (uid `tms-services`: outbox lag,
SLA alarm lag, queue depth, p95 latency). Load both rule files and both dashboards.

## What the platform must provide
- The collector Deployment in namespace `observability` (Service `otel-collector`, ports 4317 and 8889), image
  `otel/opentelemetry-collector-contrib` pinned to one version, with env `ELASTIC_ENDPOINT` and `ELASTIC_API_KEY` from
  a Secret made by External Secrets.
- Prometheus scraping the collector on `:8889` (job name containing `otel-collector`), RabbitMQ's `rabbitmq_prometheus`
  plugin, and kube-state-metrics.
- A blackbox exporter probing the TMS hostnames over HTTPS with job names starting `tms-` (for `probe_ssl_earliest_cert_expiry`).
- Alertmanager with the SMTP relay password mounted at `/etc/alertmanager/secrets/smtp-password`.

## Lint
```bash
otelcol-contrib validate --config observability/otel/collector.yaml
```
Use the same version as the deployed collector. The rules file is a `PrometheusRule`; check its groups with:
```bash
yq '.spec' observability/prometheus/tms-platform-rules.yaml > /tmp/tms-platform-rules.yaml && promtool check rules /tmp/tms-platform-rules.yaml
```
```bash
amtool check-config observability/prometheus/alertmanager.yaml
```
