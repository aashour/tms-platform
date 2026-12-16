---
description: "OKE baseline manifests"
---
# OKE baseline manifests
Recommended model: `tms-reasoning` (OmniRoute combo). Run it in a fresh session (/clear first).

Follow `.claude/rules/oke.md`.
Write namespaces, PSS labels, quotas/limits, default-deny NetworkPolicies and the explicit allows per service (SDD §4.2 catalogue), F5 `VirtualServer`s, and External Secrets resources (ESO is available; store name as a Helm value). Validate client-side only (`kubeconform`, dry-run=client). Output the exact human commands with `kubectl config use-context` first. Security-sensitive: print a plan first.

## Working agreement (all roles)
- Read `docs/notes/progress.md` first, then only the SDD sections you need via `docs/sdd/INDEX.md` (a pointer to the real SDD in `tms-services`). Never open the whole SDD.
- **Evidence rule:** a task is done only when you ran the checks and pasted the real output into the brief or `docs/notes/progress.md`. A run that only edits notes is a failure. If something is blocked, say exactly what and continue with the rest.
- Time-box: print a plan of at most 8 lines, then build. Stop and ask only for security-sensitive or irreversible choices.
- No destructive commands. Never touch real environments (OKE, Harbor, Entra tenant, APIM, production DB) without explicit approval.
- SDD wins over these instructions on conflict - say so and log it in `docs/notes/open-questions.md`. Never invent business rules; ask.
- Finish by appending at most 5 lines to `docs/notes/progress.md`. Follow `plugins/sera-tms/rules/ponytail.md` (repo root).
