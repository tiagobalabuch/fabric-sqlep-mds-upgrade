# Check version and run preflight

Assess an endpoint before changing it. The app can chain a version check into
read-only preflight; an upgrade still requires explicit confirmation.

[Guide home](app-guide.md) | [Access and help](app-guide.md#access-and-help)

All screenshots on this page show the current UI with generated saved states,
not live version checks or preflight requests.

## Prepare the assessment

Before changing anything, identify required tables, concurrent writers,
downstream consumers, responsible owners, and a maintenance window. Agree on
freshness, observation, acceptance, and recovery criteria.

## Step 1: Check version

Open the endpoint's **Migration workflow**:

The selected step has a teal signal line and a short explanation of its purpose.
The **Next action** area separates the recommended navigation/action from
supporting diagnostics. Step navigation itself does not run an operation.

1. In **Check version**, select **Check readiness**. The app saves this intent,
   checks the current version, and then runs preflight automatically when the
   version check succeeds and no migration or preflight is active or uncertain.
2. The stepper shows each phase separately. Ready preflight opens **Run upgrade**;
   blockers stay in **Run preflight** for remediation. No upgrade is submitted.
3. Inspect either saved result or open **API trace** for details. Individual
   rechecks and **Run preflight / Rerun preflight** remain available for recovery.

![Initial Check version step showing Not checked, the Check readiness button, and collapsed API trace details](images/check-version.png)

*This generated example is the starting state, not a successful version check. **Check readiness**
begins the version-to-preflight sequence; it does not submit an upgrade.*

## Step 2: Run preflight

Preflight returns evaluated and eligible counts plus blocking-table findings.
Compare them with your expected inventory before deciding whether to continue.

### Eligible table counts

![Saved preflight result showing 36 evaluated tables, 36 eligible tables, no blockers, and a completed migration in the stepper](images/preflight-ready.png)

*All 36 evaluated tables are eligible in this synthetic saved assessment. It
illustrates an **already completed upgrade**: the stepper says **Migration complete**,
so the action is **Review results**. For a new V1 upgrade, a ready assessment
offers **Review upgrade** instead. Do not repeat an upgrade just to match this image.*

### Blockers need attention

![Blocked preflight result showing eight evaluated tables, seven eligible tables, one blocker, and Review blockers and Rerun preflight actions](images/preflight-blocked.png)

*Seven eligible tables out of eight is not readiness for the entire endpoint.
Select **Review blockers**, use a supported remediation procedure outside the
app, and select **Rerun preflight** before considering an upgrade.*

Completed preflight results show one outcome card with **Evaluated**, **Eligible**,
and **Blockers**. Blocking tables show their corrective actions separately.
Expand a table's details for its **Finding**, **Recorded evidence** when
available, and supported remediation guidance. Missing evidence is not invented.
**API trace details** stays collapsed by default and retains the HTTP status,
request and operation references, timestamps, and result API URL.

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

## Choose the next action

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
The synthetic screenshots illustrate these evidence distinctions without
submitting an assessment.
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

For whole-endpoint confirmation, continue to [Step 3: Run upgrade](upgrade-results.md#step-3-run-upgrade).

Completed steps summarize saved evidence: the version at its last check,
eligible/evaluated preflight counts (marked as before upgrade when applicable),
complete V2 table-result counts, and the technical migration status. Only a
successful upgrade with complete expected table coverage and a successful
post-upgrade V2 observation receives **Migration complete**. Partial, missing,
and unknown outcomes do not count as success.

## API results and automatic tracking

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
| Uncertain or automatic checks paused | Use **Check assessment progress** or **Check upgrade progress** when an operation ID was saved. For preflight without an ID, **Run preflight** starts a new assessment. Uncertain upgrades remain blocked from resubmission. |

Automatic preflight and upgrade tracking run while that endpoint is open, including its
other tabs and workflow steps. It pauses during edits, saves, or other operations
and stops when you leave the endpoint, receive an error or terminal result, or
reach 10 minutes or 60 automatic checks in the tracking session. Reopening a
saved pending endpoint resumes tracking; after a session limit, manual progress
checks remain available. Tracking never submits a new preflight or upgrade.
The countdown honors the last returned **Retry-After** value; when absent, the
app uses a 10-second fallback, with a minimum one-second scheduling delay.
Only saved pending operations with valid operation IDs are automatically polled.
Uncertain outcomes with saved operation IDs use a manual GET progress check.
Preflight without an operation ID can be retried explicitly as described below.
When an operation reports `Failed`, the app retains Fabric's error code and
message in the saved attempt and API trace. The preflight error card also shows
those details without requiring the trace to be expanded. An HTTP 200 operation
status response is not a successful assessment when its body reports failure.
If Fabric marks the error non-retriable, resolve its cause before submitting a
new request; automatic polling stops at the failed outcome. For example,
`AdalRefreshTokenException` can require the warehouse owner to sign in again
or an authorized administrator to use takeover, as directed by Fabric. Signing
back into MD SyncLens alone does not establish that the owner's token is refreshed.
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

## Recover results saved by earlier releases

### Retry an untrackable preflight

When preflight has no saved operation ID and its outcome is unresolved, choose
**Run preflight** in **Next action** to start a new assessment directly. No
recovery dialog, investigation note, or acknowledgement is required. The app
automatically saves the previous attempt, operator identity, retry time, and new
request in **Item history** before submitting. Reloading does not retry it.
The original outcome is retained, not relabeled as failed or cancelled. A new
assessment may duplicate an earlier assessment; technical details stay in the
collapsed API trace.

Fabric normally supplies the operation ID in `x-ms-operation-id` or `Location`,
even when the HTTP 202 response body is empty or `null`. The app captures and
saves it automatically, then tracks pending operations using GET. A saved ID
offers **Check assessment progress**, not another POST. Missing historical
headers cannot be reconstructed from an empty response body.

Active or uncertain upgrades still block preflight; this retry path never
unlocks an uncertain upgrade. Duplicate clicks are blocked while a request or
save is active. If saving the retry history fails, no new assessment is
submitted and actions remain paused until the saved state is reviewed.
The retry explicitly reads the saved snapshot ID before writing and again
before publishing. Each save publishes a new snapshot ID; a changed or missing
revision requires a reload. Timestamp representations are not used as revision
identifiers. These checks are not a distributed lock; coordinate
work across browser sessions. Recovery evidence saved by earlier releases
remains readable in history and exports.

If an earlier app release recorded **unexpected result location**, update the app
and select **Check assessment progress** for the existing operation. You do not
need to submit a new preflight.

Completed operation results are retrieved through the canonical Fabric API using
the saved operation ID, even when Fabric advertises a regional result URL.

If a previous release recorded **Response not yet supported** for a preflight
with a saved operation ID, update the app and select **Check assessment progress**
to retrieve that result again. Do not submit another preflight merely to recover
the result.

API references: [Check version](https://learn.microsoft.com/rest/api/fabric/sqlendpoint/items/get-sql-endpoint-metadata-sync-migration-status)
and [Preflight](https://learn.microsoft.com/rest/api/fabric/sqlendpoint/items/preflight-sql-endpoint-metadata-sync-upgrade).

[Previous: Overview](overview.md) | [Next: Upgrade and results](upgrade-results.md)
