# MD SyncLens - Fabric SQL endpoint migration

An authenticated Rayfin Fabric app for inventory, traceability, and evidence-based
acceptance of SQL analytics endpoint metadata sync upgrades.

## Execution boundary

**Live inventory, version checks, and preflight; prepared app-led upgrade flow.**
The supplied notebooks remain reference material, not the execution path for the
new workflow. The app discovers workspaces, SQL endpoints, capacity information, and
tags through read-only Fabric REST APIs, and invokes the version GET and preflight
POST actions without modifying endpoint tables. It does not execute Python, submit
upgrades, poll upgrade operations, remediate Delta tables, or modify pipelines.

## Live endpoint inventory

MD SyncLens uses one responsive application header for Inventory, Migration guide,
theme, and Help. There is no app sidebar or duplicate mobile navigation.
The table-level validation reminder and external playbook link are behind Help,
which closes with Escape or its Close button and dismisses when navigating;
no promotional banner competes with the inventory.

The app opens directly on **Migration overview**. Its compact header provides
**Open Discovery** and an **Add existing** menu for Workspace / SQL endpoint.
Select **Rediscover** on Discovery for the first scan or to update it. Discovery follows
workspace and SQL endpoint pagination, includes endpoints in nested folders,
and shows workspace tags and assigned capacity name, SKU, region, state, and ID.
Only workspaces with at least one relevant SQL endpoint appear in the inventory.
Explicitly registered workspaces may also appear with no endpoints.
Personal workspaces (including **My Workspace**) are skipped. Endpoint names
starting with **StagingLakehouseForDataflows** are excluded case-insensitively;
workspaces containing only those endpoints are omitted. Workspace scan failures
remain visible in **Discovery Issues** and the discovery trace, not mistaken for empty
workspaces.
Manual and auto-discovered entries share this one inventory; there is no separate
registered-inventory page. **Manual** / **Auto** badges
identify how an entry was added, independently of whether migration tracking has
started. Manual origin is preserved after background enrichment. Older saved
registrations without a mode are treated as Manual. Matching verified workspace
and endpoint IDs (including successful registration lookups) link to the existing
discovered entry rather than displaying a second copy. An endpoint ID without a
workspace also links immediately when exactly one inventoried workspace owns it;
ambiguous IDs never guess a parent. Unresolved entries remain
visible in the same searchable, paginated inventory, with lookup status and
**View migration** and **Collect info** for unresolved identifiers. Workspace registrations
also offer **Collect info** in the Workspaces table.
Search endpoints, workspaces, domains, or IDs and filter by domain, workspace or migration status.
Domain, workspace, status, capacity, and tag filters share one aligned, wrapping
white toolbar with inline labels; available filters are visible without a More filters toggle.
The domain filter appears only when meaningful options exist.
Dropdown searches open as overlays without shifting the toolbar baseline.
Status uses the same compact searchable dropdown as the other filters instead
of a native select sized to its longest option.
**Rediscover** is the primary filled action; registration buttons remain secondary.
On phones, the counted navigation strip scrolls horizontally, the two
**Add existing** actions share a compact row, and **Rediscover** spans the next
row. The grouping switch becomes an accessible labeled icon without hiding filters.

The default groups SQL endpoints by workspace, initially expanded. Workspace
headers show domain context, matching endpoint counts, capacity name/SKU, region,
capacity state, origin, and **Details**, without repeating a Workspace column
on every endpoint. **Flat list** remains available through the grouping switch.
Internal navigation uses right arrows; the workspace's external-link icon
explicitly opens Fabric in a separate tab with an accessible label and tooltip.
Indented endpoint rows have SQL icons and a subtle parent-child guide.
Endpoint columns align across cards beneath one visible sticky column heading strip.
The overview uses natural page scrolling rather than a nested capped list;
accessible headers remain on each workspace table.
Counts span all filtered pages; collapsing a group does not change its inventory
or migration evidence. The 25-endpoint page bound is preserved. Endpoint IDs
are absent from inventory rows but remain searchable and available in item details,
with full identifiers in details, full tooltips, and accessible copy actions;
clipboard failures are surfaced explicitly. Uniform endpoint origin
is shown once on the workspace header; mixed groups retain per-endpoint badges.
Collapsed workspace summaries distinguish checks not started, unavailable or failed,
upgrade/validation follow-up, and unread evidence across the filtered workspace.
Expanded groups leave those explanations to their individual endpoint rows.
Capacity metadata sits beneath workspace names; actions have their own header area.
On narrow screens, endpoint fields stack with labels and visible actions instead
of forcing a horizontally scrolling desktop table. Wide-screen headings and rows
share column widths.
The **Status** filter separates V1, V2, verified, not checked, unavailable checks,
unverified checks, and migration follow-up, with a visible matching endpoint count
and **Reset filters** beside the filters only when filters are active. Unchecked endpoints and failed API checks are not automatically
classified as failed migrations. Discovery and capacity findings retain explicit row reasons.
V2 alone is never migration complete. Loading evidence is not counted as unchecked;
status filtering reads all scoped tracked records and reports incomplete results.
Unknown last-check dates say **Not checked** instead of an unlabeled dash.
Inventory **Check Version** buttons have a tinted hover treatment separate from
workflow actions; saved-operation tracking, retry delays, and disabled gates are unchanged.
**Check unchecked versions (N)** captures matching valid identities across all scoped
pages, not just the displayed 25, and requires confirmation. Recorded, unavailable,
active, unverified, or unread checks are excluded, not automatically retried.
Each queued target is revalidated before submission. Checks run serially, honoring
returned retry intervals between endpoints; cancellation stops pending work, not
an already submitted request or its trace save. Prepared and final attempts retain
the existing per-endpoint persistence. Unsafe saves stop the batch; a submitted
attempt whose final result cannot be saved is **Outcome uncertain**, while untouched
targets are **Not submitted**. Recorded API unavailability is not version confirmation.
No bulk action submits upgrades or preflight requests. Navigation and editing remain
guarded throughout the queue, including retry waits. The deployment workspace is
static context in the footer, not a tenant selector.
Region and capacity
state are visible in the Workspaces table. Region comes from
the capacity, or the workspace-reported capacity region when capacity details
are inaccessible. Capacity state is explicitly unavailable when it cannot be
read; it is not a workspace lifecycle state. Workspace type is in its details.
IDs, tags, and full
capacity metadata remain available on each item's Overview rather than cluttering the main list.

