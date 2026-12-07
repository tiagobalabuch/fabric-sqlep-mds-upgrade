import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { cp, lstat, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { run } from './deploy.mjs';
import { releaseFile } from './package-release.mjs';
import { prepareUpdate } from './update.mjs';
import {
  localValidationFile, recordValidation, sourceFingerprint, validationFile, validationReceipt,
} from './deployment-preparation.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const cliPackage = require.resolve('@microsoft/rayfin-cli/package.json');
const cli = path.join(path.dirname(cliPackage), 'scripts', 'main');
const { parse: parseYaml } = createRequire(cliPackage)('yaml');
const externalTemplate = process.env.MD_SYNCLENS_TEMPLATE_URL;

async function sourceFiles(directory, prefix = '') {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      files.push(...await sourceFiles(path.join(directory, entry.name), relative));
    } else {
      files.push(relative);
    }
  }
  return files;
}

test('Git-backed template scaffolds a new identity without copying local state or changing runtime settings', {
  timeout: 120_000,
  skip: !externalTemplate && !existsSync(path.join(root, 'rayfin-template.yml')) &&
    'Rayfin omits the manifest from generated apps; this check is for template authors.',
}, async () => {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'mdsynclens-template-test-'));
  const source = path.join(temp, 'source');
  const target = path.join(temp, 'customer-md-synclens');
  const git = (args) => run('git', [
    '-c', `core.hooksPath=${path.join(temp, 'no-hooks')}`, '-c', 'core.autocrlf=false', ...args,
  ], { cwd: source, capture: true });
  try {
    await cp(root, source, {
      recursive: true,
      filter: async (filename) => {
        const relative = path.relative(root, filename).split(path.sep).join('/');
        if (relative === '') return true;
        const entry = await lstat(filename);
        if (entry.isSymbolicLink()) return false;
        return entry.isDirectory()
          ? ['packages', 'docs', 'scripts', 'rayfin'].includes(relative) || releaseFile(`${relative}/`)
          : releaseFile(relative);
      },
    });
    if (!externalTemplate) {
      await recordValidation(source, await sourceFingerprint(source));
      await writeFile(path.join(source, validationFile), await readFile(path.join(source, localValidationFile)));
    }
    await git(['init']);
    await git(['add', '.']);
    await git(['-c', 'user.name=Template Test', '-c', 'user.email=test@example.test',
      '-c', 'commit.gpgsign=false', 'commit', '-m', 'template fixture']);
    await git(['-c', 'tag.gpgsign=false', 'tag', 'template-test']);
    const authoredFiles = await sourceFiles(path.join(source, 'packages'));
    for (const filename of [
      '.env', '.npmrc', '.agents/private-marker.txt', 'rayfin/.env', 'rayfin/.deployments.json',
      'packages/frontend/.env.local', 'packages/frontend/dist/private-marker.txt',
      'packages/functions/local.settings.json',
    ]) {
      const destination = path.join(source, filename);
      await mkdir(path.dirname(destination), { recursive: true });
      await writeFile(destination, 'source-private-marker');
    }
    const output = await run(process.execPath, [
      cli, 'init', target, '--template', externalTemplate || `${pathToFileURL(source).href}#template-test`,
      '--skip-install', '--yes',
    ], { cwd: temp, capture: true, captureStderr: true });
    assert.doesNotMatch(output, /project is still usable|Could not run rayfin init|Could not find rayfin CLI/);
    const originalConfig = parseYaml(await readFile(path.join(source, 'rayfin', 'rayfin.yml'), 'utf8'));
    const generatedConfig = parseYaml(await readFile(path.join(target, 'rayfin', 'rayfin.yml'), 'utf8'));
    assert.equal(generatedConfig.id, 'customer-md-synclens');
    assert.equal(generatedConfig.name, 'customer-md-synclens');
    assert.deepEqual({ ...generatedConfig, id: originalConfig.id, name: originalConfig.name }, originalConfig);
    const originalPackage = JSON.parse(await readFile(path.join(source, 'package.json'), 'utf8'));
    const generatedPackage = JSON.parse(await readFile(path.join(target, 'package.json'), 'utf8'));
    assert.equal(generatedPackage.name, 'customer-md-synclens');
    assert.deepEqual({ ...generatedPackage, name: originalPackage.name }, originalPackage);
    const validation = await validationReceipt(target);
    assert.ok(validation.receipt, validation.reason);
    assert.deepEqual(JSON.parse(await readFile(path.join(target, 'package-lock.json'), 'utf8')),
      JSON.parse(await readFile(path.join(source, 'package-lock.json'), 'utf8')));
    for (const filename of authoredFiles) {
      const actual = await readFile(path.join(target, 'packages', filename));
      const expected = await readFile(path.join(source, 'packages', filename));
      if (/\.(?:ts|tsx|js|css|json|html|mjs|svg)$/.test(filename)) {
        assert.equal(actual.toString('utf8').replace(/\r\n/g, '\n'),
          expected.toString('utf8').replace(/\r\n/g, '\n'), filename);
      } else {
        assert.deepEqual(actual, expected, filename);
      }
    }
    for (const filename of [
      '.env', '.npmrc', 'rayfin/.deployments.json', 'packages/frontend/.env.local',
      'packages/functions/local.settings.json', 'packages/frontend/dist/private-marker.txt',
      '.agents/private-marker.txt',
    ]) {
      await assert.rejects(readFile(path.join(target, filename)), { code: 'ENOENT' }, filename);
    }
    const env = await readFile(path.join(target, 'rayfin', '.env'), 'utf8').catch((error) => {
      if (error.code === 'ENOENT') return '';
      throw error;
    });
    assert.doesNotMatch(env, /source-private-marker/);
    assert.equal((await readFile(path.join(target, 'scripts', 'deploy.mjs'), 'utf8')).replace(/\r\n/g, '\n'),
      (await readFile(path.join(source, 'scripts', 'deploy.mjs'), 'utf8')).replace(/\r\n/g, '\n'));
    const ignore = await readFile(path.join(target, '.gitignore'), 'utf8');
    assert.match(ignore, /rayfin\/\.deployments\.json/);
    assert.match(ignore, /local\.settings\.json/);
    if (!externalTemplate) {
      const release = JSON.parse(await readFile(path.join(source, 'app-release.json'), 'utf8'));
      const nextVersion = release.version.replace(/(?:-r(\d+))?$/, (_, revision) => `-r${Number(revision ?? 0) + 1}`);
      await git(['-c', 'tag.gpgsign=false', 'tag', `v${release.version}`]);
      await writeFile(path.join(source, 'app-release.json'), JSON.stringify({ ...release, version: nextVersion }));
      await git(['add', 'app-release.json']);
      await git(['-c', 'user.name=Template Test', '-c', 'user.email=test@example.test',
        '-c', 'commit.gpgsign=false', 'commit', '-m', 'update fixture']);
      await git(['-c', 'tag.gpgsign=false', 'tag', `v${nextVersion}`]);
      await symlink(path.join(root, 'node_modules'), path.join(target, 'node_modules'), 'junction');
      const recorded = {
        fabricTenantId: '11111111-1111-1111-1111-111111111111',
        fabricWorkspaceId: '22222222-2222-2222-2222-222222222222',
        rayfinItemId: '33333333-3333-3333-3333-333333333333',
        itemName: 'Customer app', hostingUrl: 'https://customer.example.test',
      };
      await writeFile(path.join(target, 'rayfin', '.deployments.json'),
        JSON.stringify({ active: 'host', deployments: { host: recorded } }));
      const prepared = await prepareUpdate({
        cwd: target, tag: `v${nextVersion}`, repositoryUrl: pathToFileURL(source).href, log: () => {},
      });
      assert.deepEqual(prepared.target, recorded);
      assert.equal(JSON.parse(await readFile(path.join(prepared.destination, 'package.json'), 'utf8')).name,
        'customer-md-synclens');
    }
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
});
