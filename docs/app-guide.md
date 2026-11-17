# Using MD SyncLens

Use MD SyncLens to answer three questions: **What SQL endpoints do I have?
What needs attention? What evidence do I have for the migration?**

Open your organization's app link and sign in with your work account. Nothing
needs installing on your computer. If your organization has not deployed it,
follow [Install the app](../README.md#install-the-app).

**Today, the app discovers inventory, sends version/preflight requests, and saves
history. It does not submit upgrades or automatically verify their results.**
Unverified responses are not proof of readiness or successful migration.

## 1. Build your inventory

### Discover existing items

1. Open **Discovery** from the top navigation, or **Open Discovery** from the overview.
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

In **Migration overview**, switch between **SQL endpoints**, **Workspaces**,
**Domains**, and **Capacities**. Search and filter to find your targets.

- Select an endpoint to open its migration workflow, or **Workspace details**
  to review a workspace and its endpoints.
- Version scorecards and the **Status** filter control the same endpoint list.
  The unconfirmed-version breakdown is part of its parent total, not extra endpoints.
- **Added manually** / **Discovered** describes how an item entered the app.
  It does not establish freshness or readiness.
- **Last check attempt** includes failed or unavailable version requests.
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

## 4. Prepare and check an endpoint

Before changing anything, identify required tables, concurrent writers,
downstream consumers, responsible owners, and a maintenance window. Agree on
freshness, observation, acceptance, and recovery criteria.

Open the endpoint's **Migration workflow**:

1. In **Check version**, select **Check Version**.
2. In **Run preflight**, select **Run preflight**.
3. Review the outcome and open **API trace** for request details or errors.

| Result | What to do |
| --- | --- |
| Not checked | Run the appropriate check before making a decision. |
| API not available / 404 | Confirm API availability for the target. No version or readiness is established. |
| Unverified | Do not treat the response as success; automatic interpretation awaits a confirmed API contract. |
| Failed or access denied | Review the trace and ask your administrator to check access or the reported error. |
| Pending or uncertain | Check the recorded operation before retrying. Do not resubmit an uncertain preflight request. |

Reconcile assessment results with your expected tables. A missing table is not
a successful result. Resolve blockers using supported procedures and **rerun
preflight after remediation**.

## 5. Carry out and validate the migration

Use the in-app **Migration guide** for the six-step migration process and
Microsoft's linked procedures. The workflow shows **Run upgrade**, **Review
results**, and **Validate**, but upgrade execution and result verification remain
disabled pending API integration. Opening a step does not run it or mark it complete.

Until that integration is available, perform these activities through the
supported tools outside the app:

1. Confirm workspace **New metadata sync** is enabled. Creation defaults do not
   migrate existing endpoints.
2. After readiness checks pass, submit the upgrade and retain its operation reference.
3. Wait for the operation to finish. Do not submit another request while it is running.
4. Resolve partial upgrades and validate **every required table**.
5. Confirm synchronization, agreed freshness, downstream reports, and pipelines
   over the planned observation period. Investigate failures and repeat checks.

**A V2 label alone is not migration completion.** A version recheck is not a SQL
or consumer test. The app does not modify tables, run notebooks, or update pipelines.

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
