# Discovery

Discover accessible Fabric SQL analytics endpoints, register missing existing
items, review findings, and inspect saved run history.

[Guide home](app-guide.md) | [Access and help](app-guide.md#access-and-help)

## Discover existing items

1. Open **Discovery** from the top navigation, or **Open discovery** from the overview.
2. Select **Rediscover environment**.
3. Review the scan summary, **Issues**, and **Run history**.
4. Return to **Migration overview** to explore the saved items.

![Discovery page showing a completed SQL endpoint lookup and an earlier partial environment discovery in run history](images/discovery.png)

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

**Next:** [Understand the overview](overview.md) to filter and select your endpoints.
