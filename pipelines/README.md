# pipelines

Shared Azure DevOps YAML templates. Rules: `.claude/rules/pipelines.md`. They take parameters and hold no service
connection names, credentials or secrets. Each sub-project's `azure-pipelines.yml` keeps its own build and unit tests
(language-specific) and can use these by repo-relative path, for example
`template: ../tms-platform/pipelines/templates/image-build-scan-push.yml`.

| Template | Kind | Does |
|---|---|---|
| `templates/code-scan.yml` | steps | SAST (Semgrep) and SCA, secrets, IaC (Trivy); High/Critical blocks |
| `templates/image-build-scan-push.yml` | steps | Build once, image scan before push, push to Harbor by commit SHA, publish the digest artifact |
| `templates/helm-deploy.yml` | stage | One environment: `helm upgrade --atomic` per release with the recorded digest. The EF migration bundle runs as each chart's pre-upgrade hook |
| `templates/elsa-workflow-publish.yml` | stage | Publishes changed Elsa workflow JSON through the Elsa API (SDD 7.8); prod needs a change record |
| `templates/gravitee-generate-and-apply.yml` | stage | Runs the GKO generator, server dry run, gated apply |

Order per deployable: build and tests, then `code-scan`, then `image-build-scan-push`, then `helm-deploy` dev, uat, prod.
The same digest goes to every stage; nothing is rebuilt for UAT or PROD.

## Example
```yaml
stages:
  - stage: Images
    jobs:
      - job: task
        steps:
          - template: ../tms-platform/pipelines/templates/image-build-scan-push.yml
            parameters:
              imageName: task-service
              contextPath: tms-services
              buildArgs: --build-arg SERVICE=Task
              harborServiceConnection: harbor-tms
  - template: ../tms-platform/pipelines/templates/helm-deploy.yml
    parameters:
      env: dev
      dependsOn: [Images]
      kubernetesServiceConnection: oke-tms-dev
      releases:
        - release: task-service
          chart: tms-services/deploy/helm/tms-task
          valueFiles: [tms-services/deploy/helm/env/dev.yaml, tms-services/deploy/helm/tms-task/values.yaml]
          image: task-service
          digestValue: image.digest
```

## What the platform team sets up in Azure DevOps (agents never do this)
- Service connections: Docker registry `harbor-tms` (robot `tms-ci-push`), Kubernetes `oke-tms-dev`, `oke-tms-uat`, `oke-tms-prod`, and one for the GKO cluster.
- Environments with checks, created before the first run: `tms-dev`, `tms-uat` (business sign-off), `tms-prod` (CAB approval), `gravitee-<env>`, `elsa-<env>`. Azure DevOps creates a missing environment without any approval.
- A variable group linked to the vault for the Elsa API key; the `changeRecord` variable is set at queue time for prod.

## Lint
```bash
yamllint pipelines/
```
Template expansion is checked by Azure DevOps: open the pipeline, Run pipeline, then "Download full YAML" (or the
preview REST call `POST https://dev.azure.com/sera-sa/<project>/_apis/pipelines/<id>/preview?api-version=7.1` with
body `{"previewRun": true}`). Neither runs anything.
