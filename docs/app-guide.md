# Using MD SyncLens

Open your organization's app link and sign in with your Microsoft account.
Need to install it first? Follow the [installation quick start](../README.md#install-the-app).

**Available today:** discover SQL analytics endpoints, send version/preflight
checks, and keep their traces and history.
**Not yet available:** running upgrades or verifying their results. Automatic
version and readiness interpretation awaits the confirmed API contract; a
successful request alone is not a verified assessment.

## 1. Discover your endpoints

1. From **Migration overview**, select **Open Discovery**.
2. Select **Rediscover environment** and keep the app open while it scans.
3. Review **Issues** and **Run history**, then return to **Migration overview**.

Discovery saves automatically. You can move between app pages while it runs.
Closing the browser pauses work; reopen the app to resume it.
A partial, failed, or stopped scan is **not a complete inventory**. Older saved
items may remain visible, so check their last observation time.

**Rediscover environment** scans the accessible environment, even when the last
finished task was a single-workspace lookup. The scan summary shows a returned
workspace name when its exact ID exists in saved inventory; IDs remain copyable.
Green **Discovery succeeded** describes discovery only, not migration readiness.

In **Issues**, leading checkboxes select findings for bulk acknowledgement.
**Acknowledge** marks a review; **Record resolution** requires a reason and saves
user-reported closure, not proof of recovery. Use **Group by** to switch between
individual workspace/resource rows and finding-type groups on the current page.
The Issues badge counts findings needing review across saved scans, not all
findings in the displayed scan. Empty states distinguish confirmed empty scopes,
no review needed, and filter exclusions. Reset filters appears only after changes.

## 2. Review the inventory

- Use **SQL endpoints**, **Workspaces**, **Domains**, and **Capacities** to explore.
- Search or filter to narrow the list. Select an endpoint to see its details.
- Version scorecards and the Status filter share the same selection; entity
  tabs still switch between SQL endpoints, workspaces, domains, and capacities.
  The three unconfirmed-version cards are a breakdown of the parent total,
  not additional endpoints.
- Workspace groups keep **Workspace details** visible. Use **Workspace actions**
  (the three-dot control) for **Open in Fabric** or app-only workspace removal.
  **Collapse all** applies to groups on the current page; **Expand all** restores
  collapsed groups. Page-size selection appears only in the footer for lists
  larger than 25 items, even if a selected 50-row page fits the current results.
- Workspace details show returned region/SKU metadata and how the item was
  added: **Added manually** or **Discovered**. This origin does not establish
  metadata freshness or migration readiness.
  The scoped **SQL endpoints** list has one count (matching/total when filtered),
  a combined search/status/sort toolbar, and one pagination bar only when needed.
  **Last check attempt** includes failed or unavailable version requests, not
  just successful checks. Exact UTC times remain available on timestamps.
  **Incomplete inventory** means the saved endpoint count is not authoritative.
- If an expected item is missing, check filters and discovery findings.
  Personal workspaces and `StagingLakehouseForDataflows` endpoints are excluded.
- To register an existing item yourself, use **Add existing** and enter its name
  or ID. This does not create a workspace or endpoint in Fabric.
  The add-item page contains identity fields only; endpoint registrations also
  accept the parent Workspace ID. Planning fields and revision notes are not
  part of registration. The empty overview offers **Go to Discovery** or points
  to **Add existing**, without a marketing banner.
  Changes save when you leave a field, or when you select **Add workspace** /
  **Add SQL endpoint**. A persistent **Workspace added** / **SQL endpoint added**
  confirmation distinguishes saving from metadata discovery. Discovery progress
  and queue failures are reported separately.
- After adding, select **View discovery progress** while resolving metadata,
  **View SQL endpoints** for a workspace already in saved inventory, or
  **Continue to version check** when both endpoint and workspace IDs are present.
  Continuing does not run a version check or submit an upgrade.
- To remove saved app data, use the trash action beside a SQL endpoint or
  workspace, or **Remove** on its detail page. Confirm the named
  item before removal. Removing a workspace also removes its associated saved
  SQL endpoint registrations. Saved migration records and their evidence are
  permanently deleted; export evidence first if needed.
  **No actual Fabric workspace or SQL endpoint is deleted or modified.**
  Discovery history is retained, and rediscovery can add existing Fabric
  resources back without restoring deleted migration evidence.
  Removal is unavailable while discovery or another operation is active.
  If removal fails or its outcome is uncertain, review the refreshed inventory
  and the error before explicitly retrying; do not assume nothing was removed.

Discovery does not establish an endpoint's sync version or migration readiness.
Acknowledging an issue marks it reviewed; it does not fix the underlying problem.
Reporting a finding as resolved does not prove that discovery has observed recovery.

## 3. Check an endpoint

Open the endpoint's **Migration workflow**:

1. In **Check version**, select **Check Version**.
2. In **Run preflight**, select **Run preflight**.
3. Read the outcome and open **API trace** for errors or request details.

| Result | What it means |
| --- | --- |
| Not checked | No check has been recorded. |
| API not available / 404 | The API is unavailable for that target; no version or readiness is established. |
| Unverified | The response cannot be interpreted reliably. Do not treat it as success. |
| Failed or access denied | Review the trace and ask your administrator to check access or the reported error. |
| Pending or uncertain | Check the recorded operation before retrying. Do not resubmit an uncertain preflight request. |

The workflow also shows **Run upgrade**, **Review results**, and **Validate**.
Upgrade execution is disabled pending API integration. Browsing these steps
does not run an upgrade or mark work complete. A version recheck is not a SQL
or consumer test, and a **V2** label alone does not prove migration completion.
Use the in-app **Migration guide** for preparation, blocker guidance, and
validation activities performed outside the app.

## 4. Review and share evidence

Open an item's **Item history** to review saved events and API attempts.
Use **Copy evidence summary** or **Download JSON** to share all history or the
filtered activities. Review the contents before sharing; exports can include
target identifiers and saved messages.

Changes save automatically. If you see a save error or an uncertain outcome,
review the saved record before continuing. Avoid editing the same record from
multiple tabs. History is supporting evidence, **not an immutable audit log**
or proof that an operation is still running.

## 5. Know who can see what

- Discovery uses the **app owner's identity**, not each viewer's. Administrators
  should share the app only with people allowed to see that owner's inventory.
- Saved records are private to each signed-in user, not team-shared records.
- Never put credentials, access tokens, or confidential raw responses in evidence.
- The app does not modify Fabric tables, run notebooks, or change pipelines.

## Get help

Open **MD SyncLens Help** from the app's release footer and select
**Copy support details** to share the app version and build information with
your administrator. That copy action does not include inventory or credentials.

- [Setup, permissions, and troubleshooting](deployment.md)
- [Microsoft's metadata sync guidance](https://learn.microsoft.com/fabric/data-engineering/sql-analytics-endpoint-metadata-sync)
