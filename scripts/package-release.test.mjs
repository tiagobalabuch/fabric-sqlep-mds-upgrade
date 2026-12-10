import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { run } from './deploy.mjs';
import { cleanRedirects, packageRelease, releaseFile } from './package-release.mjs';
import { localValidationFile, recordValidation, sourceFingerprint, validationFile } from './deployment-preparation.mjs';

test('distribution excludes local state, credentials, builds, and agent tooling', () => {
  for (const filename of [
    '.npmrc', '.env', '.agents/skills/rayfin/SKILL.md',
    'rayfin/.deployments.json', 'rayfin/.env', 'packages/frontend/.env.local',
    'packages/functions/local.settings.json', 'packages/functions/deploymentdata.json',
    'packages/frontend/dist/index.html', 'packages/frontend/dist-performance/index.html', 'node_modules/pkg/index.js',
    '.github/workflows/release.yml', 'rayfin/.validation.json',
  ]) assert.equal(releaseFile(filename), false, filename);
  for (const filename of [
    'package-lock.json', 'CHANGELOG.md', 'rayfin/rayfin.yml', 'scripts/deploy.mjs', 'rayfin-template.yml',
    'packages/functions/src/function_app.ts', 'packages/data/src/index.ts', 'release-validation.json',
  ]) assert.equal(releaseFile(filename), true, filename);
});

test('release config removes deployed origins and preserves local redirects and protected hosting', () => {
  const cleaned = cleanRedirects('services:\n  auth:\n    allowedRedirectUris:\n' +
    '      - http://localhost:5173\n      - https://owner.fabricapps.net\n' +
    '  staticHosting:\n    assetAccess: protected\n');
  assert.match(cleaned, /http:\/\/localhost:5173/);
  assert.match(cleaned, /assetAccess: protected/);
  assert.doesNotMatch(cleaned, /owner.fabricapps.net/);
  assert.throws(() => cleanRedirects('services: {}'), /Cannot locate/);
});

for (const version of ['2026.11.16-r11', '2026.11.30']) test(
  `source archive for ${version} uses committed files, sanitizes configuration, and has a matching checksum`, async () => {
  const cwd = await mkdtemp(path.join(os.tmpdir(), 'mdsynclens-package-test-'));
  const output = path.join(cwd, 'output');
  const git = (args) => run('git', args, { cwd, capture: true });
  try {
    await mkdir(path.join(cwd, 'rayfin'));
    await mkdir(path.join(cwd, 'scripts'));
    await writeFile(path.join(cwd, 'app-release.json'), JSON.stringify({ version }));
    await writeFile(path.join(cwd, 'package.json'), '{}');
    await writeFile(path.join(cwd, 'CHANGELOG.md'), '# Committed release history\n');
    await writeFile(path.join(cwd, 'package-lock.json'), '{}');
    for (const file of ['tsconfig.json', 'tsconfig.base.json', 'rayfin/tsconfig.json']) {
      await writeFile(path.join(cwd, file), '{}');
    }
    const manifest = 'apiVersion: v1\nmetadata:\n  name: md-synclens\nentries:\n  - path: .\n';
    await writeFile(path.join(cwd, 'rayfin-template.yml'), manifest);
    await writeFile(path.join(cwd, 'scripts', 'deploy.mjs'), 'committed installer');
    await writeFile(path.join(cwd, 'rayfin', 'rayfin.yml'), 'services:\n  auth:\n    allowedRedirectUris:\n' +
      '      - http://localhost:5173\n      - https://source.fabricapps.net\n');
    await writeFile(path.join(cwd, 'rayfin', '.env'), 'PRIVATE=not-for-release');
    await git(['init']);
    await git(['add', '.']);
    await git(['-c', 'user.name=Release Test', '-c', 'user.email=test@example.test',
      '-c', 'commit.gpgsign=false', 'commit', '-m', 'fixture']);
    await writeFile(path.join(cwd, 'scripts', 'deploy.mjs'), 'uncommitted change');
    await assert.rejects(packageRelease({ cwd, output, tag: 'v2026.12.07' }), /Release tag must match/);
    const archive = await packageRelease({ cwd, output, tag: `v${version}` });
    const checksum = await readFile(`${archive}.sha256`, 'utf8');
    assert.equal(checksum.split(' ')[0], createHash('sha256').update(await readFile(archive)).digest('hex'));
    const extracted = path.join(cwd, 'extracted');
    await mkdir(extracted);
    await run('tar', ['-xzf', archive, '-C', extracted], { cwd });
    const source = path.join(extracted, `MD-SyncLens-${version}`);
    assert.equal(await readFile(path.join(source, 'scripts', 'deploy.mjs'), 'utf8'), 'committed installer');
    assert.equal((await readFile(path.join(source, 'CHANGELOG.md'), 'utf8')).trim(), '# Committed release history');
    assert.doesNotMatch(await readFile(path.join(source, 'rayfin', 'rayfin.yml'), 'utf8'), /source.fabricapps.net/);
    assert.deepEqual(await readdir(path.join(source, 'rayfin')), ['rayfin.yml', 'tsconfig.json']);
    assert.equal((await readFile(path.join(source, 'rayfin-template.yml'), 'utf8')).replace(/\r\n/g, '\n'), manifest);
    assert.match(JSON.parse(await readFile(path.join(source, 'release-manifest.json'), 'utf8')).commit, /^[0-9a-f]{40}$/);
    await recordValidation(cwd, await sourceFingerprint(cwd));
    await writeFile(path.join(cwd, validationFile), await readFile(path.join(cwd, localValidationFile)));
    await git(['add', validationFile]);
    const commit = () => git(['-c', 'user.name=Release Test', '-c', 'user.email=test@example.test',
      '-c', 'commit.gpgsign=false', 'commit', '-m', 'validation receipt']);
    await commit();
    await assert.rejects(packageRelease({ cwd, output }), /Committed release validation is stale/);
    await writeFile(path.join(cwd, 'scripts', 'deploy.mjs'), 'committed installer');
    await recordValidation(cwd, await sourceFingerprint(cwd));
    await writeFile(path.join(cwd, validationFile), await readFile(path.join(cwd, localValidationFile)));
    await git(['add', validationFile]);
    await commit();
    await packageRelease({ cwd, output });
    await run('tar', ['-xzf', archive, '-C', extracted], { cwd });
    assert.equal(JSON.parse(await readFile(path.join(source, validationFile), 'utf8')).version, version);
    await git(['rm', '--cached', 'rayfin-template.yml']);
    await git(['-c', 'user.name=Release Test', '-c', 'user.email=test@example.test',
      '-c', 'commit.gpgsign=false', 'commit', '-m', 'incomplete template']);
    await assert.rejects(packageRelease({ cwd, output }), /Committed HEAD is missing rayfin-template.yml/);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});
