# Upgrade and review migration results

Submit a confirmed whole-endpoint upgrade, review its automatically derived
technical outcome, and use optional operational follow-up when needed.

[Guide home](app-guide.md) | [Access and help](app-guide.md#access-and-help)

Use the in-app **Migration guide** for preparation and supported remediation.
Start with [Version and preflight](version-preflight.md) if readiness is not established.

The stepper and action panels emphasize the current stage and next action
without changing upgrade safeguards. All screenshots below show the current
UI with generated saved states. No live upgrade was submitted for these images.

## Step 3: Run upgrade

1. Confirm workspace **New metadata sync** is enabled. Creation defaults do not
   migrate existing endpoints. Run a successful version check and preflight.
2. Open **Run upgrade > Review and confirm upgrade**. Verify the workspace and
   endpoint, with copyable UUIDs under **Target details**. Confirm preflight,
   permissions, the maintenance window, and the recovery plan before selecting
   **Start upgrade**. This changes the **entire endpoint**, using the app owner's
   Fabric permissions. Merely opening a step or its confirmation dialog submits nothing.
3. If accepted asynchronously, progress is checked automatically after Fabric's
   retry interval while the endpoint remains open. Reloading retains the operation
   reference and resumes known pending tracking. **Check upgrade progress** remains
   available for manual recovery; progress checks retrieve the saved operation
   rather than submitting another upgrade.

![Step 3 showing V1 at the last check, two of two evaluated tables eligible, and the Ready to upgrade card with Review and confirm upgrade](images/upgrade-confirmation.png)

*This synthetic example shows the ready-to-upgrade screen, not the confirmation dialog. Both
evaluated tables are eligible; select **Review and confirm upgrade** to review
the change before submitting it.*

See [automatic tracking and its limits](version-preflight.md#api-results-and-automatic-tracking)
for retry intervals, session limits, and recovery behavior.

## Step 4: Migration results

1. **Migration results** opens automatically after the terminal result is
   saved, and the app rechecks the endpoint version. Inspect the migration
   outcome in **Results** and every table's
   version, errors, and last successful sync time. Endpoint V2 with V1 tables is
   partial, not complete. Missing or unknown table outcomes remain unresolved.
   Version labels use **Metadata Sync Version** for the endpoint and table results.
   Complete successful table outcomes plus a post-upgrade V2 observation show
   **Migration complete** automatically, without a human completion checkbox
   or an operational-validation requirement.
2. For partial or failed upgrades, investigate, remediate, and rerun preflight.
   Only then retry; Fabric retries tables not already on V2. Never resubmit an
   active or uncertain request. If no operation reference was returned, investigate
   through Fabric/support; the app deliberately blocks another submission.
3. **Retry verification** is available in Results when the automatic observation
   fails or remains inconclusive. **Recheck endpoint** remains secondary in
   **API details** for newer observations. Outside the app, consider synchronization,
   SQL schema visibility, agreed freshness, and downstream reports
   over the observation period. Investigate failures and repeat checks.
   **Operational follow-up** and **SQL monitoring** are supporting tabs, not
   migration-completion gates. Technical completion is not organizational acceptance.

![Migration results showing V2 confirmed, Migration complete, 36 upgraded tables, no failed or unresolved tables, and four supporting tabs](images/migration-complete.png)

*This synthetic saved result illustrates technical completion: V2 is confirmed
and all 36 expected tables have successful outcomes. The table page contains
the first 25 rows (cropped in the screenshot);
counts and completion cover the full result. No manual completion checkbox is
needed. **Operational follow-up** is optional and does not change this status.*

## Understand the technical outcome

| Technical status | Evidence | Next action |
| --- | --- | --- |
| Migration complete | V2 confirmed after the terminal upgrade; every expected table has a successful V2 outcome, with no missing, unresolved, or failed tables. | Review results; consider optional operational follow-up. |
| Migration partial | V2 confirmed, but at least one table failed, remained legacy, or has an unresolved/missing outcome. | Review affected tables, remediate, and rerun preflight before a controlled retry. |
| Migration failed | The terminal result and unsuccessful tables establish failure, with the endpoint confirmed still on V1. | Investigate the result and remediate before another assessed attempt. |
| Migration in progress | The upgrade or an active migration is still pending. | Keep the endpoint open for tracking; do not resubmit. |
| Outcome not confirmed | Required API evidence is unavailable, stale, contradictory, or unrecognized. A failed version request is not proof of migration failure. | Review API details and use the offered verification/progress recovery action. |

An existing V2 endpoint without recorded upgrade table outcomes is labeled
**V2 - Table outcomes not confirmed**, not complete. Manual table or operational
claims do not substitute for API outcome evidence. Missing expected names and
shorter result coverage than the preflight inventory prevent completion.

**A V2 label alone is not migration completion.** A version recheck is not a SQL
or consumer test. A sync timestamp alone does not establish freshness. The app
does not run remediation notebooks or update pipelines, and does not
self-certify external validation. Older manual evidence remains read-only and
does not become proof of an app-executed upgrade.

## Record optional operational follow-up

The automatic endpoint recheck is an API observation. The four optional operator records are
**Table results review**, **Synchronization and schema visibility**,
**Freshness and observation period**, and **Reports, queries, and downstream
consumers**. Receiving table results or opening their review does not confirm them.
Use the **Results** tab to inspect tables, then optionally open **Operational
follow-up > Record evidence**. Supply a reference covering every required table or consumer, optional
notes, and explicit operator confirmation; select **Save evidence**.

The app saves the signed-in operator ID and UTC timestamp in the existing shared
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

## SQL monitoring and API details

The **SQL monitoring** tab provides **Copy query** for
`SELECT * FROM sys.dm_db_external_tables_log_status;`. The guidance link is
secondary. A successful automatic or manual recheck does not force diagnostics
open. Upgrade and endpoint-version traces remain separately labeled and collapsed.

## Table coverage and saved-result recovery

The app supports up to 5,000 returned table rows, with a 1 MB saved-record limit.
Results render 25 rows per page by default; choose 50 or 100, or jump to the
first or last page. Counts and outcome filters cover the full response, and
search matches tables, findings, and details across every page. These controls
only change the view: they do not rerun preflight or submit an upgrade.
At 1,000 tables the default view has 40 pages, not 1,000 rendered rows.
If saving results fails, preserve the displayed evidence and investigate the
saved attempt; do not assume completion or submit again. Coordinate changes
across users and tabs: shared records are not an atomic operation lock. The app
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

API reference: [Upgrade](https://learn.microsoft.com/rest/api/fabric/sqlendpoint/items/upgrade-sql-endpoint-metadata-sync).

[Previous: Version and preflight](version-preflight.md) | [Next: Evidence](evidence.md)
