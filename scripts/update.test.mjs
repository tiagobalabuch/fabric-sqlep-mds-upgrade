import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { deploy, run } from './deploy.mjs';
import { prepareUpdate, update, updateOptions } from './update.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const target = {
  fabricTenantId: '11111111-1111-1111-1111-111111111111',
  fabricWorkspaceId: '22222222-2222-2222-2222-222222222222',
  rayfinItemId: '33333333-3333-3333-3333-333333333333',
  itemName: 'Customer app', hostingUrl: 'https://customer.example.test',
};
const config = 'id: md-synclens\nname: md-synclens\nservices:\n  data:\n    enabled: true\n' +
  '    dialect: mssql\n  auth:\n    allowedRedirectUris:\n      - http://localhost:5173\n';

async function fixture(t, changes = {}, legacy = false, {
  from = '2026.11.16-r13', to = '2026.11.16-r14',
} = {}) {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'mdsynclens-update-test-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const source = path.join(temp, 'source');
  const cwd = path.join(temp, 'customer');
  await mkdir(source);
  const files = {
    'package.json': JSON.stringify({ name: 'md-synclens', scripts: legacy ? {} : { update: 'node scripts/update.mjs' } }),
    'package-lock.json': '{"packages":{}}',
    'tsconfig.json': '{}',
    'tsconfig.base.json': '{}',
    'rayfin/tsconfig.json': '{}',
    'app-release.json': JSON.stringify({ version: from, notes: ['Old release'] }),
    'rayfin/rayfin.yml': config,
    'packages/data/src/Record.ts': '@role("owner") class Record {}',
    'packages/shared/src/index.ts': 'export {};',
    'packages/shared/package.json': '{"name":"@rayfin-app/shared","scripts":{"build":"tsc -b"}}',
    'packages/shared/tsconfig.json': '{"compilerOptions":{"composite":true}}',
    'packages/frontend/src/App.tsx': 'old frontend',
    'packages/functions/src/function_app.ts': 'backend functions',
    'packages/functions/deploymetadata.json': JSON.stringify({
      functionsMetadata: [{ scriptFile: 'src/function_app.ts', functionCode: 'first\nsecond' }],
    }),
    'scripts/deploy.mjs': 'installer fixture',
    'scripts/update.mjs': 'updater fixture',
    'rayfin-template.yml': 'apiVersion: v1',
  };
  if (legacy) delete files['scripts/update.mjs'];
  for (const [file, value] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(source, file)), { recursive: true });
    await writeFile(path.join(source, file), value);
  }
  const git = args => run('git', ['-c', 'core.autocrlf=false', ...args], { cwd: source, capture: true });
  const commit = () => git(['-c', 'user.name=Update Test', '-c', 'user.email=test@example.test',
    '-c', 'commit.gpgsign=false', 'commit', '-am', 'fixture']);
  await git(['init']);
  await git(['add', '.']);
  await commit();
  await git(['-c', 'tag.gpgsign=false', 'tag', `v${from}`]);
  await cp(source, cwd, { recursive: true, filter: file => path.basename(file) !== '.git' });
  await symlink(path.join(root, 'node_modules'), path.join(cwd, 'node_modules'), 'junction');
  const customerConfig = config.replaceAll('md-synclens', 'customer-project')
    .replace('      - http://localhost:5173', '      - http://localhost:5173\n      - https://customer.example.test');
  await writeFile(path.join(cwd, 'rayfin', 'rayfin.yml'), customerConfig);
  await writeFile(path.join(cwd, 'package.json'),
    JSON.stringify({ name: 'customer-project', scripts: legacy ? {} : { update: 'node scripts/update.mjs' } }));
  await writeFile(path.join(cwd, 'rayfin', '.deployments.json'),
    JSON.stringify({ active: 'customer', deployments: { customer: legacy
      ? { ...target, rayfinItemId: undefined, fabricItemId: target.rayfinItemId } : target } }));
  await writeFile(path.join(cwd, 'rayfin', '.env.secrets'), 'PRIVATE=fixture-only');
  await writeFile(path.join(cwd, '.npmrc'), 'registry=https://registry.npmjs.org');
  await writeFile(path.join(source, 'app-release.json'),
    JSON.stringify({ version: to, notes: ['A new frontend.'] }));
  await writeFile(path.join(source, 'packages', 'frontend', 'src', 'App.tsx'), 'new frontend');
  if (legacy) {
    await writeFile(path.join(source, 'scripts', 'update.mjs'), 'new updater');
    await writeFile(path.join(source, 'package.json'),
      JSON.stringify({ name: 'md-synclens', scripts: { update: 'node scripts/update.mjs' } }));
    await git(['add', '.']);
  }
  for (const [file, content] of Object.entries(changes)) {
    await mkdir(path.dirname(path.join(source, file)), { recursive: true });
    await writeFile(path.join(source, file), content);
  }
  await git(['add', '.']);
  await commit();
  await git(['-c', 'tag.gpgsign=false', 'tag', `v${to}`]);
  const options = { cwd, tag: `v${to}`, repositoryUrl: pathToFileURL(source).href, log: () => {} };
  return { temp, cwd, options, customerConfig };
}

