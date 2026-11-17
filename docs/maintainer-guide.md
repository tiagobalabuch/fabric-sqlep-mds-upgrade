# Development and release publishing

For ordinary installation, use the [quick start](../README.md#install-the-app).
For installation errors or updates, see [setup help](deployment.md).
This guide covers development, alternative setup, and distributing releases.

## Prepare a release

[app-release.json](../app-release.json) controls the release shown in the app.
The current release packager expects `YYYY.MM.DD-rN`. Follow the
[app release convention](app-guide.md#app-releases-and-support) when choosing the
release week, revision, date, and notes.

1. Commit the intended source, lockfile, release metadata, and tooling.
2. Run **Prepare release** from GitHub Actions, or push a tag exactly matching
   `v<version>`, for example `v2026.11.16-r11`.
3. The [release workflow](../.github/workflows/release.yml) uses Node.js 24,
   attempts a clean dependency installation, runs the static gates, and packages
   committed `HEAD` only. It never authenticates to Fabric, deploys to a tenant,
   or publishes a GitHub Release.
4. Download the workflow artifact. Inspect its source archive and SHA-256 file,
   and test the installer with an authorized external user. A feed-access failure
   is a release blocker, not a reason to bypass validation. No package credentials
   are provided to the workflow; administrators must resolve access through an
   approved mechanism before releases can pass.
5. Create a GitHub Release for that exact commit/tag and attach the `.tar.gz`
   and `.sha256` files. Include requirements, changes, known limitations, and
   migration/data-loss warnings. Validate checksum equality with the downloaded
   archive (PowerShell: `Get-FileHash <archive-name> -Algorithm SHA256`).

For local packaging after validation, run `npm run release:package`. Git and
`tar` are required for packaging, not installation. Output goes to the ignored
`release` folder. Uncommitted changes are deliberately not packaged. The archive
contains source, a version/commit manifest, and installation tooling, not compiled
tenant-specific assets or dependencies. Local environment/deployment state,
credentials, generated build folders, agent tooling, and deployed redirect origins
are excluded.

Before advertising general availability, confirm an external user can download
every locked dependency and complete installation without internal credentials.
See [package-feed access](deployment.md#package-feed-access).

## Validate without deploying

With Node.js 24 LTS, run:

```powershell
npm run deploy:check
```

This installs locked dependencies and runs typecheck, build, lint, tests, and the
function validator. It requires package access and writes local build artifacts,
but does not sign in to or access Fabric. Passing locally does not prove external
users have feed access.

## Manual deployment

Use the guided installer for normal installations. For direct CLI use, first
confirm the [prerequisites](../README.md#install-the-app) and
[permissions](deployment.md#permissions), then install dependencies and validate:

```powershell
npm run deploy:check
```

Sign in to the intended tenant and check the active account:

```powershell
npx rayfin login --tenant "<your-tenant-id>"
npx rayfin login status
```

Replace `<your-workspace-id>` with the GUID of the approved hosting workspace.
Preview the destination, review it, and then deploy:

```powershell
npx rayfin up --dry-run --workspace-id "<your-workspace-id>" --item-name "MD SyncLens"
npx rayfin up --workspace-id "<your-workspace-id>" --item-name "MD SyncLens"
npx rayfin up status
```

Deployment provisions or reuses the app, applies its database schema, deploys
backend functions, and builds and uploads the frontend. Review any existing-item
reuse prompt; do not reuse an unrelated app or bypass data-loss warnings with
`--force`. Complete the [runtime verification](deployment.md#verify-before-sharing)
before sharing. For updates, retain the existing deployment registry and reuse
the same workspace and app.

### Environment configuration

[rayfin/rayfin.yml](../rayfin/rayfin.yml) declares the services. Preserve Fabric
authentication, protected hosting, application-authenticated functions, and
password-auth disablement.

The CLI generates deployment identifiers, backend URLs, publishable keys, and
frontend environment values. It adds the deployed hosting URL to the allowed
redirect URIs. Never copy another environment's generated files into a deployment.
Deployment state, local environment files, and local function settings are ignored
by Git. Keep tenant-specific hosting URLs out of shared configuration changes.
No AI skills, scaffolding packs, or agent setup are needed.

## Alternative: Codespaces

[![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/tiagobalabuch/fabric-sqlep-mds-upgrade)

The prepared Codespace supplies Node.js 24. The button opens the repository's
default branch; select a tested release tag in the creation options for a pinned
version. Run `npm run deploy` in the terminal when ready. Creation does not
install dependencies, sign in, or deploy automatically.

GitHub access, Codespaces quota/billing, package-feed access, and Fabric permissions
still apply. Browser sign-in and secure OS credential storage must work in the
Codespace. If authentication fails because no secure keychain is available, use
the local installer instead; it does not enable plaintext token storage as a
workaround. Keep the Codespace private and stop it when finished. Retain deployment
state securely if you plan to update from another computer.

The deployed app runs in your Fabric tenant, not Codespaces.

## Development

Install Node.js 24 LTS, the locked dependencies with `npm ci`, and Azure Functions
Core Tools v4 for local backend functions, then run:

```powershell
npm run dev -- --workspace "Your Fabric workspace"
```

This uses a managed Fabric backend and can provision resources in that workspace.
The build/typecheck commands also validate agreement between backend functions
and their frontend contracts. Run that check separately with
`npm run validate:functions`.

### Repository layout

| Path | Purpose |
| --- | --- |
| [packages/frontend](../packages/frontend) | React UI, authentication, and app tests |
| [packages/functions](../packages/functions) | Fabric discovery and assessment API calls |
| [packages/data](../packages/data) | Persisted entities and access policies |
| [packages/shared](../packages/shared) | Shared contracts |
| [rayfin](../rayfin) | Fabric service configuration |
| [scripts](../scripts) | Deployment tooling, release packager, validators, and tests |
| [docs/app-guide.md](app-guide.md) | Detailed app behavior and safety boundaries |

## Enterprise deployment

The release workflow is intentionally not an unattended tenant-deployment
pipeline. Organizations can add one later with protected environments, approvals,
explicit workspace targeting, and approved credential handling. First validate
the deployment owner and runtime identity behavior: service-principal CLI login
support does not establish that this app's user-dependent discovery will work.
