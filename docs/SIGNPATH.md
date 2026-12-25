# SignPath Foundation: application notes and later setup

Free Windows code signing for open-source projects. Conditions: https://signpath.org/terms  ·  Apply: https://signpath.org/apply

## Before applying (checklist)
- [x] OSI-approved licence (MIT), no proprietary code
- [x] Public repository with documentation (README) and a released version
- [x] Releases built from source by GitHub Actions (`release.yml`)
- [x] Code signing policy + attribution text in the repo (`CODE_SIGNING_POLICY.md`, linked from the README)
- [x] Privacy statement (`PRIVACY.md`)
- [ ] Multi-factor authentication on the GitHub account (GitHub → Settings → Password and authentication)
- [ ] Some public traction to point to (downloads, stars, issues, an article or a post). Approval is at SignPath Foundation's discretion; projects with no public track record are sometimes declined, and you can re-apply later.

## What to say on the form (adapt the numbers on the day)
- **Project:** Antemeridian. Desktop app (Electron) that shows a daily geopolitics briefing on a 3D globe, with AI summaries and a read-aloud voice. Runs fully locally with Ollama, or with the user's own API key.
- **Repository / homepage:** https://github.com/Styliks/antemeridian  ·  demo: https://styliks.github.io/antemeridian/
- **Licence:** MIT. No dual licensing, no proprietary components.
- **What would be signed:** only `Antemeridian-Setup-<version>.exe`, built by `.github/workflows/release.yml` on GitHub-hosted runners from a `v*` tag.
- **Roles:** one maintainer (author, reviewer, approver): @Styliks. MFA on GitHub and SignPath.
- **Code signing policy / privacy policy:** `CODE_SIGNING_POLICY.md`, `PRIVACY.md` in the repository.
- **Reputation:** stars / forks / downloads / posts on the day of the application.

## After approval: wiring the workflow
1. In the SignPath portal: create the project (slug `antemeridian`), paste `.signpath/artifact-configuration.xml` as its artifact configuration, create a signing policy (e.g. `release-signing`) that requires manual approval, and install the SignPath GitHub App on the repository.
2. In GitHub → Settings → Secrets and variables → Actions: add the secret `SIGNPATH_API_TOKEN` and the variable `SIGNPATH_ORGANIZATION_ID`.
3. In `release.yml`, upload the unsigned installer as an artifact, submit it for signing, and attach the signed file to the release. Example (check SignPath's current documentation for the exact option names):

```yaml
      - uses: actions/upload-artifact@v4
        id: unsigned
        with:
          name: unsigned-installer
          path: dist/*.exe
      - uses: signpath/github-action-submit-signing-request@v1
        with:
          api-token: ${{ secrets.SIGNPATH_API_TOKEN }}
          organization-id: ${{ vars.SIGNPATH_ORGANIZATION_ID }}
          project-slug: antemeridian
          signing-policy-slug: release-signing
          github-artifact-id: ${{ steps.unsigned.outputs.artifact-id }}
          wait-for-completion: true
          output-artifact-directory: signed
```
4. Release the signed file from the `signed` folder instead of `dist/*.exe`, then update the status line at the top of `CODE_SIGNING_POLICY.md`.

## Honest limits
- The publisher shown by Windows will be "SignPath Foundation", not your name.
- Signing removes the "unknown publisher" label, but Windows SmartScreen may still warn until the file has been downloaded by enough people.
- Only the installer is signed; the app executable inside it is not signed separately.