Domain enrichment uses paginated Core **List Domains** (`GET /v1/domains`) once
per scan alongside other discovery, joining the catalog to **List Workspaces**
`domainId` by ID, never by name. Delegated calls require **Domain.Read.All**.
It does not use administrator-only membership APIs or broaden workspace access.
Domain paths appear once in workspace headers and in the Workspaces table.
Selected item overviews include resolved domain context, description, and explicit lookup errors.
Unlike inventory badges, Item details always explains domain availability:
explicitly null assignments show **No domain assigned**, missing assignments show
**Not reported by discovery**, unresolved assigned names show **Domain name not resolved**,
and lookup failures remain explicit rather than being inferred as unassigned.
Selecting a parent domain includes its subdomains; the view explicitly states
this behavior. **No domain assigned (N)** appears only for explicitly null assignments.
Missing fields in older observations and unresolved names/hierarchies are
unknown internally, not inferred as unassigned. Unavailable domain badges and
empty tag properties are omitted rather than repeated as Unknown.
Domain failures retain
workspace/endpoint discovery, surface permission or hierarchy errors, and mark
the discovery run Partial without changing migration evidence or readiness.
Assignments, ancestor paths, catalog metadata and errors are saved in existing
caller-private workspace/run snapshots; rediscovery updates observations while
retaining history. No new SQL entity or data cleanup is required.

Item Overview uses one **Item details** card with aligned label/value sections,
without redundant endpoint/workspace subheadings. Workspace and capacity identifiers
have visible **Workspace ID** and **Capacity ID** property rows aligned with the Workspace
and Capacity labels; capacity SKU/state
stay beside the capacity name. Full IDs use borderless monospace text and wrap
safely on narrow screens. Discovery-history identifiers remain abbreviated.
Endpoint Overview begins with a compact **Metadata sync assessment** section
showing the verified current metadata-sync version, target V2, readiness, and
last check attempt. Its single Check Version action updates Overview in place;
View assessment details opens the existing workflow and trace. Unavailable or
failed checks retain their explicit status and HTTP response in an expandable
**API response** disclosure, keeping longer error messages out of the compact summary.
Unavailable or
unverified API results say **Not determined**, not “Not yet checked.” V2 alone
still does not establish completed validation. Other endpoint tabs retain their
existing guarded header actions. Detail pages use a narrower shared content width.
Observation and check dates use relative times with exact UTC available on hover
and to assistive technology. A compact **Discovery** footer is separated from
workspace and capacity properties by a subtle divider. **Last inventory observation**
is when MD SyncLens saved discovery information for the workspace, not a synchronization
or capacity health-check timestamp; partial scans can retain older endpoint information.
The label's tooltip explains this distinction. Adjacent, content-width **View source run**
links open and focus the exact source run in **Discovery**, including archived runs, without
starting another discovery. Workspace links open Fabric; no individual capacity
deep link is fabricated where a supported destination and viewer access are unverified.
The app uses navy/slate surfaces, blue actions, restrained teal information, and
separate green/amber/red semantic states in light and dark themes.
Important property labels, full detail IDs, and timestamps use a stronger
slate foreground; descriptions and origin badges retain the subdued foreground.
Inventory headings and mobile field labels use 12px sentence-case text.
Primary actions remain solid blue; secondary API actions use a blue outline and
tinted surface without becoming solid primary buttons on hover. Active navigation
uses an underline and subtle background. Keyboard focus rings cover controls,
disclosures, timestamps, and other focusable elements.
Recorded upgrade failures and failed API checks are explicitly labeled red.
Unavailable/unverified responses and partial outcomes remain amber; active
checks/operations are informational even if older checks failed.

For large estates, domain, workspace, capacity, and tag filters have name/ID search and
show at most 10 options per page instead of thousands of dropdown entries.
Each inventory table shows at most 25 items per page. Global search covers the
entire discovered inventory, including other pages. Counted tabs cover the whole
estate, not just the current page. Saved endpoint evidence is read lazily for
visible rows with at most four concurrent requests. A migration-status filter
reads all scoped tracked records with the same bound and indicates when filtering
is still incomplete. Last checked is the API observation time, not discovery or
record update time. Neither registration nor a workspace setting implies V1, V2,
or verified migration. Inventory import/export actions have been removed.

Discovery runs server-side using the Fabric app identity (currently the app item
owner), not each viewer's identity. Share this app only with users authorized to
see that owner's discoverable workspace inventory. Locally, the signed-in builder
is used. No Fabric access tokens are returned to the browser or written into
migration records.

