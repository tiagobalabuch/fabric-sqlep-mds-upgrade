import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { run } from './deploy.mjs';
import { validationFile, validationReceipt } from './deployment-preparation.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rootFiles = new Set([
  'README.md', 'CHANGELOG.md', 'LICENSE', 'SECURITY.md', 'CODE_OF_CONDUCT.md', '.gitignore',
  'app-release.json', 'package.json', 'package-lock.json', 'tsconfig.json', 'tsconfig.base.json',
  'rayfin-template.yml',
  validationFile,
]);

export function releaseFile(filename) {
  const parts = filename.split('/');
  if (parts.some((part) => part.startsWith('.') || ['node_modules', 'dist', 'dist-performance', 'coverage'].includes(part))) {
    return filename === '.gitignore';
  }
  if (/\.(?:local|log|tsbuildinfo)$/.test(filename) ||
      /(?:^|\/)(?:local\.settings|deploymentdata)\.json$/.test(filename)) return false;
  return rootFiles.has(filename) ||
    /^(?:packages\/(?:data|frontend|functions|shared)|docs|scripts)\//.test(filename) ||
    ['rayfin/rayfin.yml', 'rayfin/tsconfig.json'].includes(filename);
}

export function cleanRedirects(source) {
  const pattern = /(^[ \t]+allowedRedirectUris:\r?\n)((?:[ \t]+-[^\r\n]*\r?\n)+)/m;
  if (!pattern.test(source)) throw new Error('Cannot locate redirect URI list in release configuration.');
  return source.replace(pattern, (_, heading, entries) => {
    const lines = entries.split(/\r?\n/).filter(Boolean).filter((line) =>
      /^[ \t]+-[ \t]+http:\/\/(?:localhost|127\.0\.0\.1):[0-9]+[ \t]*$/.test(line));
    if (!lines.length) throw new Error('No local development redirects found.');
    return `${heading}${lines.join('\n')}\n`;
  });
}

export async function readRelease(cwd = root) {
  const release = JSON.parse(await run('git', ['show', 'HEAD:app-release.json'], { cwd, capture: true }));
  if (typeof release.version !== 'string' || !/^[0-9]{4}\.[0-9]{2}\.[0-9]{2}(?:-r[1-9][0-9]*)?$/.test(release.version)) {
    throw new Error('Expected app-release.json version YYYY.MM.DD with an optional -rN revision.');
  }
  return release;
}

export async function packageRelease({ cwd = root, output = path.join(cwd, 'release'), tag } = {}) {
  const git = (args) => run('git', args, { cwd, capture: true });
  const { version } = await readRelease(cwd);
  if (tag !== undefined && tag !== `v${version}`) {
    throw new Error('Release tag must match v<app-release.json version>.');
  }
  const files = (await git(['ls-tree', '-r', '--name-only', 'HEAD'])).trim().split('\n').filter(releaseFile);
  for (const required of ['package.json', 'package-lock.json', 'scripts/deploy.mjs', 'rayfin/rayfin.yml', 'rayfin-template.yml']) {
    if (!files.includes(required)) {
      throw new Error(`Committed HEAD is missing ${required}. Commit the complete installer before packaging.`);
    }
  }
  const temp = await mkdtemp(path.join(os.tmpdir(), 'mdsynclens-release-'));
  try {
    const staging = path.join(temp, `MD-SyncLens-${version}`);
    await mkdir(staging);
    const tar = path.join(temp, 'source.tar');
    await git(['archive', '--format=tar', `--output=${tar}`, 'HEAD', '--', ...files]);
    await run('tar', ['-xf', tar, '-C', staging], { cwd });
    if (files.includes(validationFile)) {
      const { receipt, reason } = await validationReceipt(staging);
      if (!receipt) throw new Error(`Committed release validation is stale. ${reason}`);
    }
    const config = path.join(staging, 'rayfin', 'rayfin.yml');
    await writeFile(config, cleanRedirects(await readFile(config, 'utf8')));
    const commit = (await git(['rev-parse', 'HEAD'])).trim();
    await writeFile(path.join(staging, 'release-manifest.json'), `${JSON.stringify({ version, commit }, null, 2)}\n`);
    await mkdir(output, { recursive: true });
    const archive = path.join(output, `MD-SyncLens-${version}.tar.gz`);
    await run('tar', ['-czf', archive, '-C', temp, path.basename(staging)], { cwd });
    const digest = createHash('sha256').update(await readFile(archive)).digest('hex');
    await writeFile(`${archive}.sha256`, `${digest}  ${path.basename(archive)}\n`);
    return archive;
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  packageRelease({
    tag: process.env.GITHUB_REF_TYPE === 'tag' ? process.env.GITHUB_REF_NAME : undefined,
  }).then((archive) => console.log(`Packaged committed HEAD: ${archive}`)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
