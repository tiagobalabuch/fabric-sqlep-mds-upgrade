# Understand the overview

Use the summary cards, workspace groups, and filters to find endpoints that need
attention. Saved version distribution is not the same as completed migrations.

[Guide home](app-guide.md) | [Access and help](app-guide.md#access-and-help)

## Read the summary cards

The overview has four summary cards. Select a card to filter endpoints; compact
sub-counts are independently selectable. V1 preflight counts belong to **Legacy · V1**,
and unchecked, unavailable/unverified, and in-progress counts belong to
**Version not confirmed**. Counts cover the current inventory scope across all
pages. V1 indicates legacy sync; V2 identifies new metadata sync. Version alone
does not establish table-level migration completion.
Workspace rollups remain visible whether a group is expanded or collapsed.

Summary values sit above their supporting breakdowns. Search and scope filters
are separate from list layout controls and selection actions. With no selected
rows, **Check unchecked versions** remains in the list toolbar. After selection,
**Check selected versions** appears in the highlighted selection bar; it still
requires the same preview and explicit start action.

![Migration overview showing Legacy V1, New V2, and unconfirmed-version cards above a grouped endpoint inventory](images/migration-overview.png)

*Current app UI, captured with generated saved states on 2026-12-10: four
endpoints across two workspaces, with two V1, one V2 and one unchecked version.
The examples include ready, blocked and completed states; none is a real
migration observation. Backend access and writes are blocked in this preview.*

*Use a summary card or the filters to narrow the list. The **New V2** card
counts confirmed endpoint versions; the **Migration complete** badge on an
endpoint requires successful version and table-outcome evidence.*

## Check a targeted subset

With no selection, **Check unchecked versions** previews matching unchecked
endpoints across all pages; unavailable and active checks are not retried.
For a specific subset, select endpoint checkboxes:

- **This page** selects eligible endpoints on the displayed page only.
- A workspace checkbox selects its matching eligible endpoints across all pages;
  a mixed checkbox indicates partial selection.
- **Select all matching** selects eligible endpoints in the entire filtered list.
- **Check selected versions** previews exactly that selection, including explicit
  rechecks of prior results. Select **Start version checks** to execute.

Selecting rows does not run an API request. Filter changes and refreshed discovery
clear selection; removed or newly ineligible targets are dropped. Pending checks,
unread evidence, and invalid IDs cannot be selected. A batch rechecks saved state
before submission and honors Fabric retry intervals. Each version check saves its
own evidence. Selection does not run bulk preflight or submit any upgrade.
Use the endpoint **Actions** menu for removal; the existing app-only removal
confirmation still applies, and no Fabric item is deleted.

## Navigate and interpret inventory details

In **Migration overview**, switch between **SQL endpoints**, **Workspaces**,
**Domains**, and **Capacities**. Search and filter to find your targets.

- Only one filter popup opens at a time. Search its options, select a value,
  click outside, or press Escape to close it. Escape returns focus to its trigger.
  Active-filter chips let you clear one scope without resetting the others.
- The **Workspace** filter lists each workspace ID once, even when multiple
  saved registrations target it. Filtering does not merge or delete those records.
- Select an endpoint to open its migration workflow. Workspace, capacity and
  domain names open a contextual information panel instead of navigating or
  silently filtering. Desktop inspection keeps the list usable; mobile uses a
  full-screen sheet. Related resources share one panel with **Back**, **Close**
  and Escape support.
- Inspector fields and related counts describe saved, loaded inventory, not live
  health or tenant-wide totals. Unresolved metadata, incomplete inventory and
  last-known observations remain explicit. Use **Filter inventory** to apply a
  resource scope deliberately, **Open full details** for the workspace page, or
  the separate **Open in Fabric** link for the external service. Saved workspace
  history and source-run links appear where available. Opening information does
  not register, check or collect anything.
- For the existing workspace navigation action, open its **...** menu and select
  **View workspace details**.
  The rounded-square control at the far right expands or collapses its endpoint list. Use
  **By workspace | Flat list** to change the layout without clearing filters.
- Each endpoint's far-right rounded-square chevron independently reveals saved identifiers and version
  evidence inline. Other expanded endpoints stay open. Expanding does not select,
  register, check, or upgrade an endpoint; **Open full endpoint details** opens
  its workflow. Rounded checkboxes retain page, workspace, and partial-selection states.
- The same menu offers **Open in Fabric** and **Remove workspace from app**.
  Removal requires confirmation and only affects MD SyncLens inventory and
  saved evidence; it does not delete or change Fabric resources.
- Version scorecards and the **Status** filter control the same endpoint list.
  The unconfirmed-version breakdown is part of its parent total, not extra endpoints.
  Semantic icons, V1/V2 pills, and accent bars identify each bucket; a separate
  selection ring and **Filtered** chip indicate an active version/subfilter.
  **Confirmed V2** percentages describe saved version distribution across the
  identified endpoint scope, not upgrades performed or accepted migrations.
  Workspace and known-capacity counts use that same scope. Status/preflight filters
  change the list, not the scorecard denominator. Count guidance sits beside the
  **Migration overview** heading.
- **Added manually** / **Discovered** describes how an item entered the app.
  It does not establish freshness or readiness.
- Teal, blue, and violet workspace strips and folder badges rotate evenly through
  visible groups in both inventory tabs. Light-mode headers stay white and
  nested endpoints use a neutral inset surface; dark mode retains subtle group tints.
  Their colors can change after filtering or paging; they are not permanent
  identities, readiness, or success indicators. Outcome labels and semantic
  status pills remain the source of that information.
- Collapsed workspace headers align endpoint-check summaries with **Sync status**.
  Their counts cover matching endpoints across pages; **+** indicates incomplete
  inventory. Capacity and optional domain names are secondary inspection links;
  provenance and normal capacity state are available in the inspector rather
  than repeated across every grouped header. Unavailable or abnormal capacity
  states remain visible.
  Counted status pills keep failures, unavailable checks, follow-up, running work,
  required upgrades, validation pending, unchecked endpoints, and verified completion
  distinct. A saved V2 version alone is not migration completion.
- **Capacity details unavailable** means discovery could not retrieve capacity
  metadata, not that the capacity is down. Focus or hover over it for the explanation.
- **Last attempt** includes failed or unavailable version requests.
  Use the timestamp tooltip for the exact UTC time.
- **Incomplete inventory** means the saved endpoint count is not authoritative.

If an expected item is missing, check filters and discovery findings.
Personal workspaces and `StagingLakehouseForDataflows` endpoints are excluded.
Discovery alone does not establish an endpoint's sync version.

## Saved resource information

![Saved workspace information panel with synthetic capacity, domain, identifiers and related endpoints](images/resource-inspector.png)

*The current inspector component with generated data. The panel describes saved
inventory, not live monitoring. Opening it does not start discovery or a check.*

## Dark appearance

![The same four-endpoint synthetic inventory in dark appearance with unchanged version counts](images/inventory-dark.png)

*The same fixture in dark appearance, selected through the actual **Theme
settings** menu in the app header. This changes presentation, not saved outcomes.*

[Previous: Discovery](discovery.md) | [Next: Version and preflight](version-preflight.md)
