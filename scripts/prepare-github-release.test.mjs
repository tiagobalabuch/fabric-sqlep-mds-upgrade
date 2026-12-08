import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { run } from './deploy.mjs';
import { prepareGitHubRelease } from './prepare-github-release.mjs';

const version = '2026.11.30';
const tag = `v${version}`;

async function fixture(t) {
  const cwd = await mkdtemp(path.join(os.tmpdir(), 'mdsynclens-publish-test-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  for (const directory of ['scripts', 'rayfin']) await mkdir(path.join(cwd, directory));
  const files = {
    'app-release.json': JSON.stringify({ version, releasedAt: '2026-11-30', notes: ['Simplified installation.'] }),
    'CHANGELOG.md': `# Changelog\n\n## [Unreleased]\n\n- Future work.\n\n## [${version}](https://github.com/example/md-synclens/compare/v2026.11.16-r11...${tag}) - 2026-11-30\n\n### Added\n\n- Generated installation changes.\n\n### Deployment notes\n\nReview schema changes.\n\n## [2026.11.16-r11] - 2026-11-16\n\n### Fixed\n\n- Older changes.\n`,
    'package.json': '{}',
    'package-lock.json': JSON.stringify({ packages: { 'node_modules/@microsoft/rayfin-cli': { version: '1.36.2' } } }),
    'rayfin-template.yml': 'apiVersion: v1\nentries:\n  - path: .\n',
    'scripts/deploy.mjs': 'fixture installer',
    'rayfin/rayfin.yml': 'services:\n  auth:\n    allowedRedirectUris:\n      - http://localhost:5173\n',
  };
  for (const [filename, content] of Object.entries(files)) await writeFile(path.join(cwd, filename), content);
  const git = (args) => run('git', args, { cwd, capture: true });
  await git(['init']);
  await git(['add', '.']);
  await git(['-c', 'user.name=Release Test', '-c', 'user.email=test@example.test',
    '-c', 'commit.gpgsign=false', 'commit', '-m', 'release fixture']);
  const calls = [];
  const options = {
    cwd,
    repository: 'example/md-synclens',
    expectedCommit: (await git(['rev-parse', 'HEAD'])).trim(),
    execute: async (command, args, settings) => {
      if (command === 'git') return run(command, args, settings);
      assert.equal(command, 'gh');
      calls.push(args);
      if (args[1]?.includes('matching-refs')) return '[]';
      return '';
    },
  };
  return { cwd, calls, options };
}

test('prepares committed source and pinned installation notes, creating only a new tag and draft', async (t) => {
  const h = await fixture(t);
  await writeFile(path.join(h.cwd, 'app-release.json'), JSON.stringify({ version: '2099.01.01-r1' }));
  await writeFile(path.join(h.cwd, 'CHANGELOG.md'), '# Uncommitted notes');
  const result = await prepareGitHubRelease(h.options);
  assert.deepEqual(result, { tag, templateUrl: `https://github.com/example/md-synclens.git#${tag}` });
  const notes = await readFile(path.join(h.cwd, 'release', 'RELEASE_NOTES.md'), 'utf8');
  assert.ok(notes.includes(`@microsoft/rayfin-cli@1.36.2 rayfin init md-synclens --template "${result.templateUrl}" --skip-install`));
  assert.match(notes, /--package=node@24 --package=@microsoft\/rayfin-cli/);
  assert.match(notes, /cd md-synclens\nnpm exec --yes --package=node@24 --call "npm run deploy"/);
  assert.match(notes, /Help > App release/);
  assert.ok(notes.indexOf('### Simplest installation: release archive') <
    notes.indexOf('### Alternative: Git template'));
  assert.match(notes, /No Git, template initialization, or separate `npm install` is needed/);
  assert.match(notes, /### Service principal \(SPN\) installation/);
  const spn = notes.slice(notes.indexOf('### Service principal (SPN) installation'),
    notes.indexOf('### Verify and keep the installation'));
  assert.match(spn, /does not support SPNs or managed identities/);
  assert.match(spn, /app[\s\S]*item owner's identity/);
  assert.match(spn, /not live-certified/);
  assert.ok(spn.includes('$rayfinCli = ".\\node_modules\\@microsoft\\rayfin-cli\\scripts\\main"'));
  assert.ok(spn.includes('npm exec --yes --package=node@24 -- node $rayfinCli login --service-principal ' +
    '--client-id "$env:RAYFIN_DEPLOY_CLIENT_ID" --client-secret "$env:RAYFIN_DEPLOY_CLIENT_SECRET" ' +
    '--tenant "$env:RAYFIN_DEPLOY_TENANT_ID"'));
  assert.match(spn, /node \$rayfinCli up --dry-run/);
  assert.match(spn, /node \$rayfinCli up status/);
  assert.doesNotMatch(spn, /--call[^\r\n]*--client-secret/);
  assert.match(notes, /default Node installation is[\r\n ]+unchanged/);
  const commands = notes.split(/\r?\n/).filter(line => /^(?:npm|npx|node)\s/.test(line));
  assert.ok(commands.length >= 10);
  for (const command of commands) assert.match(command, /--package=node@24/, command);
  assert.doesNotMatch(notes, /#package-feed-access|The app does not submit upgrades/);
  assert.match(notes, /Generated installation changes/);
  assert.match(notes, /### Added/);
  assert.match(notes, /### Deployment notes\n\nReview schema changes/);
  assert.doesNotMatch(notes, /Uncommitted notes|Simplified installation|Future work|Older changes/);
  assert.ok(notes.includes(h.options.expectedCommit));
  assert.doesNotMatch(notes, /2099|<release-tag>/);
  assert.deepEqual(h.calls[1], ['api', 'repos/example/md-synclens/git/refs', '--method', 'POST',
    '-f', `ref=refs/tags/${tag}`, '-f', `sha=${h.options.expectedCommit}`]);
  const create = h.calls[2];
  assert.deepEqual(create.slice(0, 3), ['release', 'create', tag]);
  assert.ok(create.includes('--draft') && create.includes('--latest=false') && create.includes('--verify-tag'));
  const archive = create[3];
  assert.ok((await readFile(archive)).length > 0);
  assert.match(await readFile(`${archive}.sha256`, 'utf8'), /^[a-f0-9]{64}  MD-SyncLens-/);
  assert.equal(h.calls.length, 3);
});

test('missing release changelog entry blocks publication before remote writes', async (t) => {
  const h = await fixture(t);
  const execute = h.options.execute;
  await assert.rejects(prepareGitHubRelease({
    ...h.options,
    execute: (command, args, settings) => command === 'git' && args[1] === 'HEAD:CHANGELOG.md'
      ? '# Changelog\n' : execute(command, args, settings),
  }), /no entry.*generation/);
  assert.equal(h.calls.length, 0);
});

test('existing tags and mismatched workflow commits stop before any remote write', async (t) => {
  const h = await fixture(t);
  const execute = h.options.execute;
  await assert.rejects(prepareGitHubRelease({
    ...h.options,
    execute: (command, args, settings) => args[1]?.includes('matching-refs')
      ? JSON.stringify([{ ref: `refs/tags/${tag}` }]) : execute(command, args, settings),
  }), /already exists/);
  assert.equal(h.calls.length, 0);
  await assert.rejects(prepareGitHubRelease({
    ...h.options, expectedCommit: '0'.repeat(40),
  }), /workflow commit/);
  assert.equal(h.calls.length, 0);
});

test('a tag creation failure stops before release creation and is not hidden', async (t) => {
  const h = await fixture(t);
  const execute = h.options.execute;
  await assert.rejects(prepareGitHubRelease({
    ...h.options,
    execute: (command, args, settings) => {
      if (args.includes('POST')) throw new Error('GitHub rejected tag creation');
      return execute(command, args, settings);
    },
  }), /GitHub rejected tag creation/);
  assert.equal(h.calls.length, 1);
});
