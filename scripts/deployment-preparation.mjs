import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';

export const fullGates = ['typecheck', 'build', 'lint', 'test', 'validate:functions'];
export const validationFile = 'release-validation.json';
export const localValidationFile = path.join('rayfin', '.validation.json');
const installFile = path.join('node_modules', '.mdsynclens-install.json');
const digest = value => createHash('sha256').update(value).digest('hex');
const json = async filename => JSON.parse(await readFile(filename, 'utf8'));

async function optionalJson(filename) {
  try {
    return await json(filename);
  } catch (error) {
    if (error.code === 'ENOENT') return undefined;
    throw error;
  }
}

async function filesUnder(cwd, relative) {
  let entries;
  try {
    entries = await readdir(path.join(cwd, relative), { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  const files = [];
  for (const entry of entries) {
    if (entry.name.startsWith('.') || ['node_modules', 'dist', 'dist-performance', 'coverage'].includes(entry.name) ||
        /\.(?:log|tsbuildinfo)$/.test(entry.name) ||
        ['local.settings.json', 'deploymentdata.json'].includes(entry.name)) continue;
    const name = `${relative}/${entry.name}`;
    if (entry.isDirectory()) files.push(...await filesUnder(cwd, name));
    else if (entry.isFile()) files.push(name);
    else throw new Error(`Unsupported link or special file in deployment inputs: ${name}`);
  }
  return files;
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  }
  return typeof value === 'string' ? value.replace(/\r\n/g, '\n') : value;
}

export async function sourceFingerprint(cwd) {
  const files = [
    'app-release.json', 'package.json', 'package-lock.json', 'tsconfig.json', 'tsconfig.base.json',
    'rayfin/rayfin.yml', 'rayfin/tsconfig.json',
    ...await filesUnder(cwd, 'packages'), ...await filesUnder(cwd, 'scripts'),
  ].sort();
  const hash = createHash('sha256');
  for (const name of files) {
    let value = await readFile(path.join(cwd, name));
    if (name.endsWith('.json')) {
      const parsed = JSON.parse(value.toString('utf8'));
      if (name === 'package.json') delete parsed.name;
      value = JSON.stringify(canonical(parsed));
    } else if (name === 'rayfin/rayfin.yml') {
      const require = createRequire(import.meta.url);
      const { parse } = createRequire(require.resolve('@microsoft/rayfin-cli/package.json'))('yaml');
      const config = parse(value.toString('utf8'));
      delete config.id;
      delete config.name;
      if (config.services?.auth) delete config.services.auth.allowedRedirectUris;
      value = JSON.stringify(canonical(config));
    } else if (/\.(?:ts|tsx|js|mjs|css|html|svg|ya?ml|md)$/.test(name)) {
      value = value.toString('utf8').replace(/\r\n/g, '\n');
    }
    hash.update(JSON.stringify([name, digest(value)]));
  }
  return hash.digest('hex');
}

export async function validationReceipt(cwd, filename = validationFile) {
  const receipt = await optionalJson(path.join(cwd, filename));
  if (!receipt) return { reason: 'No release validation receipt; running full source checks.' };
  const release = await json(path.join(cwd, 'app-release.json'));
  if (receipt.format !== 1 || receipt.version !== release.version || receipt.nodeMajor !== 24 ||
      typeof receipt.validatedAt !== 'string' || !Number.isFinite(Date.parse(receipt.validatedAt)) ||
      JSON.stringify(receipt.gates) !== JSON.stringify(fullGates) ||
      receipt.sourceHash !== await sourceFingerprint(cwd)) {
    return { reason: 'Release validation receipt does not match these sources; running full source checks.' };
  }
  return { receipt };
}

export async function recordValidation(cwd, sourceHash) {
  if (sourceHash !== await sourceFingerprint(cwd)) {
    throw new Error('Deployment inputs changed during validation. Run the checks again before releasing.');
  }
  const { version } = await json(path.join(cwd, 'app-release.json'));
  const receipt = {
    format: 1, version, sourceHash, nodeMajor: 24, gates: fullGates,
    validatedAt: new Date().toISOString(),
  };
  await mkdir(path.join(cwd, 'rayfin'), { recursive: true });
  await writeFile(path.join(cwd, localValidationFile), `${JSON.stringify(receipt, null, 2)}\n`);
}

export async function installDependencies({ cwd, npm, log, nodeVersion, reinstall = false }) {
  const manifests = ['package.json', ...(await filesUnder(cwd, 'packages'))
    .filter(name => name.endsWith('/package.json'))].sort();
  const inputs = await Promise.all(['package-lock.json', ...manifests].map(async name => {
    const value = await json(path.join(cwd, name));
    if (name === 'package.json') delete value.name;
    return [name, canonical(value)];
  }));
  const fingerprint = digest(JSON.stringify({
    inputs, nodeVersion, platform: process.platform, arch: process.arch,
    npm: process.env.npm_config_user_agent?.match(/^npm\/(\S+)/)?.[1] ?? process.env.npm_execpath ?? null,
  }));
  const marker = path.join(cwd, installFile);
  let cached;
  try {
    cached = await optionalJson(marker);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    log('Dependency cache marker is invalid; reinstalling locked dependencies.');
  }
  if (!reinstall && cached?.fingerprint === fingerprint) {
    const lock = await optionalJson(path.join(cwd, 'node_modules', '.package-lock.json'));
    if (lock && cached.installedLock === digest(JSON.stringify(lock))) {
      try {
        await npm(['ls', '--all', '--json'], true);
        log('Reusing checked dependencies: lockfile, manifests, runtime, platform and installed tree match.');
        return;
      } catch (error) {
        log(`Installed dependency check failed; reinstalling locked dependencies. ${error.message}`);
      }
    } else {
      log('Installed dependency lock is missing or changed; reinstalling locked dependencies.');
    }
  }
  await npm(['ci', '--prefer-offline', '--no-fund']);
  const lock = await optionalJson(path.join(cwd, 'node_modules', '.package-lock.json'));
  if (!lock) throw new Error('npm ci did not produce the installed dependency lock; preparation is incomplete.');
  await writeFile(marker, `${JSON.stringify({
    fingerprint, installedLock: digest(JSON.stringify(lock)),
  }, null, 2)}\n`);
}
