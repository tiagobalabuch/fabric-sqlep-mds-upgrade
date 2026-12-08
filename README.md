# MD SyncLens

**A clear path from legacy metadata sync to V2 in Microsoft Fabric.**

See which SQL analytics endpoints need attention, assess table readiness, run
controlled upgrades, and keep a traceable record of what migrated.

[Get started](#install-the-app) | [Explore the app](docs/app-guide.md) |
[Latest release](https://github.com/tiagobalabuch/fabric-sqlep-mds-upgrade/releases/latest)

![MD SyncLens migration overview with version summary cards, inventory filters, and endpoints grouped by workspace](docs/images/migration-overview.png)

*One overview for endpoint inventory, migration states, and next actions.
Names and counts shown are examples.*

## Why MD SyncLens?

- **See your inventory:** discover endpoints across workspaces, with capacity
  context and filters for legacy V1, new V2, and unconfirmed versions.
- **Find blockers before upgrading:** check versions and run read-only preflight
  assessments to identify tables that need attention.
- **Upgrade with control:** explicitly confirm the endpoint change, then let the
  app track the operation and recheck the version automatically.
- **Know the outcome:** inspect table-level results and distinguish complete,
  partial, failed, and unconfirmed migrations.
- **Keep the evidence:** revisit saved checks, API details, discovery history,
  and exportable migration records.
- **Host it in your tenant:** deploy to Microsoft Fabric and share the app link
  with authorized users.

## Four steps, one migration workflow

| Step | What happens |
| --- | --- |
| **1. Check version** | Identify legacy V1 or new V2 metadata sync. |
| **2. Run preflight** | Assess table eligibility and review blockers. |
| **3. Run upgrade** | Confirm the change; the app submits and tracks it. |
| **4. Migration results** | Review the automatically verified version and table outcomes. |

**Migration complete** means V2 is confirmed after the upgrade and every required
table has a successful outcome. Operational follow-up and SQL monitoring are
supporting tabs, not additional completion gates.

The app uses Microsoft's published **Preview** APIs. See the
[illustrated app guide](docs/app-guide.md) for screenshots and detailed behavior.

## Install the app

Choose your deployment sign-in method:

- **[User account (UPN)](docs/deployment.md#user-account-upn-deployment):**
  use the guided installer below or the documented direct CLI commands.
- **[Service principal (SPN)](docs/deployment.md#service-principal-spn-deployment):**
  use the direct CLI instructions with client credentials, not the guided
  installer. **Discovery cannot list SQL endpoints under an SPN owner** because
  the Fabric listing API does not support SPNs; use a user-account owner when
  discovery is required.

### What you need

- **Node.js with npm.** All installation/update commands below select
  **Node.js 24** for that command, even if your default is Node 25, 26, or newer.
  They download/cache Node 24 without uninstalling or changing your default
  runtime. Verify with `npm exec --yes --package=node@24 -- node --version`
  (expect `v24.x.x`). If npm is missing, install Node.js 24 LTS with npm.
- A Fabric workspace with assigned capacity, Contributor/Admin access, and
  **Fabric Apps** enabled.
- Your Fabric **tenant ID** and **hosting workspace ID** for the installer.

### Simplest: release archive + user account (UPN)

1. Open the [latest published release](https://github.com/tiagobalabuch/fabric-sqlep-mds-upgrade/releases/latest)
   and read its release notes.
2. Under **Assets**, download `MD-SyncLens-<version>.tar.gz`.
3. Extract it into a new folder, then open a terminal inside the extracted
   `MD-SyncLens-<version>` app folder, where `package.json` is located.
4. Run:

```powershell
npm exec --yes --package=node@24 --call "npm run deploy"
```

**No Git or separate `npm install` is needed for this installation.** The release
archive is a versioned app snapshot; the installer deploys it to your Fabric
workspace. For archive extraction and checksum verification, see the
[release archive instructions](docs/deployment.md#install-from-a-release-archive).
This is the shortest supported route: download, verify/extract, then one
deployment command. It is not a prebuilt one-click Fabric import; the CLI still
installs dependencies, builds for your target, and provisions the app.
For SPN deployment, extract the same archive and use the
[SPN commands](docs/deployment.md#service-principal-spn-deployment) instead.

The installer prints its release, checks or installs locked dependencies, runs
local checks, asks for your destination and Microsoft sign-in, and previews the
deployment. Confirm the hosting workspace ID to deploy, then open the app URL it
prints. Confirm **Help > App release** matches the installer version.

Published releases with a matching CI validation receipt use focused local
function-contract checks instead of repeating the exhaustive CI suite. Changed
sources and older releases without a receipt use the source-validation path.
The final target-specific production build always runs during deployment.
Stage timings and periodic progress messages distinguish preparation from the
Rayfin/Fabric phase; first-time provisioning can still take several minutes.
See [deployment performance](docs/deployment.md#deployment-preparation-and-timings).

**Important:** Fabric API calls, including upgrades, use the app owner's identity.
Share the app only with users authorized to use that access. Saved records are
shared by all signed-in app users, including inventory, discovery history,
findings, and migration evidence. All have edit/delete access; this is not an
atomic cross-user operation lock.

Per-viewer Fabric API identity is not supported by the current Functions runtime.
For runtime identity details and API limitations, see
[API identity](docs/deployment.md#fabric-api-identity) and
[service principal deployment](docs/deployment.md#service-principal-spn-deployment).

Keep the installation folder and its deployment settings for future updates.
For permissions, post-deployment checks, and troubleshooting, see the
[deployment guide](docs/deployment.md).

### Alternative: clone or fork

Want to customize the app or contribute? Use **Git** to clone the repository,
or [fork it](https://github.com/tiagobalabuch/fabric-sqlep-mds-upgrade/fork) and
clone your own fork:

```shell
git clone --branch main https://github.com/tiagobalabuch/fabric-sqlep-mds-upgrade.git md-synclens
cd md-synclens
npm exec --yes --package=node@24 --call "npm run deploy"
```

This uses **main**, which may include changes not yet published in a release.
For a versioned clone, replace `main` in the command with an exact release tag.
Use the release archive above if you just want to install the app.

An exact tag such as `v2026.11.30-r2` stays on that source: it does not include
later commits. The current r2 tag already contains the discovery audit, but a
release label alone cannot distinguish older deployments carrying the same
label. Releases from **2026.12.07** print the
expected build ID to compare with **Help > Technical build details**.
Open the hosting URL printed by the latest deployment, reload old browser tabs,
and verify both release and build ID. Run discovery again and expand
**Discovery > Run history** for Overview, Activity, API calls, and Inventory
changes. Historical attempts are not backfilled, and the inventory overview
itself is not a new audit screen.

## Start using it

Already have an app link? **No installation is needed.**

1. Open the app and sign in with your work account.
2. Go to **Discovery > Rediscover environment** and review the findings.
3. In **Migration overview**, choose an endpoint and open its migration workflow.
4. Select **Check readiness**, review preflight, and confirm an upgrade when ready.

Follow the [app guide](docs/app-guide.md) for the full walkthrough.

## Update an existing installation

Automatic updates require **Git**. To update to a published release, run this
from your existing installation folder:

```powershell
npm exec --yes --package=node@24 --call "npm run update"
```

Enter the exact tag from the
[latest published release](https://github.com/tiagobalabuch/fabric-sqlep-mds-upgrade/releases/latest)
when prompted. The updater preserves the existing app/database identity and
leaves the original folder unchanged; keep the new folder it prints for your next
update. See the [update checklist](docs/deployment.md#update-your-installation)
for verification and recovery details.

## Documentation and community

- [Leadership pitch, features, and value](docs/features-and-value.md): executive narrative, proposed pilot, and full capability catalog.
- [App guide](docs/app-guide.md): illustrated discovery and migration walkthrough.
- [Deployment guide](docs/deployment.md): setup, permissions, updates, and troubleshooting.
- [Report a bug or suggest an improvement](https://github.com/tiagobalabuch/fabric-sqlep-mds-upgrade/issues/new/choose).
- [Contributing](.github/CONTRIBUTING.md): fork the repo and help improve it.
- [Security policy](SECURITY.md): report vulnerabilities privately.
- [MIT license](LICENSE).

Please keep credentials, private inventory, and unredacted diagnostic logs out
of public issues and pull requests.
