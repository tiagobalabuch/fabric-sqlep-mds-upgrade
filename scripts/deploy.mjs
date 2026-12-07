import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { appendFile, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  fullGates, installDependencies, recordValidation, sourceFingerprint, validationReceipt,
} from './deployment-preparation.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const guid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function run(command, args, { cwd = root, capture = false, captureStderr = false } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      // Vitest can load duplicate runner state when Windows drive-letter casing differs.
      cwd: process.platform === 'win32' ? realpathSync.native(cwd) : cwd,
      stdio: capture ? ['inherit', 'pipe', captureStderr ? 'pipe' : 'inherit'] : 'inherit',
      shell: false,
    });
    let output = '';
    child.stdout?.setEncoding('utf8');
    child.stdout?.on('data', (chunk) => { output += chunk; });
    child.stderr?.setEncoding('utf8');
    child.stderr?.on('data', (chunk) => { output += chunk; });
    child.on('error', reject);
    child.on('close', (code, signal) => {
      if (code !== 0) {
        reject(new Error(`${path.basename(command)} failed (${signal ?? code}).${output ? `\n${output}` : ''}`));
      } else {
        resolve(output);
      }
    });
  });
}

export function validateGuid(value, label) {
  if (!guid.test(value)) throw new Error(`${label} must be a GUID, not a workspace name or URL.`);
  return value.toLowerCase();
}

export function validatePlan(result, workspaceId, itemName) {
  const plan = result?.plan;
  if (result?.status !== 'dry-run' || result.blocked !== false ||
      plan?.workspaceId?.toLowerCase() !== workspaceId || plan.itemName !== itemName) {
    throw new Error('Deployment preview is blocked or does not match the requested workspace and app name.');
  }
  for (const service of ['auth', 'data', 'staticHosting', 'functions']) {
    if (plan.services?.[service] !== true) throw new Error(`Required service is not planned: ${service}.`);
  }
  if (!Array.isArray(plan.connectors) || plan.connectors.length !== 0) {
    throw new Error('This installer supports the current connector-free app only. Review connector deployment separately.');
  }
  return plan;
}

export function validateDeployment(result, workspaceId, itemName) {
  const deployment = result?.deployment;
  if (result?.status !== 'success' ||
      deployment?.fabricWorkspaceId?.toLowerCase() !== workspaceId ||
      deployment.itemName !== itemName || !guid.test(deployment.rayfinItemId) ||
      !Array.isArray(result.excludedServices) || result.excludedServices.length !== 0 ||
      !Array.isArray(result.generate) || result.generate.length !== 0) {
    throw new Error('Deployment did not report a complete result for the confirmed app and workspace.');
  }
  const url = new URL(deployment.hostingUrl);
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new Error('Deployment did not return a valid HTTPS hosting URL.');
  }
  return deployment;
}

async function readJson(filename) {
  return JSON.parse(await readFile(filename, 'utf8'));
}

export async function recordedTarget(directory) {
  let registry;
  try {
    registry = await readJson(path.join(directory, 'rayfin', '.deployments.json'));
  } catch (error) {
    if (error.code === 'ENOENT') return undefined;
    throw error;
  }
  const target = registry.deployments?.[registry.active];
  if (!target) throw new Error('The deployment registry has no valid active target. Review rayfin/.deployments.json.');
  if (target.rayfinItemId && target.fabricItemId &&
      target.rayfinItemId.toLowerCase() !== target.fabricItemId.toLowerCase()) {
    throw new Error('The deployment registry contains conflicting app IDs. Stop and review the recorded target.');
  }
  return { ...target, rayfinItemId: target.rayfinItemId ?? target.fabricItemId };
}

