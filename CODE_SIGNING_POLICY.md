# Doughnut Workspace update signing

Doughnut verifies updates with an Ed25519 public key embedded in the installed app. The Windows installer has no Authenticode certificate, so Windows may show **Unknown publisher**. The project signature protects the update process. For a first installation, build from trusted source or independently verify the installer using a trusted copy of the public key.

Version 1.0.0 was built for local use. It has no public installer. A future update can reach an installed 1.0.0 copy without publishing 1.0.0 first.

When you choose **Install update**, Doughnut checks the signature in `latest.yml` over the app identity, version, filename, byte count and SHA-512 digest. It verifies the full installer after download or cache reuse and rechecks the bytes on normal quit. Invalid signatures and changed files prevent installation.

## Verify a download

With Node.js 22 or newer and trusted source for that release, put the installer and `latest.yml` in `app/dist/`. From `app/` run `node dev/make-update-manifest.mjs verify`. Verification uses the [public key](app/main/update-key.pem) in that checkout. A key obtained from the same untrusted download cannot independently establish its origin.

## Maintainer release steps

1. Check the Windows CI results and set a higher stable version in the package and lockfile before building a new release. From the application directory, run `npm ci` and `npm run dist`.
2. Review the installer. On the signing account run `node dev/make-update-manifest.mjs sign` and then `node dev/make-update-manifest.mjs verify`. Sign again after any rebuild. Keep the setup EXE and `latest.yml` together.
3. For a local build, stop here. Close Doughnut before running a verified installer over the current copy. A local folder or a source push cannot trigger an in-app update.
4. For a future public release, attach the versioned setup executable and matching `latest.yml` to a draft tagged `v<version>` at the reviewed commit. Verify the staged files before publishing a stable release. GitHub Actions checks the public downloads after publication.

The maintainer signs locally. The private key stays outside the repository, app and GitHub Actions. Windows DPAPI protects it for the signing account. Programs running under that account may be able to use the key. If the key is lost, users must manually install a new trusted release unless a replacement key was introduced in an earlier signed update.

## Privacy

Doughnut Workspace stores projects locally. It does not send project contents to an analytics service. When update checks are enabled, Doughnut contacts GitHub for version information. Official add-on downloads also use GitHub. These requests expose connection details such as your IP address to [GitHub](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement).

Agent version checks can contact the npm registry. Agents, connected accounts and add-ons you choose can send requests and content to their providers. Review the provider's privacy policy before sharing project files or prompts. The provider depends on the agent, model and account you select.
