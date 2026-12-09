# MD SyncLens UI modernization plan

## Goal and scope

Give MD SyncLens a cohesive, polished visual identity and clearer task hierarchy,
inspired by SQL Server Evolution Atlas without copying its artwork or implementation.
Improve the overview, item history, migration workflow, discovery, and guide while
preserving operational behavior and evidence integrity.

The first-pass implementation was subsequently approved, verified locally, and deployed
to the existing recorded app for user validation. Signed-in acceptance remains pending.
That pass added no backend capability, data model, authentication flow, or dependency.
The second-pass polish below is now deployed to the same recorded app.
Signed-in visual acceptance remains pending.

### First-pass implementation status

| Phase | Result |
| --- | --- |
| 0 - Baseline | Reviewed the reference, existing screenshots, source, and baseline tests |
| 1-2 - Visual foundation and shell | Implemented navy/teal themes, typography, semantic surfaces, focus treatment, and navigation |
| 3 - Overview and inventory | Implemented clearer metrics, filter hierarchy, and selection-scoped version-check actions |
| 4 - Item history | Implemented UTC date groups, combined filters, ordering, evidence panels, and explicit export criteria |
| 5 - Workflow and discovery | Implemented stronger step, finding, evidence, and next-action hierarchy |
| 6 - Guide | Implemented journey cards, concise/full reading modes, structured chapter guidance, and schematic illustrations |
| 7 - Validation | Local checks, the full release gate, deployment, and identity checks passed; signed-in acceptance remains outstanding |

Guide illustrations deliberately use generic schematic layouts, not screenshots
of live records. Existing documentation screenshots are labelled as earlier-release
styling. Updated deployed screenshots remain a release-documentation follow-up.

### Second-pass gradient and interaction polish

The approved follow-up applies coordinated light/dark gradients to the page,
identity rail, cards, group bands, guide chapters, popups, primary actions, and
active navigation. Dense evidence stays restrained and semantic outcome colors
remain distinct from organizational teal/blue/violet accents.

- Filters use one controlled Radix Popover at a time, with viewport collision
  handling, local scrolling, search, pagination, outside/Escape dismissal, and
  keyboard focus restoration. Added the frontend-only
  `@radix-ui/react-popover` dependency, pinned to stable `1.1.15`.
- Active search and scope chips clear individual criteria without discarding
  other filters. Version/preflight selection and denominator semantics remain unchanged.
- Rounded native checkboxes preserve checked, mixed, disabled, approval, and
  selection semantics, with forced-colors fallback and visible hover/focus feedback.
- Inventory cells are vertically aligned; workspace bands have stable accents.
  Row hover/focus/selection feedback does not move dense table rows.
- Endpoint chevrons independently reveal saved identifiers and evidence. Opening
  details does not run an operation or change selection.
- History cards independently expand their original evidence; the existing
  evidence panel, explicit correlation rules, and complete/filtered exports remain.
- Summary/history cards lift subtly on fine-pointer hover, with keyboard focus
  equivalents. Reduced-motion disables lift and new transitions/animations.
- Guide chapters use differentiated gradient bands and centered chevrons.

No schema, authentication, API, confirmation, or shared-data policy changed.
The deployment evidence later in this document refers to the first pass only.

#### Second-pass validation

Completed locally with Node 24:

- `npm exec --yes --package=node@24 --call "npm run typecheck"` - passed.
- `npm exec --yes --package=node@24 --call "npm run build && npm run lint && npm test && npm run validate:functions"` - passed.
  All **575 tests** passed: 75 tooling, 38 functions, and 462 frontend tests.
  The functions validator checked all eight authored/generated contracts.
- `npm exec --yes --package=node@24 --call "npm run -w @rayfin-app/frontend build"` -
  passed again after the final CSS refinements. Vite reports a non-blocking
  bundle-size warning; it was not suppressed.
- Browser review covered overview, expanded item history, migration results,
  Discovery, and the full guide at 320, 768, 1280, and 1920 pixels in both themes,
  plus 1024-pixel overview checks: **42 layout checks, no page overflow**.
- All five filters remained mutually exclusive and inside the viewport in both
  themes. Keyboard search/selection, outside/Escape dismissal, focus restoration,
  and workspace-option pagination worked. At 320 by 568 pixels, the popup stayed
  bounded and scrolled locally rather than expanding the page.