test('legacy bootstrap selects the existing installation and rejects invalid arguments', () => {
  const options = updateOptions(['--from', path.join(os.tmpdir(), 'legacy app')]);
  assert.equal(options.cwd, path.resolve(os.tmpdir(), 'legacy app'));
  for (const args of [['--from'], ['--from', ''], ['--from', '--help'], ['--force'], ['--from', 'app', 'extra']]) {
    assert.throws(() => updateOptions(args), /Usage:/);
  }
});

test('external updater prepares an older installation that has no updater script or npm command', async (t) => {
  const h = await fixture(t, {}, true);
  await writeFile(path.join(h.cwd, 'packages', 'functions', 'deploymetadata.json'),
    JSON.stringify({ functionsMetadata: [{ scriptFile: 'src\\function_app.ts', functionCode: 'first\r\nsecond' }] }));
  const result = await prepareUpdate({ ...h.options, ...updateOptions(['--from', h.cwd]) });
  assert.equal(result.target.rayfinItemId, target.rayfinItemId);
  assert.equal(result.target.fabricItemId, target.rayfinItemId);
  await assert.rejects(readFile(path.join(h.cwd, 'scripts', 'update.mjs')), { code: 'ENOENT' });
  assert.equal(JSON.parse(await readFile(path.join(h.cwd, 'package.json'))).scripts.update, undefined);
  assert.equal(await readFile(path.join(result.destination, 'scripts', 'update.mjs'), 'utf8'), 'new updater');
  assert.equal(JSON.parse(await readFile(path.join(result.destination, 'package.json'))).scripts.update,
    'node scripts/update.mjs');
  await writeFile(path.join(h.cwd, 'packages', 'functions', 'deploymetadata.json'),
    JSON.stringify({ functionsMetadata: [{ scriptFile: 'src\\function_app.ts', functionCode: 'changed code' }] }));
  await assert.rejects(prepareUpdate(h.options), /Local customization/);
  await writeFile(path.join(h.cwd, 'rayfin', '.deployments.json'), JSON.stringify({
    active: 'customer', deployments: { customer: { ...target, fabricItemId: target.fabricTenantId } },
  }));
  await assert.rejects(prepareUpdate(h.options), /conflicting app IDs/);
});