async function prepareAndDeploy({
  checkOnly = false,
  cwd = root,
  ask,
  execute = run,
  log = console.log,
  nodeVersion = process.versions.node,
  target = undefined,
  requireExisting = false,
  fullValidation = false,
  reinstall = false,
  stage,
} = {}) {
  if (Number(nodeVersion.split('.')[0]) !== 24) {
    throw new Error('Use Node.js 24 LTS: npm exec --yes --package=node@24 --call "npm run deploy"');
  }
  const release = await readJson(path.join(cwd, 'app-release.json'));
  log(`App release to deploy: ${release.version}. Publishing source does not update an existing hosted app.`);
  const saved = checkOnly ? undefined : target ?? await recordedTarget(cwd);
  if (requireExisting) {
    validateGuid(saved?.rayfinItemId, 'Recorded app ID');
    validateGuid(saved?.fabricTenantId, 'Recorded tenant ID');
    validateGuid(saved?.fabricWorkspaceId, 'Recorded workspace ID');
    const recorded = await recordedTarget(cwd);
    if (JSON.stringify(recorded) !== JSON.stringify(saved)) {
      throw new Error('Update deployment state no longer matches the recorded app.');
    }
  }
  const localLog = requireExisting ? path.join(cwd, 'rayfin', `update-${randomUUID()}.log`) : undefined;
  if (localLog) {
    await writeFile(localLog, 'MD SyncLens update: dependency and validation output\n', { mode: 0o600, flag: 'wx' });
    log(`Detailed local log (keep private): ${localLog}`);
  }
  const npm = (args, capture = requireExisting) => {
    const settings = { cwd, capture, captureStderr: capture };
    if (process.env.npm_execpath) {
      return execute(process.execPath, [process.env.npm_execpath, ...args], settings);
    }
    // Only fixed npm commands reach cmd.exe; user input is passed directly to Node below.
    return process.platform === 'win32'
      ? execute(process.env.ComSpec ?? 'cmd.exe', ['/d', '/s', '/c', `npm ${args.join(' ')}`], settings)
      : execute('npm', args, settings);
  };
  const localStep = async (label, args, capture = requireExisting) => {
    if (!localLog) return npm(args, capture);
    await appendFile(localLog, `\n--- ${label} ---\n`);
    let output;
    try {
      output = await npm(args, capture);
    } catch (error) {
      await appendFile(localLog, `${error.stack ?? error}\n`);
      throw new Error(`${label} failed. See ${localLog}`, { cause: error });
    }
    await appendFile(localLog, `${output}\n`);
    for (const warning of new Set(output.split(/\r?\n/).filter(line =>
      /\b(?:warn(?:ing)?s?|deprecated|vulnerabilit\w*)\b/i.test(line)))) {
      log(warning);
    }
  };
  try {
    await stage('Preparing locked dependencies', () => installDependencies({
      cwd, log, nodeVersion, reinstall,
      npm: (args, capture) => localStep(args[0] === 'ci' ? 'Installing locked dependencies'
        : 'Checking installed dependencies', args, capture),
    }), true);
  } catch (error) {
    throw new Error('Dependency installation failed. For 401/403/404, confirm access to the locked package feed. ' +
      'Do not paste tokens into this installer or change package versions to bypass access controls.', { cause: error });
  }
  const validation = checkOnly || fullValidation ? undefined : await validationReceipt(cwd);
  log(validation?.receipt
    ? `Matching release validation from ${validation.receipt.validatedAt}; retaining local function-contract checks.`
    : validation?.reason ?? 'Running full source validation.');
  const gates = validation?.receipt ? ['validate:functions']
    : checkOnly ? fullGates : fullGates.filter(gate => gate !== 'build');
  const sourceHash = await sourceFingerprint(cwd);
  if (!checkOnly) log('The target-configured production build runs once during Rayfin deployment.');
  for (const gate of gates) {
    await stage(`Validating: ${gate}`, () => localStep(`Validating: ${gate}`, ['run', gate]), true);
  }
  if (checkOnly) {
    await recordValidation(cwd, sourceHash);
    log('Local preparation passed. No Fabric login or deployment was performed.');
    return;
  }
  if (requireExisting && JSON.stringify(await recordedTarget(cwd)) !== JSON.stringify(saved)) {
    throw new Error('Update deployment state changed during local validation. Stop and review the recorded app.');
  }
  const prompt = async (label, fallback = '') => {
    const answer = (await ask(`${label}${fallback ? ` [${fallback}]` : ''}: `)).trim();
    return answer || fallback;
  };
  const tenantId = validateGuid(requireExisting ? saved.fabricTenantId :
    await prompt('Fabric tenant ID', saved?.fabricTenantId), 'Tenant ID');
  const workspaceId = validateGuid(requireExisting ? saved.fabricWorkspaceId :
    await prompt('Hosting workspace ID', saved?.fabricWorkspaceId), 'Workspace ID');
  const itemName = requireExisting ? saved.itemName : await prompt('App name', saved?.itemName ?? 'MD SyncLens');
  if (!itemName || itemName.length > 128 || /[\u0000-\u001f\u007f]/.test(itemName)) {
    throw new Error('App name must contain 1-128 printable characters.');
  }
  if (saved && (tenantId !== saved.fabricTenantId?.toLowerCase() ||
      workspaceId !== saved.fabricWorkspaceId?.toLowerCase() || itemName !== saved.itemName)) {
    throw new Error('This folder already targets another deployment. Use a fresh release folder for a different target.');
  }
  log('Sign in with the intended app owner. Discovery uses that owner, not each viewer.');
  log('The workspace must have Fabric capacity, app creation permissions, and Fabric Apps enabled.');
  const cli = path.join(cwd, 'node_modules', '@microsoft', 'rayfin-cli', 'scripts', 'main');
  const rayfin = (args, capture = false) => execute(process.execPath, [cli, ...args], { cwd, capture });
  await stage('Microsoft sign-in (includes time waiting for you)', () =>
    rayfin(['login', '--tenant', tenantId, '--select']));
  await stage('Checking sign-in', () => rayfin(['login', 'status']));
  const checkExisting = (status) => {
    if (status.authenticated !== true || status.deployed !== true ||
        status.item?.id?.toLowerCase() !== saved.rayfinItemId.toLowerCase() ||
        status.workspace?.id?.toLowerCase() !== workspaceId ||
        status.deployment?.rayfinItemId?.toLowerCase() !== saved.rayfinItemId.toLowerCase() ||
        status.deployment?.fabricWorkspaceId?.toLowerCase() !== workspaceId ||
        !guid.test(status.database?.id)) {
      throw new Error('Cannot verify the existing app and database. Update stopped; do not create a replacement.');
    }
    return status.database.id.toLowerCase();
  };
  const databaseId = requireExisting
    ? checkExisting(JSON.parse(await stage('Verifying existing app and database', () =>
      rayfin(['up', 'status', '--json'], true)))) : undefined;
  if (requireExisting) log('Existing app and database found.');
  const args = ['up', '--workspace-id', workspaceId, '--item-name', itemName];
  const preview = JSON.parse(await stage('Previewing deployment (read-only)', () =>
    rayfin([...args, '--dry-run', '--json'], true)));
  const plan = validatePlan(preview, workspaceId, itemName);
  log(`Tenant: ${tenantId}\nWorkspace: ${plan.workspaceName} (${workspaceId})\nApp: ${itemName}`);
  log(requireExisting
    ? `Existing app ID: ${saved.rayfinItemId}\nDatabase ID: ${databaseId}\nWill update this existing app's backend functions and protected frontend with the unchanged data model.`
    : 'Will create/update the app, database schema, backend functions, and protected frontend.');
  for (const warning of preview.warnings ?? []) log(`Warning: ${warning}`);
  const approval = (await ask(requireExisting ? 'Update this existing app? [y/N]: ' :
    `Type the hosting workspace ID (${workspaceId}) to approve deployment: `)).trim().toLowerCase();
  if (requireExisting ? !['y', 'yes'].includes(approval) : approval !== workspaceId) {
    log('Cancelled. No deployment was performed.');
    return;
  }
  if (sourceHash !== await sourceFingerprint(cwd)) {
    throw new Error('Deployment inputs changed after preparation. Run the installer again; nothing was deployed.');
  }
  log(requireExisting ? 'Updating existing app...' : 'Deploying app...');
  log('Rayfin/Fabric phase includes provisioning, schema, target-specific builds and uploads. ' +
    'First-time provisioning can take several minutes; elapsed time is not a completion percentage.');
  const result = JSON.parse(await stage('Rayfin/Fabric deployment', () =>
    rayfin([...args, '--json'], true), true));
  const deployment = validateDeployment(result, workspaceId, itemName);
  if (requireExisting && deployment.rayfinItemId.toLowerCase() !== saved.rayfinItemId.toLowerCase()) {
    throw new Error('Deployment returned a different app ID. Stop and investigate; do not retry.');
  }
  for (const warning of result.warnings ?? []) log(`Warning: ${warning}`);
  if (requireExisting) {
    const after = checkExisting(JSON.parse(await stage('Checking deployed app health', () =>
      rayfin(['up', 'status', '--json'], true))));
    if (after !== databaseId) throw new Error('Database identity changed. Stop and investigate; update is not verified.');
    log('Same app and database IDs confirmed.');
  } else {
    await stage('Checking deployed app health', () => rayfin(['up', 'status', '--json']));
  }
  const build = await readJson(path.join(cwd, 'packages', 'frontend', 'dist', 'app-build.json'));
  if (build.version !== release.version || !guid.test(build.buildId) ||
      typeof build.builtAt !== 'string' || !Number.isFinite(Date.parse(build.builtAt))) {
    throw new Error('Deployed build metadata is invalid or belongs to another release. Verify the hosted app manually.');
  }
  log(`Deployed app release: ${release.version}. Reload the app and confirm Help > App release matches.`);
  log(`Expected build ID: ${build.buildId}\nBuilt at (UTC): ${build.builtAt}\n` +
    'Open the hosting URL below, reload, and compare Help > Technical build details with this build ID.');
  log(`Deployment commands passed. Runtime verification is still required.\nHosting URL: ${deployment.hostingUrl}`);
  if (!requireExisting) {
    log('Open the hosting URL: verify sign-in protection, run Discovery > Rediscover, then create, reload, edit, ' +
      'reload, and delete a registration. Review permission findings. CLI health is not an end-to-end app test.');
  }
  log('Keep this folder, including rayfin/.deployments.json, for updates. Never share its generated state.');
  return deployment;
}

