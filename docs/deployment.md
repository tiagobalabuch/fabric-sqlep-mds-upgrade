# Deploy and update MD SyncLens

Deploy the app to a Fabric workspace using either a **user account (UPN)** or a
**service principal (SPN)**, then share its link.
Everyone else opens that link and signs in; they do not install a separate copy.

**Starting from scratch?** The [README](../README.md#install-the-app) contains
the recommended release installation steps and release update entry point.
This page is the operator's checklist once the app folder is on your computer.

## Before you deploy

- Use **Node.js 24 LTS** with npm. User-account sign-in requires an interactive
  terminal and browser; SPN sign-in uses client credentials.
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

## Upgrading from private per-user records

Earlier versions applied `claims.sub == owner_id` policies to all five entities,
including inventory and evidence chunks. That is why a colleague saw an empty
app even after another operator had discovered and migrated endpoints. It was
database row filtering, not evidence that Fabric discovery needed to run again.

This version removes those row filters while retaining authenticated access.
Existing rows and snapshots become shared after the updated backend policies
are applied; no rediscovery or owner-ID rewrite is required. New discovery keys
are independent of the operator, and existing inventory/finding IDs are reused.
The legacy `owner_id` column remains for compatibility and records a saving user;
it is no longer an authorization boundary or an immutable audit identity.
Records independently created by multiple users before this update are retained,
not automatically merged or deleted. Review any duplicate registrations before
operating on an endpoint.

This is an intentional access-policy change. Back up the database through your
approved process and use the [manual update procedure](maintainer-guide.md#manual-updates-and-recovery)
when the automatic updater blocks data-model changes. Deploy the reviewed source
with a full `npx rayfin up` against the existing recorded app and database, then
complete the two-user checks below. A frontend-only deployment will not remove
the old row filters. Do not use `--force` or bypass updater safety checks.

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

**Direct CLI**

If you prefer to sign in and deploy explicitly:

```powershell
npm run deploy:check
npx rayfin login --tenant "<tenant-id>"
npx rayfin login status
npx rayfin up --dry-run --workspace-id "<hosting-workspace-id>" --item-name "MD SyncLens"
# Review the preview before running the deployment command.
npx rayfin up --workspace-id "<hosting-workspace-id>" --item-name "MD SyncLens"
npx rayfin up status
```

Replace the placeholders with your tenant and hosting workspace GUIDs. During
`login`, select the intended UPN and complete your organization's sign-in/MFA
requirements. Confirm the account and tenant in `login status` before deploying.

**Stop if the destination is wrong or a data-loss warning appears.** Do not reuse
an unrelated app or add `--force`. If deployment fails partway through, keep the
folder and deployment state, fix the error, and retry against the same target.

### Service principal (SPN) deployment

**Prerequisites**

1. Create or use an approved Microsoft Entra app registration and its service
   principal. Have its **application (client) ID**, **directory (tenant) ID**,
   and a valid **client secret value** ready. Use the secret value, not its ID.
2. Have a Fabric administrator enable **Service principals can use Fabric APIs**
   for that principal or its approved security group.
3. Grant the service principal Contributor/Admin access to the hosting workspace.
   The shared capacity and Fabric Apps prerequisites above still apply.
4. Inject `RAYFIN_DEPLOY_CLIENT_ID`, `RAYFIN_DEPLOY_CLIENT_SECRET`, and
   `RAYFIN_DEPLOY_TENANT_ID` into your shell or runner through your approved
   secret manager/CI settings. These are example shell variable names used by
   the commands below, not app configuration settings.

**Sign in, preview, and deploy**

The following commands use PowerShell environment-variable syntax:

```powershell
npm run deploy:check
npx rayfin login --service-principal --client-id "$env:RAYFIN_DEPLOY_CLIENT_ID" --client-secret "$env:RAYFIN_DEPLOY_CLIENT_SECRET" --tenant "$env:RAYFIN_DEPLOY_TENANT_ID"
npx rayfin login status
npx rayfin up --dry-run --workspace-id "<hosting-workspace-id>" --item-name "MD SyncLens"
# Review the preview before running the deployment command.
npx rayfin up --workspace-id "<hosting-workspace-id>" --item-name "MD SyncLens"
npx rayfin up status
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

**Runtime limitation:** deployment authentication and API support are separate.
Fabric's [List SQL Endpoints API](https://learn.microsoft.com/rest/api/fabric/sqlendpoint/items/list-sql-endpoints#microsoft-entra-supported-identities)
does not support SPNs or managed identities. If runtime calls use an SPN,
SQL endpoint discovery will not work. Other operations must meet their API's
identity and permission requirements. These deployment instructions follow the
installed CLI documentation; SPN deployment has not been live-tested here.

Sources: installed
[Rayfin deployment guide](../node_modules/@microsoft/rayfin-guide/assets/docs/app-backend/deploy.md)
and [Fabric SPN tenant setting](https://learn.microsoft.com/rest/api/fabric/articles/identity-support).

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

```shell
npm run update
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
| Unsupported Node version or command not found | Install Node.js 24 LTS with npm and Git, then reopen the terminal. |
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