- Checkbox selection produced the expected mixed workspace state. Endpoint and
  activity details expanded independently; closing one left the other open.
  The mobile evidence dialog stayed bounded, contained keyboard focus, and closed
  with Escape.
- Desktop inventory cells had zero vertical-center drift and actions stayed
  inside their column. Workspace metadata wraps instead of compressing every
  value into an ellipsis.
- Verified three distinct organizational gradient variants. Group gradients
  resolve their accent locally using an inline theme token, rather than resolving
  every group to the document's default accent.
- Minimum measured control-border contrast across the tested gradient palette
  endpoints was **3.35:1 light / 3.62:1 dark**. Secondary text measured at least
  **5.71:1 light / 7.02:1 dark**.
- Card hover lifted by 2 pixels; reduced motion removed lift and transitions,
  including inventory-row transitions. Forced colors restored native checkboxes.
  Full-guide and migration-results layouts also had no overflow at 200% CSS zoom;
  this does not replace the outstanding browser-chrome zoom acceptance check.
- No application console or page errors were observed. Browser checks were
  read-only: no scans, version checks, upgrades, acknowledgements, or live CRUD
  were performed against the shared backend.

#### Second-pass deployment

- Deployed on **2026-12-08 at 22:01:07 UTC** to the existing
  **UpdadeSQLEPV2** workspace and protected hosting URL:
  <https://savvy-mesa-7c6f7cbf1f-westus3.webapp.fabricapps.net>.
- App ID `38b50f65-f318-482d-804e-26ab1767293a` and database ID
  `50c3a730-27b5-4f5e-9bde-83eab8970f65` were verified unchanged before and
  after deployment. No workspace was created or reassigned.
- The full `deploy:check` gate passed, including all 575 tests, and its source
  fingerprint was verified again before and after the remote write. An initial
  archive-test timeout passed in isolation and on the complete retry; no test
  was skipped or changed.
- The installed CLI's preview and deployment validators passed. Deployment
  reported no warnings, excluded services, or connector generation entries;
  this app declares no connectors. No forced operation was used.
- Release remains `2026.12.07`. Expected uploaded build:
  `639c3331-8b2d-41ec-a183-9459832eee1c`, built
  `2026-12-08T22:00:51.272Z`.
- Authenticated management health returned HTTP 200. This is management access,
  not proof that every application route or function has been exercised.
- The hosted browser displayed **Sign in to continue**, and an anonymous
  `app-build.json` request returned HTTP 401. Protected asset access is intact.
  The normal sign-in action was initiated, but the integrated browser remained
  at **Opening sign in...**. No authentication bypass or live CRUD was attempted.

**Status:** published to the existing protected app. Signed-in visual review,
session-restoration checks, and any approved live-data acceptance remain pending
the user's browser sign-in.

### Reference patterns