The identity requires `Workspace.Read.All` and access to each workspace.
SQL endpoint listing requires at least workspace Viewer access and currently
supports a user identity, not a service principal or managed identity.
Capacity details additionally require `Capacity.Read.All` and capacity
administrator or contributor permissions. A denied capacity lookup does not
hide endpoints: the assigned capacity ID and workspace-provided region remain
visible with an explicit error. An absent tags field is displayed as
**Tags not returned**, not proof that no tags exist.

Capacity details use one paginated **List Capacities** scan, joined to workspaces
by capacity ID, rather than a request per capacity. It runs alongside up to four
concurrent workspace endpoint scans. Only additional capacity pages are paced
to respect the documented 50-calls/minute limit. Assigned capacities absent from
the accessible list retain their ID/region with an explicit unavailable status;
there is no slow per-capacity fallback. Throttling honors `Retry-After`, with bounded retries.
Progress snapshots are published at most four times per second, plus initial
and final results, to avoid repeatedly copying and rendering a growing inventory
on every API call. The former 2,000-workspace cutoff has been removed.
Partial scans, failures, and interrupted scans are labeled and must not be
treated as complete inventory. Discovery is limited to 100 API pages per
collection and 10,000 endpoints per workspace; exceeding a limit reports an
incomplete scan instead of silently truncating it. These are client-side UI
optimizations, not server-side inventory paging: all discovered metadata still
resides in browser memory, and a full scan still needs at least one endpoint
request per workspace. Inventory is durable, but search and display pagination
are still client-side. Very large estates still need server-side filtering and
incremental scanning for predictable scan times and browser memory use.

Discovery is saved automatically to owner-private app data. A canonical row per
workspace holds its endpoints; rediscovery updates the same workspace instead
of appending duplicate items. Unchanged payload versions are reused. Changed
versions and compact run manifests retain observation references without
copying the whole inventory into every run.
Reload batches current content versions rather than issuing a read per workspace.
Main navigation separates **Migration overview**, **Discovery**, and **Migration guide**.
The estate opens on **SQL endpoints**, grouped by workspace by default, with
**Workspaces**, **Domains**, and **Capacities** tabs. Domains counts distinct
assigned domains in the saved inventory, not the entire organization catalog;
parent-domain totals and drill-through include subdomains. Switching estate tabs
preserves inventory filters.

Four clickable summary tiles count unique identified endpoints across the current
search/domain/workspace/capacity/tag scope, independent of display pagination:
**Inventoried endpoints**, API-confirmed **Legacy · V1**, **New · V2**, and
**Version not confirmed**. Whenever unconfirmed versions exist, a compact visible
breakdown shows Not checked, Unavailable/unverified, and Check in progress without
requiring scorecard selection. Pending registrations are counted separately.
All scoped saved records are read with at most four concurrent requests; pending
or failed reads are not represented as confirmed versions or misleading zeros.
No activity metric is inferred from capacity state, and V2 is not verified completion.

The smaller **Preflight assessment - confirmed V1 endpoints only** row is visible
automatically when confirmed V1 endpoints exist. It filters Preflight ready /
Blocked / Preflight not run / Inconclusive. With unconfirmed versions but no confirmed
V1, an explicit prompt asks users to confirm versions instead of showing four zeros.
An all-V2 scope retains the reminder that V2 is not table-level completion.
Loading or unavailable counts never produce a false no-V1 or readiness result.
Preflight ready requires a successful
preflight, reconciled expected inventory, all required tables passing, and the
existing evidence gate; missing coverage or unsuccessful/unverified checks are
inconclusive. Summary visibility is independent of scorecard selection; clicks
only filter the endpoint list and preserve other scope filters. Removable Status
and Preflight chips expose the active endpoint filters. Clearing Preflight keeps
the V1 status filter; clearing Status also removes its dependent preflight filter.
Neither action clears search/domain/workspace/capacity/tag scope. Reset filters
still clears all filters. Only explanations are collapsed under **How to read these
counts**, not operational counts. None of these interactions runs assessment APIs.

Open Discovery's attention icon counts unresolved, unacknowledged findings across
all saved discovery runs, not raw metadata lookup errors or the current issue page.
Acknowledging/resolving the final finding removes it; marking unreviewed, reopening,
or a newly observed recurrence restores it. Loading or failed review reads remain
explicitly unconfirmed, never a false zero. Counts read only lightweight review
fields through server-filtered paging, because the current SDK cannot aggregate
the text-only issue entity. They do not hydrate finding messages or affected-resource
payloads. Actual enumeration gaps retain an **Endpoint list
incomplete** indicator beside the summary and link to Discovery. Acknowledgement
does not hide incompleteness or turn known counts into proof of total coverage.

**Discovery** owns Rediscover, active task progress, **Issues**, and **Run history**.
Its breadcrumb returns to **Migration overview** without stopping discovery or
resetting overview filters. Before the first finished scan Rediscover is primary;
after a finished scan View Migration overview is primary and Rediscover secondary.
A persistent **Last finished scan** strip shows the saved scope, finish time, workspaces
checked, endpoints found in that scan (not full-estate totals), and **View run details**.
Completed, metadata-only partial, incomplete endpoint inventory, failed, stopped,
and unresolved lookup outcomes remain distinct; none establishes migration success.
The two-zone desktop strip balances scope/outcome against metrics/time and stacks
on mobile. The previous finished outcome remains visible while a new scan is queued/running.
Worker/resume and review-policy explanations live in expandable **Discovery help**.
Inventory completeness warnings elsewhere link here. History uses server-side
filtering and cursor paging (10 runs/page), with search, status, scope, workspace,
inclusive UTC dates, and archive filters. Compact expandable rows reveal source IDs,
counts, errors, retry actions, and trace export. Completed tasks can be archived
and restored, never deleted; queued/running tasks cannot be archived. Source links
resolve exact IDs independently of paging and archive state.

