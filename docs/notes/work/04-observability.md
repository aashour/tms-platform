# Slice 04: Observability

## Goal
OTel Collector config, Prometheus rules for every required alert, Alertmanager routes, and Grafana dashboards (JSON,
stable UIDs) for outbox lag, SLA job lag, queue depth, p95 latency and Elsa health.

## Acceptance criteria
- [x] Collector: `observability/otel/collector.yaml` (OTLP in; Elastic for logs and traces; Prometheus for metrics).
- [x] Every required alert has a rule (table below), with severity, owner team and runbook link.
- [x] Alertmanager routes: `observability/prometheus/alertmanager.yaml`.
- [x] Dashboards with stable UIDs: outbox lag, SLA lag, queue depth, p95 in `tms-services` (uid `tms-services`, existing);
  Elsa health in `observability/grafana/tms-platform.json` (uid `tms-platform`).
- [ ] `promtool check rules` and collector validate. Not run: neither tool is installed, and `docker` is denied.
  Commands in `observability/README.md`.

## Design
| Required alert (SDD 11.4) | Rule | Source |
|---|---|---|
| outbox age > 2 min | `TmsOutboxLag` (tms-services) | `tms_outbox_oldest_age_seconds` |
| dead-letter queue > 0 | `TmsErrorQueue` (tms-services) | RabbitMQ `_error` queues |
| SLA alarm lag | `TmsSlaAlarmLag` (tms-services) | `tms_sla_alarm_lag_seconds` |
| Muamalat sync failures | `TmsMuamalatSyncFailing` | collector count of integration-service failure logs |
| faulted Elsa instances | `TmsElsaFaultedInstances` | `tms_workflow_faulted_instances`, **not emitted yet** |
| audit chain verification | `TmsAuditChainBroken` (critical), `TmsAuditVerifyNotRun` | collector count of audit-service logs |
| certificate expiry | `TmsCertificateExpiry` (21 days), `...Critical` (7 days) | blackbox exporter |
Plus `TmsCollectorDown`: without the collector every other alert is blind.

- The services raise audit and Muamalat failures only as log lines. The collector's `count` connector turns those into
  counters, so no service change is needed now. Marked `shortcut:` in the config: tied to the log text.
- Faulted Elsa instances: no metric exists. Requested from tms-services; the rule stays and fires once it exists.
- Redaction in the collector: `url.full`, `url.query`, `http.url`, `http.target`, all request and response header
  attributes, `enduser.id`. Query strings can carry Muamalat work-item numbers (Restricted).
- Alertmanager routes on `team`; tms-services rules have no `team` label yet and fall to the `tms-services` receiver.
  Mail through the SERA relay (NR-04); password from a mounted file. Addresses are `.invalid` placeholders.
- Thresholds are first proposals.

## QA
Run 2026-11-17 with js-yaml: collector components referenced by every pipeline exist, the count connector is wired
on both ends; every platform alert has severity, team, runbook anchor and balanced brackets, and every counter it uses
is one the connector emits; the seven required alerts are covered across both rule files; every route has a receiver;
the dashboards' UIDs are distinct and every panel has a query.
```
collector pipelines traces,logs,metrics ok
count metrics tms_audit_chain_broken_total,tms_audit_verify_failed_total,tms_moamalat_sync_failed_total
platform alerts TmsMuamalatSyncFailing/warning/tms-services TmsElsaFaultedInstances/warning/tms-services TmsAuditChainBroken/critical/tms-services TmsAuditVerifyNotRun/warning/tms-services TmsCertificateExpiry/warning/tms-platform TmsCertificateExpiryCritical/critical/tms-platform TmsCollectorDown/critical/tms-platform
required alerts covered: outbox > 2 min, DLQ > 0, SLA lag, Muamalat, Elsa faulted, audit chain, cert expiry
alertmanager receivers tms-services,tms-platform teams routed tms-services,tms-platform
dashboards tms-platform:Firing TMS alerts|Elsa: workflow-service pods available|Elsa: faulted instances|Elsa: workflow-service p95 and 5xx|Muamalat poll and push failures|Audit chain: breaks and failed verify runs|Certificate days left  tms-services:Outbox lag|SLA alarm lag|Queue depth|p95 latency|Requests by status class
bad 0
```
Not checked: PromQL syntax (promtool), the collector config against a collector version (otelcol validate), the
Alertmanager config (amtool), the OTTL conditions against real log records.

## Security
- No credential in any file: Elastic endpoint and key are environment variables from a Secret; the SMTP password is a
  mounted file.
- Labels hold service, queue, alert and host names only.
