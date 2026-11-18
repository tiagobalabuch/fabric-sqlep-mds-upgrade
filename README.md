# MD SyncLens

Inventory Microsoft Fabric SQL analytics endpoints, investigate metadata sync
readiness, and keep migration evidence in your own tenant.

**Available today:** discovery, version checks, preflight, confirmed endpoint
upgrades, operation tracking, table results, and saved history using Microsoft's
published **Preview** APIs. Synchronization, freshness, reports, and pipelines
still need validation outside the app; V2 alone does not mean migration complete.

Already have an app link? Open it and sign in with your work account.
**You do not need to install anything.** Follow the [app guide](docs/app-guide.md)
for the end-to-end walkthrough.

## Before you start

One authorized person installs the app, then shares its link with approved users.
You need:

- **Node.js 24 LTS** with npm and **Git**.
- **Windows:** PowerShell. **macOS:** the built-in Terminal (zsh or bash).
  PowerShell is not required on macOS; the installer runs on Node.js.
- A Fabric hosting workspace with assigned capacity, Contributor/Admin access,
  and **Fabric Apps (preview)** enabled for your account.
- Your **tenant ID** and **hosting workspace ID**. Ask your Entra administrator
  for the tenant ID. For the workspace ID, open the workspace in Fabric and copy
  the GUID after `/groups/` in its URL, not the full URL or an item ID.
- Approved access to this GitHub repository and the locked npm dependency feed.
  If package downloads fail with 401, 403, or 404, ask your platform administrator
  for feed access. Changing the default npm registry does not redirect locked downloads.

**Choose the app owner carefully.** Fabric API calls, including upgrades, use the
owner's identity, not each viewer's. Share only with people authorized to use that
access. Version checks need read permission on the target item; preflight and
upgrades need write permission. Saved records are private to each signed-in user,
not a shared team inventory or a cross-user operation lock.

## Install the app

### 1. Get the latest published release

Open your terminal in the folder where you want to keep the installation.
Use the commands for your operating system.

**Windows (PowerShell)**

```powershell
$ErrorActionPreference = 'Stop'
$release = Invoke-RestMethod 'https://api.github.com/repos/tiagobalabuch/fabric-sqlep-mds-upgrade/releases/latest'
$template = "https://github.com/tiagobalabuch/fabric-sqlep-mds-upgrade.git#$($release.tag_name)"
npx --yes --package=@microsoft/rayfin-cli@1.36.2 rayfin init md-synclens --template "$template" --skip-install
```

**macOS (Terminal)**

```bash
release_tag=$(
  curl -fsSL 'https://api.github.com/repos/tiagobalabuch/fabric-sqlep-mds-upgrade/releases/latest' |
    node -pe 'JSON.parse(require("fs").readFileSync(0, "utf8")).tag_name'
) &&
npx --yes --package=@microsoft/rayfin-cli@1.36.2 rayfin init md-synclens --template "https://github.com/tiagobalabuch/fabric-sqlep-mds-upgrade.git#$release_tag" --skip-install
```

This gets the latest published version, not an unreleased development branch.
If `md-synclens` already exists, choose a different parent folder before starting.
Do not initialize over an existing installation. If release lookup fails, stop:
check GitHub access or ask a maintainer whether a release has been published.
Do not substitute a branch or an invented tag.

### 2. Run the installer

After the previous command succeeds, run:

**Windows (PowerShell)**

```powershell
Set-Location .\md-synclens
npm run deploy
```

**macOS (Terminal)**

```bash
cd md-synclens && npm run deploy
```

No separate `npm install`, sign-in command, or configuration editing is needed.
The installer checks the app before asking for:

1. Your tenant ID, hosting workspace ID, and app name.
2. Microsoft sign-in as the intended app owner.
3. Confirmation of the destination: **type the hosting workspace ID** to deploy.

If the preview shows the wrong destination, an unrelated existing app, or a
data-loss warning, stop. Do not bypass warnings with `--force`.