Owner-private **DiscoveryIssue** rows deduplicate findings by resource and error code.
Issues use server-side scope/review/search filters and 25-row pages. **Latest scan
findings** shows deduplicated findings whose last report references the last finished
scan; **All saved findings** with **All unresolved** includes earlier observations and
acknowledged findings. This is current review state, not an immutable historical
finding list; original run traces remain available through source links.
Workspace names lead each row, with finding/metadata impact, review state,
**Last reported**, a visible disclosure chevron, and inline acknowledgement/resolution
actions. Acknowledged unresolved rows use neutral styling. Last reported is a discovery observation, not synchronization
or capacity health. Search includes error codes. Single-page lists hide disabled
paging controls, counts describe rows shown rather than assumed global totals,
and Reset filters is disabled at defaults. **Acknowledge issue**
removes a finding from Needs review but keeps it under All unresolved; **Mark unreviewed**
reverses that choice. Only newer successful observations covering the affected
resource confirm recovery. **Resolve finding** separately records a user-reported
resolution with a required reason and UTC timestamp. It does not change Fabric or
establish observed recovery, inventory completeness, or migration success. Reopen
finding reverses closure. A newer failed observation reopens a resolved finding;
stale observations cannot. A newer successful observation can confirm a reported
closure, while retaining the last user-reported reason/time. Missing or stale coverage
does not confirm recovery. Review/archive actions do not change migration evidence.
Finding-type grouping is presentation only: resource/code deduplication keys and
provenance remain distinct, and group counts describe this page. Page selection can
accumulate across pages within the same filter scope. Batch acknowledgement requires
confirmation of the selected resources and reports individual write failures.
Error callouts offer Copy error details and contextual discovery troubleshooting;
CapacityNotListed does not prove a particular permission is missing.
Issues tab counts findings needing review across saved scans. Run history uses a
server-side aggregate total, including archived runs; it never counts just the loaded
history context or page.
Inventory reload hydrates active tasks, recent runs, and required source/registration
references rather than downloading all history. Archived provenance remains available.
Browser-local Web Locks serialize review and reconciliation writes, not cross-device
server transactions; cross-device refresh remains eventually consistent.
Failed or incomplete scans preserve last-known inventory rather than deleting
items or treating missing results as successful observations. Retained items
show their actual last-observed timestamp. Absence from a complete full scan is
flagged, not treated as proof of deletion.

Tasks are durably queued before scanning. The app-level browser worker continues
when navigating between app pages. Closing the browser pauses work; queued or
interrupted jobs resume when the app is reopened. This hosting configuration has
no independent scheduled worker. Web Locks serialize tabs in supporting browsers;
they are not a cross-device server lease or an exactly-once execution guarantee.
Persistence failures are surfaced explicitly and pause the worker for review.
Run history is traceability, not an immutable platform audit log.

Select an endpoint's name or **View endpoint** to open a dedicated, read-only
**Overview** of that endpoint, its parent workspace, capacity, tags, and discovery
context. Opening or returning from this overview does not save a migration record.
The inventory list, estate-wide metrics, and registration forms are not shown on
the item page. **Back to overview** preserves inventory search, filters, and
expanded branches.

**Migration workflow** separately contains four endpoint evidence steps. **Item details**
is temporarily hidden for endpoints and workspaces, including keyboard navigation.
Its implementation and saved identity/planning data are preserved; pass
`showItemDetails` to `App` to restore the tab. Quick registration and its optional
fields remain available. **Item history**
contains only that item's recorded events and API attempts. Run a version or preflight
check to start tracking a discovered endpoint automatically, or edit workflow
evidence; it saves automatically and its mode remains Auto.
Already-tracked endpoints load their existing evidence without creating another
record. **View workspace** opens only that workspace's information and paginated
SQL endpoints. This uses the same status and version/open actions as the estate,
searches the entire workspace rather than its displayed page, supports name sorting,
25/50-row pages, and pagination above and below. Fabric continuation pages are
followed beyond the API's first 100 items; the existing 100-page/10,000-endpoint
workspace safeguards surface incomplete discovery explicitly rather than silently
truncating inventory. Workspace entries have no endpoint migration
steps. Discovery does not infer a metadata sync version, table readiness, or migration success.

Selected endpoints have one page title, with a high-contrast migration status
and a contextual action. **Check Version** in the header opens
the version results in the workflow and saves its trace to the same record.
Pending-operation and retry-interval handling are shared with preflight.
**V2 - Verified** requires a current successful version check and all endpoint
and required-table validation gates; V2 alone is labeled **Validation required**.
Unverified, unavailable, and failed version checks are never presented as verified.
Item pages have no Save or Export actions. Fields save on blur and selectors or
checkboxes save on change, with a small Saving/Saved indicator. Navigation saves
valid pending edits before leaving. Writes are serialized with API actions.
Failed or uncertain writes retain edits, show an explicit error, and pause
automatic retries to avoid duplicate first registrations. Reload inventory and
review the saved item before continuing; never treat Not saved as completion.

