# harbor

`projects.yaml`: the desired Harbor state for TMS on `harbor.sera.gov.sa`. Project `tms` (private, scan on push, pulls
blocked at High, immutable tags) and four robot accounts: `tms-ci-push` for pipelines, `tms-pull-<env>` for each
namespace. No credentials: Harbor issues robot secrets; the Harbor admin stores them in OCI Vault under the
`vault_entry` names. Written in slice `03-pipelines-and-harbor`.

## Apply (Harbor admin, in the Harbor UI or API)
1. Project `tms`: Projects, New Project, private. Then Configuration: "Automatically scan images on push", "Prevent
   vulnerable images from running" at High. Then Policy, Tag Immutability: repositories `**`, tags `**`.
2. Robot `tms-ci-push`: Projects, `tms`, Robot Accounts, push and pull on repositories. Put the secret in OCI Vault entry
   `tms-harbor-ci-push`, and create the Azure DevOps service connection `harbor-tms` from it.
3. Robots `tms-pull-dev|uat|prod`: Administration, Robot Accounts (system level), pull on `tms` and `dockerhub`. Store
   each as a docker config JSON in OCI Vault entry `<env>-tms-harbor-pull`; `oke/tms-baseline` reads it.

The field names in `projects.yaml` follow the Harbor API v2.0 request bodies; check them against the installed
Harbor version before scripting them.

## Lint
```bash
yamllint harbor/
```
