# Doughnut Workspace update signing

Doughnut uses an Ed25519 public key embedded in the installed app. Windows may show **Unknown publisher** because the installer has no Authenticode certificate. For the first install use the [official release](https://github.com/Fiddledede/doughnut-agent-workspace/releases) and trusted source for verification.

When you choose **Install update**, Doughnut checks the signature in `latest.yml` over the app identity, version, filename, byte count and SHA-512 digest. It verifies the full installer after download or cache reuse and rechecks the bytes on normal quit. Invalid signatures and changed files prevent installation.

## Verify a download

With Node.js 22 or newer and trusted source for that release, put the installer and `latest.yml` in `app/dist/`. From `app/` run `node dev/make-update-manifest.mjs verify`. Verification uses the [public key](app/main/update-key.pem) in that checkout. A key obtained from the same untrusted download cannot independently establish its origin.

## Maintainer release steps

1. Check the version and Windows CI results on the intended release commit. From the public source's `app/` directory run `npm ci` and `npm run dist`.
2. Review the installer. On the signing account run `node dev/make-update-manifest.mjs sign` and then `node dev/make-update-manifest.mjs verify`. Rebuilding the installer requires signing again.
3. Stage only the versioned setup executable and matching `latest.yml` in a draft release tagged `v<version>` at the reviewed commit. Verify the staged files before publication. GitHub Actions checks the public downloads after publication.

The maintainer signs locally. The private key stays outside the repository, app and GitHub Actions. Windows DPAPI protects it for the signing account. Programs running under that account may be able to use the key. If the key is lost, users must manually install a new trusted release unless a replacement key was introduced in an earlier signed update.

## Privacy

Doughnut Workspace stores projects locally. It does not send project contents to an analytics service. When update checks are enabled, Doughnut contacts GitHub for version information. Official add-on downloads also use GitHub. These requests expose connection details such as your IP address to [GitHub](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement).

Agent version checks can contact the npm registry. Agents, connected accounts and add-ons you choose can send requests and content to their providers. Review the provider's privacy policy before sharing project files or prompts. The provider depends on the agent, model and account you select.