Before preflight results exist, step 2 shows one centered read-only empty state
with **Run preflight**, not empty KPI cards or an active review checkbox.
After results arrive, successful/blocker summaries and the review checkbox appear;
the header offers a secondary **Rerun preflight** without a duplicate body action.
Coverage approval is never inferred from matching table names: checking the review
box saves the confirmation automatically. **Next step** remains disabled until
the current gate passes and its changes are durably saved, with an adjacent hint.

## Quick manual registration

Select **Add existing SQL endpoint** or **Add existing workspace** from the inventory and enter a
name, an ID, or both, then leave the field to save automatically. No owner, maintenance
window, parent workspace, tables, or readiness checks are needed to register.
Saving automatically queues background enrichment and shows the registration
in inventory immediately; the form stays open for further optional edits.
Missing IDs are stored as null, never fabricated.
Discovery resolves exact names or IDs, collects the workspace's endpoints,
capacity and tags, and links results to the same canonical inventory.
An optional parent workspace ID narrows endpoint lookup. Without it, an endpoint
lookup may scan all accessible workspaces. Duplicate names require an ID instead
of guessing. Permission errors and unmatched items remain visible with retry
actions. Manual registration does not create a workspace or endpoint in Fabric.

The **Optional details** section in quick registration holds planning fields and, for endpoints, the
parent workspace. These fields remain optional. The existing Item details editor
is retained behind the temporary visibility flag.
Both forms show name/ID fields immediately, with a collapsed **Optional details**
accordion below them rather than nested Registration/Optional tabs.
Workspace-only entries are clearly labeled and do not have endpoint migration
steps. Existing endpoint records and evidence exports without a registration
type continue to be treated as endpoint migrations.

There is no table-level migration action. The optional schema-qualified table
list is saved with the registration as an assessment/validation checklist.
**The upgrade applies to the whole endpoint, never a single table.** The list
does not discover, create, or change Fabric tables.
Changing this list invalidates recorded preflight approval; existing evidence
for unchanged table names is preserved.

Quick registration is not migration approval. Before an endpoint's migration
acceptance gates can pass, its real workspace/endpoint GUIDs, required-table
coverage, readiness, upgrade completion, and validation evidence are still required.
Preparation, workspace-setting and permission confirmations, pipeline review,
and observation periods are guidance in **Migration guide**, not workflow gates.
Existing preparation and pipeline fields remain stored and exportable for
backward compatibility; they no longer block endpoint workflow completion.
Previously saved IDs and item types cannot be retargeted; missing IDs may be
filled in later. Newly added IDs reset endpoint assessment evidence for review.
Opening a successfully enriched registration loads discovered IDs for review
without overwriting an open editor or silently approving old assessment evidence.
Those identifiers save automatically to the existing migration evidence document.

No sample endpoints or results are seeded. Version and preflight API attempts
are distinguished from historical user-recorded evidence.

## Version and preflight API actions

From **Migration workflow**, select **Check version** or **Run preflight**, then
use the action button. Neither requires filling optional planning fields.
Calls use the Fabric app owner's identity through authenticated backend functions:

- `GET /v1/workspaces/{workspaceId}/sqlEndpoints/{sqlEndpointId}/metadataSyncMigrationStatus`
- `POST /v1/workspaces/{workspaceId}/sqlEndpoints/{sqlEndpointId}/preflightMetadataSyncUpgrade`

The trace is saved before invoking the API, then updated with the outcome, UTC
timestamps, HTTP status, request ID and operation ID when returned. Repeated
checks update the same migration record and append identifiable history events.
Readiness results are stored once in the table evidence, not duplicated inside
attempt metadata. A failed attempt preserves previous evidence for review but
prevents it from being used as the current successful baseline/assessment.
All assessed tables are retained in the endpoint checklist; additional findings
are visible rather than silently discarded from an endpoint-wide upgrade.
Successful and blocker cards paginate at 25 tables; missing required tables
are blockers and unrecognized readiness appears separately as unresolved.
If no expected inventory was supplied, the returned table list must be explicitly
reviewed before its coverage can pass. An empty assessment is not readiness.

The APIs currently return 404 in the target environment. The app reports
**API not available (404)** without inventing a version, tables, or success.
Permission failures and invocation failures are separate states. Accepted
assessments retain their operation ID and offer GET-only progress checks.
Never repeat a pending or uncertain preflight POST. A terminal operation without
a returned, matching result link does not establish table readiness; `/result`
is not guessed. Retry intervals and bounded 429 handling are honored.
An interrupted invocation without an operation ID must be investigated externally
before another preflight request; the browser is not a scheduled polling service.

The notebooks explicitly prohibit guessing migration response field names, and
the public SQL endpoint specification does not yet publish these success payloads.
The backend adapter in `packages/functions/src/assessment-contract.ts` therefore
has `metadataSyncContract = null`. Once the API owner confirms its contract,
configure the version path, table collection/name/readiness paths, exact ready
and blocked values, and optional finding path there. Version values are V1/V2;
table names must use consistent schema-qualified identities across endpoint-wide results.
Then redeploy. The existing mapper automatically populates the version, UTC
evidence and readiness cards. Unconfigured, changed, malformed, duplicate or
oversized payloads remain **unverified**, even if HTTP 200 was returned.
Adapter test payloads are synthetic fixtures, not asserted Fabric schemas.

Manual registrations start with blank IDs. Discovery or notebook import supplies
the selected target's identifiers. These are separate from the app's requested
hosting workspace, `UpdadeSQLEPV2`. Verify the migration scope before use.

