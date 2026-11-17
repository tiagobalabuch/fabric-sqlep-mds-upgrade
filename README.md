# MD SyncLens

Discover SQL analytics endpoints in Microsoft Fabric, check metadata sync
versions and preflight results, and keep migration evidence in your own tenant.

**Current limit:** the app does not submit upgrades, modify Fabric tables, or run
notebooks. Unverified API responses are not reported as verified success.

## Use the app

**Already deployed in your organization?** Open the app link shared by the person
who deployed it and sign in with your work account. **You do not need to install
anything.** Otherwise, follow [Install the app](#install-the-app) below.
See the [app guide](docs/app-guide.md) for help using Discovery and migration evidence.

**For administrators:** discovery uses the app owner's identity, not each viewer's.
Share the app only with people allowed to see the owner's inventory. Saved records
are private to each signed-in user, not a team-shared inventory or immutable audit log.

## Install the app

One authorized person installs the app, then shares its link with approved users.

**You need:** Node.js 24 LTS (with npm), Git, a Fabric workspace with assigned capacity
and Contributor/Admin access, and **Fabric Apps (preview)** enabled for your account.
Use a Microsoft Entra user account with access to the workspaces you want to scan.

1. **Open the [latest release](https://github.com/tiagobalabuch/fabric-sqlep-mds-upgrade/releases/latest)**
   and copy its installation commands into your terminal. Each release includes
   the exact version to install; no placeholders need replacing.
2. **Follow the prompts.** Enter your tenant and hosting workspace IDs, sign in,
   review the destination, and confirm. The installer checks and deploys the app.
3. **Open the app link.** Confirm sign-in is required, then select
   **Discovery > Rediscover**. Complete the short
   [verification checklist](docs/deployment.md#verify-before-sharing) before sharing.

Keep the generated folder for updates. If no release is available yet, a
maintainer must [publish one](https://github.com/tiagobalabuch/fabric-sqlep-mds-upgrade/actions/workflows/release.yml) first.
Prefer a download without Git? Use the [release archive](docs/deployment.md#install-from-a-release-archive).
Both routes require dependency-feed access; [get help](docs/deployment.md#troubleshooting)
if setup fails.

## Update an existing installation

With Node.js 24 LTS, open your current installation folder and run:

```powershell
npm run update
```

Copy the desired tag from the latest release when prompted. The updater keeps
your original folder, preserves the existing app/database identity and private
settings, and asks before deploying. It blocks schema/dependency changes and
local customizations for manual review. Verify your existing records afterward.
Older installations without this command need the
[one-time manual update](docs/deployment.md#manual-update-or-older-installations).

## Get help

- [Setup, troubleshooting, and updates](docs/deployment.md)
- [Using the app and understanding its limits](docs/app-guide.md)
- [Publish a release (maintainers)](https://github.com/tiagobalabuch/fabric-sqlep-mds-upgrade/actions/workflows/release.yml)
- [Report an issue](https://github.com/tiagobalabuch/fabric-sqlep-mds-upgrade/issues)
