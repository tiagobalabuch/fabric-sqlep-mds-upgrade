import { cp, lstat, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { deploy, recordedTarget, run, validateGuid } from './deploy.mjs';
import { releaseFile } from './package-release.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repository = 'https://github.com/tiagobalabuch/fabric-sqlep-mds-upgrade.git';
const privateFiles = [
  'rayfin/.deployments.json', 'rayfin/.env', 'rayfin/.env.secrets',
  'packages/frontend/.env.local', 'packages/functions/local.settings.json', '.npmrc', '.env.local',
];
const text = (value) => value.toString('utf8').replace(/\r\n/g, '\n');
const json = async (directory, filename) => JSON.parse(await readFile(path.join(directory, filename), 'utf8'));
const sameSource = (a, b, file) => a.equals(b) ||
  (/\.(?:md|json|ya?ml|ts|tsx|js|mjs|css|html|svg)$/.test(file) ||
    ['.gitignore', 'LICENSE'].includes(file)) && text(a) === text(b);
const normalizedFunctionMetadata = value => JSON.parse(value.toString('utf8'), (key, entry) =>
  typeof entry !== 'string' ? entry :
    key === 'functionCode' ? entry.replace(/\r\n/g, '\n') :
      key === 'scriptFile' ? entry.replaceAll('\\', '/') : entry);

function versionOrder(version) {
  const match = /^(\d{4})\.(\d{2})\.(\d{2})(?:-r([1-9]\d*))?$/.exec(version ?? '');
  const date = match && new Date(`${match[1]}-${match[2]}-${match[3]}T00:00:00Z`);
  if (!match || !Number.isFinite(date.getTime()) || date.getUTCDay() !== 1 ||
      date.toISOString().slice(0, 10) !== version.slice(0, 10).replaceAll('.', '-')) {
    throw new Error('Expected a release version YYYY.MM.DD with an optional -rN revision and a valid Monday date.');
  }
  return [date.getTime(), Number(match[4] ?? 0)];
}

async function sourceFiles(directory, prefix = '') {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (['packages', 'scripts', 'rayfin', 'docs'].includes(relative) || releaseFile(`${relative}/`)) {
        files.push(...await sourceFiles(path.join(directory, entry.name), relative));
      }
    } else if (releaseFile(relative)) {
      if (!entry.isFile()) throw new Error(`Unsupported link or special file: ${relative}`);
      files.push(relative);
    }
  }
  return files.sort();
}

async function optionalFile(directory, filename) {
  try {
    const full = path.join(directory, filename);
    if (!(await lstat(full)).isFile()) throw new Error(`Expected a regular file: ${filename}`);
    return await readFile(full);
  } catch (error) {
    if (error.code === 'ENOENT') return undefined;
    throw error;
  }
}

