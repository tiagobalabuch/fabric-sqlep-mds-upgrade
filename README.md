# MD SyncLens

**A clear path from legacy metadata sync to V2 in Microsoft Fabric.**

See which SQL analytics endpoints need attention, assess table readiness, run
controlled upgrades, and keep a traceable record of what migrated.

[Get started](#install-the-app) | [Explore the app](docs/app-guide.md) |
[Latest release](https://github.com/tiagobalabuch/fabric-sqlep-mds-upgrade/releases/latest)

![MD SyncLens migration overview with version summary cards, inventory filters, and endpoints grouped by workspace](docs/images/migration-overview.png)

*Current app UI with generated examples, not live tenant data.
[Watch the one-minute UI tour](docs/images/ui-walkthrough.webm)
(silent, with on-screen captions).*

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

### What you need

- **Node.js with npm.** The commands below use Node 24 without replacing a newer
  installed version. If npm is missing, install Node.js 24 LTS with npm.
- A Fabric workspace with assigned capacity, Contributor/Admin access, and
  **Fabric Apps** enabled.
- Your Fabric **tenant ID** and **hosting workspace ID** for the installer.

### Install with your work account (UPN)

1. Open the [latest published release](https://github.com/tiagobalabuch/fabric-sqlep-mds-upgrade/releases/latest)
   and download `MD-SyncLens-<version>.tar.gz` and its `.sha256` file.
2. [Verify the checksum and extract the archive](docs/deployment.md#install-from-a-release-archive).
3. Open a terminal in the extracted app folder containing `package.json`.
4. Run:

```powershell
npm exec --yes --package=node@24 --call "npm run deploy"
```

Follow the prompts to sign in, confirm the destination, and deploy. Open the URL
printed at the end and complete the [verification checklist](docs/deployment.md#verify-before-sharing).
No Git or separate `npm install` is needed. Keep the installation folder for updates.

### Install with a service principal (SPN)

Extract the same archive, then follow the
[SPN deployment steps](docs/deployment.md#service-principal-spn-deployment)
instead of the user-account installer. **SQL endpoint discovery is not supported
under an SPN owner** by the Fabric listing API.

**Access:** Fabric API calls use the app owner's permissions. All signed-in app
users share saved data and edit/delete access. Share only with authorized users.
See the [deployment guide](docs/deployment.md) for identity, permissions and troubleshooting.

Want to customize or contribute? See [Contributing](.github/CONTRIBUTING.md).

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
