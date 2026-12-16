---
paths:
  - "pipelines/**"
  - "azure-pipelines*.yml"
  - ".azuredevops/**"
---
# Pipeline template rules (SDD §11.1)
- Templates take parameters (service name, project path, chart path, environment); no hard-coded service connection names, registry credentials or secrets.
- Stages: build + unit tests -> format/lint -> SAST + SCA + image scan (**fail on High/Critical**) -> push to **Harbor** by commit SHA (immutable tag) -> DEV (+ integration tests) -> UAT (business sign-off) -> PROD (CAB approval). Promote the **same digest**; never rebuild for prod.
- EF Core migration bundle runs as a Helm pre-upgrade job. A separate template publishes Elsa workflow JSON to the Elsa API (SDD §7.8) with a change-record check.
- A `gravitee-generate-and-apply` template runs the GKO generator from `gravitee/` against `tms-services/docs/api`, validates the generated resources and applies them as a gated step. Generated output is a pipeline artifact, never committed.
- Environments `tms-dev|uat|prod` use Azure DevOps Environments with approvals; do not create or edit them, document the required setup in `docs/notes/runbook.md`.
