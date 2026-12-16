---
paths:
  - "observability/**"
---
# Observability rules (SDD §11.4)
- OpenTelemetry Collector receives OTLP from services (and Elsa spans/metrics) and exports logs/traces to the Elastic stack and metrics to Prometheus; Grafana dashboards on top.
- Alerting runs in **Prometheus Alertmanager** (the free Elastic tier limits alerting). Required alerts: outbox age > 2 min, dead-letter queue depth > 0, Muamalat sync failures, SLA alarm lag, faulted Elsa instances, audit chain verification failure, certificate expiry.
- Every alert has severity, a runbook link, and an owner team. No PII or Restricted data (Muamalat links, chat bodies) in logs or labels.
- Dashboards as code (JSON) with stable UIDs; no manual-only dashboards.