## Item history and evidence export

Item history is a read-only timeline of user-recorded evidence, not an immutable
platform audit log or live operation monitor. Status icons distinguish unavailable
or uncertain checks, failed checks, successful checks, and registration/discovery
milestones. Discovery and registration do not establish migration readiness.

New version/preflight invocations record an app-generated attempt ID and historical
request/result snapshots. A matching request and result appear as one activity with
expandable trace details; both original saved entries remain available. App attempt
IDs are distinct from Fabric request IDs. Correlation is never inferred from matching
timestamps or proximity: older entries, conflicting correlations, and repeated
failures stay separate. A request without an outcome does not prove execution is
running. Latest assessment state is never backfilled into older events.

Filters are All, Needs attention, Version, Preflight, and Milestones. Counts describe
activities, with the original saved-entry count shown separately. **Copy evidence
summary** and **Download JSON** explicitly export either all history (default) or the
filtered activities. Exports retain full target identifiers, UTC timestamps, saved
messages, original entries, and any recorded request/operation IDs. Review saved text
before sharing. Authorization headers and raw request bodies are not captured by
these new snapshots. These evidence exports are not migration-document import files.

Technical identifiers have copy controls; legacy text stays available without
inventing identifier roles. Timestamps appear beside event titles on wide screens
and below them on mobile. Filter transitions respect reduced-motion preferences.
Filtering, expanding details, copying, and downloading neither save evidence nor
submit Fabric APIs. **Check Version** still opens the migration workflow.

## Five-step endpoint workflow

1. **Check version:** run the API; the mapped endpoint version, evidence, and UTC time populate automatically.
   Workspace defaults and V2 endpoint labels do not establish table completeness.
2. **Run preflight:** assess the entire endpoint and review table readiness and blockers.
   Resolve blockers using supported runtime procedures and reassess. There is no
   customer-entered table inventory or manual coverage approval. Endpoint-wide result
   completeness remains unverified until the API contract is integrated.
3. **Run upgrade:** review the shared target and use the centered execution panel.
   The Upgrade endpoint button is explicitly disabled pending API integration.
   Operation state, IDs, response mode, request time, and attempt evidence are no longer
   editable fields; they will be captured from actual API execution.
4. **Review results:** a dedicated response-review step prepares all/some/none outcomes.
   At least one successful table makes the endpoint V2; failed tables remain on V1 and
   do not sync automatically. With no successful tables an endpoint starting on V1 remains V1;
   the actual endpoint version must be checked separately.
   The current view is an explicit waiting state, not synthetic response data.
5. **Validate:** recheck the endpoint version in place and review SQL synchronization,
   freshness, schema, and consumer guidance. The recheck runs only the version API;
   it does not automate SQL or consumer tests. Validation cannot complete before API results are integrated.
   The monitoring DMV does not establish a table's sync version.

All five steps are browseable using their headers or Previous/Next; navigation does not
run an API, approve readiness, or mark a step complete. Only a verified version response
can currently mark a step verified. Preflight completion, upgrade, result review, and
validation verification await the API contract. Existing version/preflight calls and
their failure/retry behavior are unchanged. This prepares the flow without enabling writes.
No new upgrade function, payload schema, polling worker, or fabricated response is introduced.
Previous operation fields remain persisted and readable in a labeled legacy-evidence
disclosure; they cannot complete the prepared API-owned steps. Existing table evidence
is retained, including unresolved previous rows absent from a later assessment.
The existing historical dashboard evidence calculations remain separate from this new
workflow; legacy completion does not certify the prepared API-owned steps.

Workspace and SQL endpoint names and full copyable IDs appear once in a shared context
strip above the stepper. Unavailable names/IDs are labeled explicitly; identifiers are
not substituted for names. Context and navigation stick on desktop (1024px and up),
but remain in normal flow on smaller screens. There is no redundant scope label.
Each actionable step uses a large centered panel with a concise state and centered
primary/secondary buttons. Loading, unavailable, and uncertain states replace the
introductory prompt in the same panel. A completed preflight contracts it to a compact
centered summary and rerun action, followed by numeric cards and one table on the same
page, inside the workflow card. No step-header or global version action competes.
The results step offers no refresh action until a real upgrade operation can be tracked.
The global endpoint status and non-workflow actions remain available.

On the workflow tab, the centered panel is the authoritative assessment status;
the duplicate top-right status is hidden. The panel includes the actual HTTP code
when returned, the last attempt time in UTC (with the ISO timestamp available), and a
secondary version pill. Failed or absent checks show Unknown; previous recorded
versions remain explicitly separate, and legacy assertions cannot supply a current
verified result. Access denial, rejected identity, throttling, server errors,
unverified response mapping, and no recorded HTTP response have distinct guidance.
No specific connection/token/capacity cause is inferred from a missing response.
View API trace opens the existing full disclosure and focuses its summary without
running or saving an assessment. A verified V2 result still requires table-level review.