export async function deploy(options = {}) {
  const log = options.log ?? console.log;
  const started = performance.now();
  const timings = [];
  const elapsed = start => `${((performance.now() - start) / 1000).toFixed(1)}s`;
  const stage = async (label, action, heartbeat = false) => {
    const start = performance.now();
    log(`${label}...`);
    const timer = heartbeat ? setInterval(() =>
      log(`${label}: ${elapsed(start)} elapsed; still running.`), 30_000) : undefined;
    try {
      const result = await action();
      log(`${label} passed (${elapsed(start)}).`);
      return result;
    } catch (error) {
      log(`${label} failed (${elapsed(start)}).`);
      throw error;
    } finally {
      clearInterval(timer);
      timings.push(`${label}: ${elapsed(start)}`);
    }
  };
  try {
    return await prepareAndDeploy({ ...options, stage });
  } finally {
    if (timings.length) log(`Timing summary:\n${timings.join('\n')}\nTotal elapsed (including prompts): ${elapsed(started)}`);
  }
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help')) {
    console.log('Usage: node scripts/deploy.mjs [--check] [--full-validation] [--reinstall]\n' +
      'Requires Node.js 24 LTS. --check runs every local gate and records release validation without Fabric access.\n' +
      '--full-validation ignores release receipts. --reinstall forces a locked dependency reinstall.\n' +
      'Without --check, prompts for tenant/workspace/app, signs in, previews, and requires deployment approval.');
    return;
  }
  if (args.some((arg) => !['--check', '--full-validation', '--reinstall'].includes(arg))) throw new Error('Unknown option. Use --help.');
  if (!args.includes('--check') && (!process.stdin.isTTY || !process.stdout.isTTY)) {
    throw new Error('Deployment requires an interactive terminal. Use --check for local preparation only.');
  }
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  try {
    await deploy({
      checkOnly: args.includes('--check'), fullValidation: args.includes('--full-validation'),
      reinstall: args.includes('--reinstall'), ask: question => terminal.question(question),
    });
  } finally {
    terminal.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error(error.message);
    if (error.cause) console.error(error.cause.message);
    process.exitCode = 1;
  });
}
