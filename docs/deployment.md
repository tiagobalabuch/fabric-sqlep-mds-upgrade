# Deployment, setup help, and updates

Start with the [installation quick start](../README.md#install-the-app).
Already have an app link? Sign in and follow the [app guide](app-guide.md);
you do not need to install a separate copy.

## Before you install

One authorized person installs the app and shares its link with approved users.
You need:

- Node.js **24 LTS**, including npm, and an interactive terminal.
- A Fabric hosting workspace with assigned capacity, Contributor/Admin access,
  and **Fabric Apps (preview)** enabled for your account.
- A Microsoft Entra user account with access to the workspaces you want to scan.
- Access to the locked dependency feed. See [package-feed access](#package-feed-access).
- Git for the template route, or `tar` for the release-archive route.

**Choose the app owner carefully:** discovery uses that owner's identity, not
each viewer's. Share only with people allowed to see the owner's inventory.
Saved records are private to each signed-in user, not a team-shared inventory
or an immutable audit log. The app does not submit upgrades.

Review [permissions](#permissions) before installing. Signing in does not grant
API permissions or workspace access.

## Install from a release archive

If you prefer not to install Git, download a tested
`MD-SyncLens-<version>.tar.gz` asset from
[Releases](https://github.com/tiagobalabuch/fabric-sqlep-mds-upgrade/releases).
Download its matching `.tar.gz.sha256` asset from the same release. Before
extracting, compare the archive's SHA-256 hash with the first value in that
checksum file. In PowerShell, replace the example filename with your download:

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath ".\MD-SyncLens-<version>.tar.gz"
Get-Content -LiteralPath ".\MD-SyncLens-<version>.tar.gz.sha256"
```

The hashes must match (ignoring letter case). If they do not, stop and download
both files again from the same release. This checks file integrity, not publisher
identity.

Extract the archive into a new folder. On Windows, you can use
`tar -xzf <archive-name>` in PowerShell. Open a terminal in the enclosed folder
containing `package.json`, then run:

```powershell
npm run deploy
```

The archive and Git-template routes use the same guided installer. No separate
`npm install`, tenant login, or manual configuration editing is needed first.

## Find your tenant and workspace IDs

- **Tenant ID:** ask your Microsoft Entra administrator for your directory
  (tenant) ID. It is a GUID, not your email address or organization name.
- **Hosting workspace ID:** open the target workspace in Fabric. Copy the GUID
  after `/groups/` in its URL. Do not copy the full URL or an item ID.

The hosting workspace is where the app is installed; it does not limit discovery
to that workspace. Review the signed-in account and destination before confirming.
The installer requires you to type the workspace ID before it deploys.

## Check preparation without deploying

From the app folder, run:

```powershell
npm run deploy:check
```

This installs locked dependencies with `npm ci` and runs type checking, builds,
lint, tests, and function validation. It requires package-feed access and writes
local dependencies and build output, but does not sign in to or access Fabric.
Use it to resolve local setup problems before deployment.

A passing check does not establish Fabric permissions, deployment health, or
runtime behavior.

## What the installer does

`npm run deploy` performs these steps:

1. Installs locked dependencies and runs the same local checks as
   `npm run deploy:check`. These run **before** tenant or workspace prompts,
   even if you already ran the preparation check.
2. Prompts for tenant ID, hosting workspace ID, and app name, then asks you to
   sign in with the intended owner.
3. Previews the deployment and displays the destination and warnings.
4. Requires you to type the hosting workspace ID to approve deployment.
   A nonmatching response cancels without deploying.
5. Creates or updates the app, database schema, backend functions, and protected
   frontend, then runs a deployment health check and prints the hosting URL.

Local checks and sign-in can occur before approval; Fabric deployment occurs
only after confirmation. A successful command is not an end-to-end app test:
complete [Verify before sharing](#verify-before-sharing).

## Troubleshooting

| Problem | What to do |
| --- | --- |
| No release download is available | A maintainer must run [Publish release](https://github.com/tiagobalabuch/fabric-sqlep-mds-upgrade/actions/workflows/release.yml) successfully. A failed or draft release is not ready for installation. |
| Template manifest is missing or the release tag cannot be found | Copy the commands from the latest tested release. Older releases may predate `rayfin-template.yml`; do not substitute a branch or invent a tag. |
| Git cannot be found | Install Git and reopen the terminal, or use the [release archive](#install-from-a-release-archive) instead. |
| Unsure which file to download | Choose `MD-SyncLens-<version>.tar.gz` under the release's assets. Extract it and open the enclosed app folder. On Windows, you can use `tar -xzf <archive-name>` in PowerShell. |
| `node` or `npm` is not recognized, or the Node version is unsupported | Install Node.js 24 LTS with npm, then open a new terminal. |
| npm cannot find the app | Open the terminal in the generated or extracted app folder containing `package.json`, then run `npm run deploy`. |
| The installer says an interactive terminal is required | Run `npm run deploy` directly in an interactive terminal. For local checks without prompts or Fabric access, use `npm run deploy:check`. |
| All frontend suites fail with `reading 'config'` or `Vitest failed to find the runner` on Windows | Older installers can trigger a Vitest path-casing issue. Use the latest release. For an existing copy, run from a terminal whose working directory starts with uppercase `C:` rather than lowercase `c:`. Do not skip tests. |
| Dependency installation fails with 401, 403, or 404 | Ask your package/platform administrator to confirm access to the dependency feed. See [package-feed access](#package-feed-access). |
| Fabric sign-in or deployment is denied | Confirm the selected tenant/account, workspace Contributor/Admin access, assigned Fabric capacity, and Fabric Apps enablement with your administrator. |
| Deployment reports an existing app or a destructive schema change | Stop and review the destination and warning. Do not reuse an unrelated app or bypass data-loss warnings with `--force`. |
| Deployment fails partway through | Keep the installation folder and deployment state. Review the error and CLI diagnostic log, fix the cause, and retry with the same target. Some resources may already exist. |
| Discovery reports permission findings | Review the [permissions](#permissions) below. Signing in does not grant API permissions or workspace access. |

Private Git repositories require approved GitHub read access through your Git
credential manager. Fabric sign-in does not grant GitHub access. The release
workflow uses its job token through a temporary Git credential helper.

### Retrying a failed release

A failed tagged-template check leaves the release as a draft and may reserve
its tag. Fix the problem, choose a new revision in `app-release.json`, commit and
push, then start a new **Publish release** run. Rerunning the old run uses its
old commit, not the fixed workflow. Do not move or overwrite an existing tag.

### Package-feed access

The installer downloads locked dependencies using `npm ci`. The current lockfile
includes downloads on `ms-feed-25.pkgs.visualstudio.com`; changing your default
npm registry alone does not redirect those URLs.

Your package/platform administrator must provide an approved access procedure.
Never paste tokens into the installer or chat, commit credentials, or change
package versions to bypass access controls.

### Permissions

SQL endpoint listing requires a user identity, not a service principal.
Discovery requires `Workspace.Read.All` and at least Viewer access to scanned
workspaces. Domain enrichment requires `Domain.Read.All`. Capacity details require
`Capacity.Read.All` and capacity administrator or contributor access.

Missing enrichment permissions produce findings rather than hiding endpoints.
Signing in alone does not grant these permissions or access to version/preflight APIs.

## Verify before sharing

Deployment health checks do not replace checking the app:

1. Open the hosting URL in a clean browser session where you are signed out.
   **Pass:** app content is blocked until Microsoft sign-in completes.
2. Sign in, open **Discovery**, and select **Rediscover**.
   **Pass:** discovery completes or displays an explicit error; missing permissions
   are reported as findings, not presented as a complete, verified inventory.
3. Add a disposable registration and reload, then edit it and reload.
   **Pass:** the record remains after creation and retains the edit.
4. With a second approved user in a separate browser profile, check saved records.
   **Pass:** that user cannot see the first user's private registration.
5. Return to the first user's session, delete the disposable registration, and
   reload. **Pass:** the record stays deleted.
6. Review version/preflight results. **Pass:** failed or unverified responses are
   visibly distinguished from verified success. V2 alone does not certify
   migration completion.

Do not share the app more widely if these checks fail. Record the failing step
and visible error without including credentials or customer inventory.

## Update your installation

Review the version's changes and deployment notes in
[CHANGELOG.md](../CHANGELOG.md) before updating. For a downloaded release, use
the changelog included in that archive or its GitHub release notes.

With Node.js 24 LTS, open the folder used for your current installation and run:

```powershell
npm run update
```

Select a newer release tag from
[the latest release](https://github.com/tiagobalabuch/fabric-sqlep-mds-upgrade/releases/latest)
and paste it when prompted. Git and approved repository read access are required.
If your computer defaults to a different Node version, use:

```powershell
npm.cmd exec --yes --package=node@24 -- node scripts\update.mjs
```

The updater compares your installation with its original release tag, downloads
the chosen tag, and prepares a separate, private sibling folder. It preserves
your project name/ID, redirect URLs, deployment registry, and supported local
settings (`rayfin/.env`, `rayfin/.env.secrets`, frontend/root `.env.local`,
functions `local.settings.json`, and root `.npmrc`). It leaves the original
folder untouched and does not copy dependencies or build caches.

**Customer data stays in the existing database; it is not copied or reset.**
The updater requires an existing deployment record and checks the live app and
database IDs before and after deployment. It never uses `--force`.

This first version deliberately supports **unchanged data models and schema
toolchains only**. Changes to data/shared packages, the lockfile, dependencies,
service configuration, or local source customizations stop automatic updating.
Schema changes need a reviewed manual migration and an approved database
backup/recovery plan, even when they appear additive.

Review the printed release notes. The updater reuses your recorded tenant,
workspace, and app name without asking you to enter them again. Sign in as the
intended app owner, review the checked destination and deployment preview, then
answer `y` to **Update this existing app?** This is the only deployment approval;
pressing Enter cancels. First-time installation still requires target details
and workspace-ID confirmation.

Dependency installation and all validation checks still run, with short progress
messages instead of full test output. Warnings remain visible; detailed output
and failures are saved to the private local log whose path is printed. Keep that
log private and review it when troubleshooting.

After deployment, check a pre-existing record and its history, reload, and confirm
owner-only access. Answer `y` to **Existing data and access checks passed?** only
when these checks pass. This is operator-confirmed verification, not an automated
comparison of all customer records.

Keep the new folder printed by the updater for future updates. If deployment
fails or verification is incomplete, retain both folders and investigate.
Do not assume deploying the old source reverses remote changes. **No database
backup is created by the updater**, and retaining the old folder is not a data
backup. Use your organization's backup/recovery procedures.

### Updating a release without the updater

Releases such as `2026.11.16-r13` have no updater script. Do not run
`scripts\update.mjs` from that folder or copy just that script into it.
Instead, download and verify a newer complete release that supports `--from`,
extract it separately, and run its updater against your existing installation:

```powershell
npm.cmd exec --yes --package=node@24 -- node "C:\path\to\new-release\scripts\update.mjs" --from "C:\temp\appdeploytest\md-synclens"
```

Replace the first path with the new extracted release folder. No deployment
state needs to be copied manually. The old installation must still have its
installed dependencies and deployment registry. All normal conflict, schema,
target-identity, and approval checks still apply. The updater does not deploy
merely because it was downloaded.

Maintainers can use the same command with the updater in a validated repository
checkout before publishing it. Customers should use a published, verified release.
The installed folder remains unchanged; after a successful update, use the new
folder printed by the updater for future `npm run update` commands.

### Manual update or older installations

Updates blocked for schema or customization review require the following
procedure. Do not bypass the automatic updater's checks.

1. Review the new release notes, especially schema changes, migration instructions,
   and data-loss warnings. Back up your current installation folder to a private
   location. **A folder backup does not back up the deployed database.** Arrange
   an approved data backup/recovery procedure before applying schema changes.
2. Download and [verify the new release archive](#install-from-a-release-archive),
   then extract it into a separate folder. Use this as the new working folder;
   do not overlay files onto the old installation or initialize a new template
   over it. Starting with clean source avoids retaining obsolete release files.
3. Transfer only your own installation's required local state into the same
   relative locations in the new folder:
   - `rayfin/.deployments.json` identifies the recorded deployment and is required
     to update the existing app.
   - Preserve any existing `rayfin/.env`, `rayfin/.env.secrets`, frontend
     `.env.local` files, and `packages/functions/local.settings.json` privately.
     Review release instructions before reusing local settings.
   - If you use a project-local `.npmrc`, retain its approved feed configuration
     privately. Do not copy someone else's credentials.
4. Compare the old and new `rayfin/rayfin.yml`. Keep your existing project `id`
   and `name`, approved deployed `allowedRedirectUris`, and intentional local
   configuration, while incorporating the release's required service changes.
   Do not replace the new configuration wholesale with the old file. Stop for
   maintainer guidance if changes conflict. Review any local source customizations
   separately rather than copying old source over the new release.
5. Do not transfer `node_modules`, `dist`, or other build caches. Run
   `npm run deploy:check` from the new folder, then `npm run deploy`.
   Accept the recorded tenant, workspace, and app name only after checking them.
   If expected defaults are missing or the preview targets a different app,
   stop before confirmation and check the transferred deployment state.
6. Repeat the [verification checklist](#verify-before-sharing). Keep the previous
   folder until verification passes, and retain the new folder for future updates.

The installer updates the recorded app rather than creating a new backend.
It does not automatically approve destructive schema changes. Keeping old source
does not undo a database migration; do not assume redeploying it is a safe rollback.
Never share deployment state, commit it to Git, or use another person's state.
To install a separate copy, start from a fresh release folder **without** transferring
deployment state.

Maintainers can publish releases through the
[Publish release workflow](https://github.com/tiagobalabuch/fabric-sqlep-mds-upgrade/actions/workflows/release.yml).
