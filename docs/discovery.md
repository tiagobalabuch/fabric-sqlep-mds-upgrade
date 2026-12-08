# Discovery

Discover accessible Fabric SQL analytics endpoints, register missing existing
items, review findings, and inspect saved run history.

[Guide home](app-guide.md) | [Access and help](app-guide.md#access-and-help)

## Discover existing items

1. Open **Discovery** from the top navigation, or **Open discovery** from the overview.
2. Select **Rediscover environment**.
3. Review the scan summary, **Issues**, and **Run history**.
4. Return to **Migration overview** to explore the saved items.

The latest finished scan is emphasized above the **Issues** and **Run history**
views. Its status and scope describe that saved scan only. Active-task notices,
incomplete coverage, and errors stay visible; the visual treatment does not
change scan execution or issue recovery rules.

![Discovery page showing a completed SQL endpoint lookup and an earlier partial environment discovery in run history](images/discovery.png)

*Earlier-release appearance; the current theme and scan-summary styling differ.*

*Read the scope of each run. In this example, the latest endpoint lookup
completed, but the earlier environment discovery is **Partial**. A successful
lookup does not establish a complete environment inventory.*

Discovery saves automatically. You can navigate within the app while it runs.
Saved inventory, findings, and run history are shared by every signed-in app
user. A colleague opening the same deployment does not need to discover again
to see your saved data; reload to load the latest saved observations.
Keep the app open: closing the browser pauses work; reopen it to resume.
**Rediscover environment** scans the accessible environment, even if the previous
task looked up only one workspace.

A partial, failed, or stopped scan is **not a complete inventory**. Older saved
items can remain visible; check their observation times. Green **Discovery
succeeded** describes the scan, not migration readiness.

## Add a missing item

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

## Review issues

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

## Read and filter run history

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

## Inspect a run's operational audit

Expand a run to open its four detail views:

| View | What it establishes |
| --- | --- |
| **Overview** | Saved initiator ID, app-owner Fabric API identity, UTC lifecycle times, observed run duration, inventory-save evidence, and collection coverage. |
| **Activity** | Queuing, starting/resuming, page collection, enrichment, findings, saving, completion, stop requests, and archive/restore actions. Repeated runs retain a reference to their source run. |
| **API calls** | Individual server-recorded HTTP attempts, including retries, safe route, status, request ID, response duration, page number, returned count, and invocation correlation ID. |
| **Inventory changes** | First app observations, changed metadata fields, endpoints not observed by a completed workspace scan, and observations retained after incomplete scans. |

Coverage explains why, for example, 24 checked workspaces produce only 16
inventory workspaces: empty, personal, out-of-scope, staging-only, and failed
observations have separate counts. Counts describe unique resources, not HTTP
requests. Endpoint discovery, capacity enrichment, and domain enrichment can run
in parallel. Missing capacity/domain metadata is not proof of an HTTP 403.

**API calls** initially shows failures, retries, and unconfirmed attempts.
Choose **All API attempts** to include successful responses. Filter by stage or
search resource names/IDs, safe error codes, request IDs, or a full invocation
correlation ID. Grouping and counts apply to the displayed page; use the cursor
controls for later events. Details load when a run is expanded.
Active runs refresh every five seconds until a load error; **Refresh audit**
explicitly retries or refreshes the view.

An HTTP 200 means a response was received, not that every resource was parsed,
metadata was complete, or inventory was saved. Check collection activity and the
separate **Collected inventory saved** event. Response duration excludes audit
database writes and retry waits; it is not Fabric server execution time.

A request audit is saved before dispatch and updated after the response. An
**Unconfirmed** row does not establish dispatch, failure, cancellation, or
completion. A function invocation that did not return is recorded separately;
its correlated server attempts may still finish after a browser closes or a
stop is requested. Resume uses new invocation IDs and keeps earlier evidence.
Audit persistence failures are surfaced rather than silently continuing without
the required record. Inventory publication and audit writes are not one database
transaction: after an uncertain save, reload history and review recorded events
before repeating the run.

**Not observed** does not mean deleted in Fabric. Older inventory can remain,
especially for workspaces excluded from a new publication. A first observation
does not mean a resource was just created. Changes identify affected fields
without retaining full before/after provider bodies.

Historical runs explicitly state **Detailed API tracing was not collected for
this run**. Later archive or repeat actions do not retroactively create traces.
**Export run** includes all saved audit pages and the observation manifest when
one exists, even for failed runs without a manifest. See [Evidence](evidence.md).
These shared editable app records are an operational aid, not an immutable
compliance or platform audit log.

**Next:** [Understand the overview](overview.md) to filter and select your endpoints.
