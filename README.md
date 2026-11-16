# MD SyncLens

Inventory SQL analytics endpoints and track metadata sync migration evidence in
your own Microsoft Fabric environment.

- Discover accessible workspaces, SQL endpoints, domains, and capacity details.
- Run version and preflight API checks and retain their traces.
- Review migration guidance and keep caller-private records and evidence.

**Current boundary:** the app does not submit upgrades, modify Fabric tables,
or run notebooks. Upgrade execution and verified preflight/result interpretation
await the API owner's confirmed contract. The response adapter is deliberately
unconfigured in [assessment-contract.ts](packages/functions/src/assessment-contract.ts);
unmapped responses are not reported as verified success.
See the [app guide](docs/app-guide.md) for workflow details and limitations.

## Prerequisites

- Node.js 24 LTS and npm.
- Access to the npm registry hosting the `@microsoft/rayfin-*` dependencies.
  If installation returns 401, 403, or 404 for those packages, configure registry
  access with your platform administrator before continuing.
- A Fabric workspace on an assigned Fabric capacity, with permission to create
  and edit Fabric data apps (Contributor or Admin).
- The **Fabric Apps (preview)** tenant setting enabled for your account.
- A Microsoft Entra user account with access to the workspaces you want to scan.
  SQL endpoint listing currently requires a user identity, not a service principal.

Discovery requires `Workspace.Read.All` and at least Viewer access to scanned
workspaces. Domain enrichment requires `Domain.Read.All`. Capacity details require
`Capacity.Read.All` and capacity administrator or contributor access. Missing
enrichment permissions produce explicit findings rather than hiding endpoints.
Signing in alone does not grant these permissions or access to version/preflight APIs.

**Sharing:** backend discovery uses the Fabric app owner's identity, not each
viewer's identity. Share the app only with people allowed to see that owner's
discoverable inventory. Saved records are private to each signed-in user; this
is not a team-shared inventory or an immutable audit log.

## Deploy to your Fabric workspace

Clone or download this repository, open a terminal in its root directory, and
install the locked dependencies:

```powershell
npm ci
```

Sign in to your tenant and verify the active account:

```powershell
npx rayfin login --tenant "<your-tenant-id>"
npx rayfin login status
```

Validate the app:

```powershell
npm run typecheck
npm run build
npm run lint
npm test
```

Replace `<your-workspace-id>` below with the GUID of your **hosting** workspace.
It is not the scope of inventory discovery. Preview the operation, review its
target, and then deploy:

```powershell
npx rayfin up --dry-run --workspace-id "<your-workspace-id>" --item-name "MD SyncLens"
npx rayfin up --workspace-id "<your-workspace-id>" --item-name "MD SyncLens"
npx rayfin up status
```

Deployment provisions or reuses the app, applies its database schema, deploys
backend functions, and builds and uploads the frontend. Review any existing-item
reuse prompt; do not reuse an unrelated app or bypass data-loss warnings with
`--force`.

Open the hosting URL printed by the CLI:

1. Confirm Microsoft sign-in protects the app.
2. Open **Discovery** and select **Rediscover**; review any permission findings.
3. Add a registration, reload, edit it, and reload again to verify persistence.
4. Confirm version/preflight failures or unverified responses are shown honestly;
   V2 alone does not certify migration completion.

For updates, pull the new code, run `npm ci` and the validation commands again,
then repeat the deployment commands for the same workspace and app.

### Environment configuration

[rayfin/rayfin.yml](rayfin/rayfin.yml) declares the services. Fabric authentication,
protected hosting, application-authenticated functions, and password-auth
disablement are already configured; preserve these settings.

The CLI generates deployment identifiers, backend URLs, publishable keys, and
frontend environment values. It also adds the deployed hosting URL to the allowed
redirect URIs. Do not copy another environment's generated files into your deployment.
Deployment state, local environment files, and local function settings are ignored
by Git. Keep tenant-specific hosting URLs out of shared configuration changes.
No AI skills, scaffolding packs, or agent setup are needed.

## Development

Install Azure Functions Core Tools v4 for local backend functions, then run:

```powershell
npm run dev -- --workspace "Your Fabric workspace"
```

This uses a managed Fabric backend and can provision resources in that workspace.
The build/typecheck commands also validate agreement between backend functions
and their frontend contracts. Run that check separately with
`npm run validate:functions`.

## Repository layout

| Path | Purpose |
| --- | --- |
| [packages/frontend](packages/frontend) | React UI, authentication, and app tests |
| [packages/functions](packages/functions) | Fabric discovery and assessment API calls |
| [packages/data](packages/data) | Persisted entities and access policies |
| [packages/shared](packages/shared) | Shared contracts |
| [rayfin](rayfin) | Fabric service configuration |
| [scripts](scripts) | Function-contract validator and its tests |
| [docs/app-guide.md](docs/app-guide.md) | Detailed app behavior and safety boundaries |

[app-release.json](app-release.json) controls the release shown in the app.
See the [release convention](docs/app-guide.md#app-releases-and-support) before
publishing a new app version.
