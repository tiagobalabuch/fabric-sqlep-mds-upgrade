import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { run } from './deploy.mjs';
import { changelogEntry, commitReleaseChangelog, prepareChangelog } from './prepare-changelog.mjs';
import { recordValidation, sourceFingerprint, validationReceipt } from './deployment-preparation.mjs';

async function fixture(t, version = '2026.11.16-r15', releasedAt = '2026-11-17') {
  const cwd = await mkdtemp(path.join(os.tmpdir(), 'mdsynclens-changelog-test-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const git = (args) => run('git', args, { cwd, capture: true });
  await git(['init']);
  await git(['config', 'user.name', 'Release Test']);
  await git(['config', 'user.email', 'test@example.test']);
  await git(['config', 'commit.gpgsign', 'false']);
  const commit = async (subject) => {
    await git(['add', '.']);
    await git(['commit', '--allow-empty', '-m', subject]);
  };
  await writeFile(path.join(cwd, 'app-release.json'), JSON.stringify({
    version, releasedAt, notes: ['App summary stays unchanged.'],
  }));
  await commit('Initial implementation');
  return { cwd, git, commit, file: path.join(cwd, 'CHANGELOG.md') };
}

test('uses all commits since the nearest release tag, preserves history and manual notes on reruns', async (t) => {
  const h = await fixture(t);
  await h.git(['tag', 'v2026.11.16-r12']);
  await h.commit('Earlier release changes');
  await h.git(['tag', 'v2026.11.16-r13']);
  await h.git(['tag', 'not-a-release']);
  await h.commit('feat: add inventory removal');
  await h.commit('fix: handle [missing] <resources>');
  const history = '## [2026.11.16-r13] - 2026-11-17\n\nHistorical notes.\n';
  await writeFile(h.file, `# Changelog\n\n${history}`);
  const metadata = await readFile(path.join(h.cwd, 'app-release.json'), 'utf8');
  const result = await prepareChangelog({ cwd: h.cwd });
  assert.deepEqual(result, { version: '2026.11.16-r15', previous: 'v2026.11.16-r13', count: 2 });
  let source = await readFile(h.file, 'utf8');
  assert.match(source, /### Added\n\n- Add inventory removal\./);
  assert.ok(source.includes('### Fixed\n\n- Handle \\[missing\\] \\<resources\\>.'));
  assert.match(source, /## \[Unreleased\]\(https:\/\/github.com\/tiagobalabuch\/fabric-sqlep-mds-upgrade\/compare\/v2026\.11\.16-r15\.\.\.HEAD\)/);
  assert.match(source, /compare\/v2026\.11\.16-r13\.\.\.v2026\.11\.16-r15\) - 2026-11-17/);
  assert.doesNotMatch(source, /### Changes|`[a-f0-9]{12}`|feat:|fix:/);
  assert.doesNotMatch(source, /Earlier release changes|Initial implementation/);
  assert.ok(source.includes(history));
  source = source.replace('\n\n## [2026.11.16-r13]', '\n\n### Deployment notes\n\nReview schema impact.\n\n## [2026.11.16-r13]');
  await writeFile(h.file, source);
  await prepareChangelog({ cwd: h.cwd });
  assert.equal(await readFile(h.file, 'utf8'), source);
  await h.commit('fix: preserve interrupted cleanup');
  await prepareChangelog({ cwd: h.cwd });
  source = await readFile(h.file, 'utf8');
  assert.match(changelogEntry(source, result.version).text, /Review schema impact/);
  assert.match(source, /Preserve interrupted cleanup/);
  assert.ok(source.includes(history));
  assert.equal(await readFile(path.join(h.cwd, 'app-release.json'), 'utf8'), metadata);
});

test('generates an unsuffixed release and recognizes its tag as the previous release for r1', async (t) => {
  const h = await fixture(t, '2026.11.30', '2026-11-30');
  const initial = await prepareChangelog({ cwd: h.cwd });
  assert.equal(initial.version, '2026.11.30');
  assert.equal(initial.previous, undefined);
  const entry = changelogEntry(await readFile(h.file, 'utf8'), '2026.11.30').text;
  assert.match(entry, /releases\/tag\/v2026\.11\.30/);
  await h.commit('chore: prepare weekly release');
  await h.git(['tag', 'v2026.11.30']);
  await assert.rejects(prepareChangelog({ cwd: h.cwd }), /already has a release tag/);
  await writeFile(path.join(h.cwd, 'app-release.json'), JSON.stringify({
    version: '2026.11.30-r1', releasedAt: '2026-11-30', notes: ['First additional release.'],
  }));
  await h.commit('fix: preserve weekly release history');
  const revision = await prepareChangelog({ cwd: h.cwd });
  assert.equal(revision.previous, 'v2026.11.30');
  assert.equal(revision.count, 1);
  const source = await readFile(h.file, 'utf8');
  assert.match(source, /compare\/v2026\.11\.30\.\.\.v2026\.11\.30-r1/);
  assert.equal(changelogEntry(source, '2026.11.30').text, entry);
});

test('groups notable commits, removes routine noise and duplicates, and highlights breaking changes', async (t) => {
  const h = await fixture(t);
  await h.git(['tag', 'v2026.11.16-r13']);
  for (const subject of [
    'feat: add export (#42)', 'feat: add export (#43)', 'fix(ui): retain selected workspace',
    'perf: reduce discovery requests', 'deprecate: legacy evidence format',
    'remove: legacy registration field', 'security: restrict saved record visibility',
    'feat!: require explicit migration approval', 'chore!: drop unsupported runtime',
    'docs: update release changelog', 'ci: update workflow', 'test: add fixtures',
    'build: regenerate assets', 'style: whitespace', 'chore: bump version',
    'Improve deployment validation',
  ]) await h.commit(subject);
  await prepareChangelog({ cwd: h.cwd });
  const source = await readFile(h.file, 'utf8');
  for (const category of ['Added', 'Changed', 'Deprecated', 'Removed', 'Fixed', 'Security']) {
    assert.ok(source.includes(`### ${category}\n`));
  }
  assert.equal(source.match(/- Add export\./g).length, 1);
  assert.match(source, /\*\*Breaking:\*\* Require explicit migration approval\./);
  assert.match(source, /\*\*Breaking:\*\* Drop unsupported runtime\./);
  assert.match(source, /Ui: retain selected workspace\./);
  assert.match(source, /Improve deployment validation\./);
  assert.doesNotMatch(source, /update release changelog|update workflow|add fixtures|regenerate assets|whitespace|bump version|#42|#43/);
});

test('moves curated Unreleased notes into the release and resets Unreleased on reruns', async (t) => {
  const h = await fixture(t);
  await writeFile(h.file, '# Changelog\n\n## [Unreleased]\n\n### Security\n\n- Require workspace authorization.\n');
  await prepareChangelog({ cwd: h.cwd });
  const source = await readFile(h.file, 'utf8');
  assert.equal(changelogEntry(source, 'Unreleased').text.split('\n').length, 1);
  assert.match(changelogEntry(source, '2026.11.16-r15').text, /Require workspace authorization/);
  assert.match(source, /releases\/tag\/v2026\.11\.16-r15/);
  await prepareChangelog({ cwd: h.cwd });
  assert.equal(await readFile(h.file, 'utf8'), source);
});

test('maintenance-only releases require explicit curated notes rather than a misleading empty entry', async (t) => {
  const h = await fixture(t);
  await h.git(['tag', 'v2026.11.16-r13']);
  await h.commit('chore: bump release version');
  await assert.rejects(prepareChangelog({ cwd: h.cwd }), /No notable changes/);
  await assert.rejects(readFile(h.file), { code: 'ENOENT' });
  await writeFile(h.file, '# Changelog\n\n## [Unreleased]\n\n### Changed\n\n- Updated installation requirements.\n');
  await prepareChangelog({ cwd: h.cwd });
  const entry = changelogEntry(await readFile(h.file, 'utf8'), '2026.11.16-r15').text;
  assert.match(entry, /Updated installation requirements/);
  assert.doesNotMatch(entry, /### Added|### Fixed|bump release/);
});

test('initial release includes full history and subsequent versions retain the previous entry', async (t) => {
  const h = await fixture(t);
  await h.commit('Second change');
  assert.equal((await prepareChangelog({ cwd: h.cwd })).count, 2);
  const initial = changelogEntry(await readFile(h.file, 'utf8'), '2026.11.16-r15').text;
  assert.match(initial, /Initial implementation/);
  await h.commit('Prepare first release');
  await h.git(['tag', 'v2026.11.16-r15']);
  await writeFile(path.join(h.cwd, 'app-release.json'), JSON.stringify({
    version: '2026.11.16-r16', releasedAt: '2026-11-17',
  }));
  await h.commit('feat: next version');
  await prepareChangelog({ cwd: h.cwd });
  const source = await readFile(h.file, 'utf8');
  assert.ok(source.indexOf('## [2026.11.16-r16]') < source.indexOf('## [2026.11.16-r15]'));
  assert.equal(changelogEntry(source, '2026.11.16-r15').text, initial);
  assert.doesNotMatch(changelogEntry(source, '2026.11.16-r16').text, /Initial implementation/);
});

test('published versions, empty release ranges, and shallow history fail without writing a changelog', async (t) => {
  const h = await fixture(t);
  await h.git(['tag', 'v2026.11.16-r15']);
  await assert.rejects(prepareChangelog({ cwd: h.cwd }), /already has a release tag/);
  await h.git(['tag', '-d', 'v2026.11.16-r15']);
  await h.git(['tag', 'v2026.11.16-r13']);
  await assert.rejects(prepareChangelog({ cwd: h.cwd }), /No commits/);
  await assert.rejects(readFile(h.file), { code: 'ENOENT' });
  const clone = path.join(h.cwd, 'shallow');
  await h.git(['clone', '--depth', '1', pathToFileURL(h.cwd).href, clone]);
  await assert.rejects(prepareChangelog({ cwd: clone }), /full history/);
  await assert.rejects(readFile(path.join(clone, 'CHANGELOG.md')), { code: 'ENOENT' });
});

async function publishedFixture(t) {
  const h = await fixture(t);
  const directory = await mkdtemp(path.join(os.tmpdir(), 'mdsynclens-release-remote-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const remote = path.join(directory, 'origin.git');
  await h.git(['init', '--bare', remote]);
  await h.git(['remote', 'add', 'origin', remote]);
  await h.git(['push', 'origin', 'HEAD:refs/heads/main']);
  return { ...h, remote, directory, expectedCommit: (await h.git(['rev-parse', 'HEAD'])).trim() };
}

test('release automation pushes only changelog changes and the release can consume the resulting commit', async (t) => {
  const h = await publishedFixture(t);
  await h.git(['checkout', '--detach']);
  const commit = await commitReleaseChangelog({
    cwd: h.cwd, expectedCommit: h.expectedCommit, branch: 'main',
  });
  assert.notEqual(commit, h.expectedCommit);
  assert.equal((await h.git(['rev-parse', 'HEAD^'])).trim(), h.expectedCommit);
  assert.equal((await h.git(['diff', '--name-only', 'HEAD^', 'HEAD'])).trim(), 'CHANGELOG.md');
  assert.equal((await h.git(['ls-remote', 'origin', 'refs/heads/main'])).split('\t')[0], commit);
  const source = await h.git(['show', 'HEAD:CHANGELOG.md']);
  assert.match(changelogEntry(source, '2026.11.16-r15').text, /Initial implementation/);
  assert.equal((await h.git(['status', '--porcelain'])).trim(), '');
});

test('automation rejects unverified source and dirty files without pushing', async (t) => {
  const h = await publishedFixture(t);
  await assert.rejects(commitReleaseChangelog({
    cwd: h.cwd, expectedCommit: '0'.repeat(40), branch: 'main',
  }), /verified workflow commit/);
  await writeFile(path.join(h.cwd, 'pending.txt'), 'uncommitted source');
  await assert.rejects(commitReleaseChangelog({
    cwd: h.cwd, expectedCommit: h.expectedCommit, branch: 'main',
  }), /clean working tree/);
  assert.equal((await h.git(['ls-remote', 'origin', 'refs/heads/main'])).split('\t')[0], h.expectedCommit);
  await assert.rejects(readFile(h.file), { code: 'ENOENT' });
});

test('publication commits a matching validation receipt and rejects missing or stale validation', async t => {
  const h = await publishedFixture(t);
  await mkdir(path.join(h.cwd, 'rayfin'));
  for (const [file, contents] of Object.entries({
    'package.json': '{"name":"release-test"}', 'package-lock.json': '{"packages":{}}',
    'tsconfig.json': '{}', 'tsconfig.base.json': '{}', 'rayfin/tsconfig.json': '{}',
    'rayfin/rayfin.yml': 'services: {}\n', '.gitignore': 'rayfin/.validation.json\n',
  })) await writeFile(path.join(h.cwd, file), contents);
  await h.commit('feat: release preparation');
  const options = { cwd: h.cwd, expectedCommit: (await h.git(['rev-parse', 'HEAD'])).trim(),
    branch: 'main', requireValidation: true };
  await assert.rejects(commitReleaseChangelog(options), /requires successful --check/);
  await recordValidation(h.cwd, await sourceFingerprint(h.cwd));
  await writeFile(path.join(h.cwd, 'tsconfig.json'), '{"changed":true}');
  await h.commit('fix: change after validation');
  options.expectedCommit = (await h.git(['rev-parse', 'HEAD'])).trim();
  await assert.rejects(commitReleaseChangelog(options), /requires successful --check/);
  await recordValidation(h.cwd, await sourceFingerprint(h.cwd));
  await commitReleaseChangelog(options);
  assert.ok((await validationReceipt(h.cwd)).receipt);
  assert.equal((await h.git(['diff', '--name-only', 'HEAD^', 'HEAD'])).trim(),
    'CHANGELOG.md\nrelease-validation.json');
});

test('concurrent default-branch changes reject the changelog push without overwriting remote source', async (t) => {
  const h = await publishedFixture(t);
  const other = path.join(h.directory, 'other');
  await h.git(['clone', '--branch', 'main', h.remote, other]);
  const git = (args) => run('git', args, { cwd: other, capture: true });
  await git(['-c', 'user.name=Other Developer', '-c', 'user.email=other@example.test',
    '-c', 'commit.gpgsign=false', 'commit', '--allow-empty', '-m', 'Concurrent source change']);
  await git(['push', 'origin', 'main']);
  const remoteCommit = (await git(['rev-parse', 'HEAD'])).trim();
  await assert.rejects(commitReleaseChangelog({
    cwd: h.cwd, expectedCommit: h.expectedCommit, branch: 'main',
  }), /git.*failed/);
  assert.equal((await h.git(['ls-remote', 'origin', 'refs/heads/main'])).split('\t')[0], remoteCommit);
});
