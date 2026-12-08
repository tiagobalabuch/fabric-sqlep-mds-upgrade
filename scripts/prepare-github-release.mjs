import { appendFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { run } from './deploy.mjs';
import { packageRelease, readRelease } from './package-release.mjs';
import { changelogEntry } from './prepare-changelog.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export async function prepareGitHubRelease({
  cwd = root,
  repository,
  expectedCommit,
  execute = run,
} = {}) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository ?? '')) {
    throw new Error('Expected a GitHub repository in owner/name format.');
  }
  const git = (args) => execute('git', args, { cwd, capture: true });
  const gh = (args) => execute('gh', args, { cwd, capture: true });
  const commit = (await git(['rev-parse', 'HEAD'])).trim();
  if (!/^[0-9a-f]{40}$/.test(expectedCommit ?? '') || commit !== expectedCommit) {
    throw new Error('Checked-out HEAD must match the workflow commit.');
  }
  const release = await readRelease(cwd);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(release.releasedAt ?? '') ||
      !Array.isArray(release.notes) || !release.notes.length ||
      release.notes.some((note) => typeof note !== 'string' || !note.trim())) {
    throw new Error('Committed release metadata must contain a release date and non-empty release notes.');
  }
  const lock = JSON.parse(await git(['show', 'HEAD:package-lock.json']));
  const cliVersion = lock.packages?.['node_modules/@microsoft/rayfin-cli']?.version;
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(cliVersion ?? '')) {
    throw new Error('Cannot determine an exact Rayfin CLI version from the committed lockfile.');
  }
  const tag = `v${release.version}`;
  const changelog = changelogEntry(await git(['show', 'HEAD:CHANGELOG.md']), release.version).text;
  const refs = JSON.parse(await gh(['api', `repos/${repository}/git/matching-refs/tags/${tag}`]));
  if (!Array.isArray(refs)) throw new Error('GitHub did not return a tag reference list.');
  if (refs.some((ref) => ref.ref === `refs/tags/${tag}`)) {
    throw new Error(`${tag} already exists. Choose a new release revision; tags and releases are never overwritten.`);
  }
  const archive = await packageRelease({ cwd, tag });
  const templateUrl = `https://github.com/${repository}.git#${tag}`;
  const sourceUrl = `https://github.com/${repository}/blob/${tag}`;
  const notesFile = path.join(path.dirname(archive), 'RELEASE_NOTES.md');
  await writeFile(notesFile, `# MD SyncLens ${release.version}

Released: ${release.releasedAt}
Source commit: [${commit}](https://github.com/${repository}/commit/${commit})

${changelog}

## Install in your Fabric tenant

You need Node.js with npm, and a Fabric workspace with assigned
capacity and Contributor/Admin access. Fabric Apps (preview) must be enabled
for the deployment identity. Choose **user account (UPN)** or **service principal
(SPN)** below. Install once per hosting workspace/app, then share the app link;
viewers do not install their own copies.

### Node.js 24, even if a newer Node version is installed

Every Node/npm command below explicitly selects Node.js 24. npm downloads/caches
it for that command and its child processes; your default Node installation is
unchanged. No uninstall, global downgrade, or separate version manager is needed.
Verify the selected runtime with:

\`\`\`powershell
npm exec --yes --package=node@24 -- node --version
\`\`\`

Expect \`v24.x.x\`. Internet access is needed for the initial download.
If npm is not installed, install Node.js 24 LTS with npm first.

### Simplest installation: release archive + user account (UPN)

1. Download [\`${path.basename(archive)}\`](https://github.com/${repository}/releases/download/${tag}/${path.basename(archive)})
   and its [SHA-256 checksum](https://github.com/${repository}/releases/download/${tag}/${path.basename(archive)}.sha256).
2. [Verify the checksum and extract the archive](${sourceUrl}/docs/deployment.md#install-from-a-release-archive).
   Open a terminal in the enclosed app folder containing \`package.json\`.
3. Run this one deployment command:

\`\`\`powershell
npm exec --yes --package=node@24 --call "npm run deploy"
\`\`\`

No Git, template initialization, or separate \`npm install\` is needed. The
installer asks for tenant/workspace/app, opens Microsoft sign-in for your UPN,
previews the destination, and requires workspace confirmation before deploying.
It prints stage timings and the expected release/build ID.
Matching release validation avoids repeating the exhaustive CI suite; changed
sources receive full source checks. The final target-specific build still runs.

### Alternative: Git template + user account (UPN)

If Git is installed, use a fresh folder:

\`\`\`powershell
npx --yes --package=node@24 --package=@microsoft/rayfin-cli@${cliVersion} rayfin init md-synclens --template "${templateUrl}" --skip-install
cd md-synclens
npm exec --yes --package=node@24 --call "npm run deploy"
\`\`\`

### Service principal (SPN) installation

**Runtime warning:** Fabric's [List SQL Endpoints API](https://learn.microsoft.com/rest/api/fabric/sqlendpoint/items/list-sql-endpoints#microsoft-entra-supported-identities)
does not support SPNs or managed identities. Runtime Fabric calls use the app
item owner's identity, not each viewer's. If that owner is an SPN, SQL endpoint
discovery will not work. Use a user-account owner when discovery is required.
SPN deployment is documented from the installed CLI contract, not live-certified.

1. Download, verify and extract the same archive above (no Git needed), or run
   only the first two Git-template commands above. **Do not run the guided
   installer for SPN deployment**: it performs user-account login.
2. Use an approved Entra app registration/service principal with a valid client
   secret **value** (not secret ID), Contributor/Admin access to the hosting
   workspace, and the tenant setting **Service principals can use Fabric APIs**
   enabled for that principal or its approved group.
3. Inject \`RAYFIN_DEPLOY_CLIENT_ID\`, \`RAYFIN_DEPLOY_CLIENT_SECRET\`, and
   \`RAYFIN_DEPLOY_TENANT_ID\` through your approved secret manager/CI settings.
   Never paste real secrets into commands, chat, source or release notes.
4. In PowerShell, from the app folder, run each command separately and stop on
   any error. Replace the workspace placeholder with your approved workspace GUID:

\`\`\`powershell
npm exec --yes --package=node@24 --call "npm run deploy:check"
$rayfinCli = ".\\node_modules\\@microsoft\\rayfin-cli\\scripts\\main"
npm exec --yes --package=node@24 -- node $rayfinCli login --service-principal --client-id "$env:RAYFIN_DEPLOY_CLIENT_ID" --client-secret "$env:RAYFIN_DEPLOY_CLIENT_SECRET" --tenant "$env:RAYFIN_DEPLOY_TENANT_ID"
npm exec --yes --package=node@24 -- node $rayfinCli login status
npm exec --yes --package=node@24 -- node $rayfinCli up --dry-run --workspace-id "<hosting-workspace-id>" --item-name "MD SyncLens"
# Review identity, tenant, workspace and app before this remote write.
npm exec --yes --package=node@24 -- node $rayfinCli up --workspace-id "<hosting-workspace-id>" --item-name "MD SyncLens"
npm exec --yes --package=node@24 -- node $rayfinCli up status
\`\`\`

The CLI path refers to the locked dependencies installed by \`deploy:check\`.
Direct argument passing avoids embedding the secret in a shell command string,
but the CLI still receives it as a process argument and persists credentials
under \`~/.rayfin/\`. Use an isolated runner/profile, disable command tracing, and
never share that profile or unredacted logs. Deployment may still ask about item
reuse; do not approve an unrelated app or add \`--force\`.
See the [full SPN guide](https://github.com/${repository}/blob/main/docs/deployment.md#service-principal-spn-deployment)
for prerequisites, credential handling, and non-Windows guidance.

### Verify and keep the installation

After deployment, reload the app and confirm **Help > App release** shows
\`${release.version}\`; compare the build ID when printed by the installer.
Complete the [verification checklist](${sourceUrl}/docs/deployment.md#verify-before-sharing)
before sharing the link. Keep the app folder and its deployment state privately
for updates. Initializing this tag always installs this exact release,
not future commits or later releases. Discovery audit views require a release
that includes them and a new discovery run; old runs are not backfilled.

## Limits and updates

Deploying does not itself run discovery or submit an endpoint upgrade. In-app
upgrade actions require explicit confirmation and use the app owner's access.
Unverified responses are not proof of readiness or successful migration.
Publishing this release does not deploy to or automatically update any tenant.
Existing installations should follow the [update instructions](${sourceUrl}/docs/deployment.md#update-your-installation);
do not initialize a new template over a deployed folder.
`);
  await gh(['api', `repos/${repository}/git/refs`, '--method', 'POST',
    '-f', `ref=refs/tags/${tag}`, '-f', `sha=${commit}`]);
  await gh(['release', 'create', tag, archive, `${archive}.sha256`,
    '--repo', repository, '--verify-tag', '--target', commit,
    '--title', `MD SyncLens ${release.version}`, '--notes-file', notesFile,
    '--draft', '--latest=false']);
  return { tag, templateUrl };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  Promise.resolve().then(async () => {
    if (process.env.GITHUB_ACTIONS !== 'true' || !process.env.GITHUB_OUTPUT) {
      throw new Error('Run Publish release in GitHub Actions; this command creates a tag and draft release.');
    }
    const result = await prepareGitHubRelease({
      repository: process.env.GITHUB_REPOSITORY,
      expectedCommit: process.env.RELEASE_COMMIT,
    });
    await appendFile(process.env.GITHUB_OUTPUT, `tag=${result.tag}\ntemplate-url=${result.templateUrl}\n`);
    console.log(`Created draft ${result.tag}. Publication still requires the tagged-template check.`);
  }).catch((error) => {
    console.error(error.message);
    console.error('If a tag or draft was created, inspect it before retrying. Nothing is overwritten automatically.');
    process.exitCode = 1;
  });
}
