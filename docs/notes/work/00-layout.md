# Slice 00: Layout

## Goal
Folder layout, a README per top-level folder (what lives there, how to lint), and the umbrella chart skeleton
`deploy/tms-umbrella/` for the three environments (values per environment, no secrets).

## Acceptance criteria
- [x] Folder layout: `deploy`, `oke`, `gravitee`, `harbor`, `pipelines`, `observability`, `docs`.
- [x] Root `README.md` and one `README.md` per top-level folder with its lint command.
- [x] Umbrella chart skeleton `deploy/tms-umbrella/` with `values-dev|uat|prod.yaml`, no secrets.
- [ ] `helm lint` and `helm template` output pasted. Not run: `helm` is denied to agents in `.claude/settings.json`. Commands are in `deploy/README.md`.

## Design
- The service charts already exist in `tms-services/deploy/helm/` (eleven services on `tms-service-lib`), `tms-cms` and
  `tms-elsa-studio`. The umbrella only depends on them by monorepo path (`file://`). It has no templates of its own.
- The shared `global` block stays in `tms-services/deploy/helm/env/<env>.yaml` (one owner, no copy). The umbrella's
  `values-<env>.yaml` holds platform-owned settings only.
- `strapi-cms` and `elsa-studio` are off by default: their required values are not set here.
- Use: whole-environment install (new environment, DR rebuild). Day-to-day deploys stay one release per service.
- An earlier draft of this brief named OCIR as the registry and internal hostnames for PostgreSQL, RabbitMQ, Redis and
  MinIO. Those values were not from any SERA source and are dropped. Registry is Harbor (`docs/notes/open-questions.md`).
- `tms-web` has no chart yet (`tms-web/deploy` is empty); add it as a dependency when it exists.

## QA
Run 2026-11-16 with js-yaml (no `helm`, `yamllint` or `kubeconform` available to the agent):
```
ok  tms-audit 1.0.0
ok  tms-collaboration 1.0.0
ok  tms-file 1.0.0
ok  tms-integration 1.0.0
ok  tms-notification 1.0.0
ok  tms-org 1.0.0
ok  tms-reporting 1.0.0
ok  tms-rules 1.0.0
ok  tms-sla 1.0.0
ok  tms-task 1.0.0
ok  tms-workflow 1.0.0
ok  strapi-cms 0.1.0
ok  elsa-studio 0.1.0
ok  values-dev
ok  values-uat
ok  values-prod
deps 13 bad 0
```
Checked: every YAML file parses; each dependency path exists and its `Chart.yaml` name and version match; each
condition has a boolean in `values.yaml`; `global.environment` matches in both values files per environment.
Not checked: template rendering of the thirteen charts as subcharts. That needs `helm template`.

## Security
No secret, credential, OCID or image digest in the slice (grep for password, secret, token, ocid1: no hit).
