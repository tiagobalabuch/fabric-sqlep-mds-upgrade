# MD SyncLens: Leadership Pitch, Features, and Value

**Make Fabric metadata sync modernization visible, controlled, and verifiable.**

## Executive summary

MD SyncLens brings SQL analytics endpoint discovery, readiness assessment,
controlled upgrades, and migration evidence into one Fabric-hosted app.
It gives operators a consistent path from **finding legacy endpoints** to
**verifying what actually migrated**, with explicit confirmation before changes.

**The leadership value:** clearer modernization scope, less repetitive operator
work, and stronger evidence for migration decisions. Its defining distinction is
that **an endpoint reporting V2 is not enough to claim migration complete**:
the app also requires successful post-upgrade verification and successful
outcomes for every required table.

**Recommended decision:** sponsor a bounded pilot to validate operational value
before considering broader adoption. Capabilities are implemented; quantified
time savings, ROI, and production reliability gains are not established here.

### A 30-second pitch

> MD SyncLens helps us move Fabric SQL analytics endpoints from legacy metadata
> sync to V2 with visibility and control. It shows what needs attention, surfaces
> blockers before a change, tracks confirmed upgrades, and verifies table-level
> results rather than treating a V2 badge as success. The opportunity is less
> manual coordination and more credible migration evidence. We propose a scoped
> pilot to measure those benefits before expanding.

## The problem worth solving

Migrating an endpoint is more than submitting an API request. Operators must
establish inventory scope, check readiness, investigate blockers, track an
asynchronous change, and verify the resulting tables. When those steps are
handled separately, it is harder to answer:

- **Scope:** which accessible endpoints still use legacy sync, and what remains
  unchecked or incompletely discovered?
- **Readiness:** which targets can proceed, and which tables need remediation?
- **Control:** has an upgrade already started, and is it safe to submit or retry?
- **Outcome:** did every required table migrate, or is the result partial or
  still unconfirmed?

MD SyncLens connects these questions in one workflow. It does not replace
Fabric's sync engine; it makes the migration process easier to operate and review.

## Why this matters to leadership

| Expected business benefit | Capability supporting it | What leadership can evaluate |
| --- | --- | --- |
| Better modernization prioritization | Cross-workspace discovery, version scorecards, and readiness findings. | A scoped backlog separating legacy, ready, blocked, and unconfirmed endpoints. |
| Lower manual operating effort | Batch version checks, chained readiness assessment, automatic progress tracking, and post-upgrade verification. | Operator hands-on time and manual API interactions versus the current approach. |
| Reduced exposure to avoidable change mistakes | Target-specific confirmation, active-migration checks, and safeguards against resubmitting unresolved operations. | Whether pilot operators can identify the correct target and recover without duplicate submissions. |
| More credible completion reporting | Table-level outcomes and post-upgrade V2 evidence determine technical completion. | Whether reported completion is supported by the required evidence, with partial and unknown outcomes kept visible. |
| Easier investigation and handoff | Saved attempts, API traces, and exportable activity history. | Time needed to assemble and review an endpoint's migration evidence. |

These are benefits to validate, not measured savings or guarantees. MD SyncLens
does not claim faster query execution, a freshness SLA, zero downtime, or a
specific cost reduction. Any V2 engine benefits should be assessed separately
from the app's contribution to the migration workflow.

## What differentiates the project

**The value is the connected workflow and evidence standard, not another upgrade
button.** Compared with issuing individual API requests, the app adds:

1. **Inventory-to-outcome continuity:** discovery, version, preflight, upgrade,
   and results remain connected to the same endpoint context.
2. **Automation with an explicit change boundary:** readiness and tracking can
   proceed automatically; an upgrade still needs operator confirmation.
3. **Completion that cannot be inferred from a badge:** missing, failed, legacy,
   or unknown table outcomes prevent a complete status.
4. **Honest uncertainty and recovery:** unsupported responses, incomplete scans,
   and uncertain operations remain visible rather than becoming success claims.
5. **A deployable project, not just a concept:** a Fabric-hosted browser app,
   versioned release packages, guided deployment and updates, and illustrated
   operational documentation.

## Proposed pilot and leadership ask

**Approve a limited evaluation, not an unrestricted rollout.**

- **Sponsor and ownership:** name a platform sponsor, an authorized app owner,
  migration operators, and a reviewer responsible for evidence and acceptance.
- **Scope:** agree on a small set of representative endpoints, including ready
  and blocked cases where available. Start with discovery and read-only assessment;
  perform upgrades only under approved change procedures.
- **Resources:** allocate operator and reviewer time, a Fabric hosting workspace
  with capacity, and the required deployment and API access. MIT licensing does
  not remove hosting, support, or maintenance costs.
