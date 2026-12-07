# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
This project uses weekly date-based versions (`YYYY.MM.DD`), not Semantic Versioning.
The date identifies Monday in UTC. Additional releases that week use `-r1`, `-r2`, and so on.

## [Unreleased](https://github.com/tiagobalabuch/fabric-sqlep-mds-upgrade/compare/v2026.12.07...HEAD)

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

