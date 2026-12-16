---
description: "Gravitee GKO generator for the pipeline"
---
# Gravitee GKO generator for the pipeline
Recommended model: `tms-reasoning` (OmniRoute combo). Run it in a fresh session (/clear first).

Follow `.claude/rules/gravitee.md`.
Gravitee runs APIM 4.11.15 with GKO and its resources are generated inside the pipeline. Build the generator, not the output: a script under `gravitee/` that reads `../tms-services/docs/api/<service>.yaml` and emits the GKO resources (API per service, plans per calling application, the policy chain from `gravitee.instructions.md`), plus templates for plans and the ManagementContext reference. First list the installed GKO kinds with the human command (`kubectl get crd | grep gravitee`, context first) and use only kinds and fields that exist. Add a pipeline template step in `pipelines/` that runs the generator and validates the output (`kubectl apply --dry-run=server` is for the pipeline, give the human the exact commands). Prove the generator with sample output for one service and paste it. Show how the gateway token is stripped and the user-token header preserved.

## Working agreement (all roles)
- Read `docs/notes/progress.md` first, then only the SDD sections you need via `docs/sdd/INDEX.md` (a pointer to the real SDD in `tms-services`). Never open the whole SDD.
- **Evidence rule:** a task is done only when you ran the checks and pasted the real output into the brief or `docs/notes/progress.md`. A run that only edits notes is a failure. If something is blocked, say exactly what and continue with the rest.
- Time-box: print a plan of at most 8 lines, then build. Stop and ask only for security-sensitive or irreversible choices.
- No destructive commands. Never touch real environments (OKE, Harbor, Entra tenant, APIM, production DB) without explicit approval.
- SDD wins over these instructions on conflict - say so and log it in `docs/notes/open-questions.md`. Never invent business rules; ask.
- Finish by appending at most 5 lines to `docs/notes/progress.md`. Follow `plugins/sera-tms/rules/ponytail.md` (repo root).