- **Baseline:** record how the same activities are performed today and the
  operator effort involved before comparing approaches.
- **Exit decision:** expand only if the pilot demonstrates useful effort
  reduction, credible outcomes, acceptable access controls, and manageable
  operating cost. Agree on thresholds before the pilot; do not set them after
  seeing the results.

### How to measure success

| Measure | Pilot evidence |
| --- | --- |
| Inventory coverage | Reconcile discovered endpoints with an independently agreed scoped inventory; record exclusions and unresolved access gaps. |
| Operator effort | Compare hands-on time for assessment, tracking, and evidence preparation against the baseline; separate operator time from Fabric operation duration. |
| Completion evidence | Independently review endpoints labeled complete for successful upgrade evidence, post-upgrade V2, and every required table outcome. |
| Handling of exceptions | Exercise blocked, partial, failed, or uncertain cases where available; verify that unsafe continuation is prevented and recovery is understandable. |
| Operational suitability | Review owner-identity access, shared record access, external validation, hosting cost, and ongoing maintenance effort. |

No customer adoption figures, measured ROI, or production-scale benchmarks are
provided in this document. Add actual pilot results before pitching proven impact
or requesting a broad rollout.

## Guardrails leadership should know

- **Access model:** Fabric requests use the app owner's identity. Approved
  sharing and least-privilege access need explicit review.
- **Evidence model:** records are shared by all signed-in app users, not an
  atomic cross-user operation lock or immutable compliance audit log.
- **Service dependency:** the app uses Fabric Preview APIs; compatibility and
  availability remain external dependencies.
- **Operational boundary:** technical completion does not certify freshness,
  downstream acceptance, or a successful business cutover. Those checks remain
  external responsibilities.

