# Slice 05: Runbook and DR

## Goal
`docs/notes/runbook.md`: environment map, deploy and rollback, certificate renewal, secret rotation, incident basics,
and DR per SDD 11.3 (RPO 15 min, RTO 4 h, proposed) including the audit-chain restore verification. Human commands only.

## Acceptance criteria
- [x] Environment map (section 1), first install order (2), Azure DevOps setup required by `rules/pipelines.md` (3).
- [x] Deploy and rollback (4), certificate renewal (5), secret rotation with the vault entry table (6).
- [x] Incident basics and one section per platform alert, matching the rule runbook links (7).
- [x] DR: targets marked proposed, fail-over, audit-chain restore verification, DR test record, fail-back (8).
- [x] Human commands only; cluster commands start with `kubectl config use-context`.

## Finding
After a database restore, `GET /audit/verify` returns the latest **stored** verification, which came back with the
backup, and `DailyAuditJob` re-verifies only when no row exists for the current Riyadh day. So a same-day restore gets
no fresh check until the next day, and the tms-services runbook's DR step reads a stale result. The runbook says not
to declare the audit trail verified until a verification with `verifiedAt` after the restore shows `ok: true`.
Requested from tms-services: an on-demand verify (platform-requests.md). Source: `AuditEndpoints.cs` `/verify`,
`AuditLedger.cs` `DailyAuditJob.RunIfDueAsync`.

Also documented: a restore point older than the newest anchor makes the verify report a tail break; the runbook says
to compare it with the anchor's `recordCount` before treating it as tampering.

## QA
Run 2026-11-17: every runbook link in `observability/prometheus/tms-platform-rules.yaml` resolves to an anchor.
```
ok  #audit-chain-broken
ok  #certificate-renewal
ok  #elsa-faulted-instances
ok  #incident-basics
ok  #muamalat-sync-failing
```
Not checked: any command against a cluster (out of bounds). Context names, the certificate delivery path and the DR
database mechanism are open (`open-questions.md`).
