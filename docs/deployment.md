# Deploy and update MD SyncLens

Install once in your Fabric workspace, then share the app URL with approved users.

1. [Check prerequisites](#before-you-deploy).
2. [Download the app](#install-from-a-release-archive).
3. Deploy with a [work account (UPN)](#user-account-upn-deployment) or
   [service principal (SPN)](#service-principal-spn-deployment).
4. [Verify before sharing](#verify-before-sharing).

## Before you deploy

- A Fabric workspace with assigned capacity and **Fabric Apps (preview)** enabled.
- Contributor/Admin access for the deployment identity.
- Your tenant ID and hosting workspace ID.
- Node.js with npm and network access. Git is needed only for cloning or automatic updates.

### Node.js 24 without replacing a newer installation

All deployment commands below select **Node 24**, even if Node 25, 26, or newer
is your default. npm downloads/caches it without changing your installed default.
If npm is missing, install Node.js 24 LTS with npm.

```powershell
npm exec --yes --package=node@24 -- node --version
```

Expect `v24.x.x`. The UPN commands work in PowerShell and macOS/Linux terminals.
SPN examples are provided separately for PowerShell and Bash.

## Install from a release archive

1. Open the [latest release](https://github.com/tiagobalabuch/fabric-sqlep-mds-upgrade/releases/latest).
2. Download `MD-SyncLens-<version>.tar.gz` and its `.tar.gz.sha256` file.
   Use these named assets, not GitHub's automatic **Source code** downloads.
3. Compare the archive's hash with the checksum file:

**Windows (PowerShell)**

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath ".\MD-SyncLens-<version>.tar.gz"
Get-Content -LiteralPath ".\MD-SyncLens-<version>.tar.gz.sha256"
```

**macOS/Linux**

```bash
shasum -a 256 "./MD-SyncLens-<version>.tar.gz"
cat "./MD-SyncLens-<version>.tar.gz.sha256"
```

Replace `<version>` with the downloaded version. Hashes must match, ignoring
letter case; otherwise stop. This checks integrity, not publisher identity.
Extract into a new folder and open a terminal in the app folder containing
`package.json`. No Git or separate `npm install` is needed.

## User account (UPN) deployment

UPN means your work account. From the extracted app folder, run:

```powershell
npm exec --yes --package=node@24 --call "npm run deploy"
```

1. Wait for dependency preparation and checks.
2. Enter the tenant ID, hosting workspace ID and app name, then sign in.
3. Review the destination. Type the workspace ID to approve deployment.
4. Open the printed hosting URL and [verify the app](#verify-before-sharing).

The installer deploys the database schema, functions and protected frontend.
Keep the app folder and its deployment settings privately for updates.
**Stop if the target is wrong or a data-loss warning appears. Never add `--force`.**

## Service principal (SPN) deployment

> **Discovery limitation:** Fabric's [List SQL Endpoints API](https://learn.microsoft.com/rest/api/fabric/sqlendpoint/items/list-sql-endpoints#microsoft-entra-supported-identities)
> does not support SPNs or managed identities. If the app owner is an SPN,
> SQL endpoint discovery will not work, even if deployment succeeds.
> Use a work-account owner when discovery is required.

### Prepare

1. [Extract the release](#install-from-a-release-archive) and open its app folder.
2. Use an approved Entra service principal with Contributor/Admin workspace access.
   Have an administrator enable **Service principals can use Fabric APIs** for
   that principal or its approved security group.
3. Through your approved secret manager or CI settings, inject:
   - `RAYFIN_DEPLOY_CLIENT_ID`: application/client ID.
   - `RAYFIN_DEPLOY_TENANT_ID`: directory/tenant ID.
   - `RAYFIN_DEPLOY_CLIENT_SECRET`: secret **value**, not secret ID.

**Do not use the guided `deploy` or `update` installer for SPN:** it performs
user-account login. Use the direct CLI below. SPN deployment follows the installed
CLI contract but has not been live-tested here.

### Sign in and deploy

Run each command separately and **stop on any error**. Replace the workspace
placeholder with your approved GUID. `deploy:check` installs the locked local CLI
and validates the app; every invocation selects Node 24.

**Windows (PowerShell)**

```powershell
npm exec --yes --package=node@24 --call "npm run deploy:check"
$rayfinCli = ".\node_modules\@microsoft\rayfin-cli\scripts\main"
npm exec --yes --package=node@24 -- node $rayfinCli login --service-principal --client-id "$env:RAYFIN_DEPLOY_CLIENT_ID" --client-secret "$env:RAYFIN_DEPLOY_CLIENT_SECRET" --tenant "$env:RAYFIN_DEPLOY_TENANT_ID"
npm exec --yes --package=node@24 -- node $rayfinCli login status
npm exec --yes --package=node@24 -- node $rayfinCli up --dry-run --workspace-id "<hosting-workspace-id>" --item-name "MD SyncLens"
```

**Review the principal, tenant, workspace and app before continuing:**

```powershell
npm exec --yes --package=node@24 -- node $rayfinCli up --workspace-id "<hosting-workspace-id>" --item-name "MD SyncLens"
npm exec --yes --package=node@24 -- node $rayfinCli up status
```

<details>
<summary>macOS/Linux (Bash) commands</summary>

```bash
npm exec --yes --package=node@24 --call "npm run deploy:check"
: "${RAYFIN_DEPLOY_CLIENT_ID:?Inject the client ID}"
: "${RAYFIN_DEPLOY_CLIENT_SECRET:?Inject the client secret}"
: "${RAYFIN_DEPLOY_TENANT_ID:?Inject the tenant ID}"
rayfin_cli="./node_modules/@microsoft/rayfin-cli/scripts/main"
npm exec --yes --package=node@24 -- node "$rayfin_cli" login --service-principal --client-id "$RAYFIN_DEPLOY_CLIENT_ID" --client-secret "$RAYFIN_DEPLOY_CLIENT_SECRET" --tenant "$RAYFIN_DEPLOY_TENANT_ID"
npm exec --yes --package=node@24 -- node "$rayfin_cli" login status
npm exec --yes --package=node@24 -- node "$rayfin_cli" up --dry-run --workspace-id "<hosting-workspace-id>" --item-name "MD SyncLens"
```

Review the principal, tenant, workspace and app, then run:

```bash
npm exec --yes --package=node@24 -- node "$rayfin_cli" up --workspace-id "<hosting-workspace-id>" --item-name "MD SyncLens"
npm exec --yes --package=node@24 -- node "$rayfin_cli" up status
```

</details>

Open the printed hosting URL and [verify the app](#verify-before-sharing).
Do not approve reuse of an unrelated app or add `--force`. Pipelines must have
their own reviewed target and approval process.

**Protect credentials:** use an isolated runner/profile and disable command
tracing. The CLI receives the secret as a process argument and persists credentials
under `~/.rayfin/`. Never put secrets in source, frontend files, `--call` strings,
chat or logs. Do not share that profile; dispose of it through your approved process.

## Fabric API identity

| Action | Identity |
| --- | --- |
| Deploy the app | CLI-authenticated user or SPN. |
| Sign in and access saved records | Signed-in viewer. |
| Call Fabric APIs from the app | **App item owner**, not the viewer. |

All signed-in users share saved inventory, history and migration evidence, with
create/edit/delete access. Share only with users authorized to exercise the
owner's access. Coordinate upgrades; shared records are not an operation lock.

Per-viewer Fabric API identity is not supported by this app's current Functions
runtime. The owner needs each API's permissions; discovery covers workspaces
accessible to that owner, not unrestricted tenant-wide access.

## Verify before sharing

CLI success alone is not an end-to-end app test:

- **Access:** signed-out visitors cannot see app content.
- **Version:** Help shows the expected release/build ID after reloading.
- **Discovery:** run **Discovery > Rediscover environment**; review findings.
  Partial scans must not look complete. The SPN limitation above still applies.
- **Persistence:** create a disposable registration, reload, edit, reload, delete,
  then reload again. Verify every change persists.
- **Shared access:** another approved user sees the same saved data without
  rediscovery; edits are visible to both users after reload.
- **Evidence:** failed or uncertain checks are not shown as verified success.
  V2 alone does not certify migration completion or external pipeline readiness.

Keep errors and support details private if a check fails; do not share the app yet.

## Update your installation

**UPN, with Git installed:** from the current installation folder, run:

```powershell
npm exec --yes --package=node@24 --call "npm run update"
```

Choose a newer tag from the [release page](https://github.com/tiagobalabuch/fabric-sqlep-mds-upgrade/releases/latest).
Review the existing target, sign in, approve, and verify existing data/history
before confirming success. Use the new folder printed by the updater next time.
The original folder stays unchanged; the app/database identities are preserved.

**Blocked update, older installation or SPN?** Use the reviewed
[manual update procedure](maintainer-guide.md#manual-updates-and-recovery).
The updater intentionally blocks schema, dependency, service and customization
changes. Back up existing collections before a manual migration. Do not bypass
checks, delete deployment state or create a replacement app.
Old source is not a database backup or guaranteed rollback.

## Permissions

Signing in does not grant API permissions or workspace access.

| Task | Owner's required access |
| --- | --- |
| List workspaces and SQL endpoints | User identity, `Workspace.Read.All`, and at least Viewer access to scanned workspaces. |
| Enrich domains | `Domain.Read.All`. |
| Enrich capacities | `Capacity.Read.All` and capacity administrator or contributor access. |
| Check endpoint versions | Read access and `Item.Read.All`, `Item.ReadWrite.All`, `SQLEndpoint.Read.All`, or `SQLEndpoint.ReadWrite.All`. |
| Preflight and upgrades | Write access and `Item.ReadWrite.All` or `SQLEndpoint.ReadWrite.All`. APIs are Preview. |

Missing enrichment permissions produce findings without hiding endpoints.

## Troubleshooting

| Problem | Next step |
| --- | --- |
| Node version error | Use the Node 24 commands on this page; no global downgrade needed. |
| Cannot find `package.json` | Open the extracted app folder, not its parent. |
| Package download fails | Check npm's reported URL and network/proxy settings. A download error alone does not prove private-feed access is needed. |
| Sign-in or deployment denied | Check tenant, identity, workspace role, capacity and Fabric Apps enablement. |
| Deployment is slow | Read stage timings; keep the installation folder/npm cache for retries. First-time provisioning can take several minutes. |
| Wrong version or missing audit tabs | Open the printed URL, reload, and compare Help release/build details. See [audit checks below](#confirm-the-installed-version-and-discovery-audit). |
| Deployment fails partway through | Keep the folder/state, fix the error, and retry the same target. Do not use `--force`. |

## Advanced reference

<details>
<summary>Preparation, build identity and discovery rollout</summary>

### Deployment preparation and timings

The installer reports stage durations and a heartbeat during long operations.
The Rayfin/Fabric phase combines provisioning, schema, builds and uploads; elapsed
time is not a completion percentage.

Matching CI-validated releases use focused local checks; modified sources run
the full source checks. Both retain target approval and the final target-specific
build. Dependency reuse requires matching manifests, lockfiles, runtime/platform
and a checked installed tree. A validation receipt is not a publisher signature.

To run every local gate without Fabric access:

```powershell
npm exec --yes --package=node@24 --call "npm run deploy:check"
```

For UPN deployment troubleshooting:

```powershell
npm exec --yes --package=node@24 --call "npm run deploy -- --full-validation"
npm exec --yes --package=node@24 --call "npm run deploy -- --reinstall"
```

### Confirm the installed version and discovery audit

Compare **Help > App release** and **Technical build details** with the installer
output. Old tabs, a different app URL or an incomplete deployment can explain
mismatches. Rediscovery does not update app code.

Deploy schema, functions and frontend together. Start a new discovery, then
expand **Discovery > Run history** for Overview, Activity, API calls and Inventory
changes. Historical attempts are not backfilled; unchanged inventory may produce
no change events. Missing audit data should not hide the tab bar.

### Discovery audit schema rollout

Older pre-audit installations lack `DiscoveryEvent` and `discoverInventoryPage`.
A frontend-only update cannot enable auditing. Use a reviewed full deployment
against the same app/database, with a backup; the schema-preserving updater
intentionally blocks data-model changes. Do not bypass it.

</details>

For development, release publishing and recovery, see the
[maintainer guide](maintainer-guide.md). For discovery behavior, see
[Discovery](discovery.md).
