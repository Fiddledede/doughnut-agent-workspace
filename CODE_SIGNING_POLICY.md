# Code signing policy

## Current status

Doughnut Workspace is preparing an application for SignPath Foundation. The signing account, certificate subject, and release workflow settings are not configured yet. There is no public Windows installer yet, and the app only offers in-app installation when a build contains the expected Authenticode publisher.

The following attribution applies once the project is accepted and signing is active.

> Free code signing provided by [SignPath.io](https://about.signpath.io/), certificate by [SignPath Foundation](https://signpath.org/).

## Roles

- **Authors and committers:** [Fiddledede](https://github.com/Fiddledede), the repository owner and project maintainer.
- **Reviewers:** Fiddledede reviews changes proposed by contributors who do not have commit access before they are merged.
- **Signing approver:** Fiddledede reviews the tagged source and approves each SignPath signing request.

## Release checks

Before signing is enabled, every project member must use MFA on GitHub and SignPath. Releases are built from a version-matched `v<major>.<minor>.<patch>` tag on a GitHub-hosted Windows runner. The workflow runs the app checks and lint, submits the installer to SignPath, waits for manual approval, verifies the returned Authenticode signature, then generates update metadata from the signed installer and stages the files in a GitHub release draft. The maintainer checks the signed installer and upgrade path before publishing the draft.

## Privacy

Doughnut Workspace stores projects locally. It does not send project contents to an analytics service. When update checks are enabled, Doughnut contacts GitHub for version information. Official add-on downloads also use GitHub. These requests expose connection details such as your IP address to [GitHub](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement).

Agent version checks can contact the npm registry. Agents, connected accounts and add-ons you choose can send requests and content to their providers. Review the provider's privacy policy before sharing project files or prompts. The provider depends on the agent, model and account you select.