Preflight errors replace the empty-state prompt rather than appearing alongside a
contradictory ready state. Concise errors provide an actionable next step; full response
messages, HTTP status, IDs, and URLs remain in API trace details. There is no generic
Execution safeguards section. Result interpretation, SQL monitoring, and consumer-check
guidance remain collapsed. Active or uncertain legacy-operation warnings remain visible. Saving feedback
is absent on untouched read-only steps; actual saves show a short confirmation, while
unsaved results and persistence failures remain visible. Previous/Next is navigation
only, with that explanation available to assistive technology rather than repeated prose.
Forward buttons name their destination (for example, View preflight), rather than
implying completion of the current step. All stepper buttons remain browseable.
Centered panels use 20-25% less vertical padding. Step bodies have a short 16px
slide/fade and status headings fade in; both transitions, and active request spinners,
respect reduced-motion preferences. The selected-step underline is not completion progress.
Successful identifier copies show a green check and visible Copied confirmation for
1.5 seconds after the latest copy, without changing layout; clipboard failures remain explicit.

Preflight result cards are **Ready / Blocked / Unresolved**; the prepared upgrade view
uses **Upgraded / Failed / Unresolved**. Cards filter the table; All results clears the
category filter. Search combines with that filter, pages contain up to 25 rows, and
row disclosures expose full findings and evidence. Blocked/failed results are selected
first, otherwise unresolved, otherwise all. Filtering/searching does not submit APIs
or save migration evidence. Common-blocker guidance appears only after a successful
current preflight response contains actual blocked tables; recognized findings link
to specific guidance from row details. Retained previous rows absent from the latest
assessment are disclosed separately, not counted as returned results or blockers.
Counts describe returned rows, never an assumed endpoint total. Unknown completeness,
unresolved rows, or empty results show **Results incomplete**, not an all-success claim.
Upgrade all/some/none summaries require explicitly complete, resolved presentation data.
This shared presentation model is not a provider schema: real upgrade results remain
unavailable until the API adapter is implemented, with no fabricated zero counts.

The in-app **Migration guide** retains the full six-part guidance. **Prepare**
covers scope, owners, writers, consumers, freshness, maintenance, observation,
recovery, workspace enablement, capacity, and access before changing anything.
**Update pipelines** covers safe removal of unnecessary blanket refresh calls,
preservation of unrelated activities, remediation of legacy-table failures,
supported table-scoped refresh when needed, end-to-end reruns, repeated consumer
checks, and organizational acceptance after the agreed observation period.
These activities are outside app control and have no workflow checkboxes.

The guide header and content share one responsive container. It uses a single-column chronological runbook grouped into Prepare & identify,
Assess & upgrade, and Validate & review pipelines. Sticky jump links indicate reading
location, not completed steps; their scroll offset follows the navigation's responsive
height. Defaults, Blockers, Prepare, Assess & upgrade, Validate, and References follow
page order; Defaults is initially active on ordinary visits. Detailed checklists, API references, and operation precautions use progressive
disclosure through each full step header. Preparation opens by default on ordinary visits,
but assessment deep links prioritize blocker guidance. Static numbered rails show sequence,
not completion. Expand all steps and Collapse all steps apply only to the six native
step disclosures. Phase headings, step titles, and summaries remain visible; defaults,
the blocker panel, and references are unaffected. Multiple steps can stay open, and
individual disclosures continue to work after either bulk action. No nested phase
accordions or persisted reading/completion state are introduced. Executor labels distinguish app API reads,
the prepared app-led upgrade (awaiting API integration),
post-upgrade checks, and external planning/pipeline work. Creation defaults use a
compact informational accent surface titled **New metadata sync defaults** with three
scenarios: new workspace, new endpoint, and existing endpoint. The visible takeaway
is that default enablement does not upgrade existing endpoints; V1 and V2 can coexist.
Existing endpoints are assessed and upgraded where required, not universally labeled
as needing migration. The **Migration guide** heading uses the same size as the other
main pages, with one short subtitle and no decorative eyebrow or execution-scope hero.

**Common preflight blockers** highlights multipart checkpoints, more than 1,000 commits
since the last checkpoint (commit count, not file size), and column mapping by ID.
These are not exhaustive readiness criteria. Three keyboard-accessible selectors control
one amber-accented guidance panel, avoiding duplicate accordion titles. Arrow keys and
Home/End move selection and focus; assessment deep links select and focus the matching
guidance. Each includes recognition, affected scope,
supported action/reference, and safety/reassessment in three responsive zones.
Execution safeguards remain in the relevant steps rather than the hero. The endpoint CTA has a
persistent accent surface and reduced-motion-aware hover/focus arrow feedback.
The single guidance node is retained during selection; its brief, near-opaque fade
does not delay selection or move focus and is disabled under reduced motion.
The final reference spans the desktop grid instead of adding an unrelated resource.
Guidance retains runtime-supported approaches, writer/dependency/recovery precautions, and required
preflight reassessment. No universal property-edit or log-deletion shortcut is offered.
Discovery does not verify these table-level blockers. Assessment findings link to matching
guidance when their text identifies a known blocker; unfamiliar findings link to the
general section without being reclassified. The selected endpoint's assessment can be
reopened without running an API request or changing evidence. Otherwise Choose an endpoint
returns to Migration overview. The guide has no readiness ticks or local-storage completion
state. Official references include categories and concise purpose descriptions.

Preflight links to the common blocker guide instead of repeating generic remediation
prose inside the workflow. Every workflow step has an API trace disclosure, including
planned full GET/POST URLs before an attempt. Planned URLs are explicitly not execution
evidence; result URLs are not guessed. Validation references the version API and separately
identifies DMV monitoring as SQL, not REST execution. Version/preflight trace disclosures include the endpoint
API method and full URL, operation status resource when returned, last-observation
HTTP status/request ID, result state/message, timestamps, retry interval, and target
IDs. These metadata fields are not a complete per-request HTTP history; they do not
include authorization headers or credentials. Upgrade execution remains blocked on
the API owner's confirmed request and per-table response contract, which is not
defined in the supplied notebooks or currently configured response mapping.