See [Important boundaries](#important-boundaries) for the full operational limits.

## Suggested LT demonstration

Show the [migration overview](overview.md), a
[blocked preflight](version-preflight.md#blockers-need-attention), and
[migration results](upgrade-results.md#step-4-migration-results). Explain how
each answers **scope**, **readiness**, and **verified outcome**, then close with
the pilot decision and success measures. Use saved evidence or screenshots;
do not submit a live upgrade merely for a presentation. Example screenshots
illustrate behavior, not customer outcomes or proof of ROI.

## Appendix: Full feature catalog

The catalog below describes current capabilities, not planned features.
For instructions and screenshots, see the [app guide](app-guide.md).

### 1. Environment discovery and inventory

| Feature | Practical value |
| --- | --- |
| Cross-workspace SQL endpoint discovery | Finds accessible endpoints beyond the hosting workspace, reducing manual inventory work. |
| Workspace and SQL endpoint lookups | Investigates a specific existing resource without treating a scoped lookup as an environment-wide scan. |
| Manual registration by name or ID | Adds missing existing workspaces or endpoints to the app without creating Fabric resources. |
| Capacity and domain enrichment | Adds available capacity region, SKU, and domain context for planning and navigation. Missing enrichment remains explicit. |
| Saved discovery progress and resumable work | Preserves scan state across in-app navigation and resumes browser-paused work when reopened. |
| Complete, partial, failed, and stopped scan states | Makes coverage limitations visible instead of presenting incomplete discovery as authoritative inventory. |
| Discovery provenance and observation times | Distinguishes discovered versus manually added items and helps operators judge the age of saved observations. |
| SQL endpoint, workspace, domain, and capacity views | Provides different ways to explore the same inventory context. |
| Search, filters, and grouped or flat endpoint layouts | Narrows large inventories while preserving useful workspace context. |
| Interactive version scorecards and workspace rollups | Summarizes V1, V2, unconfirmed versions, and related check states across the inventory scope, including off-page endpoints. |
| Resource details, copyable identifiers, and Open in Fabric | Keeps target context accessible and makes it easier to investigate the correct resource. |

### 2. Discovery findings and run history

| Feature | Practical value |
| --- | --- |
| Discovery issue review with grouping and filters | Organizes affected resources and finding types for investigation. |
| Bulk acknowledgement and unresolved-finding views | Separates findings needing review from acknowledged issues that still need resolution. |
| User-reported resolution notes | Records an operator's explanation without claiming that acknowledgement or a note proves recovery. |
| Recovery based on newer observations | Uses newer successful discovery evidence to confirm recovery; newer failures can reopen findings. |
| Saved environment, workspace, and endpoint run history | Explains what was scanned and why a resource appeared or was missed. |
| Source-run navigation and inclusive UTC date filters | Connects findings to the exact saved run and supports focused historical review. |
| Repeat scoped lookups and reversible run archiving | Supports follow-up investigation and history organization, including undo after successful archiving. |

### 3. Version checks and readiness assessment

| Feature | Practical value |
| --- | --- |
| Endpoint metadata sync version checks | Distinguishes legacy V1, new V2, unchecked, unavailable, and inconclusive observations. |
| Previewed batch version checks | Checks unchecked endpoints or an explicit selection without silently running requests when rows are selected. |
| Page, workspace, and all-matching batch selection | Targets the intended subset across paginated inventory, including deliberate rechecks of prior results. |
| Automated Check readiness sequence | Saves the intent, checks the version, and runs read-only preflight when safe; it never automatically submits an upgrade. |
| Preflight evaluated, eligible, and blocker counts | Shows assessment coverage and whether the whole endpoint needs remediation before proceeding. |
| Table blocker details and returned errors | Preserves corrective actions, error codes, and messages without inventing eligible table names or remediation instructions. |
| In-app migration and remediation guidance | Links preparation and known blockers, such as multipart checkpoints, excessive commits since a checkpoint, and ID-based column mapping, to supported procedures. |
| Contextual next actions and browsable workflow steps | Guides operators toward blockers, upgrade review, progress recovery, or results without making navigation count as human review. |
| Explicit unsupported, failed, and uncertain states | Prevents missing or unrecognized API responses, or zero evaluated tables, from being treated as readiness. |

### 4. Controlled upgrade execution and tracking

| Feature | Practical value |
| --- | --- |
| Four-step migration workflow | Connects version check, preflight, upgrade, and migration results in one endpoint context. |
| Target-specific whole-endpoint confirmation | Requires an explicit change decision after reviewing identifiers, readiness, permissions, maintenance timing, and recovery planning. |
| Active-migration check immediately before submission | Adds a Fabric-side check for an existing migration before sending another upgrade request. |
| Active and uncertain operation safeguards | Blocks unsafe resubmission when an operation is pending, uncertain, or lacks a required tracking reference. |
| Saved asynchronous operation references | Enables progress retrieval after reload without submitting another preflight or upgrade. |
| Automatic pending-operation polling | Tracks known preflight and upgrade operations while the endpoint is open, honoring Fabric retry intervals. |
| Bounded tracking and manual progress recovery | Limits automatic sessions to 10 minutes or 60 checks, with manual GET progress checks available afterward. |
| Retry-aware handling of known HTTP 429 version reads | Reschedules supported automated version reads without overlapping calls. |
| Automatic post-upgrade endpoint verification | Requests a current version observation after the terminal upgrade result and avoids duplicate reads on reopening. |
| Pausing on save failures or uncertain writes | Stops automatic follow-on work when evidence persistence is not confirmed. |
| Saved-result recovery without another upgrade | Retrieves existing operation results and recognizes supported response variations while retaining genuinely unknown outcomes as unresolved. |

### 5. Migration results and operational follow-up

| Feature | Practical value |
| --- | --- |
| API-derived complete, partial, failed, in-progress, and unconfirmed outcomes | Communicates the technical result without confusing a failed verification request with a failed migration. |
| Table-level versions, findings, errors, and last successful sync times | Identifies tables requiring attention instead of relying only on endpoint-level status. |
| Required table-coverage checks | Prevents missing, legacy, failed, or unknown table outcomes from authorizing technical completion. |
| Searchable, filterable, paginated table results | Supports up to 5,000 returned rows, with 25, 50, or 100 rows per page and full-response counts and filtering. |
| Retry verification and controlled upgrade recovery | Offers recovery for inconclusive verification; partial or failed upgrades require remediation and renewed preflight before retry. |
| Optional operator evidence for four follow-up checks | Records table review, synchronization/schema visibility, freshness/observation, and downstream consumer checks with operator identity, UTC time, and references. |
| Evidence bound to the actual migration scope | Ties confirmations to the endpoint, request/operation, result observation, and exact table inventory; retains earlier scopes without counting them as current evidence. |
| Separate acceptance and pipeline notes | Records external acceptance and subsequent pipeline review without changing the API-derived technical outcome. |
| SQL monitoring query copy action | Provides `SELECT * FROM sys.dm_db_external_tables_log_status;` for execution outside the app. |

### 6. Evidence, diagnostics, and maintenance

| Feature | Practical value |
| --- | --- |
| Automatically saved inventory and migration records | Preserves shared observations and progress between visits for all signed-in app users. |
| Item history with events and API attempts | Supports reconstruction of recorded changes, checks, and follow-up activity. |
| Copy evidence summary and download JSON | Exports all or filtered item activities for review and handoff. |
| Collapsible API traces | Keeps the primary workflow readable while retaining HTTP status, URLs, operation/request references, timestamps, and returned retry information. |
| Copyable API diagnostics and target-mismatch warnings | Makes investigation easier and highlights requests aimed at a different target. |
| Explicit elapsed-observation labels | Distinguishes client-observed time, including polling delays, from server execution duration. |
| App-only endpoint and workspace removal | Removes obsolete registrations and their saved evidence after confirmation without deleting or changing Fabric resources. |
| Rediscovery after environment changes | Refreshes inventory and findings; removed resources can be found again, but deleted evidence is not restored. |
| Safe removal restrictions and visible persistence errors | Blocks removal during conflicting work and tells operators when a write or removal is uncertain. |

### 7. Access, usability, and project delivery

| Feature | Practical value |
| --- | --- |
| Work-account sign-in and protected app access | Requires authentication before app content is available. |
| Shared saved records | Gives all signed-in app users the same inventory, discovery history, findings, and migration evidence, with edit/delete access. |
| Browser-based Fabric hosting | Lets approved users work from a shared app URL without local installation. |
| Light and dark appearance | Supports an explicit host appearance and an in-app theme toggle. |
| In-app help and Copy support details | Shares app/build information for support without including inventory or credentials in that action. |
| Illustrated guides and official reference links | Documents discovery, assessment, upgrade results, evidence, maintenance, deployment, and recovery. |
| Guided deployment with checks, preview, and destination confirmation | Installs dependencies and deploys the app, database, functions, and protected frontend through one installer workflow. |
| Versioned release archives with checksum assets | Provides a packaged installation route that does not require Git or a separate manual dependency-install step. |
| Local deployment checks without Fabric access | Runs installer checks without signing in or changing a hosted app. |
| Release updater preserving app/database identity | Updates an existing installation into a new local folder while leaving the original folder unchanged, with verification prompts. |
| Open-source MIT-licensed project | Allows customization and contribution, with documented maintainer, security-reporting, and release workflows. |

## Who benefits

- **Fabric administrators:** an accessible-environment inventory, permission and
  discovery findings, and clear hosting and sharing responsibilities.
- **Data engineers and migration operators:** readiness checks, specific blockers,
  explicit upgrades, progress recovery, and actionable table-level results.
- **Platform owners and reviewers:** exportable evidence, understandable technical
  outcomes, and optional references to organizational acceptance.
- **App maintainers:** versioned packaging, guided deployment and updates, and
  documented development and support workflows.

## Important boundaries

- **Preview APIs:** the app uses Microsoft's published Fabric Preview APIs;
  availability, permissions, and supported response contracts affect results.
- **Owner identity for Fabric requests:** discovery, assessment, and upgrades use
  the app owner's Fabric access, not each viewer's. Share only with approved users.
- **Shared records, not atomic coordination:** saved records are visible and editable by all signed-in app users.
  They are not an atomic cross-user operation lock or immutable audit log.
  Coordinate changes across users and browser tabs.
- **Discovery is not readiness:** scan success does not establish sync version
  or upgrade eligibility. Personal workspaces and `StagingLakehouseForDataflows`
  endpoints are excluded; partial inventories remain incomplete.
- **V2 is not automatically migration complete:** completion requires successful
  upgrade evidence, complete successful V2 table outcomes, and a successful
  post-upgrade V2 observation.
- **Technical completion is not organizational acceptance:** the app does not
  execute remediation notebooks, SQL monitoring queries, freshness tests,
  downstream validation, pipeline changes, or cutover. Operator records reference
  external work rather than certify that the app performed it.
- **Automation is bounded:** discovery requires the browser to remain open;
  pending-operation tracking runs while the endpoint is open and has session limits.
  Batch selection performs version checks, not bulk preflight or bulk upgrades.
- **Evidence has limits:** migration results have a 1 MB saved-record limit;
  operational follow-up retains up to 50 scopes within that limit. Exports can
  contain internal names, resource IDs, and messages; review them before sharing.
- **Removal and updates are not backups:** removal permanently deletes the
  affected app evidence. The updater preserves identities but does not create
  a database backup or guarantee rollback.

## Bottom line

**MD SyncLens turns a fragmented migration process into a visible, controlled,
evidence-backed workflow.** Its strongest value is not simply submitting an
upgrade: it is helping operators understand scope, assess readiness, avoid unsafe
retries, and distinguish verified completion from partial or uncertain outcomes.

## Explore further

- [App guide](app-guide.md): illustrated end-to-end walkthrough.
- [Discovery](discovery.md) and [overview](overview.md): inventory and prioritization.
- [Version and preflight](version-preflight.md): readiness and tracking behavior.
- [Upgrade and results](upgrade-results.md): completion criteria and optional follow-up.
- [Evidence](evidence.md) and [maintenance](maintenance.md): records and safe cleanup.
- [Deployment](deployment.md): installation, permissions, and updates.
- [Project README](../README.md): getting started and community resources.
