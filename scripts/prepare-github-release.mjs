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

You need Node.js 24 LTS (with npm), Git, and a Fabric workspace with assigned
capacity and Contributor/Admin access. Fabric Apps (preview) must be enabled
for your account. Approved access to the locked dependency feed is also required;
see [setup help](${sourceUrl}/docs/deployment.md#package-feed-access).

Run these commands in a terminal:

\`\`\`powershell
npx --yes --package=@microsoft/rayfin-cli@${cliVersion} rayfin init md-synclens --template "${templateUrl}" --skip-install
cd md-synclens
npm run deploy
\`\`\`

Follow the prompts to sign in, review your tenant and workspace, and confirm
deployment. Keep the generated folder for updates. Before sharing the app,
complete the [verification checklist](${sourceUrl}/docs/deployment.md#verify-before-sharing).

Prefer not to use Git? Download \`${path.basename(archive)}\` below, verify its
SHA-256 checksum against the accompanying \`.sha256\` file, extract it, and run
\`npm run deploy\` in the enclosed app folder.

## Limits and updates

The app does not submit upgrades, modify Fabric tables, or run notebooks.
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
