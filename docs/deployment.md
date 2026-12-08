# Deploy and update MD SyncLens

Deploy the app to a Fabric workspace using either a **user account (UPN)** or a
**service principal (SPN)**, then share its link.
Everyone else opens that link and signs in; they do not install a separate copy.

**Starting from scratch?** The [README](../README.md#install-the-app) contains
the recommended release installation steps and release update entry point.
This page is the operator's checklist once the app folder is on your computer.

## Before you deploy

- Use **Node.js 24 LTS** for deployment. User-account sign-in requires an
  interactive terminal and browser; SPN sign-in uses client credentials.
  Git is needed for cloning and automatic updates, not release-archive installation.
  Windows users can use PowerShell; macOS users can use the built-in Terminal.
  PowerShell is not required on macOS.
- Have your tenant ID and hosting workspace ID ready.
- Confirm the hosting workspace has assigned Fabric capacity, the deployment
  identity has Contributor/Admin access, and **Fabric Apps (preview)** is enabled.
- Choose your deployment authentication below. **Runtime Fabric requests,
  including upgrades, use the app owner's identity, not each viewer's.**
  Share only with users authorized to use that access.

Saved inventory, discovery runs, findings, and migration evidence are shared
within this deployment. Every signed-in app user has the same read, create,
update, and delete access; anonymous access remains disabled. Shared records are
not an atomic operation lock. Coordinate upgrades across users and tabs.
The app does not certify external freshness, report, or pipeline checks.

### Node.js 24 without replacing a newer installation

Already have Node 25, 26, or a later version? Keep it. Every Node/npm command on
this page selects Node 24 explicitly through npm. npm downloads/caches that
runtime for the command and its children; it does not change your global Node
installation. You do not need a version manager or administrator-level downgrade.

```powershell
node --version
npm exec --yes --package=node@24 -- node --version
```

The second command must report `v24.x.x`; the first may show a newer version.
If npm is missing, install Node.js 24 LTS with npm. Internet access is needed for
the initial download and project packages. Subsequent commands can reuse caches.

- Use `npm exec --yes --package=node@24 --call "npm run deploy"` for the UPN
  installer, and the same wrapper for `npm run update` or `npm run deploy:check`.
- Direct CLI examples below use `npm exec --yes --package=node@24 -- node
  $rayfinCli ...` in PowerShell, with `$rayfinCli` pointing to the project-local
  CLI installed by `deploy:check`. This selects both Node 24 and the locked CLI;
  it does not rely on a global Rayfin installation.
- Do not put an expanded client secret inside a `--call` command string.
  The SPN examples pass it as a separate argument, as required by the CLI.
- PowerShell commands work in Windows PowerShell or PowerShell 7. On macOS/Linux
  the UPN installer wrapper also works in your normal shell. For the direct SPN
  route, use the POSIX example below; do not copy PowerShell's `$env:` syntax.

### Simplest installation route

For a normal **UPN** deployment, download the release archive and checksum,
[verify and extract them](#install-from-a-release-archive), open the app folder
containing `package.json`, and run:

```powershell
npm exec --yes --package=node@24 --call "npm run deploy"
```

This avoids Git, `rayfin init`, and a separate dependency-install step. It still
needs npm/network access, Fabric prerequisites, sign-in and destination approval.
The source archive is not a prebuilt one-click Fabric import; the CLI builds for
your tenant and deploys the services. Share the deployed URL with viewers rather
than asking everyone to install. For **SPN**, extract the same archive, then
follow [SPN deployment](#service-principal-spn-deployment) instead of the guided
installer. Read its discovery limitation before choosing that identity.

### Discovery audit schema rollout

The detailed discovery audit adds the shared authenticated `DiscoveryEvent`
collection and the `discoverInventoryPage` function. Deploy the data schema,
functions, and frontend from the same version; a frontend-only update cannot
enable this feature. The normal full deployment applies the schema.

For a supported local-development session against an existing approved app,
apply the additive schema before validating writes:

```powershell
npm exec --yes --package=node@24 -- node .\node_modules\@microsoft\rayfin-cli\scripts\main up db apply
```

Verify the existing target first. Do not use `--force` to bypass a destructive
change warning. Existing discovery runs, inventory snapshots, and migration
evidence are retained; historical API attempts are not backfilled. The original
discovery functions remain registered for compatibility, but old browser tabs
must reload to start collecting the new detailed audit.

## Fabric API identity

There are three distinct identities:

| Boundary | Identity used |
| --- | --- |
| CLI deployment | The account or service principal authenticated to the Rayfin CLI. |
| App sign-in and saved database records | The signed-in app user. Entity policies grant all authenticated users access to all app rows. |
| Fabric REST calls from functions | The Fabric app item owner, through the platform-provided `ctx.Tokens.Fabric` token. |

Discovery, version checks, preflight, upgrade submission, and operation polling
all use the third path. A viewer does not need the owner's direct permissions on
each discovered workspace to see saved inventory or invoke these operations.
The owner still needs every API's required access. Discovery is limited to
workspaces accessible to that identity; it is not an unrestricted tenant admin
scan.

**Can calls run as each viewer instead?** Not with this app's current Rayfin
Functions runtime. The installed platform documentation requires
`services.functions.auth.type: application`; a `delegated` setting is not a
supported switch for these functions. The caller's Rayfin session token is for
app/database access, not a substitute Fabric resource token. Supporting
per-viewer Fabric calls would require a separately designed and supported
delegated authentication flow, not just changing YAML or passing a user ID.

The app displays a persistent **Fabric API calls run as the app owner, not you**
banner. Sharing access effectively lets approved users exercise the owner's
configured discovery and upgrade permissions.

Implementation references:
[Functions registration](../packages/functions/src/function_app.ts),
[application auth configuration](../rayfin/rayfin.yml), and the installed
[Rayfin Functions identity contract](../node_modules/@microsoft/rayfin-guide/assets/docs/functions/index.md).

## Deploy

Choose the authentication method for the deployment:

| Method | Sign-in | Deployment route |
| --- | --- | --- |
| [User account (UPN)](#user-account-upn-deployment) | Sign in with your work account in the browser, including MFA if required. | Guided installer or direct CLI. |
| [Service principal (SPN)](#service-principal-spn-deployment) | Client ID, client secret, and tenant ID. | Direct CLI. |

Use an extracted release or checkout containing `package.json`. Run commands
from that folder, one at a time, and stop if any command fails. For a new app,
use a fresh folder and an app name that is unique in the hosting workspace.

### User account (UPN) deployment

UPN means your work account's user principal name, such as
`operator@contoso.com`. Select that account in the Microsoft browser sign-in;
do not pass a username/password to the CLI.

**Guided installer**

From the app folder containing `package.json`, run:

```powershell
npm exec --yes --package=node@24 --call "npm run deploy"
```

1. Wait for dependency installation and local checks to pass.
2. Enter the tenant ID, hosting workspace ID, and app name, then sign in.
3. Review the destination and warnings. Type the hosting workspace ID to approve.
4. Open the hosting URL printed at the end.

The installer deploys the app, database, functions, and protected frontend.
No separate dependency installation or manual configuration editing is needed.
Keep the folder privately for future updates.

**Direct CLI**

If you prefer to sign in and deploy explicitly:

```powershell
npm exec --yes --package=node@24 --call "npm run deploy:check"
$rayfinCli = ".\node_modules\@microsoft\rayfin-cli\scripts\main"
npm exec --yes --package=node@24 -- node $rayfinCli login --tenant "<tenant-id>"
npm exec --yes --package=node@24 -- node $rayfinCli login status
npm exec --yes --package=node@24 -- node $rayfinCli up --dry-run --workspace-id "<hosting-workspace-id>" --item-name "MD SyncLens"
# Review the preview before running the deployment command.
npm exec --yes --package=node@24 -- node $rayfinCli up --workspace-id "<hosting-workspace-id>" --item-name "MD SyncLens"
npm exec --yes --package=node@24 -- node $rayfinCli up status
```

Replace the placeholders with your tenant and hosting workspace GUIDs. During
`login`, select the intended UPN and complete your organization's sign-in/MFA
requirements. Confirm the account and tenant in `login status` before deploying.

**Stop if the destination is wrong or a data-loss warning appears.** Do not reuse
an unrelated app or add `--force`. If deployment fails partway through, keep the
folder and deployment state, fix the error, and retry against the same target.

### Service principal (SPN) deployment

**Read before choosing SPN:** Fabric's
[List SQL Endpoints API](https://learn.microsoft.com/rest/api/fabric/sqlendpoint/items/list-sql-endpoints#microsoft-entra-supported-identities)
does not support SPNs or managed identities. Runtime requests use the app item
owner's identity. If the owner is an SPN, SQL endpoint discovery will not work,
even if deployment succeeds. Use a user-account owner when discovery is
required. Other APIs have their own identity and permission requirements.
These deployment instructions follow the installed CLI contract; SPN deployment
has not been live-tested here.

**Prerequisites**

1. Download, verify and extract the [release archive](#install-from-a-release-archive)
   into a fresh folder, or initialize the release's Git template with
   `--skip-install`. Open the app folder containing `package.json`.
   Do not run `npm run deploy` or `npm run update` for this path: both perform
   user-account login. The commands below use Node 24 even if a newer runtime
   is installed; no global Node downgrade is needed.
2. Create or use an approved Microsoft Entra app registration and its service
   principal. Have its **application (client) ID**, **directory (tenant) ID**,
   and a valid **client secret value** ready. Use the secret value, not its ID.
3. Have a Fabric administrator enable **Service principals can use Fabric APIs**
   for that principal or its approved security group.
4. Grant the service principal Contributor/Admin access to the hosting workspace.
   The shared capacity and Fabric Apps prerequisites above still apply.
5. Inject `RAYFIN_DEPLOY_CLIENT_ID`, `RAYFIN_DEPLOY_CLIENT_SECRET`, and
   `RAYFIN_DEPLOY_TENANT_ID` into your shell or runner through your approved
   secret manager/CI settings. These are example shell variable names used by
   the commands below, not app configuration settings.

**Sign in, preview, and deploy**

The following commands use PowerShell environment-variable syntax:

```powershell
npm exec --yes --package=node@24 --call "npm run deploy:check"
$rayfinCli = ".\node_modules\@microsoft\rayfin-cli\scripts\main"
foreach ($name in @("RAYFIN_DEPLOY_CLIENT_ID", "RAYFIN_DEPLOY_CLIENT_SECRET", "RAYFIN_DEPLOY_TENANT_ID")) {
  if ([string]::IsNullOrWhiteSpace([Environment]::GetEnvironmentVariable($name))) {
    throw "Inject $name through your approved secret manager before continuing."
  }
}
npm exec --yes --package=node@24 -- node $rayfinCli login --service-principal --client-id "$env:RAYFIN_DEPLOY_CLIENT_ID" --client-secret "$env:RAYFIN_DEPLOY_CLIENT_SECRET" --tenant "$env:RAYFIN_DEPLOY_TENANT_ID"
npm exec --yes --package=node@24 -- node $rayfinCli login status
npm exec --yes --package=node@24 -- node $rayfinCli up --dry-run --workspace-id "<hosting-workspace-id>" --item-name "MD SyncLens"
# Review the preview before running the deployment command.
npm exec --yes --package=node@24 -- node $rayfinCli up --workspace-id "<hosting-workspace-id>" --item-name "MD SyncLens"
npm exec --yes --package=node@24 -- node $rayfinCli up status
```

For **macOS/Linux (Bash)**, inject the same environment variables through your
secret manager and use:

```bash
npm exec --yes --package=node@24 --call "npm run deploy:check"
: "${RAYFIN_DEPLOY_CLIENT_ID:?Inject the client ID before continuing}"
: "${RAYFIN_DEPLOY_CLIENT_SECRET:?Inject the client secret before continuing}"
: "${RAYFIN_DEPLOY_TENANT_ID:?Inject the tenant ID before continuing}"
rayfin_cli="./node_modules/@microsoft/rayfin-cli/scripts/main"
npm exec --yes --package=node@24 -- node "$rayfin_cli" login --service-principal --client-id "$RAYFIN_DEPLOY_CLIENT_ID" --client-secret "$RAYFIN_DEPLOY_CLIENT_SECRET" --tenant "$RAYFIN_DEPLOY_TENANT_ID"
npm exec --yes --package=node@24 -- node "$rayfin_cli" login status
npm exec --yes --package=node@24 -- node "$rayfin_cli" up --dry-run --workspace-id "<hosting-workspace-id>" --item-name "MD SyncLens"
# Review the preview before running the deployment command.
npm exec --yes --package=node@24 -- node "$rayfin_cli" up --workspace-id "<hosting-workspace-id>" --item-name "MD SyncLens"
npm exec --yes --package=node@24 -- node "$rayfin_cli" up status
```

Replace `<hosting-workspace-id>` with the approved workspace GUID. Confirm the
principal and tenant reported by `login status`, then review the preview before
deploying. The full `rayfin up` deploys the app, database, functions, and protected
frontend. Open the hosting URL printed at the end and complete
[verification](#verify-before-sharing).

Use the direct CLI for this route: `npm run deploy` and `npm run update` perform
interactive user-account login. SPN login itself does not open a browser.
Deployment may still ask about item reuse; do not approve an unrelated item or
use `--force`. An unattended pipeline must have an explicitly reviewed target
and handle any required approvals through its deployment process.

**Credential handling:** use a trusted, isolated runner/profile, disable command
tracing, and never commit secrets or place them in frontend environment files.
The CLI persists credentials under `~/.rayfin/`, and the secret is expanded into
a process argument. Do not archive that profile or include it in support logs;
dispose of the isolated runner/profile through your approved process.

Sources: installed
[Rayfin deployment guide](../node_modules/@microsoft/rayfin-guide/assets/docs/app-backend/deploy.md)
and [Fabric SPN tenant setting](https://learn.microsoft.com/rest/api/fabric/articles/identity-support).

## Deployment preparation and timings

The guided installer reports its **App release to deploy** before preparation.
Every preparation, sign-in, preview, deployment, and health-check stage reports
elapsed seconds, with a final timing summary even when a stage fails.
Long local checks and the Rayfin/Fabric phase print a heartbeat every 30 seconds.
The deployment phase combines provisioning, schema application, builds and
uploads; the CLI's JSON mode does not expose a reliable per-service completion
percentage. First-time provisioning can still take several minutes.
Sign-in timing includes browser interaction; total elapsed time includes prompts.

Preparation has two paths:

| Source | Local checks before deployment |
| --- | --- |
| Published release with matching `release-validation.json` | Locked dependencies and installed tree, source fingerprint, function contracts, target preview and approval. |
| Modified sources, a development checkout, or an older release without a matching receipt | Typecheck, lint, full tests and function contracts, then target preview and approval. |

Both paths leave the production build to the full `rayfin up`, which injects
the current target's settings and builds the configured services. The installer
does not create a redundant frontend bundle first or upload an old build.
Changing sources while checks or prompts are running stops deployment.

The **Publish release** workflow always runs `node scripts/deploy.mjs --check`,
including typecheck, production build, lint, tests and function validation.
It commits a matching validation receipt alongside the changelog. Packaging
rejects a stale receipt. The source fingerprint covers package/lock files,
TypeScript configuration, service configuration and package/script sources;
it tolerates CRLF, template project names and deployment-specific redirect URIs.
Source changes invalidate the receipt and are reported explicitly.
The receipt is an integrity/validation record from the trusted release workflow,
not a digital signature or a replacement for verifying the release publisher.
Obtain releases from the repository's published release page.

Locked installs use npm's download cache (`--prefer-offline`) without changing
package versions or disabling lifecycle scripts. Later runs reuse dependencies
only when package manifests, lockfile, Node/npm identity, platform/architecture,
installed lock and `npm ls --all` agree. Otherwise dependencies are reinstalled.
The local marker is inside `node_modules`, is not distributed, and is not shared
between private update folders. npm's download cache can still benefit those
folders and CI runners. The first install on a new machine must fetch packages.

To ignore a release receipt, or force dependency reinstallation:

```powershell
npm exec --yes --package=node@24 --call "npm run deploy -- --full-validation"
npm exec --yes --package=node@24 --call "npm run deploy -- --reinstall"
```

`--full-validation` runs the source checks; the final target-specific production
build still happens during deployment. `--check` always runs every local gate,
including the production build, without login or deployment. Local `--check`
records are private preparation state and do not automatically enable the
published-release fast path. Do not copy or manufacture a release receipt.

## Confirm the installed version and discovery audit

An init command pinned to `#v2026.11.30-r2` installs that source, not newer
commits. The current r2 tag already contains the audit component and audited
function. A screenshot showing only the r2 release label does not prove which
frontend build was deployed or loaded.

Releases from **2026.12.07** print the expected **build ID** and UTC
build time from the same production build metadata bundled into the frontend.
Open the exact hosting URL printed by that deployment, reload old tabs (or test
in a fresh signed-in browser session), and compare **Help > App release** and
**Help > Technical build details** with the installer output. Mismatches can
indicate an older tab, another app URL, or an incomplete/different deployment;
the release number alone cannot establish the cause. Re-running discovery
cannot update app code.

Deploy the schema, functions and frontend together, then start a new discovery
and expand **Discovery > Run history**.
The views are Overview, Activity, API calls and Inventory changes, not a
replacement inventory-overview page. Old runs do not acquire historical HTTP
traces. The tabs still render for a legacy run or an audit-load error; missing
audit data alone does not explain an absent tab bar. Inventory changes may
legitimately be empty if discovery observed no changes.

Older pre-audit installations lack the `DiscoveryEvent` entity. The
schema-preserving updater blocks data-model changes and local files that do not
match their release tag, even when an older deployment uses the same release
label. For a blocked update, back up existing collections and use a reviewed
manual full deployment against the **same recorded app/database**. Do not
initialize a replacement app, copy/reset inventory, delete deployment state,
use `--force`, or bypass the updater's schema check.

## Verify before sharing

Command success is not an end-to-end app test:

1. **Sign-in:** open the hosting URL while signed out. App content must be blocked.
2. **Discovery:** sign in and select **Discovery > Rediscover environment**.
   Review findings. Partial or failed scans must not appear to be complete inventory.
3. **Saving:** add a disposable registration, reload, edit, and reload again.
   Confirm the record and changes persist.
4. **Shared access:** in a separate browser profile, sign in as another approved
   user at the same app URL. Without rediscovering, confirm the same inventory,
   run history, findings, and migration evidence. Edit the disposable registration,
   then reload as the first user and confirm the edit is visible.
5. **Removal:** return to the first user, remove the disposable registration,
   and reload. It must remain removed. Actual Fabric resources are unchanged.
6. **Evidence:** confirm failed or unverified version/preflight responses are
   distinct from verified success. V2 alone does not certify completion.

Share only when these checks pass. For a failed step, keep the error and app
support details; do not share credentials or customer inventory.

## Update your installation

From the current installation folder, run:

```powershell
npm exec --yes --package=node@24 --call "npm run update"
```

Use the [README update steps](../README.md#update-an-existing-installation) to
find the latest published tag without leaving the instructions.

1. Enter a newer release tag and review the release notes.
2. Sign in as the intended owner and review the existing destination.
3. Answer `y` to **Update this existing app?**
4. Check an existing record and history, reload, and confirm shared access with
   another approved user, including evidence saved before the update.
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
| Unsupported Node version or command not found | Use Node.js 24 LTS, or run `npm exec --yes --package=node@24 --call "npm run deploy"` without changing the default Node version. Git is required for template cloning and automatic updates. |
| Deployment takes a long time | Use the stage timings to distinguish preparation from Rayfin/Fabric provisioning. Keep the installation folder and npm cache for retries; do not skip approval or target-specific builds. |
| Expected discovery audit views are missing | Open the exact deployed URL, reload, and compare Help release/build details with the installer. The current r2 tag includes the audit, so the r2 label alone does not identify a stale build. Deploy schema, functions and frontend together, then run discovery again. |
| npm cannot find the app | Open the folder containing `package.json`. Run the installer in an interactive terminal. |
| Release lookup returns 404 or source download fails | Check the repository URL and exact published tag. Use a published release for normal installation; [cloning main](../README.md#alternative-clone-or-fork) is a development option. |
| Package download fails | Inspect npm's error and the reported download URL; see [dependency download errors](#dependency-download-errors). |
| Fabric sign-in or deployment is denied | Check the tenant/account, workspace role, assigned capacity, and Fabric Apps enablement. |
| Discovery reports permission findings | Review [permissions](#permissions). Acknowledging a finding does not fix access. |
| A check or deployment fails | Keep the printed error and diagnostic log privately. Fix the cause before retrying; do not skip checks. |

### Dependency download errors

The installer uses `npm ci`, which downloads the versions and URLs recorded in
`package-lock.json`. If a download fails, check the reported URL, package
availability, and network/proxy settings. A download error alone does not
establish that private feed access is required. Keep credentials out of commands,
chat, and committed files.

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
app folder, and choose the authentication route:

- **UPN:** `npm exec --yes --package=node@24 --call "npm run deploy"`.
- **SPN:** use [the direct CLI steps](#service-principal-spn-deployment) instead;
  the guided installer signs in as a user.

These commands select Node 24 even with a newer default runtime. Git is not
needed for archive installation, but is required for automatic updates. Prefer
the named `MD-SyncLens-<version>.tar.gz` asset over GitHub's automatic **Source
code** downloads: it includes the release's packaged configuration and manifest.

### Check locally without deploying

```powershell
npm exec --yes --package=node@24 --call "npm run deploy:check"
```

This installs dependencies and runs local checks without signing in to or
accessing Fabric. It does not prove deployment health or runtime behavior.

For development, release publishing, or advanced recovery, use the
[maintainer guide](maintainer-guide.md).
