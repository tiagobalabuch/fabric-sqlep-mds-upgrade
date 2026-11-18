# Deploy and update MD SyncLens

One authorized person deploys the app to a Fabric workspace and shares its link.
Everyone else opens that link and signs in; they do not install a separate copy.

**Starting from scratch?** The [README](../README.md#install-the-app) contains
the complete download, installation, and update commands. This page is the
operator's checklist once the app folder is on your computer.

## Before you deploy

- Use **Node.js 24 LTS** with npm, Git, and an interactive terminal.
  Windows users can use PowerShell; macOS users can use the built-in Terminal.
  PowerShell is not required on macOS.
- Have your tenant ID and hosting workspace ID ready.
- Confirm the hosting workspace has assigned Fabric capacity, you have
  Contributor/Admin access, and **Fabric Apps (preview)** is enabled.
- Confirm approved access to the repository and dependency feed.
- Sign in as the intended owner. **Fabric requests, including upgrades, use that
  owner's identity, not each viewer's.** Share only with users authorized to use
  that access.

Saved records are private to each user, not a shared operation lock. The app
can submit confirmed endpoint upgrades but does not certify external freshness,
report, or pipeline checks.

## Deploy

From the app folder containing `package.json`, run:

```shell
npm run deploy
```

1. Wait for dependency installation and local checks to pass.
2. Enter the tenant ID, hosting workspace ID, and app name, then sign in.
3. Review the destination and warnings. Type the hosting workspace ID to approve.
4. Open the hosting URL printed at the end.

The installer deploys the app, database, functions, and protected frontend.
No separate dependency installation or manual configuration editing is needed.
Keep the folder privately for future updates.

**Stop if the destination is wrong or a data-loss warning appears.** Do not reuse
an unrelated app or add `--force`. If deployment fails partway through, keep the
folder and deployment state, fix the error, and retry against the same target.

## Verify before sharing

Command success is not an end-to-end app test:

1. **Sign-in:** open the hosting URL while signed out. App content must be blocked.
2. **Discovery:** sign in and select **Discovery > Rediscover environment**.
   Review findings. Partial or failed scans must not appear to be complete inventory.
3. **Saving:** add a disposable registration, reload, edit, and reload again.
   Confirm the record and changes persist.
4. **Privacy:** in a separate browser profile, sign in as another approved user.
   That user must not see the first user's private registration.
5. **Removal:** return to the first user, remove the disposable registration,
   and reload. It must remain removed. Actual Fabric resources are unchanged.
6. **Evidence:** confirm failed or unverified version/preflight responses are
   distinct from verified success. V2 alone does not certify completion.

Share only when these checks pass. For a failed step, keep the error and app
support details; do not share credentials or customer inventory.

## Update your installation

From the current installation folder, run:

```shell
npm run update
```

Use the [README update steps](../README.md#update-an-existing-installation) to
find the latest published tag without leaving the instructions.

1. Enter a newer release tag and review the release notes.
2. Sign in as the intended owner and review the existing destination.
3. Answer `y` to **Update this existing app?**
4. Check an existing record and history, reload, and confirm private access.
   Only then confirm **Existing data and access checks passed?**

Use the new folder printed by the updater for future updates. The original
folder stays unchanged; the app and database keep their identities. The updater
does not copy/reset customer records or create a database backup.

If customization, schema, dependency, or service changes block the update,
stop for maintainer review. Retain both folders if deployment or verification
fails. Old source is not a database backup or a guaranteed rollback.

An update that stops before deployment leaves the hosted app on its previous
version. Shared application contracts under `packages/shared/src` do not define
the database schema and can be updated normally; data-model/access-policy and
shared build/dependency configuration changes still require manual review.

Older updaters (including r17) incorrectly classify shared application code as
schema/toolchain changes. If an r17-to-r23 update reports that error, use a
maintainer-provided fixed updater with `--from` pointing to the existing
installation, as described below. Running the old script again will not fix it.

### Updating a release without the updater

Use the self-contained [older-installation steps](../README.md#older-installations-without-npm-run-update).
Run the complete newer release's updater against the existing folder; do not
copy just its script into the old app.

### Manual update or older installations

For blocked automatic updates, use the reviewed
[manual update procedure](maintainer-guide.md#manual-updates-and-recovery).
Do not bypass updater checks.

## Permissions

Signing in does not grant API permissions or workspace access.

| Task | Required access |
| --- | --- |
| List workspaces and SQL endpoints | User identity, `Workspace.Read.All`, and at least Viewer access to scanned workspaces. SQL endpoint listing does not support a service principal. |
| Enrich domain details | `Domain.Read.All`. |
| Enrich capacity details | `Capacity.Read.All` and capacity administrator or contributor access. |
| Version checks | Read permission on the target item and `Item.Read.All`, `Item.ReadWrite.All`, `SQLEndpoint.Read.All`, or `SQLEndpoint.ReadWrite.All`. |
| Preflight and upgrades | Write permission on the target item and `Item.ReadWrite.All` or `SQLEndpoint.ReadWrite.All`. APIs are Preview; discovery access alone is not enough. |

Missing enrichment permissions produce findings rather than hiding endpoints.
The hosting workspace does not limit discovery to that workspace.

## Troubleshooting

| Problem | What to do |
| --- | --- |
| Unsupported Node version or command not found | Install Node.js 24 LTS with npm and Git, then reopen the terminal. |
| npm cannot find the app | Open the folder containing `package.json`. Run the installer in an interactive terminal. |
| Release lookup returns 404 or template download fails | Use the [authenticated GitHub access steps](../README.md#github-access-and-release-lookup). Private repositories return 404 to anonymous API requests; check account/repository access before concluding that no release exists. Do not substitute an untested branch. |
| Package download returns 401, 403, or 404 | Ask your platform administrator for [package-feed access](#package-feed-access). |
| Fabric sign-in or deployment is denied | Check the tenant/account, workspace role, assigned capacity, and Fabric Apps enablement. |
| Discovery reports permission findings | Review [permissions](#permissions). Acknowledging a finding does not fix access. |
| A check or deployment fails | Keep the printed error and diagnostic log privately. Fix the cause before retrying; do not skip checks. |

### Package-feed access

Dependencies include locked downloads from `ms-feed-25.pkgs.visualstudio.com`.
Changing the default npm registry does not redirect those URLs. Ask your
package/platform administrator for an approved access procedure.
Never put tokens in commands, chat, or committed files, or change versions to bypass access.

## Optional setup routes

### Install from a release archive

Download the matching `MD-SyncLens-<version>.tar.gz` and `.tar.gz.sha256` assets
from the same [published release](https://github.com/tiagobalabuch/fabric-sqlep-mds-upgrade/releases/latest).
Compare the SHA-256 hash before extracting:

**Windows (PowerShell)**

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath ".\MD-SyncLens-<version>.tar.gz"
Get-Content -LiteralPath ".\MD-SyncLens-<version>.tar.gz.sha256"
```

**macOS (Terminal)**

```bash
shasum -a 256 "./MD-SyncLens-<version>.tar.gz"
cat "./MD-SyncLens-<version>.tar.gz.sha256"
```

Replace `<version>` with the downloaded version. The hashes must match, ignoring
letter case; otherwise stop and download both files again. This checks file
integrity, not publisher identity. Extract into a new folder, open the enclosed
app folder, and run `npm run deploy`. Git is not needed for this installation
route, but is required for automatic updates.

### Check locally without deploying

```shell
npm run deploy:check
```

This installs dependencies and runs local checks without signing in to or
accessing Fabric. It does not prove deployment health or runtime behavior.

For development, release publishing, or advanced recovery, use the
[maintainer guide](maintainer-guide.md).