The historical dashboard's **Complete** label means the four legacy evidence gates
passed, ending at table validation. It does not certify the new API-owned workflow,
pipeline changes, or organizational acceptance.

Acceptance gates are calculated from the recorded evidence; they are not an
independent verification or authorization to perform an upgrade. Unknown,
missing, partial, future-dated, and failed checks keep the migration open.
Changing an operation reference or submission time clears table validation.

## App releases and support

Browser branding explicitly uses `packages/frontend/public/md-synclens-favicon-v2.svg`,
matching the header's white Layers mark on a blue rounded square. Its new asset URL
avoids reusing the previous favicon URL; the browser theme color uses the same blue.

`app-release.json` is the customer-facing release source of truth, separate from npm
package versions, endpoint metadata sync V1/V2, and persisted schema versions.
Use `YYYY.MM.DD`, where the date is the Monday of the release week in UTC. Weeks
without a release have no version. For an emergency revision in the same week,
use a distinct suffix such as `2026.11.16-r2` and update the release date and notes.
`releasedAt` is the actual UTC release date within that week, not the build date.

Vite validates this metadata and embeds it with a unique build ID and UTC build
timestamp into each bundle. Rebuilding creates a different build identity; deploying
the same bundle preserves it. Customer browsers display their deployed bundle's
identity, never today's date or a remotely fetched latest release.

Every page's footer shows the loaded app release and opens **MD SyncLens Help**.
Help prioritizes the migration playbook and expandable permissions/API guidance,
linking to official workspace/item permissions and operation-specific scope
requirements. It does not claim that signing in establishes API access, run health
checks, or display unverified environment status. No feedback destination is shown
until an approved support channel exists.

One visible release row is followed by collapsed release notes and **Technical build
details**, which contains the release date, build ID, and build timestamp.
The full-width **Copy support details** button copies only that app/build metadata,
not customer identifiers, inventory, credentials, or tokens. Successful copies show
a green check and Copied for 1.5 seconds after the latest copy. Clipboard failures
offer retry or expansion of Technical build details for manual copying. Dismissing
Help invalidates pending copy feedback. Escape and the close button restore trigger
focus; outside pointer presses dismiss without stealing focus. The viewport-bounded
popover uses a 150ms top-right entrance, disabled with reduced motion.
No central customer-version reporting or telemetry is introduced. Future app-driven
upgrade operations should retain the initiating app and executing backend versions
with their operation records; this release does not change upgrade execution.

## Development

Use Node.js 20, 22, or 24, as required by the installed Rayfin CLI.
Install Azure Functions Core Tools v4 for local server-side discovery.
Run all commands from this project directory:

```powershell
npm run dev -- --workspace "UpdadeSQLEPV2"
```

Rayfin starts Vite and connects to a managed Fabric backend. This can provision
an AppBackend in the named workspace. Authentication and protected hosting remain
enabled; password authentication remains disabled.

```powershell
npm run typecheck
npm run build
npm run lint
npm test
npm run validate:functions
```

## Saved records and evidence exchange

Records are private to the authenticated user, enforced by server-side owner
policies. This version does not provide team-shared records or immutable
compliance auditing.

`MigrationRecord` holds the current snapshot reference. `EvidenceChunk` stores
bounded 4,000-character pieces of its JSON document. A snapshot reference is
published only after every piece is saved, so interrupted saves do not expose
half-written evidence. Historical snapshots remain retained. Do not edit the
same record concurrently from multiple tabs: the latest successful save wins.

Changes persist automatically; evidence import and endpoint document export are
no longer UI actions. The retained backward-compatible document format remains
`{ "plan": ..., "events": [...] }`. Documents are limited to 1 MB and 500 required tables.

Activity entries include user-recorded evidence and backend API traces, not a platform audit
trail. Preserve authoritative notebook operation references externally.
Never paste access tokens, credentials, or confidential raw provider output into
evidence. Prefer reviewed evidence references.

## Deploy

Preview and verify the requested target before publishing:

```powershell
npx rayfin up -n --workspace "UpdadeSQLEPV2"
npx rayfin up --json --workspace "UpdadeSQLEPV2"
```

Validate the emitted hosting URL after deployment, including authentication,
inventory loading, and create/reload/update persistence. Database schema changes
are applied by Rayfin; do not use `--force` to bypass a data-loss warning.

## Authoritative guidance

- [Workspace enablement and sync behavior](https://learn.microsoft.com/fabric/data-engineering/sql-analytics-endpoint-metadata-sync)
- [Synchronization monitoring DMV](https://learn.microsoft.com/en-us/sql/relational-databases/system-dynamic-management-objects/sys-dm-db-external-tables-log-status-transact-sql?view=fabric-sqldb)
- [Targeted metadata refresh](https://learn.microsoft.com/rest/api/fabric/sqlendpoint/items/refresh-sql-endpoint-metadata)
- [Supported column mapping removal](https://learn.microsoft.com/azure/databricks/tables/features/column-mapping#remove-column-mapping)
- [List workspaces](https://learn.microsoft.com/rest/api/fabric/core/workspaces/list-workspaces)
- [List SQL endpoints](https://learn.microsoft.com/rest/api/fabric/sqlendpoint/items/list-sql-endpoints)
- [List capacities](https://learn.microsoft.com/rest/api/fabric/core/capacities/list-capacities)
