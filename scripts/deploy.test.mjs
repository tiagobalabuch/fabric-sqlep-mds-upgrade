import assert from 'node:assert/strict';
import { realpathSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { deploy, run, validateDeployment, validatePlan } from './deploy.mjs';

const tenant = '11111111-1111-1111-1111-111111111111';
const workspace = '22222222-2222-2222-2222-222222222222';
const item = '33333333-3333-3333-3333-333333333333';
const preview = {
  status: 'dry-run', blocked: false,
  plan: {
    workspaceId: workspace, workspaceName: 'Hosting', itemName: 'MD SyncLens',
    services: { auth: true, data: true, functions: true, staticHosting: true },
    connectors: [],
  },
};
const result = {
  status: 'success', excludedServices: [], generate: [],
  deployment: {
    fabricWorkspaceId: workspace, itemName: 'MD SyncLens',
    rayfinItemId: item, hostingUrl: 'https://example.fabricapps.net',
  },
};

function harness(overrides = {}) {
  const calls = [];
  const messages = [];
  const answers = [tenant, workspace, '', workspace];
  const options = {
    cwd: path.join(os.tmpdir(), `installer-test-${randomUUID()}`),
    nodeVersion: '24.0.0',
    ask: async () => answers.shift(),
    log: (message) => messages.push(message),
    execute: async (command, args, settings) => {
      calls.push({ command, args, settings });
      if (args.includes('--dry-run')) return JSON.stringify(preview);
      if (args.includes('--json')) return JSON.stringify(result);
      return '';
    },
    ...overrides,
  };
  return { options, calls, messages, answers };
}

async function guardedHarness(t) {
  const cwd = await mkdtemp(path.join(os.tmpdir(), 'mdsynclens-target-test-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const target = { fabricTenantId: tenant, fabricWorkspaceId: workspace, itemName: 'MD SyncLens', rayfinItemId: item };
  await mkdir(path.join(cwd, 'rayfin'));
  await writeFile(path.join(cwd, 'rayfin', '.deployments.json'),
    JSON.stringify({ active: 'host', deployments: { host: target } }));
  const status = {
    authenticated: true, deployed: true, item: { id: item }, workspace: { id: workspace },
    deployment: { rayfinItemId: item, fabricWorkspaceId: workspace }, database: { id: tenant },
  };
  const h = harness({ cwd, target, requireExisting: true });
  h.answers.splice(0, h.answers.length, 'y');
  const execute = h.options.execute;
  h.options.execute = async (command, args, settings) => {
    const output = await execute(command, args, settings);
    return args.includes('status') && args.includes('--json') ? JSON.stringify(status) : output;
  };
  return { ...h, status };
}

test('captured CLI failures include stderr diagnostics', async () => {
  await assert.rejects(run(process.execPath, ['-e',
    "process.stderr.write('Repository access denied'); process.exitCode = 7;",
  ], { capture: true, captureStderr: true }), /failed \(7\)[\s\S]*Repository access denied/);
});

test('Windows subprocesses use canonical directory casing', {
  skip: process.platform !== 'win32',
}, async () => {
  const canonical = realpathSync.native(process.cwd());
  const lowercaseDrive = canonical[0].toLowerCase() + canonical.slice(1);
  const output = await run(process.execPath, ['-e', 'process.stdout.write(process.cwd());'], {
    cwd: lowercaseDrive, capture: true,
  });
  assert.equal(output, canonical);
});

test('combined capture retains soft CLI warnings on a successful exit', async () => {
  const output = await run(process.execPath, ['-e',
    "process.stdout.write('Project created'); process.stderr.write('Could not run rayfin init');",
  ], { capture: true, captureStderr: true });
  assert.match(output, /Project created/);
  assert.match(output, /Could not run rayfin init/);
});

test('check mode installs and validates without authentication or deployment', async () => {
  const h = harness({ checkOnly: true });
  await deploy(h.options);
  assert.equal(h.calls.length, 6);
  assert.ok(h.calls.every(({ args }) => !args.some((arg) => arg.endsWith(`${path.sep}main`))));
  assert.match(h.messages.at(-1), /No Fabric login or deployment/);
});

test('interactive deployment previews before approval and uses explicit targets without force or yes', async () => {
  const h = harness();
  h.options.ask = async (question) => {
    if (question.startsWith('Type')) {
      assert.equal(h.calls.filter(({ args }) => args.includes('--dry-run')).length, 1);
      assert.equal(h.calls.filter(({ args }) => args.includes('--json') && !args.includes('--dry-run')).length, 0);
    }
    return h.answers.shift();
  };
  await deploy(h.options);
  const remote = h.calls.filter(({ args }) => args[0].endsWith(`${path.sep}main`));
  assert.deepEqual(remote.map(({ args }) => args[1]), ['login', 'login', 'up', 'up', 'up']);
  const write = remote[3].args;
  assert.equal(write[write.indexOf('--workspace-id') + 1], workspace);
  assert.equal(write[write.indexOf('--item-name') + 1], 'MD SyncLens');
  assert.ok(!write.includes('--force') && !write.includes('--yes'));
  assert.match(h.messages.join('\n'), /Runtime verification is still required/);
});

test('declining confirmation does not deploy or run health checks', async () => {
  const h = harness();
  h.answers[3] = 'no';
  await deploy(h.options);
  assert.equal(h.calls.filter(({ args }) => args.includes('--json')).length, 1);
  assert.match(h.messages.at(-1), /Cancelled/);
});

test('updates default to the recorded tenant, workspace, and app name', async () => {
  const h = harness({
    target: { fabricTenantId: tenant, fabricWorkspaceId: workspace, itemName: 'MD SyncLens' },
  });
  h.answers.splice(0, 3, '', '', '');
  await deploy(h.options);
  const login = h.calls.find(({ args }) => args.includes('--tenant'));
  assert.equal(login.args[login.args.indexOf('--tenant') + 1], tenant);
  assert.match(h.messages.join('\n'), /Deployment commands passed/);
});

test('guarded updates verify the existing app and database before and after deployment', async (t) => {
  const h = await guardedHarness(t);
  const execute = h.options.execute;
  let probes = 0;
  const questions = [];
  h.options.ask = async question => {
    questions.push(question);
    assert.equal(probes, 1);
    assert.ok(h.calls.some(({ args }) => args.includes('--dry-run')));
    assert.ok(!h.calls.some(({ args }) =>
      args.includes('up') && !args.includes('--dry-run') && !args.includes('status')));
    return h.answers.shift();
  };
  h.options.execute = async (command, args, settings) => {
    if (args.includes('status') && args.includes('--json')) {
      probes++;
      return JSON.stringify(h.status);
    }
    return execute(command, args, settings);
  };
  assert.equal((await deploy(h.options)).rayfinItemId, item);
  assert.equal(probes, 2);
  assert.deepEqual(questions, ['Update this existing app? [y/N]: ']);
  const login = h.calls.find(({ args }) => args.includes('--tenant'));
  assert.equal(login.args[login.args.indexOf('--tenant') + 1], tenant);
  const write = h.calls.find(({ args }) =>
    args.includes('up') && !args.includes('--dry-run') && !args.includes('status')).args;
  assert.equal(write[write.indexOf('--workspace-id') + 1], workspace);
  assert.equal(write[write.indexOf('--item-name') + 1], 'MD SyncLens');
  assert.ok(!write.includes('--force') && !write.includes('--yes'));

  h.options.ask = async () => 'yes';
  h.options.execute = async (command, args, settings) => {
    if (args.includes('status') && args.includes('--json')) {
      probes++;
      return JSON.stringify({ ...h.status, database: { id: probes === 3 ? tenant : item } });
    }
    return execute(command, args, settings);
  };
  await assert.rejects(deploy(h.options), /Database identity changed/);

  h.calls.length = 0;
  h.status.item.id = tenant;
  await assert.rejects(deploy(h.options), /existing app and database/);
  assert.ok(!h.calls.some(({ args }) => args.includes('up')));
});

test('guarded updates reject an unexpected app ID in deployment output', async (t) => {
  const h = await guardedHarness(t);
  const execute = h.options.execute;
  h.options.execute = (command, args, settings) => {
    if (args.includes('status') && args.includes('--json')) return JSON.stringify({
      authenticated: true, deployed: true, item: { id: item }, workspace: { id: workspace },
      deployment: { rayfinItemId: item, fabricWorkspaceId: workspace }, database: { id: tenant },
    });
    if (args.includes('--json') && !args.includes('--dry-run')) {
      return JSON.stringify({ ...result, deployment: { ...result.deployment, rayfinItemId: tenant } });
    }
    return execute(command, args, settings);
  };
  await assert.rejects(deploy(h.options), /different app ID/);
});

test('guarded update approval defaults to no and cannot change the recorded target', async (t) => {
  for (const answer of ['', 'no', workspace]) {
    const h = await guardedHarness(t);
    h.options.ask = async question => {
      assert.equal(question, 'Update this existing app? [y/N]: ');
      return answer;
    };
    assert.equal(await deploy(h.options), undefined);
    assert.ok(h.calls.some(({ args }) => args.includes('--dry-run')));
    assert.ok(!h.calls.some(({ args }) =>
      args.includes('up') && !args.includes('--dry-run') && !args.includes('status')));
  }
  const h = await guardedHarness(t);
  h.options.target = { ...h.options.target, fabricWorkspaceId: item };
  h.options.ask = async () => assert.fail('Conflicting state must not prompt');
  await assert.rejects(deploy(h.options), /no longer matches/);
  assert.equal(h.calls.length, 0);

  const changed = await guardedHarness(t);
  const execute = changed.options.execute;
  changed.options.execute = async (command, args, settings) => {
    if (args.includes('typecheck') || args.some(arg => arg.endsWith(' typecheck'))) {
      await writeFile(path.join(changed.options.cwd, 'rayfin', '.deployments.json'),
        JSON.stringify({ active: 'host', deployments: { host: { ...changed.options.target, rayfinItemId: tenant } } }));
    }
    return execute(command, args, settings);
  };
  await assert.rejects(deploy(changed.options), /state changed during local validation/);
  assert.ok(!changed.calls.some(({ args }) => args.includes('login')));
});

test('guarded updates summarize local checks but retain details, warnings, and failures', async (t) => {
  const h = await guardedHarness(t);
  const execute = h.options.execute;
  h.options.execute = async (command, args, settings) => {
    const output = await execute(command, args, settings);
    if (args[0].endsWith(`${path.sep}main`)) return output;
    assert.equal(settings.capture, true);
    assert.equal(settings.captureStderr, true);
    return 'Verbose test details\nnpm warn deprecated example\n22 vulnerabilities (13 moderate, 9 high)\n';
  };
  await deploy(h.options);
  const prefix = 'Detailed local log (keep private): ';
  const filename = h.messages.find(message => message.startsWith(prefix)).slice(prefix.length);
  assert.match(await readFile(filename, 'utf8'), /Verbose test details/);
  assert.doesNotMatch(h.messages.join('\n'), /Verbose test details/);
  assert.match(h.messages.join('\n'), /npm warn deprecated example/);
  assert.match(h.messages.join('\n'), /22 vulnerabilities/);
  assert.match(h.messages.join('\n'), /Validating: test passed/);

  h.calls.length = 0;
  h.messages.length = 0;
  h.options.execute = async (command, args, settings) => {
    if (args.includes('typecheck') || args.some(arg => arg.endsWith(' typecheck'))) {
      throw new Error('Typecheck diagnostic: invalid property');
    }
    return execute(command, args, settings);
  };
  await assert.rejects(deploy(h.options), /Validating: typecheck failed\. See/);
  const failureLog = h.messages.find(message => message.startsWith(prefix)).slice(prefix.length);
  assert.match(await readFile(failureLog, 'utf8'), /Typecheck diagnostic: invalid property/);
  assert.ok(!h.calls.some(({ args }) => args.includes('login')));
});

test('dependency failures stop before login and explain registry access', async () => {
  const h = harness({ execute: async () => { throw new Error('npm E403'); } });
  await assert.rejects(deploy(h.options), /Dependency installation failed.*401\/403\/404/);
});

test('failed local validation stops before authentication', async () => {
  const h = harness();
  const execute = h.options.execute;
  h.options.execute = async (...args) => {
    if (args[1].some((arg) => arg.includes('typecheck'))) throw new Error('typecheck failed');
    return execute(...args);
  };
  await assert.rejects(deploy(h.options), /typecheck failed/);
  assert.ok(!h.calls.some(({ args }) => args.includes('login')));
});

test('invalid input and changing a recorded deployment cannot reach authentication', async () => {
  const invalid = harness();
  invalid.answers[0] = 'tenant-name';
  await assert.rejects(deploy(invalid.options), /Tenant ID must be a GUID/);
  const existing = harness({ target: { fabricTenantId: tenant, fabricWorkspaceId: item, itemName: 'MD SyncLens' } });
  await assert.rejects(deploy(existing.options), /already targets another deployment/);
  assert.ok(!existing.calls.some(({ args }) => args.includes('login')));
});

test('unsupported Node versions stop before installing anything', async () => {
  const h = harness({ nodeVersion: '22.0.0' });
  await assert.rejects(deploy(h.options), /Node.js 24 LTS/);
  assert.equal(h.calls.length, 0);
});

test('preview rejects wrong targets, blocked plans, missing functions, and unexpected connectors', () => {
  for (const change of [
    { blocked: true },
    { plan: { ...preview.plan, workspaceId: tenant } },
    { plan: { ...preview.plan, itemName: 'Other app' } },
    { plan: { ...preview.plan, services: { ...preview.plan.services, functions: false } } },
    { plan: { ...preview.plan, connectors: [{ name: 'new-source' }] } },
  ]) {
    assert.throws(() => validatePlan({ ...preview, ...change }, workspace, 'MD SyncLens'));
  }
});

test('deployment rejects incomplete output, wrong targets, skipped services, and invalid hosting URLs', () => {
  for (const change of [
    { status: 'cancelled' },
    { excludedServices: ['functions'] },
    { generate: [{ status: 'error' }] },
    { deployment: { ...result.deployment, fabricWorkspaceId: tenant } },
    { deployment: { ...result.deployment, hostingUrl: 'http://example.test' } },
    { deployment: { ...result.deployment, hostingUrl: null } },
  ]) {
    assert.throws(() => validateDeployment({ ...result, ...change }, workspace, 'MD SyncLens'));
  }
});