test('prepares clean release separately and preserves identity, settings, and original files', async (t) => {
  const h = await fixture(t);
  const result = await prepareUpdate(h.options);
  assert.notEqual(result.destination, h.cwd);
  assert.deepEqual(result.target, target);
  assert.equal(await readFile(path.join(result.destination, 'packages', 'frontend', 'src', 'App.tsx'), 'utf8'), 'new frontend');
  assert.equal(await readFile(path.join(h.cwd, 'packages', 'frontend', 'src', 'App.tsx'), 'utf8'), 'old frontend');
  assert.equal(await readFile(path.join(result.destination, 'rayfin', 'rayfin.yml'), 'utf8'), h.customerConfig);
  assert.equal(JSON.parse(await readFile(path.join(result.destination, 'package.json'))).name, 'customer-project');
  for (const file of ['rayfin/.deployments.json', 'rayfin/.env.secrets', '.npmrc']) {
    assert.deepEqual(await readFile(path.join(result.destination, file)), await readFile(path.join(h.cwd, file)));
  }
  assert.ok(!(await readdir(result.destination)).includes('node_modules'));
  const answers = ['v2026.11.16-r14', 'y', 'YES'];
  const questions = [];
  let writes = 0;
  await update({
    cwd: h.cwd, nodeVersion: '24.0.0', prepare: async () => result, log: () => {},
    execute: async (_command, args) => {
      if (args.includes('ci') || args.some(arg => arg.includes('npm ci'))) {
        await mkdir(path.join(result.destination, 'node_modules'), { recursive: true });
        await writeFile(path.join(result.destination, 'node_modules', '.package-lock.json'), '{}');
      }
      if (args.includes('status') && args.includes('--json')) return JSON.stringify({
        authenticated: true, deployed: true, item: { id: target.rayfinItemId },
        workspace: { id: target.fabricWorkspaceId }, database: { id: target.fabricTenantId },
        deployment: target,
      });
      if (args.includes('--dry-run')) return JSON.stringify({
        status: 'dry-run', blocked: false,
        plan: {
          workspaceId: target.fabricWorkspaceId, workspaceName: 'Customer workspace', itemName: target.itemName,
          services: { auth: true, data: true, functions: true, staticHosting: true }, connectors: [],
        },
      });
      if (args.includes('up')) {
        writes++;
        await mkdir(path.join(result.destination, 'packages', 'frontend', 'dist'), { recursive: true });
        await writeFile(path.join(result.destination, 'packages', 'frontend', 'dist', 'app-build.json'),
          JSON.stringify({ version: '2026.11.16-r14', buildId: target.rayfinItemId,
            builtAt: '2026-12-04T17:00:00Z' }));
        return JSON.stringify({ status: 'success', excludedServices: [], generate: [], deployment: target });
      }
      return '';
    },
    ask: async question => {
      questions.push(question);
      return answers.shift();
    },
    deployApp: options => {
      assert.equal(options.cwd, result.destination);
      assert.equal(options.requireExisting, true);
      assert.deepEqual(options.target, target);
      return deploy({ ...options, nodeVersion: '24.0.0' });
    },
  });
  assert.deepEqual(questions, [
    'Release tag to install (vYYYY.MM.DD or vYYYY.MM.DD-rN): ', 'Update this existing app? [y/N]: ',
    'Existing data and access checks passed? [y/N]: ',
  ]);
  assert.equal(writes, 1);
  const verification = JSON.parse(await readFile(path.join(result.destination, 'update-verification.json'), 'utf8'));
  assert.equal(verification.verification, 'operator-confirmed');
  assert.equal(verification.version, '2026.11.16-r14');
  assert.equal(await readFile(path.join(h.cwd, 'packages', 'frontend', 'src', 'App.tsx'), 'utf8'), 'old frontend');
});

test('orders weekly base releases and revisions while retaining legacy update support', async (t) => {
  for (const [from, to] of [
    ['2026.11.23-r36', '2026.11.30'],
    ['2026.11.30', '2026.11.30-r1'],
    ['2026.11.30-r1', '2026.11.30-r2'],
    ['2026.11.30-r2', '2026.12.07'],
  ]) {
    const h = await fixture(t, {}, false, { from, to });
    const result = await prepareUpdate(h.options);
    assert.equal(result.version, to);
    assert.deepEqual(result.target, target);
    assert.equal(JSON.parse(await readFile(path.join(h.cwd, 'app-release.json'))).version, from);
    await assert.rejects(prepareUpdate({ ...h.options, tag: `v${from}` }), /newer release/);
  }
});

test('rejects malformed revisions, invalid weeks, and revision-to-base downgrades before cloning', async (t) => {
  const h = await fixture(t, {}, false, { from: '2026.11.30-r1', to: '2026.12.07' });
  const options = { ...h.options, execute: async () => assert.fail('Invalid version must not clone source') };
  for (const tag of ['v2026.11.30-r0', 'v2026.11.30-r', 'v2026.12.01', 'v2026.02.30']) {
    await assert.rejects(prepareUpdate({ ...options, tag }), /Expected a release version/);
  }
  for (const tag of ['v2026.11.30', 'v2026.11.23-r999']) {
    await assert.rejects(prepareUpdate({ ...options, tag }), /newer release/);
  }
});

