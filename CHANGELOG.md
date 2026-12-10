# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
This project uses weekly date-based versions (`YYYY.MM.DD`), not Semantic Versioning.
The date identifies Monday in UTC. Additional releases that week use `-r1`, `-r2`, and so on.

## [Unreleased](https://github.com/tiagobalabuch/fabric-sqlep-mds-upgrade/compare/v2026.12.07-r1...HEAD)

### Documentation

- Replace all 12 documentation screenshots with the current app UI, including
  discovery, version check, ready/blocked preflight, upgrade review, completed
  results, inventory, inspection, history, evidence and the focused guide.
- Add a one-minute captioned, silent UI walkthrough and reproducible isolated
  full-app media capture using generated saved states, without live operations.
  Keep synthetic illustrations distinct from hosted validation.

## [2026.12.07-r1](https://github.com/tiagobalabuch/fabric-sqlep-mds-upgrade/compare/v2026.12.07...v2026.12.07-r1) - 2026-12-10

<!-- generated-commits:start -->
### Added

- Enhance migration history functionality and UI modernization.
- Enhance theme management with appearance settings and accent palettes.
- Enhance migration store with preflight recovery handling and snapshot validation.
<!-- generated-commits:end -->

### Highlights

- Refresh the app shell, overview, inventory filters, and migration history with
  clearer hierarchy, compact diagnostics, and responsive layouts.
- Add browser-local Light, Dark, and System appearance preferences with Emerald,
  Ocean, and Violet accent palettes.
- Inspect saved resource details and copy identifiers without starting Fabric
  operations; keep operational actions and navigation explicit.
- Show one migration workflow or guide step at a time, retaining full-guide
  reading, deep links, and keyboard navigation. Keep the viewport stationary
  when switching visible guide tabs.
- Simplify discovery history with two-line run headers, key-event activity logs,
  clearer coverage findings, and compact recorded API method/route rows.
  Keep unavailable traces distinct from zero recorded attempts.
- Show full copyable workspace identifiers, subtle event-detail icons, and
  explicit endpoint, capacity, and saved-workspace count units.
- Recover untracked preflight attempts through an acknowledged, recorded
  decision: attach a known operation ID for tracking or close the saved attempt.
  Closing does not cancel the Fabric operation or establish readiness.
- Reject stale migration-record saves and preserve failed-operation diagnostics
  and non-retriable guidance without promoting uncertain results to success.
- Clarify Node.js 24 installation, user-account versus service-principal setup,
  and the app-owner identity used for Fabric API calls.

### Deployment notes

- No database schema changes are required by this release. Existing app/database
  identities, shared-data access, and explicit upgrade confirmation are unchanged.
- Publishing does not update installed apps. Use the documented updater and
  verify the release and build ID after deployment. Fabric runtime, authentication,
  and persistence verification remain separate from local static validation.

## [2026.12.07](https://github.com/tiagobalabuch/fabric-sqlep-mds-upgrade/compare/v2026.11.30-r2...v2026.12.07) - 2026-12-07

<!-- generated-commits:start -->
### Added

- Enhance deployment validation and release processes.
<!-- generated-commits:end -->

### Changed

- Report deployment stage timings and periodic progress, check and reuse
  matching dependencies, and avoid a redundant preliminary frontend build.
- Publish source-matched CI validation receipts so unchanged releases use focused
  local checks; preserve exhaustive CI/source checks, target approval and the
  final target-specific build.
- Run generated installation commands with Node.js 24 without replacing another
  default Node version, and distinguish the installed release from newer source.

### Fixed

- Distinguish the next release as r3 and print the production build ID for
  comparison with Help, since the r2 label alone cannot distinguish deployed
  builds. The current r2 source already includes discovery auditing.

## [2026.11.30-r2](https://github.com/tiagobalabuch/fabric-sqlep-mds-upgrade/compare/v2026.11.30...v2026.11.30-r2) - 2026-12-04

<!-- generated-commits:start -->
### Added

- Add discovery audit functionality and tests.

### Changed

- Enhance shared data access and improve documentation.
<!-- generated-commits:end -->

## [2026.11.30](https://github.com/tiagobalabuch/fabric-sqlep-mds-upgrade/compare/v2026.11.16-r23...v2026.11.30) - 2026-11-30

<!-- generated-commits:start -->
### Added

- Enhance README and deployment documentation for release tag handling and GitHub access.
- Enhance migration assessment with improved error handling and polling mechanism.
- Enhance migration assessment and execution components.
- Enhance migration validation and API trace components.
- Enhance migration components and logic.

### Changed

- Enhance migration status presentation and improve UI components.
- Update migration validation and assessment logic.
- Remove Welcome component and its tests; deduplicate workspace filter targets in EndpointInventory; update utility function for class name merging.
- Add documentation for maintenance, overview, upgrade results, version checks, and preflight processes.
<!-- generated-commits:end -->

## [2026.11.16-r23](https://github.com/tiagobalabuch/fabric-sqlep-mds-upgrade/compare/v2026.11.16-r17...v2026.11.16-r23) - 2026-11-18

<!-- generated-commits:start -->
### Added

- Enhance deployment and update processes with improved logging and verification steps.
- Update app release version to 2026.11.16-r19 and enhance workspace management features.
- Add upgrade assessment functionality and enhance assessment types.
- Enhance EndpointInventory component with improved UI and functionality.

### Changed

- Refactor Endpoint Inventory and Item Overview components.
- Improve discovery components and UI interactions.
- Refactor app documentation and enhance contribution guidelines.
<!-- generated-commits:end -->

## [2026.11.16-r17](https://github.com/tiagobalabuch/fabric-sqlep-mds-upgrade/compare/v2026.11.16-r16...v2026.11.16-r17) - 2026-11-17

<!-- generated-commits:start -->
### Added

- Enhance updater functionality with legacy bootstrap support and error handling.
<!-- generated-commits:end -->

## [2026.11.16-r16](https://github.com/tiagobalabuch/fabric-sqlep-mds-upgrade/compare/v2026.11.16-r13...v2026.11.16-r16) - 2026-11-17

<!-- generated-commits:start -->
### Added

- Implement inventory removal functionality and UI component.
- Implement inventory removal functionality and UI updates.
<!-- generated-commits:end -->