export async function prepareUpdate({
  cwd = root, tag, repositoryUrl = repository, execute = run, log = console.log,
} = {}) {
  const current = await json(cwd, 'app-release.json');
  const from = versionOrder(current.version);
  if (typeof tag !== 'string' || !tag.startsWith('v')) throw new Error('Copy the exact vYYYY.MM.DD tag, with an optional -rN revision, from a release.');
  const to = versionOrder(tag.slice(1));
  if (to[0] < from[0] || (to[0] === from[0] && to[1] <= from[1])) {
    throw new Error('Select a newer release. Downgrades and same-version updates are blocked.');
  }
  const target = await recordedTarget(cwd);
  for (const [field, label] of [
    ['fabricTenantId', 'Recorded tenant ID'], ['fabricWorkspaceId', 'Recorded workspace ID'],
    ['rayfinItemId', 'Recorded app ID'],
  ]) validateGuid(target?.[field], label);
  if (!target.itemName || !target.hostingUrl) throw new Error('The deployment record is incomplete. Update stopped.');
  const require = createRequire(path.join(cwd, 'package.json'));
  const { parse } = createRequire(require.resolve('@microsoft/rayfin-cli/package.json'))('yaml');
  const temp = await mkdtemp(path.join(os.tmpdir(), 'mdsynclens-update-'));
  let destination;
  try {
    const baseline = path.join(temp, 'baseline');
    const candidate = path.join(temp, 'candidate');
    for (const [folder, ref] of [[baseline, `v${current.version}`], [candidate, tag]]) {
      await execute('git', ['clone', '--depth', '1', '--single-branch', '--branch', ref,
        '--', repositoryUrl, folder], { cwd, capture: true, captureStderr: true });
    }
    const next = await json(candidate, 'app-release.json');
    if ((await json(baseline, 'app-release.json')).version !== current.version || next.version !== tag.slice(1)) {
      throw new Error('Release tag and app version do not match.');
    }
    if (!Array.isArray(next.notes) || !next.notes.length || next.notes.some(note => typeof note !== 'string')) {
      throw new Error('The selected release has no valid release notes.');
    }
    const normalizeConfig = (config) => {
      const copy = structuredClone(config);
      delete copy.id;
      delete copy.name;
      if (copy.services?.auth) delete copy.services.auth.allowedRedirectUris;
      return copy;
    };
    const configs = await Promise.all([cwd, baseline, candidate].map(async (folder) =>
      parse(await readFile(path.join(folder, 'rayfin', 'rayfin.yml'), 'utf8'))));
    if (!isDeepStrictEqual(normalizeConfig(configs[0]), normalizeConfig(configs[1]))) {
      throw new Error('Local service configuration was customized. Manual review is required; nothing was overwritten.');
    }
    if (!isDeepStrictEqual(normalizeConfig(configs[1]), normalizeConfig(configs[2]))) {
      throw new Error('Service configuration changes require a reviewed manual update and database recovery plan.');
    }
    const ignored = new Set(['rayfin-template.yml', 'rayfin/rayfin.yml', 'release-manifest.json']);
    const baselineFiles = (await sourceFiles(baseline)).filter(file => !ignored.has(file));
    const localFiles = (await sourceFiles(cwd)).filter(file => !ignored.has(file));
    if (!isDeepStrictEqual(localFiles, baselineFiles)) {
      throw new Error('Local source files differ from the installed release. Manual review is required.');
    }
    for (const file of baselineFiles) {
      const actual = await readFile(path.join(cwd, file));
      const expected = await readFile(path.join(baseline, file));
      let equal;
      if (file === 'package.json') {
        const a = JSON.parse(text(actual));
        const b = JSON.parse(text(expected));
        a.name = b.name;
        equal = isDeepStrictEqual(a, b);
      } else if (file === 'packages/functions/deploymetadata.json') {
        equal = isDeepStrictEqual(normalizedFunctionMetadata(actual), normalizedFunctionMetadata(expected));
      } else {
        equal = sameSource(actual, expected, file);
      }
      if (!equal) throw new Error(`Local customization in ${file}. Manual review is required; nothing was overwritten.`);
    }
    const nextFiles = await sourceFiles(candidate);
    const schemaFiles = (files) => files.filter(file =>
      /^(?:packages\/data\/|packages\/shared\/(?!src\/)|tsconfig|rayfin\/tsconfig)/.test(file) ||
      ['package-lock.json', 'package.json'].includes(file));
    const before = schemaFiles(await sourceFiles(baseline));
    const after = schemaFiles(nextFiles);
    if (!isDeepStrictEqual(before, after)) {
      const changed = [...before.filter(file => !after.includes(file)), ...after.filter(file => !before.includes(file))];
      throw new Error(`Schema/toolchain files added or removed: ${changed.join(', ')}. ` +
        'Use a reviewed manual migration with a database backup/recovery plan.');
    }
    for (const file of before) {
      const a = await readFile(path.join(baseline, file));
      const b = await readFile(path.join(candidate, file));
      let equal = sameSource(a, b, file);
      if (file === 'package.json') {
        const oldPackage = JSON.parse(text(a));
        const newPackage = JSON.parse(text(b));
        delete oldPackage.scripts;
        delete newPackage.scripts;
        equal = isDeepStrictEqual(oldPackage, newPackage);
      }
      if (!equal) throw new Error(`Schema/toolchain change in ${file}. Use a reviewed manual migration with a database backup/recovery plan.`);
    }
    log(`${current.version} -> ${next.version}\n${next.notes.map(note => `- ${note}`).join('\n')}`);
    log('Data model, ownership/access definitions, dependencies, and service configuration are unchanged.');
    destination = await mkdtemp(path.join(path.dirname(cwd), `md-synclens-${next.version}-`));
    for (const file of nextFiles) {
      if (file === 'rayfin/rayfin.yml') continue;
      const output = path.join(destination, file);
      await mkdir(path.dirname(output), { recursive: true, mode: 0o700 });
      await cp(path.join(candidate, file), output, { errorOnExist: true, force: false });
    }
    await mkdir(path.join(destination, 'rayfin'), { recursive: true, mode: 0o700 });
    await writeFile(path.join(destination, 'rayfin', 'rayfin.yml'),
      await readFile(path.join(cwd, 'rayfin', 'rayfin.yml')), { mode: 0o600 });
    const pkg = await json(destination, 'package.json');
    pkg.name = (await json(cwd, 'package.json')).name;
    await writeFile(path.join(destination, 'package.json'), `${JSON.stringify(pkg, null, 2)}\n`);
    for (const file of privateFiles) {
      const value = await optionalFile(cwd, file);
      if (value !== undefined) {
        await mkdir(path.dirname(path.join(destination, file)), { recursive: true, mode: 0o700 });
        await writeFile(path.join(destination, file), value, { mode: 0o600 });
      }
    }
    const commit = (await execute('git', ['rev-parse', 'HEAD'], { cwd: candidate, capture: true })).trim();
    await writeFile(path.join(destination, 'release-manifest.json'),
      `${JSON.stringify({ version: next.version, commit }, null, 2)}\n`);
    return { destination, target, version: next.version };
  } catch (error) {
    if (destination) await rm(destination, { recursive: true, force: true });
    throw error;
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

export async function update({
  cwd = root, ask, log = console.log, execute = run, prepare = prepareUpdate, deployApp = deploy,
  nodeVersion = process.versions.node,
} = {}) {
  if (Number(nodeVersion.split('.')[0]) !== 24) {
    throw new Error('Updates require Node.js 24 LTS. Use npm exec --yes --package=node@24 -- node scripts/update.mjs');
  }
  log('Choose a release from https://github.com/tiagobalabuch/fabric-sqlep-mds-upgrade/releases/latest');
  const tag = (await ask('Release tag to install (vYYYY.MM.DD or vYYYY.MM.DD-rN): ')).trim();
  const prepared = await prepare({ cwd, tag, execute, log });
  log(`Prepared private update folder: ${prepared.destination}\nOriginal installation is unchanged.`);
  log(`Existing workspace: ${prepared.target.fabricWorkspaceId}\nExisting app: ${prepared.target.rayfinItemId}`);
  log('No database backup has been created. Schema-changing releases are blocked by this updater.');
  log('Choose an existing record and history to verify afterward. Deployment approval follows validation and preview.');
  const deployment = await deployApp({
    cwd: prepared.destination, target: prepared.target, requireExisting: true, ask, execute, log,
  });
  if (!deployment) {
    log('Deployment cancelled. The prepared folder is retained; no deployment was performed.');
    return prepared;
  }
  log('Verify the pre-existing item and its evidence/history in the app, reload, and confirm shared access with another approved user.');
  if (!['y', 'yes'].includes((await ask('Existing data and access checks passed? [y/N]: ')).trim().toLowerCase())) {
    throw new Error(`Update runtime verification is incomplete. Retain both folders and investigate ${prepared.destination}; do not assume rollback is safe.`);
  }
  await writeFile(path.join(prepared.destination, 'update-verification.json'), `${JSON.stringify({
    version: prepared.version, verifiedAt: new Date().toISOString(), verification: 'operator-confirmed',
  }, null, 2)}\n`, { mode: 0o600 });
  log(`Update verified by operator. Use this folder for future updates: ${prepared.destination}`);
  return prepared;
}

export function updateOptions(args) {
  const options = { cwd: root };
  if (!args.length) return options;
  if (args.length !== 2 || args[0] !== '--from' || !args[1].trim() || args[1].startsWith('--')) {
    throw new Error('Usage: node scripts/update.mjs [--from "existing installation folder"]');
  }
  options.cwd = path.resolve(args[1]);
  return options;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  Promise.resolve().then(async () => {
    if (process.argv.includes('--help')) {
      console.log('Usage: npm run update\nLegacy installation: node scripts/update.mjs --from "existing installation folder"\nRun the complete newer release\'s updater; do not copy it into the old app.\nRequires Node.js 24, Git, an installed app, and read access to the release repository.\nPrepares a separate folder; blocks customizations and schema/dependency changes; never uses --force.');
      return;
    }
    const options = updateOptions(process.argv.slice(2));
    if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('Updates require an interactive terminal.');
    const terminal = createInterface({ input: process.stdin, output: process.stdout });
    try {
      await update({ ...options, ask: question => terminal.question(question) });
    } finally {
      terminal.close();
    }
  }).catch(error => {
    console.error(error.message);
    if (error.cause) console.error(error.cause.message);
    process.exitCode = 1;
  });
}
