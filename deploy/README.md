# deploy

`tms-umbrella/`: one Helm chart that depends on the eleven service charts in `../tms-services/deploy/helm/`, plus
`strapi-cms`, `elsa-studio` and `tms-web` (off by default). Use it to stand up a whole environment (new environment, DR rebuild).

Day-to-day deploys stay per service (`tms-services/deploy/pipelines/deploy-stage.yml`, one release per service).
Do not install the umbrella into a namespace that already has the per-service releases: Helm refuses resources owned
by another release.

Values: `values.yaml` (which charts), `values-<env>.yaml` (platform settings), and the shared `global` block in
`../tms-services/deploy/helm/env/<env>.yaml`. No secrets, no image digests in git.

## Lint and render (run from `tms-platform/`)
Helm does not build nested dependencies, so build the sub-project charts first (each service chart depends on `tms-service-lib`):
```bash
for c in ../tms-services/deploy/helm/tms-*/ ../tms-cms/deploy/helm/strapi-cms ../tms-elsa-studio/deploy/helm/elsa-studio ../tms-web/deploy/helm/tms-web; do \
  helm dependency build "$c"; done
```
```bash
helm dependency build deploy/tms-umbrella
```
```bash
helm lint deploy/tms-umbrella -f ../tms-services/deploy/helm/env/dev.yaml -f deploy/tms-umbrella/values-dev.yaml
```
```bash
helm template tms deploy/tms-umbrella --namespace tms-dev -f ../tms-services/deploy/helm/env/dev.yaml -f deploy/tms-umbrella/values-dev.yaml
```
Repeat with `uat` and `prod`. `charts/` and `Chart.lock` are build output and are ignored by git.
