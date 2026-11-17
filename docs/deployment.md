# Setup help and updates

Start with the [installation quick start](../README.md#install-the-app).
Already have an app link? Sign in and follow the [app guide](app-guide.md);
you do not need to install a separate copy.

## Install from a release archive

If you prefer not to install Git, download a tested
`MD-SyncLens-<version>.tar.gz` asset from
[Releases](https://github.com/tiagobalabuch/fabric-sqlep-mds-upgrade/releases).
Extract it, open a terminal in the enclosed folder containing `package.json`,
and run `npm run deploy` with Node.js 24 LTS. On Windows, you can extract with
`tar -xzf <archive-name>` in PowerShell.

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

## Troubleshooting

| Problem | What to do |
| --- | --- |
| No release download is available | A maintainer must run [Publish release](https://github.com/tiagobalabuch/fabric-sqlep-mds-upgrade/actions/workflows/release.yml) successfully. A failed or draft release is not ready for installation. |
| Template manifest is missing or the release tag cannot be found | Copy the commands from the latest tested release. Older releases may predate `rayfin-template.yml`; do not substitute a branch or invent a tag. |
| Git cannot be found | Install Git and reopen the terminal, or use the [release archive](#install-from-a-release-archive) instead. |
| Unsure which file to download | Choose `MD-SyncLens-<version>.tar.gz` under the release's assets. Extract it and open the enclosed app folder. On Windows, you can use `tar -xzf <archive-name>` in PowerShell. |
| `node` or `npm` is not recognized, or the Node version is unsupported | Install Node.js 24 LTS with npm, then open a new terminal. |
| npm cannot find the app | Open the terminal in the generated or extracted app folder containing `package.json`, then run `npm run deploy`. |
| Dependency installation fails with 401, 403, or 404 | Ask your package/platform administrator to confirm access to the dependency feed. See [package-feed access](#package-feed-access). |
| Fabric sign-in or deployment is denied | Confirm the selected tenant/account, workspace Contributor/Admin access, assigned Fabric capacity, and Fabric Apps enablement with your administrator. |
| Deployment reports an existing app or a destructive schema change | Stop and review the destination and warning. Do not reuse an unrelated app or bypass data-loss warnings with `--force`. |
| Deployment fails partway through | Keep the installation folder and deployment state. Review the error and CLI diagnostic log, fix the cause, and retry with the same target. Some resources may already exist. |
| Discovery reports permission findings | Review the [permissions](#permissions) below. Signing in does not grant API permissions or workspace access. |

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

1. Open the hosting URL in a clean browser session. Confirm Microsoft sign-in is
   required before app content appears.
2. Sign in, open **Discovery**, select **Rediscover**, and review permission findings.
3. Add a registration and reload. Edit it and reload. Delete it and reload again
   to confirm your changes persist.
4. Confirm version/preflight failures and unverified responses remain explicit.
   V2 alone does not certify migration completion.

Discovery uses the app owner's identity, not each viewer's. Share only with people
allowed to see that owner's inventory. Saved records are private to each user.
The app does not submit upgrades.

## Update your installation

1. Back up your existing installation folder to a private location and review the
   new release notes.
2. Extract the new release separately, then copy its source files over the
   existing installation. Do not initialize a new template over your deployed
   folder. Keep your existing `rayfin/.deployments.json` and local
   environment files; they identify your deployment. Never use another person's
   deployment state or commit yours to Git.
3. Run `npm run deploy` again. Accept the recorded tenant, workspace, and app name
   only after checking they are correct.
4. Repeat the [verification checklist](#verify-before-sharing).

The installer updates the recorded app rather than creating a new backend.
It does not automatically approve destructive schema changes. To install a
separate copy, start from a fresh release folder.

Maintainers can publish releases through the
[Publish release workflow](https://github.com/tiagobalabuch/fabric-sqlep-mds-upgrade/actions/workflows/release.yml).
