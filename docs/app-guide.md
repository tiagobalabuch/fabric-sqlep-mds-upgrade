# Using MD SyncLens

Use MD SyncLens to answer three questions: **What SQL endpoints do I have?
What needs attention? What evidence do I have for the migration?**

Open your organization's app link and sign in with your work account. Nothing
needs installing on your computer. If your organization has not deployed it,
follow [Install the app](../README.md#install-the-app).

**The app discovers inventory, checks versions, runs preflight, submits confirmed
upgrades, tracks operations, and saves table results.** These Fabric APIs are
**Preview**. Freshness and downstream acceptance still require external checks.
Fabric requests use the app owner's access, not your viewing identity.

## 1. Build your inventory

### Discover existing items

1. Open **Discovery** from the top navigation, or **Open discovery** from the overview.
2. Select **Rediscover environment**.
3. Review the scan summary, **Issues**, and **Run history**.
4. Return to **Migration overview** to explore the saved items.

Discovery saves automatically. You can navigate within the app while it runs.
Keep the app open: closing the browser pauses work; reopen it to resume.
**Rediscover environment** scans the accessible environment, even if the previous
task looked up only one workspace.

A partial, failed, or stopped scan is **not a complete inventory**. Older saved
items can remain visible; check their observation times. Green **Discovery
succeeded** describes the scan, not migration readiness.

### Add a missing item

Use **Add existing** to register a workspace or SQL endpoint by name or ID.
For an endpoint, include its parent Workspace ID when available. This registers
an existing item in the app; it does not create anything in Fabric.

Changes save when you leave a field or select **Add workspace** / **Add SQL endpoint**.
Wait for **Workspace added** / **SQL endpoint added**. Metadata discovery has
separate progress and errors; a saved registration does not mean discovery finished.

Follow the next action offered:

- **View discovery progress** while metadata is being looked up.
- **View SQL endpoints** for a workspace already in saved inventory.
- **Continue to version check** when the endpoint and workspace IDs are present.
  This opens the workflow; it does not run a check or upgrade.

## 2. Understand what was found

The overview has four summary cards. Select a card to filter endpoints; compact
sub-counts are independently selectable. V1 preflight counts belong to **Legacy · V1**,
and unchecked, unavailable/unverified, and in-progress counts belong to
**Version not confirmed**. Counts cover the current inventory scope across all
pages. V1 is amber; V2 is informational, not proof of validated migration.
Workspace rollups remain visible whether a group is expanded or collapsed.

### Check a targeted subset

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

In **Migration overview**, switch between **SQL endpoints**, **Workspaces**,
**Domains**, and **Capacities**. Search and filter to find your targets.

- The **Workspace** filter lists each workspace ID once, even when multiple
  saved registrations target it. Filtering does not merge or delete those records.
- Select an endpoint to open its migration workflow. For workspace details,
  open the workspace's **...** menu and select **View workspace details**.
  The workspace heading expands or collapses its endpoint list. Use
  **By workspace | Flat list** to change the layout without clearing filters.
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
- Collapsed workspace headers align endpoint-check summaries with **Sync status**.
  Their counts cover matching endpoints across pages; **+** indicates incomplete
  inventory. Capacity, provenance, and optional domain appear as secondary context.
- **Capacity details unavailable** means discovery could not retrieve capacity
  metadata, not that the capacity is down. Focus or hover over it for the explanation.
- **Last attempt** includes failed or unavailable version requests.
  Use the timestamp tooltip for the exact UTC time.
- **Incomplete inventory** means the saved endpoint count is not authoritative.

If an expected item is missing, check filters and discovery findings.
Personal workspaces and `StagingLakehouseForDataflows` endpoints are excluded.
Discovery alone does not establish an endpoint's sync version.

## 3. Review discovery findings

Open **Discovery > Issues** and inspect the affected workspace or resource.
Use **Group by** to organize the current page by resource or finding type.

| Action | What it does |
| --- | --- |
| Select a leading checkbox | Selects a finding for bulk acknowledgement; nothing is changed yet. |
| Acknowledge | Marks the finding reviewed. It does not fix or resolve the problem. |
| Record resolution | Saves your explanation of a resolution. It is user-reported closure, not proof of recovery. |

Investigate the cause, make any required changes outside the app, and rediscover.
Only a newer successful observation confirms recovery; a newer failure can reopen
the finding.

The **Issues** badge counts findings needing review across saved scans, not all
findings in the displayed scan. **No findings need review** can still leave
acknowledged findings unresolved; use **View all unresolved** to see them.
**No findings recorded for this scan** is different from **No findings match
your filters**. Reset filters appears only after you change them.

### Read and filter run history

Run titles use **Environment discovery**, **Workspace lookup**, and **SQL endpoint
lookup** consistently. **Lookup target** is the requested name or ID; **Run ID** is
the saved discovery record ID, not a separate correlation ID. Header copy buttons
do not expand the run. Expanded workspace and endpoint names come from resolved
inventory IDs; the original technical message remains available separately.

A dismissible **Source run** chip opens that exact saved run, including archives.
Other filters are paused and show the source view's unrestricted values. Clearing
the chip restores your previous filters. **Run history** counts all saved runs;
the toolbar separately reports source runs shown or runs on the current page,
not an invented filtered total.

All filter labels are stacked. **Date range** includes both selected UTC dates;
**Clear dates** preserves the other filters. **Archive run** is reversible, is
separate from export/repeat actions, and offers **Undo** after a successful write.
A scoped lookup cannot be repeated if its registration is unavailable.

## 4. Prepare and check an endpoint

Before changing anything, identify required tables, concurrent writers,
downstream consumers, responsible owners, and a maintenance window. Agree on
freshness, observation, acceptance, and recovery criteria.

Open the endpoint's **Migration workflow**:

1. In **Check version**, select **Check readiness**. The app saves this intent,
   checks the current version, and then runs preflight automatically when the
   version check succeeds and no migration or preflight is active or uncertain.
2. The stepper shows each phase separately. Ready preflight opens **Run upgrade**;
   blockers stay in **Run preflight** for remediation. No upgrade is submitted.
3. Inspect either saved result or open **API trace** for details. Individual
   rechecks and **Run preflight / Rerun preflight** remain available for recovery.

Use the prominent next action inside the result card after receiving a result:

- V1: **Review preflight** when an attempt is recorded, otherwise **Continue to preflight**.
- V2: **Review results**, including unresolved tables; V2 alone is not migration completion.
- Eligible preflight: **Review upgrade**, then review preparation and confirm
  the change explicitly. Continuing submits nothing.
- Blocked preflight: **Review blockers**, remediate outside the app, and rerun.
- A recorded upgrade: **Migration results** combines table outcomes and the
  automatic endpoint recheck in the fourth/final step. Its **Results** tab is
  the default; **Operational follow-up**, **SQL monitoring**, and **API details**
  are separate tabs.
  A saved pre-upgrade version check also points to these results, not a restarted
  preflight; an active or uncertain upgrade points to operation progress.

Successful rechecks sit beside the primary next action as secondary actions.
The stepper provides direct navigation without duplicate footer buttons.
Empty migration-status metadata is hidden; active migrations, failed or uncertain
attempts, and table failures remain visible. Successful historical attempts appear
inside the version API trace and are not evidence of current acceptance. Legacy V1 uses a neutral
result surface and amber version badge, not a migration-success signal.
Use collapsed API trace disclosures for diagnostics.
Steps remain freely browsable; neither navigation nor API receipt records human
review. The stepper summarizes the three API checkpoints and the automatic
technical outcome. Operational records do not block or change that outcome.

Main cards show state, essential counts, and the next action. Successful HTTP
statuses and exact UTC timestamps stay inside collapsed API traces; upgrade and
post-upgrade version reads have distinct trace labels. Failed or inconclusive
checks, missing coverage, retry countdowns, and save errors remain visible.
Unrequested checks say **Not checked**, not **Unknown**. **Check readiness** and
**Recheck readiness** retain the version-to-preflight automation; version-only
rechecks are labeled separately.

Select **Review and confirm upgrade** to open the confirmation dialog. Review the
endpoint and workspace, with copyable UUIDs under **Target details**, then confirm
preflight, permissions, the maintenance window, and the recovery plan before
selecting **Start upgrade**. The scope remains the entire endpoint and execution
uses the app owner's Fabric permissions.

Completed steps summarize saved evidence: the version at its last check,
eligible/evaluated preflight counts (marked as before upgrade when applicable),
complete V2 table-result counts, and the technical migration status. Only a
successful upgrade with complete expected table coverage and a successful
post-upgrade V2 observation receives **Migration complete**. Partial, missing,
and unknown outcomes do not count as success.

| Technical status | Evidence |
| --- | --- |
| Migration complete | V2 confirmed after the terminal upgrade; every expected table has a successful V2 outcome, with no missing, unresolved, or failed tables. |
| Migration partial | V2 confirmed, but at least one table failed, remained legacy, or has an unresolved/missing outcome. |
| Migration failed | The terminal result and unsuccessful tables establish failure, with the endpoint confirmed still on V1. |
| Migration in progress | The upgrade or an active migration is still pending. |
| Outcome not confirmed | Required API evidence is unavailable, stale, contradictory, or unrecognized. A failed version request is not proof of migration failure. |

An existing V2 endpoint without recorded upgrade table outcomes is labeled
**V2 - Table outcomes not confirmed**, not complete. Manual table or operational
claims do not substitute for API outcome evidence. Missing expected names and
shorter result coverage than the preflight inventory prevent completion.

API diagnostics omit absent optional request IDs and retry intervals, retaining
an explicitly returned zero. Matching target IDs are not repeated below the
persistent context; different request targets remain visible with a warning.
API method labels, full URLs, and operation IDs have copy controls. Missing
operation references remain explicit when tracking is needed.
**Observed elapsed** and **Result received after** measure submission to the last
observation, including polling delays, not server execution duration.
Static explanations live in the collapsed **About this trace** disclosure.

| Result | What to do |
| --- | --- |
| Not checked | Run the appropriate check before making a decision. |
| API not available / 404 | Check workspace and endpoint IDs, owner access, and API availability for the target. |
| Response not yet supported | The response does not match the supported contract. Investigate; it is not passing evidence. |
| Failed or access denied | Review the trace and ask your administrator to check access or the reported error. |
| Pending | Keep the endpoint open. The app checks the saved preflight or upgrade operation automatically after Fabric's retry interval, saves each observation, and displays the result when complete. No additional submission is made. |
| Uncertain or automatic checks paused | Review the error or trace, then use **Check assessment progress** or **Check upgrade progress** for the saved operation. Do not submit again while its outcome is unresolved. |

Automatic preflight and upgrade tracking run while that endpoint is open, including its
other tabs and workflow steps. It pauses during edits, saves, or other operations
and stops when you leave the endpoint, receive an error or terminal result, or
reach 10 minutes or 60 automatic checks in the tracking session. Reopening a
saved pending endpoint resumes tracking; after a session limit, manual progress
checks remain available. Tracking never submits a new preflight or upgrade.
The countdown honors the last returned **Retry-After** value; when absent, the
app uses a 10-second fallback, with a minimum one-second scheduling delay.
Only saved pending operations with valid operation IDs are automatically polled.
Uncertain outcomes require investigation or a manual GET progress check.
Readiness started through **Check readiness** advances to upgrade only after a
successful ready preflight; blockers remain visible in preflight. A terminal
upgrade result opens **Migration results** and automatically requests one
current endpoint-version observation after Fabric's retry interval. Saved
post-result attempts prevent duplicate reads on reopening, including failed reads.
An unfinished readiness sequence or missing post-upgrade read resumes when the
saved endpoint's workflow is reopened. Switching endpoints or leaving the workflow
cancels scheduled new checks; active pending operations retain their saved references.
Known HTTP 429 version reads from these sequences retry after **Retry-After**
(10 seconds when absent), with the same 10-minute/60-check budget and no overlapping
calls. Authentication, permission, unknown, and unclassified failures require
manual recovery. Failed/uncertain saves pause all automatic follow-on work.
No automatic action submits an upgrade, records human review, or accepts
external validation.

Completed preflight results show one outcome card with **Evaluated**, **Eligible**,
and **Blockers**. Blocking tables show their corrective actions separately.
**API trace details** stays collapsed by default and retains the HTTP status,
request and operation references, timestamps, and result API URL.

If an earlier app release recorded **unexpected result location**, update the app
and select **Check assessment progress** for the existing operation. You do not
need to submit a new preflight.

Completed operation results are retrieved through the canonical Fabric API using
the saved operation ID, even when Fabric advertises a regional result URL.

Preflight returns **evaluated and eligible counts plus blockers**, not a list of
eligible table names. The app does not invent passing rows. Compare the counts
with your expected inventory, resolve blockers using supported procedures, and
**rerun preflight after remediation**. Zero evaluated tables is not upgrade readiness.

Blockers can contain the documented `correctiveAction` or a returned `error`
with `errorCode` and `message`. Both are retained. An error-only blocker is a
failed table finding, not an unsupported assessment; the app does not invent
a corrective action. Open its details for the error code and supported
remediation guidance. A multipart-checkpoint finding requires remediation in the
managing runtime, followed by a new preflight.

If a previous release recorded **Response not yet supported** for a preflight
with a saved operation ID, update the app and select **Check assessment progress**
to retrieve that result again. Do not submit another preflight merely to recover
the result.

## 5. Upgrade and review migration results

Use the in-app **Migration guide** for preparation and supported remediation:

1. Confirm workspace **New metadata sync** is enabled. Creation defaults do not
   migrate existing endpoints. Run a successful version check and preflight.
2. Open **Run upgrade > Review and confirm upgrade**. Verify the workspace and endpoint,
   acknowledge the maintenance window and recovery plan, and select **Start
   upgrade**. This changes the **entire endpoint**, using the app owner's permissions.
   Merely opening a step or its confirmation dialog submits nothing.
3. If accepted asynchronously, progress is checked automatically after Fabric's
   retry interval while the endpoint remains open. Reloading retains the operation
   reference and resumes known pending tracking. **Check upgrade progress** remains
   available for manual recovery; progress checks retrieve the saved operation
   rather than submitting another upgrade.
4. **Migration results** opens automatically after the terminal result is
   saved. Inspect the migration outcome and every table's
   version, errors, and last successful sync time. Endpoint V2 with V1 tables is
   partial, not complete. Missing or unknown table outcomes remain unresolved.
   Version labels use **Metadata Sync Version** for the endpoint and table results.
   Complete successful table outcomes plus a post-upgrade V2 observation show
   **Migration complete** automatically, without a human completion checkbox
   or an operational-validation requirement.
5. For partial or failed upgrades, investigate, remediate, and rerun preflight.
   Only then retry; Fabric retries tables not already on V2. Never resubmit an
   active or uncertain request. If no operation reference was returned, investigate
   through Fabric/support; the app deliberately blocks another submission.
6. The app automatically rechecks the endpoint version after the saved upgrade
   result. **Retry verification** is available in Results when the observation
   fails or remains inconclusive. **Recheck endpoint** remains secondary in
   **API details** for newer observations. Outside the app, consider synchronization,
   SQL schema visibility, agreed freshness, and downstream reports
   over the observation period. Investigate failures and repeat checks.
   **Operational follow-up** and **SQL monitoring** are supporting tabs, not
   migration-completion gates. Technical completion is not organizational acceptance.

**A V2 label alone is not migration completion.** A version recheck is not a SQL
or consumer test. A sync timestamp alone does not establish freshness. The app
does not run remediation notebooks or update pipelines, and does not
self-certify external validation. Older manual evidence remains read-only and
does not become proof of an app-executed upgrade.

### Record optional operational follow-up

The automatic endpoint recheck is an API observation. The four optional operator records are
**Table results review**, **Synchronization and schema visibility**,
**Freshness and observation period**, and **Reports, queries, and downstream
consumers**. Receiving table results or opening their review does not confirm them.
Use the **Results** tab to inspect tables, then optionally open **Operational
follow-up > Record evidence**. Supply a reference covering every required table or consumer, optional
notes, and explicit operator confirmation; select **Save evidence**.

The app saves the signed-in operator ID and UTC timestamp in the existing private
migration snapshot and records the change in item history. A saved manual check is
**Operator-confirmed**, never API-verified. Save failures retain form entries,
show an error, and pause writes; reload and review saved evidence before retrying
an uncertain write. You can edit evidence or clear confirmation to reopen a check.

Confirmation requires successful, complete V2 table results; external checks
also require a successful V2 status read after the upgrade result. Evidence is
bound to the endpoint, request/operation reference, result observation, and exact
table inventory. Earlier scopes remain retained but do not count. A further
healthy version recheck alone does not invalidate the matching evidence.
Changing any of the four checks resets dependent acceptance and pipeline
confirmations; item history retains the change records.

**Acceptance and pipeline notes** is separate from technical migration completion. Optionally record
your organization's external acceptance reference only after the API recheck and
all four operator checks. Record pipeline review and end-to-end tests only after
that external acceptance is recorded. If no pipelines apply, retain evidence
explaining why. These records do not execute acceptance, cutover, SQL checks, or
pipeline changes and do not change API-derived verification or table statuses.
Retain up to 50 result/inventory scopes within the existing 1 MB record limit.

The **SQL monitoring** tab provides **Copy query** for
`SELECT * FROM sys.dm_db_external_tables_log_status;`. The guidance link is
secondary. A successful automatic or manual recheck does not force diagnostics
open. Upgrade and endpoint-version traces remain separately labeled and collapsed.

The app supports up to 5,000 returned table rows, with a 1 MB saved-record limit.
Results render 25 rows per page by default; choose 50 or 100, or jump to the
first or last page. Counts and outcome filters cover the full response, and
search matches tables, findings, and details across every page. These controls
only change the view: they do not rerun preflight or submit an upgrade.
At 1,000 tables the default view has 40 pages, not 1,000 rendered rows.
If saving results fails, preserve the displayed evidence and investigate the
saved attempt; do not assume completion or submit again. Coordinate changes
across users and tabs: private records are not a shared operation lock. The app
also checks Fabric for an active migration immediately before submission.

Fabric can return known migration outcomes with different casing, such as
`succeeded`. The app preserves the returned value but recognizes its meaning
consistently. Reloading an older saved successful result corrects the derived
unknown operation state without another upgrade request. The version API also
accepts the observed last-attempt fields `sourceVersion`, `targetVersion`,
`status`, and `completedAt` alongside their documented names.
Genuinely unknown outcomes remain unresolved and cannot authorize another
submission.

Preflight is paused only while an upgrade is active or its outcome is genuinely
uncertain. **View upgrade progress** takes you directly to the saved operation;
progress checks use GET rather than submitting another upgrade. A completed
upgrade does not trigger this warning. Its earlier preflight remains readiness
history, not proof of current synchronization or consumer validation.

API references: [Check version](https://learn.microsoft.com/rest/api/fabric/sqlendpoint/items/get-sql-endpoint-metadata-sync-migration-status),
[Preflight](https://learn.microsoft.com/rest/api/fabric/sqlendpoint/items/preflight-sql-endpoint-metadata-sync-upgrade),
[Upgrade](https://learn.microsoft.com/rest/api/fabric/sqlendpoint/items/upgrade-sql-endpoint-metadata-sync).

## 6. Keep and share evidence

Open an item's **Item history** to review saved events and API attempts.
Use **Copy evidence summary** or **Download JSON** for all history or the filtered
activities. Review exports before sharing: they can contain identifiers and messages.

Changes save automatically. If saving fails or the outcome is uncertain, review
the saved record before continuing. Avoid editing one record in multiple tabs.
History is supporting evidence, **not an immutable audit log** or proof that an
operation is still running. Never store credentials, tokens, or confidential raw responses.

## 7. Maintain the inventory

Rediscover when the environment changes and review new findings.
To remove an item from the app:

- For an endpoint, use its trash action or **Remove** on its detail page.
- For a workspace, use **Workspace actions** (the three-dot menu) or **Remove**
  on its detail page.

Confirm the named item. **Actual Fabric workspaces and SQL endpoints are not
deleted or changed.** App migration records and evidence are permanently removed;
workspace removal includes its associated saved endpoint registrations.
Export evidence first if needed.

Discovery history remains. Rediscovery can add the resource back, but not its
deleted evidence. Removal is unavailable during discovery or another operation.
If removal fails or is uncertain, review the refreshed inventory and error before retrying.

## Access and help

Discovery uses the **app owner's identity**, not each viewer's. Administrators
must share only with approved users. Saved records are private to each signed-in
user, not team-shared records.

For support, open **MD SyncLens Help** in the release footer and select
**Copy support details**. It copies app/build information, not inventory or credentials.

- [Installation and updates](../README.md#install-the-app)
- [Deployment and permissions](deployment.md)
- [Microsoft's metadata sync guidance](https://learn.microsoft.com/fabric/data-engineering/sql-analytics-endpoint-metadata-sync)
