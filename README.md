# MD SyncLens

Discover SQL analytics endpoints in Microsoft Fabric, check metadata sync
versions and preflight results, and keep migration evidence in your own tenant.

**Current limit:** the app does not submit upgrades, modify Fabric tables, or run
notebooks. Unverified API responses are not reported as verified success.

## Use the app

Ask your administrator for your organization's MD SyncLens link, then sign in
with your Microsoft account. **You do not need to install anything.**
See the [app guide](docs/app-guide.md) for help using Discovery and migration evidence.

**For administrators:** discovery uses the app owner's identity, not each viewer's.
Share the app only with people allowed to see the owner's inventory. Saved records
are private to each signed-in user, not a team-shared inventory or immutable audit log.

## Install the app

One authorized person installs the app, then shares its link with approved users.

**You need:** Node.js 24 LTS (with npm), a Fabric workspace with assigned capacity
and Contributor/Admin access, and **Fabric Apps (preview)** enabled for your account.
Use a Microsoft Entra user account with access to the workspaces you want to scan.

1. **Download and extract** a tested MD SyncLens release asset from
   [Releases](https://github.com/tiagobalabuch/fabric-sqlep-mds-upgrade/releases).
   Open a terminal in the extracted app folder.
2. **Start the installer:**

   ```powershell
   npm run deploy
   ```

3. **Follow the prompts.** Enter your tenant and hosting workspace IDs, sign in,
   review the destination, and confirm. The installer checks and deploys the app.
4. **Open the app link.** Confirm sign-in is required, then select
   **Discovery > Rediscover**. Complete the short
   [verification checklist](docs/deployment.md#verify-before-sharing) before sharing.

Keep the installation folder for updates. Release downloads appear after a
maintainer publishes them. Installation also requires access to the dependency
feed; [get help](docs/deployment.md#troubleshooting) if the download or installation fails.

## Get help

- [Setup, troubleshooting, and updates](docs/deployment.md)
- [Using the app and understanding its limits](docs/app-guide.md)
- [Development and release publishing](docs/maintainer-guide.md)
- [Report an issue](https://github.com/tiagobalabuch/fabric-sqlep-mds-upgrade/issues)