| Reference | Adopt | Adapt or avoid |
| --- | --- | --- |
| [Home](https://evo.mssql.biz/en/) | Cohesive identity, surface hierarchy, clear primary action | Avoid a large marketing hero above operational inventory |
| [Migration journey](https://evo.mssql.biz/en/modernization-project/) | Current stage, next action, evidence-aware progression | Keep our four operational steps and existing gates |
| [Operation guide](https://evo.mssql.biz/migration-project-guide/) | Illustrated chapters, expected evidence, contextual navigation | Video is optional follow-up, not a delivery prerequisite |
| [Performance guide](https://evo.mssql.biz/performance/) | Summary/detail reading modes, finding-specific guidance | Never hide safety-critical notices in condensed mode |
| [Timeline](https://evo.mssql.biz/timeline/) | Date groups, connected cards, filters, ordering, detail panel | Category colors organize cards; explicit labels establish outcomes |
| [Evolution](https://evo.mssql.biz/evolution/) | Coordinated chart/legend styling and honest metric definitions | Do not imply historical trends from activity counts |

## Design decisions

- **Tone:** Precision.
- **Signature:** coordinated navy/teal gradients with restrained accent edges for
  selected navigation, active scope, and the current workflow step.
- **Palette:** navy identity surfaces, teal interaction accents, neutral content
  surfaces; reserve green, amber, and red for meaningful operational states.
- **Themes:** first-class light and dark themes. Preserve existing host appearance
  handling and the document-scoped user toggle; do not silently add persistence.
- **Typography:** retain Manrope as the base, use a complementary heading treatment,
  and preserve distinct numeric and monospace roles. Prefer the existing font
  assets/fallbacks; verify whether another font is necessary before adding a request.
- **Surfaces:** coordinated gradient cards and group bands, modest rounding, and
  focused hover shadows; keep gradients quiet behind evidence and dense controls.
- **Navigation:** retain Migration overview, Discovery, and Migration guide as the
  three global destinations. Use local chapter navigation for long guidance.
  Do not add a permanent sidebar solely to resemble the reference.
- **Density:** simplify hierarchy rather than indiscriminately increasing padding.
  Retain space for operational inventory on wide screens.
- **Tokens:** define visual values in `global.css`, consume semantic utilities in
  components, and avoid another parallel styling system.

## Invariants

1. Discovery, version confirmation, preflight readiness, technical migration
   completion, and external freshness/consumer acceptance remain distinct.
2. Do not change completion rules, confirmations, polling, retries, operation
   recovery, permissions, or API request behavior as part of this redesign.
3. Keep app-owner API identity and shared edit/delete access clearly visible.
   Shared records are not a cross-user operation lock.
4. Preserve pending, unavailable, failed, unverified, incomplete, and unknown states.
   Neither a successful HTTP response nor a request record establishes completion.
5. Item history remains user-recorded evidence, not an immutable platform audit log
   or live operation monitor. Preserve correlation rules and original entries.
6. Preserve selection scope, counts, pagination, grouping, filters, and exports.
   Do not relabel V2 share as migration completion.
7. Preserve protected hosting, authentication, saved data, deployment identity,
   resource identifiers, and release/build support details.
8. Never put customer identifiers, credentials, or raw provider responses into
   committed screenshots, design examples, or browser-test artifacts.

## Implementation sequence

### Phase 0 - Baseline and screen specification

**Dependencies:** none.

- Run the current app through its documented development setup and capture
  sanitized baseline views before changing presentation.
- Specify the overview and item history as pilot screens, including narrow-screen
  behavior and both themes. Then apply the approved patterns to other screens.
- Inventory existing shared styles, status components, disclosures, and tests.
  Reuse them before extracting small presentation primitives for repeated needs.
- Verify actual runtime behavior where documentation and source disagree; do not
  infer that upgrade execution is enabled or disabled from an old screenshot.
- Preserve unrelated working-tree changes, including the existing edits to
  `README.md` and `docs/deployment.md`.

**Acceptance:** a screen/state matrix, sanitized baseline, and explicit pilot
layouts are available before broad component edits. No operational change is needed.

### Phase 1 - Visual foundation

**Dependencies:** Phase 0.

**Primary files:** `packages/frontend/src/global.css`,
`packages/frontend/index.html`, existing metadata presentation and theme tests.

- Establish semantic colors, surfaces, focus treatments, type roles, spacing,
  radii, and consistent control sizes for both themes.
- Audit existing overrides and repeated raw values in the touched styling scope.
  Avoid a repository-wide cleanup unrelated to the redesign.
- Coordinate buttons, links, inputs, filters, tabs, status pills, and disclosures.
- Make dense-context badges quieter without losing text labels or state meaning.
- Extract reusable presentation helpers only when actual call sites justify them.

**Acceptance:** representative controls and statuses are legible in both themes;
focus, disabled, hover, and error states work; host theme behavior is unchanged.

### Phase 2 - Application shell and page hierarchy

**Dependencies:** Phase 1.

**Primary files:** `packages/frontend/src/App.tsx`, relevant shell styles,
`App.spec.tsx`, `Root.spec.tsx`.

- Refine branding, active navigation, page titles, breadcrumbs, and action placement.
- Use compact purpose text where helpful; avoid pushing inventory below a hero.
- Standardize page width and responsive gutters by content type.
- Keep the API identity/shared-data notice visible and readable without competing
  with every page action. Keep Help, theme controls, and build details discoverable.
- Preserve existing navigation state and unsaved/active-operation protections.

**Acceptance:** all destinations and item detail remain reachable at every target
width; keyboard focus and navigation tests pass; no auth or operation gates change.

### Phase 3 - Item-history pilot

**Dependencies:** Phase 2.

**Primary files:** `MigrationHistory.tsx`, `lib/migration-history.ts` only where
necessary, and their existing test files.

- Group activities by UTC calendar date, with counts and expand/collapse controls.
  Use the same timezone in group headings and event timestamps.
- Default to newest first; offer oldest-first ordering with deterministic tie
  handling. Preserve stable activity identity when sorting or filtering.
- Add text search and an outcome filter alongside existing category filters.
  Search recorded titles, summaries, details, and identifiers, never hidden data.
- Render connected event cards emphasizing action, recorded outcome, UTC time,
  and a short summary. Do not let HTTP status replace the outcome label.
- Show evidence through an accessible desktop side panel/mobile full-width dialog.
  Preserve original entries, correlation warnings, copy controls, and API references.
- Support Escape, contained focus, a labelled close action, and focus restoration.
  If filtering removes the selected event, close the panel predictably and restore
  focus to a surviving control.
- Preserve all-history versus filtered export selection. Filtered export must
  match the displayed activity set; collapsed groups must not remove exported
  activities. Represent added search/outcome criteria explicitly in export metadata,
  preserving existing fields and documenting any additive contract change.
- Show actionable empty/no-match states and a reset-filters action.

**Acceptance:** tests cover UTC date boundaries, equal timestamps, combined
filters/search, both sort orders, request-only/correlation-warning records,
dialog keyboard behavior, and exact displayed-versus-exported membership.
All-history export remains complete and independent of presentation collapse state.

### Phase 4 - Overview and inventory pilot

**Dependencies:** Phase 2; use the shared patterns established by Phase 3.

**Primary files:** `MigrationSummary.tsx`, `EndpointInventory.tsx`,
`InventoryNavigation.tsx`, `OverviewActions.tsx`, and inventory tests.

- Give summary metrics a clear label/value hierarchy and quieter breakdowns.
  Preserve subfilter access and visible caveats about V2 share and inventory scope.
- Separate search/filter controls, result/view controls, and contextual batch actions.
  Keep the existing safe unchecked-version action available; show selection-specific
  actions when selection exists, with explicit counts and scope.
- Improve workspace headers, endpoint names, metadata rhythm, row alignment,
  status weight, and primary/overflow action hierarchy.
- Retain grouped/flat views, filter options, cross-page selection semantics,
  expand/collapse behavior, and pagination.
- Adapt the toolbar for narrow screens; contain table scrolling within its region.

**Acceptance:** existing counts and selection behavior remain correct across pages
and filters; sorting/grouping and removal behavior are unchanged; long names and
identifiers cannot make the page overflow.

### Phase 5 - Workflow, findings, and discovery

**Dependencies:** Phases 2-4.

**Primary files:** existing migration context, assessment, action, next-action,
execution, table-result, validation, discovery-page, issue, history, and audit components.

- Standardize endpoint context, four-step navigation, current-step emphasis,
  recorded-evidence timing, and the primary next action.
- Structure findings as Finding / Affected scope / Evidence / Next action.
- Keep critical blockers and uncertain outcomes visible; place supporting technical
  details and API traces behind clearly labelled disclosures.
- Give Discovery a clear latest-run summary, actionable findings, active-task state,
  and secondary history, without changing its existing initial-tab behavior.
- Preserve the difference between issue acknowledgement, operator-reported
  resolution, and recovery confirmed by a newer successful observation.
- Apply the shared design to run Overview, Activity, API calls, and Inventory changes.

**Acceptance:** tests retain blocked, partial, failed, pending, unknown, and complete
paths; visual hierarchy does not bypass confirmations, conceal an error, or imply
that old evidence is current. No UI interaction submits an additional API request.

### Phase 6 - Illustrated guide and reading modes

**Dependencies:** Phases 3-5 so screenshots represent the finished UI.

**Primary files:** `MigrationGuide.tsx`, `lib/migration-guide.ts`, guide tests,
and sanitized screenshots under `docs/images`.

- Add a compact four-step process introduction and illustrated chapter content.
  Keep preparation and optional operational follow-up clearly distinguished.
- Present Prepare / Action / Expected evidence / If blocked within relevant chapters.
- Refine the existing sticky chapter navigation and contextual workflow links.
- Add concise/full reading modes; keep safety-critical content visible in both.
  Keep this preference local to the guide's UI state initially.
- Ensure direct links to a chapter or blocker reveal the requested guidance even
  in concise mode. Support keyboard navigation and reduced motion.
- Update directly affected user documentation and screenshots. Treat screenshot
  examples as illustrations, never real evidence or proof of readiness.

**Acceptance:** chapter links, contextual endpoint links, expansion controls, and
both reading modes work; completing guide navigation changes no migration state.
The guide remains useful without images or video.

### Phase 7 - Final validation and release readiness

**Dependencies:** Phases 1-6.

- Run the static gates and browser/persistence checks below on the final revision.
- Update affected pages: `docs/app-guide.md`, `docs/overview.md`,
  `docs/discovery.md`, `docs/version-preflight.md`, `docs/upgrade-results.md`,
  and `docs/evidence.md`, only where behavior or screenshots changed.
- Record user-facing changes through the existing release process; do not invent
  a release version or regenerate build/release artifacts during ordinary UI work.
- Follow [deployment verification](deployment.md#verify-before-sharing) and the
  [maintainer release process](maintainer-guide.md#publish-a-release).
- Deployment and publication require a separate approved target and release action.
  Do not deploy, force an update, or replace app/database identities automatically.

**Acceptance:** every core phase passes its checks; remaining tenant-dependent
verification is explicitly marked blocked, not reported as passed.

## Validation strategy

### Focused checks during implementation

Run commands from the repository root using the documented Node 24 environment.
Use one Vitest invocation for related selectors; examples:

```powershell
npm run -w @rayfin-app/frontend test -- src/App.spec.tsx src/Root.spec.tsx src/hooks/use-theme.spec.ts src/components/MetadataPresentation.spec.tsx
npm run -w @rayfin-app/frontend test -- src/components/MigrationHistory.spec.tsx src/lib/migration-history.spec.ts
npm run -w @rayfin-app/frontend test -- src/components/EndpointInventory.spec.tsx
npm run -w @rayfin-app/frontend test -- src/components/MigrationContext.spec.tsx src/components/MigrationAssessment.spec.tsx src/components/MigrationExecution.spec.tsx src/components/MigrationTableResults.spec.tsx src/components/MigrationValidation.spec.tsx src/components/MigrationApiTrace.spec.tsx src/components/DiscoveryViews.spec.tsx src/components/DiscoveryRunAudit.spec.tsx
npm run -w @rayfin-app/frontend test -- src/components/MigrationGuide.spec.tsx
```

Add focused tests for introduced behavior, not snapshots that merely restate
styling classes. Existing service, correlation, and operation tests remain guards.

### Final static gates

```powershell
npm run typecheck
npm run build
npm run lint
npm test
npm run validate:functions
```

Run the documented full release gate before release:

```powershell
npm exec --yes --package=node@24 --call "npm run deploy:check"
```

Keep typecheck separate: the frontend build uses `--noCheck`.

### Recorded implementation validation

Each npm command below was executed from the repository root with Node 24 using
`npm exec --yes --package=node@24 --call "<command>"`.

| Command | Result |
| --- | --- |
| `npm run typecheck` | Passed |
| `npm run build` | Passed; Vite reports a large JavaScript chunk warning, not a build failure |
| `npm run lint` | Passed |
| `npm test` | Passed: 75 tooling, 38 functions, and 458 frontend tests; 571 total |
| `npm run validate:functions` | Passed: 8 authored/generated functions; zero unsafe function casts |
| `git diff --check` | Passed |

Read-only browser checks used the supported local frontend at
`http://127.0.0.1:5173`, with existing CLI-backed authentication and saved data:

- Overview, Discovery, the full guide, item history, and migration results had no
  page-level horizontal overflow at 320, 768, 1280, and 1920 CSS pixels in both
  themes. A long SQL monitoring identifier exposed a guide overflow at 320 pixels;
  wrapping was corrected and the width/theme checks passed afterward.
- All four workflow steps were opened without submitting a check or upgrade.
  Existing saved results and explanatory completion boundaries remained visible.
- Guide reading modes, chapter revelation from concise mode, and persistent
  safety notices were exercised. Reduced-motion mode disables guide transitions.
- History search and outcome filters combined correctly, ordering and export-scope
  controls worked, no-match results cleared the timeline, and date groups collapsed.
  Filtered export membership and additive criteria metadata are covered by tests;
  live evidence was not copied or downloaded during browser checks.
- Evidence opened in a desktop side panel and a viewport-width mobile dialog.
  Focus entered the dialog, stayed inside during Tab/Shift+Tab navigation, and
  returned to its trigger after Escape.
- Keyboard focus was visible. Sampled semantic text combinations met 4.5:1;
  rendered text-input borders measured 3.39:1 in light and 3.60:1 in dark.
- At 200% root CSS scaling, overview, full guide, history, and migration results
  reflowed without page-level overflow. This is a local scaling check, not a
  separate browser-chrome zoom certification.
- Authentication restored locally and saved inventory/evidence loaded. No
  application page errors were captured during the overview, Discovery, guide,
  and history interaction checks.

### Deployment for user validation

Deployed on 2026-12-08 to the existing `fabric-sqlep-mds-upgrade` app in
`UpdadeSQLEPV2`, using the recorded workspace and installed Rayfin CLI.

- `npm exec --yes --package=node@24 --call "npm run deploy:check"` passed all
  gates, including 571 tests, and generated a local validation receipt.
  An initial dependency file lock was resolved by stopping the exact leftover
  preview process before retrying.
- The final read-only preview was unblocked. Deployment returned `status: success`,
  no warnings, no excluded services, and no connector generation/skips.
- `rayfin up status --json` passed before and after deployment; the app and
  database IDs were unchanged. No force flag or replacement workspace was used.
- Expected deployed build: `34130166-5406-4731-aba8-d492dc75e8f6`,
  release `2026.12.07`, built at `2026-12-08T13:05:39.511Z`.
- [Open the protected app](https://savvy-mesa-7c6f7cbf1f-westus3.webapp.fabricapps.net).
  Its signed-out screen required sign-in, and an anonymous request for
  `app-build.json` returned HTTP 401.
- Signed-in UI/build verification was not completed in the integrated browser:
  the hosting sign-in popup remained pending with cross-origin opener warnings.
  No authentication settings or protections were weakened. The user requested
  deployment for their own validation; signed-in acceptance remains theirs.

Outstanding before publication:

- Verify the actual standalone/embedded signed-in authentication posture,
  stale-session paths, hosted build identity, and host appearance.
- Use an approved disposable test scope for create/reload/update/delete and
  second-user shared-access checks. The available backend contains shared live
  records, so these writes were deliberately not attempted.
- Complete deployed screenshot review, browser-chrome 200% zoom, and release
  acceptance. No SQL endpoint upgrade or discovery scan was run.

### Browser and persistence matrix

- **Widths:** 320, 768, 1280, and 1920 CSS pixels; also test 200% zoom.
- **Themes:** light, dark, host-selected appearance, and user toggle.
- **Accessibility:** keyboard-only navigation, visible focus, meaningful labels,
  dialog focus return, reduced motion, and no color-only status communication.
- **Contrast:** at least 4.5:1 for normal text, 3:1 for large text and relevant
  non-text controls/indicators. Verify token combinations in actual rendered states.
- **Layout:** no page-level horizontal overflow; wide tables scroll locally.
  Primary controls target at least 40 CSS pixels; dense secondary targets meet
  WCAG 2.2 target-size/spacing requirements.
- **Content:** long names/IDs, many records, multiple dates, no records, no matches,
  loading, saving, failed saves, unavailable API, partial scans, and unknown outcomes.
- **Safety:** opening evidence or reading guidance issues no Fabric mutation;
  operational confirmations and disabled-state reasons stay intact.
- **Persistence:** disposable registration/create, reload, edit, reload, delete,
  reload; verify saved evidence survives navigation and theme changes.
- **Access:** signed-out protection and approved second-user shared-data visibility.
- **Evidence:** before/after screenshots and a command/result checklist, sanitized
  and stored outside committed source unless intentionally used as documentation.

## Separate follow-up workstreams

These complete the longer-term assessment but are not core UI release blockers.

### Historical trends

First determine whether existing persisted observations provide comparable,
timestamped inventory coverage. Activity history alone is insufficient.

Before implementation, define snapshot scope, denominator, timestamp meaning,
partial scans, deleted resources, retention, missing periods, authorization, and
the difference between V2 share and verified technical completion. Any required
data/schema change needs its own migration, compatibility, and deployment plan.

Only then implement truthful trends with accessible series toggles, distinct line
styles, consistent theme tokens, an equivalent data view, and explicit data gaps.
Do not interpolate missing evidence into apparent improvement.

### Optional enhancements

- Captioned walkthrough video with a complete text alternative, once the UI settles.
- A global navigation rail only if additional real destinations justify its width.
- A separate compact-density preference only if the redesigned inventory still
  needs it; validate consistency and accessibility before adding another mode.

## Definition of done

- All core screens use one coherent visual system in both themes.
- Overview and history are easier to scan without losing operational information.
- All introduced interactions have focused tests and pass browser validation.
- Evidence, exports, auth, permissions, and migration behavior preserve the invariants.
- Directly related documentation is current and uses sanitized examples.
- Static checks have recorded results; live verification and release approval are
  complete before publication, or explicitly outstanding if access is unavailable.
- No optional chart, video, or navigation work is silently counted as implemented.

## Card interaction follow-up - local, not deployed

The glow/reflection follow-up is implemented locally. The earlier deployments
above do not contain these additional effects.

- Summary, guide journey, and history cards gain an accent-tinted glow and a
  one-shot, 800 ms diagonal reflection on fine-pointer hover or keyboard focus.
- Only the explicit primary icon grows (14%); controls, chevrons, and dense
  inventory rows do not scale or lift. The overlay cannot intercept clicks.
- Reduced-motion mode removes the sweep, scaling, and lift while preserving
  visible focus. Forced-colors mode hides the decorative overlay; touch pointers
  do not receive hover motion.
- Visible workspace groups cycle evenly through teal, blue, and violet rather
  than hashing their IDs. Both gradient endpoints use the group's own accent.
  Filtering and pagination can change these decorative colors; status meanings,
  evidence, selection scope, and operational confirmations remain unchanged.
- Reflection strength differs by theme to preserve text contrast. The brighter
  light-theme reflection and restrained dark-theme reflection avoid washing out
  evidence or making light-mode gloss disappear against pale surfaces.

### Validation

Commands used the documented Node 24 wrapper.

| Command | Result |
| --- | --- |
| `npm run typecheck` | Passed |
| `npm run build` | Passed, including a rebuild after contrast tuning; existing large-chunk warning remains |
| `npm run lint` | Passed |
| `npm test` | Passed: 75 tooling, 38 functions, and 463 frontend tests; 576 total |
| `npm run validate:functions` | Passed: 8 authored/generated functions; zero unsafe function casts |

The focused workspace regression uses 31 workspaces with IDs that collide under
the previous hash. It checks balanced distribution across the first page, next
page, a five-workspace filtered subset, and clearing that filter.

Read-only browser validation used the supported authenticated local app:

- Confirmed the real hover glow, 14% icon transform, unchanged layout position,
  and retained semantic top-border colors. Keyboard focus receives the same
  treatment with a visible 2 px outline.
- Observed a moving 115-degree reflection at different animation positions; it
  completes once and disappears while hover remains. Guide links still reach
  and reveal their target chapter through the overlay.
- Verified history's adjacent primary icon grows on hover/focus without scaling
  unrelated icons. Both history and summary motion disappear under reduced motion.
- Emulated an actual coarse/no-hover pointer: no lift, scaling, or sweep occurred,
  even with a hovered element. Forced-colors retained native checkbox appearance
  and suppressed the reflection.
- Overview had no horizontal page overflow at 320, 768, 1280, and 1920 CSS pixels
  in both themes. Fourteen visible workspace groups split 5/5/4 across the palette.
- Sampled normal-text contrast against rendered card/group gradient stops and
  peak reflection was at least 4.59:1 in light mode and 4.85:1 in dark mode.
- No application errors were captured during the interaction checks.

No scans, checks, upgrades, or live record mutations were performed. Persistence
writes and deployed signed-in acceptance remain subject to the existing approved
scope and release gates; this follow-up has not been published.

## Neutral surfaces and Emerald appearance follow-up - local, not deployed

The combined light-mode and inventory refinement is implemented locally:

- Light mode uses a neutral `#F8FAFC` canvas without atmospheric color overlays,
  white cards and workspace headers, neutral inset children and hover states,
  and distinct selection. Dark mode retains depth and restrained group washes.
- Emerald is the default brand accent. Appearance settings offer Emerald, Ocean,
  and Violet independently of Light, Dark, or System. Validated browser-local
  preferences persist across reloads; storage failures are reported. System
  follows explicit host appearance before device preference.
- Both inventory tabs use balanced teal, blue, and violet strips and folder
  badges. Category colors remain decorative, not stable workspace identities or
  migration outcomes, and are independent of the chosen brand palette.
- Workspace and endpoint disclosure buttons are 40-by-40 rounded squares at the
  far right, with explicit Expand/Collapse labels and controlled-region IDs.
  Selection, menus, navigation, and operational actions remain independent.
  Flat workspace rows do not gain misleading disclosure controls.
- Counted semantic summary pills preserve failed, unavailable, follow-up, running,
  required, pending, unchecked, unread, incomplete, and verified states. Saved V2
  alone remains validation pending, not migration completion.
- Glow, 14% primary-icon growth, and the one-shot diagonal reflection remain.
  Light reflection is pearl rather than white-on-white; reduced-motion,
  forced-colors, input borders, visible focus, and metadata readability remain
  explicit requirements.

No backend, permission, migration, or deployment behavior is changed. The
user-owned local preview is retained; no live inventory or evidence writes are
part of visual validation.

### Read-only browser validation

- Exercised all six palette/theme combinations. Light canvas remains neutral
  with no atmospheric overlay in every palette; semantic colors do not follow
  the decorative palette.
- Sampled normal-text contrast against card, inset, hover, accent, semantic-pill,
  and navigation surfaces, including peak card reflection: at least 4.71:1.
- Grouped inventory has no horizontal page overflow or overlapping header
  sections at 320, 768, 1280, and 1920 CSS pixels in either theme. All disclosure
  targets remain 40-by-40. Flat-list actions also fit at all four widths.
- Workspaces has 17 visible rows distributed 6/6/5 across organizational accents,
  no false disclosure controls, and local table scrolling rather than page
  overflow on narrow screens. Guide cards also fit at 320 and 1280 pixels.
- Verified controlled-region IDs, independent endpoint expansion, retained child
  expansion after collapsing/reopening its workspace, selection, menu Escape,
  and distinct completion/upgrade summary counts without starting operations.
- Confirmed 14% icon growth, accent glow, and a moving 115-degree reflection with
  one iteration and zero ending opacity. Keyboard focus retains a 2 px outline.
  Reduced motion removes scale, lift, and sweep; forced colors hides the overlay
  and restores native checkboxes; a real coarse/no-hover emulation has no hover
  motion.
- Appearance popover fits 320 pixels without clipped radio labels, supports
  keyboard mode selection, and restores trigger focus on Escape. System follows
  device changes with explicit host precedence. Ocean/Dark choices survive an
  authenticated reload; the preview is left on Emerald/Light.
- The shared local backend intermittently returned GraphQL HTTP 502 errors after
  reload. Existing actionable read-error states appeared; the read-only saved
  checks retry recovered. Final inventory and evidence loading settled with no
  visible alerts. Authentication was not bypassed or changed.

Shared live records were not created, edited, or deleted. Record-write persistence
acceptance and deployed verification are outside this visual-only local pass.

### Static and regression validation

Commands used `npm exec --yes --package=node@24 --call "<command>"`.

| Command | Result |
| --- | --- |
| `npm run typecheck` | Passed |
| `npm run build` | Passed; existing large-chunk warning remains |
| `npm run lint` | Passed |
| `npm test -- -- --pool=threads --maxWorkers=1` | 75 tooling and 38 functions tests passed; frontend had 468 passed and one saved-inventory wait failure |
| `npm run -w @rayfin-app/frontend test -- src/App.spec.tsx --pool=threads --maxWorkers=1` | Passed: all 71 App tests, including the wait failure, without code changes |
| `npm run validate:functions` | Passed: 8 authored/generated functions; zero unsafe function casts |

Across the full campaign and App-suite rerun, all 582 tests were verified. The
new regressions cover mixed completion/version evidence, independent disclosures,
balanced accents in both tabs, browser-local preferences, mounted theme-consumer
synchronization, System appearance, and blocked preference writes.

Initial focused invocations intermittently failed to start Vitest workers before
collecting tests. A single thread worker completed the full frontend suite. The
one full-run App failure occurred while waiting for the initial saved inventory;
the complete App suite passed on rerun. No runner configuration, application
timeouts, or operational behavior was changed to hide these failures.

This follow-up is not deployed.