### 3. Check and share

Open the hosting URL printed by the installer:

1. In a signed-out browser session, confirm the app requires sign-in.
2. Sign in, open **Discovery**, and select **Rediscover environment**. Review any
   findings; a partial or failed scan is not a complete inventory.
3. Add a disposable registration using **Add existing**, reload, edit it, and
   reload again. Confirm it saves. With a second approved account, confirm that
   the first account's private registration is not visible.
4. Remove the disposable registration and reload. This removes app records,
   **not actual Fabric resources**.
5. Confirm failed or unverified version/preflight responses are not shown as
   verified success. A V2 label alone does not mean migration is complete.

Share only after these checks pass. **Keep the installation folder privately**;
it contains the settings needed to update the same app.

## Update an existing installation

Use Node.js 24 LTS and Git. Open your terminal in your **current installation
folder**, then run the commands for your operating system.

**Windows (PowerShell)**

```powershell
$ErrorActionPreference = 'Stop'
$release = Invoke-RestMethod 'https://api.github.com/repos/tiagobalabuch/fabric-sqlep-mds-upgrade/releases/latest'
Write-Host "Release tag to enter when prompted: $($release.tag_name)"
Write-Host $release.body
npm run update
```

**macOS (Terminal)**

```bash
curl -fsSL 'https://api.github.com/repos/tiagobalabuch/fabric-sqlep-mds-upgrade/releases/latest' |
  node -e '
    const release = JSON.parse(require("fs").readFileSync(0, "utf8"));
    console.log("Release tag to enter when prompted:", release.tag_name);
    console.log(release.body);
  ' &&
npm run update
```

1. Read the displayed release notes. Enter the printed tag when prompted.
   If you already have that version, no update is needed.
2. Sign in as the intended owner. Review the existing workspace, app, and
   database, then answer `y` to **Update this existing app?**
3. In the app, check a pre-existing record and its history, reload, and confirm
   private access still works. Answer `y` to the final verification prompt
   **only after these checks pass**.
4. Keep the **new folder printed by the updater** for your next update.

The updater preserves the existing app/database identity and supported private
settings. It leaves the original folder unchanged; customer records stay in the
existing database. It stops for local customizations, schema, dependency, or
service changes that need manual review. **It does not create a database backup.**
If deployment fails or verification is incomplete, keep both folders and
investigate; do not assume redeploying old source undoes remote changes.

## If something goes wrong

| Problem | Next step |
| --- | --- |
| `node`, `npm`, or `git` is not recognized | Install the required tools, then reopen your terminal. Use Node.js 24 LTS. On macOS, `xcode-select --install` installs Apple's command-line tools, including Git. |
| Release lookup or Git download fails | Check approved GitHub access. A maintainer must publish a release before it can be installed. Fabric sign-in does not grant GitHub access. |
| Dependency downloads fail | Ask your administrator for access to the locked package feed. Never paste tokens into commands, chat, or source files. |
| Fabric access is denied | Confirm the tenant/account, workspace role, assigned capacity, and Fabric Apps enablement. Sign-in does not grant additional permissions. |
| Deployment fails partway through | Keep the folder and deployment state, fix the reported error, then retry with the same target. Some resources may already exist. |
| Updating is blocked | Keep the original folder. Ask a maintainer to review the reported conflict; do not bypass the updater's checks. |

## More help

- [App guide](docs/app-guide.md): from first discovery to migration evidence.
- [Deployment](docs/deployment.md): operator checklist, permissions, and setup help.
- [Report a bug or suggest an improvement](https://github.com/tiagobalabuch/fabric-sqlep-mds-upgrade/issues/new/choose).
  Search existing issues first. Never include credentials, private inventory,
  or unredacted logs/screenshots. For vulnerabilities, follow the
  [security policy](SECURITY.md) instead of opening an ordinary issue.
- [Contributing](.github/CONTRIBUTING.md): triage, pull requests, and release follow-up.
