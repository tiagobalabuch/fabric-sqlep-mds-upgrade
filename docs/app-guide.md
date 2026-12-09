# Using MD SyncLens

Use MD SyncLens to answer three questions: **What SQL endpoints do I have?
What needs attention? What evidence do I have for the migration?**

Open your organization's app link and sign in with your work account. Nothing
needs installing on your computer. If your organization has not deployed it,
follow [Install the app](../README.md#install-the-app).

## Start here

Follow the topics in order, or jump directly to the task you need:

[Discovery](discovery.md) | [Overview](overview.md) |
[Version and preflight](version-preflight.md) |
[Upgrade and results](upgrade-results.md) |
[Evidence](evidence.md) | [Maintenance](maintenance.md).

The navy application header keeps **Migration overview**, **Discovery**, and
**Migration guide** together. Use the theme button to switch light/dark, or open
**Appearance settings** to choose Light, Dark, or System and an Emerald, Ocean,
or Violet accent palette. System follows an explicit host appearance before the
device preference. Choices are saved in this browser; blocked browser storage
shows a warning and keeps the choice for the current page only. These preferences
do not change shared records. The API identity and shared-data notice remains
visible in every appearance.

Light mode uses a neutral canvas, white cards and workspace headers, and neutral
inset endpoint rows. Dark mode retains restrained tinted surfaces and depth.
Workspace strips and folder badges use evenly distributed organizational accents
in both inventory tabs, independently of the selected brand palette and semantic
status colors. Overview summary, guide journey, and history cards add a soft accent glow
and a single diagonal reflection on fine-pointer hover or keyboard focus. Their
primary icon grows slightly without changing layout. Reduced-motion settings
suppress lifts, icon scaling, reflections, and transitions; forced-colors mode
hides the decorative reflection. Workspace colors rotate evenly through visible
groups, so filtering or changing pages can change a group's color. These are
organizational accents, not stable identities or migration outcomes.

The in-app guide starts with the four-step journey. **Concise guide** collapses
the runbook to chapter summaries; **Full guide** expands the detailed guidance
and illustrative layouts. Individual chapters remain expandable, and chapter
links reveal their destination even in concise mode. Defaults, blocker guidance,
and safety boundaries remain available in either mode. Illustrations are not
live observations or migration evidence.

| Migration step | What you do |
| --- | --- |
| [1. Check version](version-preflight.md#step-1-check-version) | Select **Check readiness**; the app checks the version and starts preflight when safe. |
| [2. Run preflight](version-preflight.md#step-2-run-preflight) | Review table eligibility; resolve blockers and rerun when needed. |
| [3. Run upgrade](upgrade-results.md#step-3-run-upgrade) | Review the target and explicitly confirm **Start upgrade**. |
| [4. Migration results](upgrade-results.md#step-4-migration-results) | Review the automatically verified version and table outcomes. |

**Migration complete** means V2 is confirmed after the upgrade and all required
tables have successful outcomes. Operational follow-up and SQL monitoring are
supporting tabs, not additional technical-completion gates.

## 1. Build your inventory

[Discovery](discovery.md): discover accessible endpoints, understand scan scope,
register missing existing items, review issues, and inspect run history.

## 2. Understand what was found

[Overview](overview.md): read summary cards, filter workspace groups, and select
endpoints for read-only version checks.

## 3. Review discovery findings

[Discovery issues and history](discovery.md#review-issues): investigate issues, distinguish
acknowledgement from recovery, and filter saved run history.

## 4. Prepare and check an endpoint

[Version and preflight](version-preflight.md): prepare the assessment, check the
version, review eligibility and blockers, and recover pending or uncertain checks.

## 5. Upgrade and review migration results

[Upgrade and results](upgrade-results.md): confirm the whole-endpoint upgrade,
interpret complete/partial/failed outcomes, and use optional follow-up tabs.

## 6. Keep and share evidence

[Evidence](evidence.md): review item history, export selected activities, and
understand the limits of saved evidence.

## 7. Maintain the inventory

[Maintenance](maintenance.md): rediscover changes and safely remove app records
without deleting Fabric resources.

## Screenshots

This guide follows the four-step workflow in **2026.11.30**. Screenshots appear
beside the relevant instructions on the topic pages. They show different
endpoints and saved observations, not one continuous migration. Your names, IDs,
counts, and timestamps will differ; do not copy example IDs into your own migration.

## Access and help

The app discovers inventory, checks versions, runs preflight, submits confirmed
upgrades, tracks operations, and saves table results using Fabric **Preview** APIs.
Freshness and downstream acceptance require external checks; the app does not
run remediation notebooks or change downstream pipelines.

Fabric requests use the **app owner's identity**, not each viewer's. Administrators
must share only with approved users. All signed-in app users can see, edit, and
delete the same saved inventory, discovery history, findings, and migration
evidence. The persistent banner reminds users of both boundaries. Shared records
are not an atomic cross-user operation lock; coordinate changes and reload before
acting on another operator's work.

See [API identity and SPN constraints](deployment.md#fabric-api-identity).

For support, open **MD SyncLens Help** in the application header and select
**Copy support details**. It copies app/build information, not inventory or credentials.

- [Installation and updates](../README.md#install-the-app)
- [Deployment and permissions](deployment.md#permissions)
- [Microsoft's metadata sync guidance](https://learn.microsoft.com/fabric/data-engineering/sql-analytics-endpoint-metadata-sync)
