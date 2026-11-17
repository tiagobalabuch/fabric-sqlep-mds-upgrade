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
settings, and reuses the saved tenant, workspace, and app name. Review the
preview and approve once; local checks show short progress with detailed logs
available. It blocks schema/dependency changes and local customizations for
manual review. Verify your existing records afterward.
Older installations without this command can use the
[legacy bootstrap](docs/deployment.md#updating-a-release-without-the-updater).

## Get help

- [Setup, troubleshooting, and updates](docs/deployment.md)
- [Using the app and understanding its limits](docs/app-guide.md)
- [Publish a release (maintainers)](https://github.com/tiagobalabuch/fabric-sqlep-mds-upgrade/actions/workflows/release.yml)
- [Report an issue](https://github.com/tiagobalabuch/fabric-sqlep-mds-upgrade/issues)

## Preparing release notes (maintainers)

[CHANGELOG.md](CHANGELOG.md) is updated automatically by **Publish release**:

1. Develop and commit normally. Set the new version, date, and short in-app
   notes in [app-release.json](app-release.json), then commit and push.
2. Verify that commit in Fabric and run **Publish release** from the default branch.
3. After validation, the workflow collects changes since the
   nearest reachable release tag (all history for the first release), generates
   the version's changelog entry, and commits and pushes it to the default branch.
4. The workflow packages and tags that changelog commit, then reuses its entry
   in the GitHub release notes. The archive includes the changelog.

No separate local command is required. `npm run release:prepare` remains an
optional local preview; normal builds do not change release notes. Existing
entries and manual notes outside the generated markers are preserved.

The changelog follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/):
dated releases, an **Unreleased** section, comparison links, and nonempty
**Added**, **Changed**, **Deprecated**, **Removed**, **Fixed**, and **Security**
sections. This project retains date-based versions, not Semantic Versioning.

Use descriptive commit subjects for automatic grouping:

- `feat:` -> Added; `fix:` -> Fixed.
- `perf:` and `refactor:` -> Changed.
- `deprecate:` -> Deprecated; `remove:` -> Removed; `security:` -> Security.
- `!` before the colon highlights a breaking change, even for maintenance types.
- Merge commits and nonbreaking `build:`, `chore:`, `ci:`, `docs:`, `style:`, and
  `test:` commits are omitted. Other subjects fall under Changed.

Prefixes, PR suffixes, duplicate messages, and commit hashes are omitted from
the displayed entries. Automation cannot infer user impact or deployment guidance
from code. For curated wording, add notes under **Unreleased**; the workflow moves
them into the new release and resets Unreleased. Keep a section such as
`### Deployment notes` outside generated markers if needed. If a release has
only maintenance commits, curated notes are required rather than publishing an
empty entry.

The workflow needs permission to push to the default branch. Branch protection
must permit that write through your approved repository policy; otherwise it
fails without creating a release. It never force-pushes. If the branch advances
during validation, pull the changes, verify the new commit, and rerun. A later
publishing failure can leave a changelog commit without a published release.