test('blocks local customizations, missing deployment identity, and downgrades before preparing output', async (t) => {
  const h = await fixture(t);
  await writeFile(path.join(h.cwd, 'packages', 'frontend', 'src', 'App.tsx'), 'customer customization');
  await assert.rejects(prepareUpdate(h.options), /Local customization/);
  assert.deepEqual((await readdir(h.temp)).sort(), ['customer', 'source']);
  await assert.rejects(prepareUpdate({ ...h.options, tag: 'v2026.11.16-r13' }), /newer release/);
  await rm(path.join(h.cwd, 'rayfin', '.deployments.json'));
  await assert.rejects(prepareUpdate(h.options), /Recorded tenant ID/);
});

test('blocks schema, access-policy, dependency, and service changes without modifying the installation', async (t) => {
  for (const changes of [
    { 'packages/data/src/Record.ts': '@role("everyone") class Record {}' },
    { 'packages/data/src/NewRecord.ts': '@entity() class NewRecord {}' },
    { 'packages/shared/package.json': '{"name":"@rayfin-app/shared","scripts":{"build":"custom-build"}}' },
    { 'packages/shared/tsconfig.json': '{"compilerOptions":{"experimentalDecorators":true}}' },
    { 'package-lock.json': '{"packages":{"new-dependency":{}}}' },
    { 'rayfin/rayfin.yml': config.replace('mssql', 'postgresql') },
  ]) {
    const h = await fixture(t, changes);
    await assert.rejects(prepareUpdate(h.options), /reviewed manual|Schema\/toolchain/);
    assert.deepEqual((await readdir(h.temp)).sort(), ['customer', 'source']);
    assert.equal(await readFile(path.join(h.cwd, 'packages', 'data', 'src', 'Record.ts'), 'utf8'),
      '@role("owner") class Record {}');
  }
});

test('allows modified and added shared application contracts without changing the existing database schema', async (t) => {
  const h = await fixture(t, {
    'packages/shared/src/index.ts': 'export type { UpgradeResult } from "./metadata-sync.js";',
    'packages/shared/src/metadata-sync.ts': 'export interface UpgradeResult { status: string; }',
  });
  const result = await prepareUpdate(h.options);
  assert.equal(await readFile(path.join(result.destination, 'packages', 'shared', 'src', 'metadata-sync.ts'), 'utf8'),
    'export interface UpgradeResult { status: string; }');
  assert.equal(await readFile(path.join(result.destination, 'packages', 'shared', 'src', 'index.ts'), 'utf8'),
    'export type { UpgradeResult } from "./metadata-sync.js";');
  assert.deepEqual(await readFile(path.join(result.destination, 'packages', 'data', 'src', 'Record.ts')),
    await readFile(path.join(h.cwd, 'packages', 'data', 'src', 'Record.ts')));
  assert.deepEqual(result.target, target);
  assert.equal(await readFile(path.join(h.cwd, 'packages', 'shared', 'src', 'index.ts'), 'utf8'), 'export {};');
});

test('reports the exact added schema file when migration review is required', async (t) => {
  const h = await fixture(t, { 'packages/data/src/NewRecord.ts': '@entity() class NewRecord {}' });
  await assert.rejects(prepareUpdate(h.options),
    /Schema\/toolchain files added or removed: packages\/data\/src\/NewRecord\.ts/);
  assert.deepEqual((await readdir(h.temp)).sort(), ['customer', 'source']);
});

test('operator cancellation never starts deployment; verification cannot silently pass', async () => {
  let calls = 0;
  const prepared = { destination: 'fixture', target, version: '2026.11.16-r14' };
  const options = {
    nodeVersion: '24.0.0', prepare: async () => prepared, log: () => {},
    deployApp: async (settings) => {
      calls++;
      assert.equal(settings.requireExisting, true);
      assert.deepEqual(settings.target, target);
      return undefined;
    },
  };
  let answers = ['v2026.11.16-r14', 'no'];
  await update({ ...options, ask: async () => answers.shift() });
  assert.equal(calls, 1);
  assert.deepEqual(answers, ['no']);
  for (const answer of ['', 'no']) {
    answers = ['v2026.11.16-r14', answer];
    await assert.rejects(update({
      ...options, ask: async () => answers.shift(),
      deployApp: async () => ({ rayfinItemId: target.rayfinItemId }),
    }), /runtime verification is incomplete/);
  }
});
