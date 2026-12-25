# Code signing policy

> **Status: applying.** Releases are currently **unsigned**. Windows may show "Windows protected your PC": click **More info → Run anyway**. Each release page lists SHA-256 checksums you can compare against.

Once the project is accepted by the SignPath Foundation open-source program, signed Windows installers will carry this notice:

> Free code signing provided by [SignPath.io](https://about.signpath.io/), certificate by [SignPath Foundation](https://signpath.org/).

Windows will then show **SignPath Foundation** as the publisher, because the certificate is issued to the foundation.

## What is signed
Only the Windows installer (`Antemeridian-Setup-<version>.exe`) that is built by this repository's GitHub Actions workflow (`.github/workflows/release.yml`) from the public source code. Binaries built on anyone's own computer are never submitted for signing. Third-party components inside the installer (Electron, three.js and others, see `NOTICE.md`) are open source and are not modified.

## Team roles
| Role | Who |
|---|---|
| Authors (may change the code without extra review) | [@Styliks](https://github.com/Styliks) |
| Reviewers (review changes from anyone else) | [@Styliks](https://github.com/Styliks) |
| Approvers (approve each signing request by hand) | [@Styliks](https://github.com/Styliks) |

This is a one-person project. If more contributors join, changes from non-authors will be reviewed by a reviewer before merging, and every signing request is still approved by hand.

## Controls
- Everyone with repository or signing access uses **multi-factor authentication** on both GitHub and SignPath.
- Releases come from a `v*` tag on the `main` branch and are built on GitHub-hosted runners.
- Every signing request needs a separate manual approval in SignPath. Nothing is signed automatically.
- If a signing credential, the build workflow or a published file is suspected to be compromised, releases stop, the cause is investigated, and SignPath Foundation is informed. Affected signatures may be revoked.

## Privacy
See [PRIVACY.md](PRIVACY.md). In short: this program will not transfer any information to other networked systems unless specifically requested by the user or the person installing or operating it.
