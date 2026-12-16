# Slice 03: Pipelines and Harbor

## Goal
Reusable templates under `pipelines/` (build, scan, push by SHA, deploy, migration job, Elsa workflow publish) and
Harbor project and robot definitions under `harbor/` (no credentials). Never create service connections.

## Acceptance criteria
- [x] Scan: `pipelines/templates/code-scan.yml` (Semgrep SAST, Trivy SCA/secrets/IaC; High/Critical blocks).
- [x] Build, image scan, push by SHA: `pipelines/templates/image-build-scan-push.yml` (scan before push; digest artifact).
- [x] Deploy: `pipelines/templates/helm-deploy.yml` (same digest per environment, `--atomic`, release branch only, environment approvals).
- [x] Migration job: the EF bundle is a Helm pre-upgrade hook in `tms-service-lib`; the deploy template runs it through `helm upgrade` and documents it. No separate step.
- [x] Elsa workflow publish: `pipelines/templates/elsa-workflow-publish.yml` (uses `tms-elsa-studio/tools/Workflows.cs`; prod needs a change record).
- [x] Harbor: `harbor/projects.yaml` (project `tms`, robots `tms-ci-push`, `tms-pull-<env>`), no credentials.
- [x] Templates take parameters; no service connection names, registry credentials or secrets inside.
- [ ] `yamllint` and Azure DevOps template expansion. Not run: `yamllint` is not installed and expansion needs Azure
  DevOps (running a pipeline is out of bounds). Commands in `pipelines/README.md`.

## Design
- Build and unit tests stay in each sub-project pipeline (dotnet, npm). Not shared: they are language-specific.
- Defaults match the sub-projects' pins: Trivy 0.58.1, Semgrep 1.99.0, Helm 3.16.3.
- `buildArgs` is a plain string: template `each` cannot sit inside a script block.
- Elsa publish: an undefined `changeRecord` variable reaches the script as the literal `$(changeRecord)`; the script
  treats that as empty, so prod still refuses.
- Harbor: pull robots are system level, because a project-level robot covers one project and they need `tms` and the
  `dockerhub` proxy (OPA image). One pull robot per environment so one can be revoked alone.
- `oke/tms-baseline` `harborPull.vaultKey` now defaults to `tms-harbor-pull` (OCI Vault `<env>-tms-harbor-pull`).
- The Gravitee template got the same release-branch guard as the deploy template.
- The sub-projects' own pipelines are not changed (other sub-projects; see platform-requests.md).

## QA
Run 2026-11-17 with js-yaml: every file parses; every `parameters.X` used is declared and every declared one is used;
no service connection value is hard-coded (any `ServiceConnection`, `kubernetesServiceEndpoint` or `containerRegistry`
value must be a `${{ parameters... }}` expression); no multi-project robot is project level.
```
ok  code-scan.yml root:steps params:projectPath,semgrepConfigs,skipDirs,semgrepImage,trivyImage
ok  elsa-workflow-publish.yml root:stages params:env,dependsOn,elsaServerUrl,workflowsDir,elsaApiKeyVariable,changeRecordVariable,releaseBranch
ok  gravitee-generate-and-apply.yml root:stages params:env,dependsOn,kubernetesServiceConnection,nodeVersion
ok  helm-deploy.yml root:stages params:env,dependsOn,kubernetesServiceConnection,releases,releaseBranch,helmVersion,timeout
ok  image-build-scan-push.yml root:steps params:imageName,contextPath,dockerfile,buildArgs,harborRegistry,harborProject,harborServiceConnection,trivyImage
harbor projects tms,dockerhub robots tms-ci-push/project,tms-pull-dev/system,tms-pull-uat/system,tms-pull-prod/system multi-project robots not system: 0
bad 0
```
The Gravitee template gained `releaseBranch` after this run; re-check:
```
gravitee params env,dependsOn,kubernetesServiceConnection,releaseBranch,nodeVersion undeclared 0 unused 0
```
Grep for password, secret, token, private keys or digests in `pipelines/` and `harbor/`: no hit outside comments.
Not checked: Azure DevOps template expansion, task input names against the agent's task versions, Harbor API field
names against the installed Harbor.

## Security
- Image scan runs before push; nothing unscanned reaches Harbor. Tags are immutable; deploys use digests.
- Deploy, Gravitee apply and Elsa publish run only on the release branch, never for a pull request, behind environments.
- The Elsa API key comes from a secret variable into the step environment only; the tool never prints it.
- Open: `duration: -1` (no expiry) on robots. Set an expiry if SERA policy requires one; rotation is in the runbook.
