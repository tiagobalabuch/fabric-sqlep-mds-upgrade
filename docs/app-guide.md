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
**Migration guide** together. Open **Theme settings** in the header to choose
Light, Dark, or System. The separate **Accent color settings** menu offers
Emerald (the default), Ocean, or Violet. Only one of these menus opens at a time.
System follows an explicit host appearance before the
device preference. Choices are saved in this browser; blocked browser storage
shows a warning and keeps the choice for the current page only. These preferences
do not change shared records. The API identity and shared-data notice supports
every appearance and can be dismissed until the app is reopened or reloaded.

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

Select a workspace, capacity, or domain name to inspect its saved information
without leaving your list. The inspector sits on the right on desktop and fills
the screen on mobile. Related resources open in the same panel; **Back** returns
to the previous resource. Close it or press Escape to return focus to the name.
Inspection does not register items, collect metadata, or run checks.

The in-app guide shows one of four focused panels: **Check version**,
**Preflight**, **Upgrade**, and **Validate results**. Select a step to change the
visible content, or use arrow keys within the step tabs. **Read full guide**
provides a secondary end-to-end reading view and contents list; **Return to
focused guide** restores the focused view. Remediation links reveal their
relevant guidance. Safety boundaries remain available in either mode.
Focused step selection keeps the page and step navigation in place, including
when the next panel is shorter. Focus remains on the selected tab. Keyboard
navigation only scrolls when necessary to reveal an off-screen tab. Direct
remediation links and full-guide contents still reveal and focus their targets.
Illustrations are not live observations or migration evidence.

![Current focused migration guide showing Check version selected and three other step tabs](images/migration-guide.png)

*Current focused guide in the app shell, shown with synthetic context.
Step selection displays guidance; it does not
run a version check, preflight, or upgrade.*

The live migration workflow also displays only its selected step. Navigation
selection is separate from evidence-confirmed checkmarks. API traces start
collapsed with a short route and last-observation summary; expand them for
identifiers, timestamps, HTTP observations and raw result details. Missing
upgrade operation IDs and mismatched targets remain visible outside the disclosure.
An untrackable preflight instead shows one concise status and an enabled
**Run preflight** action; its missing-ID diagnostics stay inside the trace.
Observed elapsed time includes polling and delays, not just server execution.
A saved operation ID is used to check progress rather than resubmit. An uncertain
upgrade still requires investigation and cannot use the preflight retry path.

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

## Screenshots and video

The four-step workflow continues in **2026.12.07-r1**. All 12 documentation
screenshots were recaptured on 2026-12-10 from the current app shell and views in
an isolated local preview with generated saved states. This includes discovery,
unchecked version, ready/blocked preflight, upgrade review, completed results,
inventory, inspection, history, evidence and the focused guide.
They are not captures of a signed-in hosted app. The synthetic-preview banner
belongs to the capture tool, not the deployed application.

[Watch or download the one-minute UI walkthrough](images/ui-walkthrough.webm)
(WebM, silent, with on-screen captions; open in Edge or Chrome if your Markdown
viewer does not play it).

The tour covers:

- Inventory summary counts describe saved observations, not migration completion.
- Search and grouped/flat layouts change the view, not records.
- Resource inspection opens saved information without starting Fabric requests.
- Dark appearance changes presentation, not outcomes.
- Discovery keeps a successful lookup distinct from an older partial scan.
- Workflow examples show unchecked readiness, a blocker, upgrade review, and
  completed results with 36 successful table outcomes. No operation is submitted.
- Item history and its evidence panel show recorded activity, not live status.
- Focused guide tabs explain version checks, preflight, upgrade safeguards and
  result validation. They do not execute operations.

Every screenshot now shows the current UI; none retains the older visual theme.
Examples are not one continuous migration. Your names, IDs, counts and timestamps
will differ; do not copy example IDs into your own migration. No real discovery,
assessment, upgrade, authentication or shared persistence was exercised for the
new media.

## Access and help

The app discovers inventory, checks versions, runs preflight, submits confirmed
upgrades, tracks operations, and saves table results using Fabric **Preview** APIs.
Freshness and downstream acceptance require external checks; the app does not
run remediation notebooks or change downstream pipelines.

Fabric requests use the **app owner's identity**, not each viewer's. Administrators
must share only with approved users. All signed-in app users can see, edit, and
delete the same saved inventory, discovery history, findings, and migration
evidence. The banner reminds users of both boundaries whenever the app is opened
or reloaded. Dismiss it with the close button; it stays hidden across navigation
until the next open or reload. Shared records
are not an atomic cross-user operation lock; coordinate changes and reload before
acting on another operator's work.

See [API identity and SPN constraints](deployment.md#fabric-api-identity).

For support, open **MD SyncLens Help** in the application header and select
**Copy support details**. It copies app/build information, not inventory or credentials.

- [Installation and updates](../README.md#install-the-app)
- [Deployment and permissions](deployment.md#permissions)
- [Microsoft's metadata sync guidance](https://learn.microsoft.com/fabric/data-engineering/sql-analytics-endpoint-metadata-sync)
