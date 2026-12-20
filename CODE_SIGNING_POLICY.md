# Code signing policy

## Current status

Doughnut Workspace is preparing an application for SignPath Foundation. The signing account, certificate subject, and release workflow settings are not configured yet. Existing installers remain unsigned, and the app only offers in-app installation when a build contains the expected Authenticode publisher.

If accepted, releases will use free code signing provided by SignPath.io, certificate by SignPath Foundation. The certificate identifies SignPath Foundation as the publisher.

## Roles

- **Authors and committers:** [Fiddledede](https://github.com/Fiddledede), the repository owner and project maintainer.
- **Reviewers:** Fiddledede reviews changes proposed by contributors who do not have commit access before they are merged.
- **Signing approver:** Fiddledede reviews the tagged source and approves each SignPath signing request.

## Release checks

Before signing is enabled, every project member must use MFA on GitHub and SignPath. Releases are built from a version-matched `v<major>.<minor>.<patch>` tag on a GitHub-hosted Windows runner. The workflow runs the app checks and lint, submits the installer to SignPath, waits for manual approval, verifies the returned Authenticode signature, then generates update metadata from the signed installer before publishing it.

## Privacy

Doughnut Workspace does not collect analytics or telemetry. This program will not transfer any information to other networked systems unless specifically requested by the user or the person installing or operating it. The app contacts services for functions people choose, such as release checks, downloads, account connections, and agent requests.
