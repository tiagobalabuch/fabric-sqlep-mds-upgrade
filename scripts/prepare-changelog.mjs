import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { run } from './deploy.mjs';
import { localValidationFile, validationFile, validationReceipt } from './deployment-preparation.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const releaseTag = /^v\d{4}\.\d{2}\.\d{2}(?:-r[1-9]\d*)?$/;
const heading = /^## \[([^\]\r\n]+)\][^\r\n]*$/gm;
const generatedStart = '<!-- generated-commits:start -->';
const generatedEnd = '<!-- generated-commits:end -->';
const repositoryUrl = 'https://github.com/tiagobalabuch/fabric-sqlep-mds-upgrade';
const introduction = `# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
This project uses weekly date-based versions (\`YYYY.MM.DD\`), not Semantic Versioning.
The date identifies Monday in UTC. Additional releases that week use \`-r1\`, \`-r2\`, and so on.
`;

export function changelogEntry(source, version) {
  const headings = [...source.matchAll(heading)];
  const index = headings.findIndex((match) => match[1] === version);
  if (index < 0) throw new Error(`CHANGELOG.md has no entry for ${version}. Release changelog generation must run before packaging.`);
  if (headings.filter((match) => match[1] === version).length !== 1) {
    throw new Error(`CHANGELOG.md has duplicate entries for ${version}.`);
  }
  const start = headings[index].index;
  const end = headings[index + 1]?.index ?? source.length;
  return { start, end, text: source.slice(start, end).trim() };
}

function escapeMarkdown(value) {
  return value.replace(/[\\`*_[\]<>]/g, '\\$&');
}

function formatChanges(subjects) {
  const groups = new Map(['Added', 'Changed', 'Deprecated', 'Removed', 'Fixed', 'Security']
    .map((category) => [category, new Set()]));
  const categories = {
    feat: 'Added', fix: 'Fixed', perf: 'Changed', refactor: 'Changed',
    deprecate: 'Deprecated', deprecated: 'Deprecated', remove: 'Removed', security: 'Security',
  };
  for (const subject of subjects) {
    if (/^(?:Merge |Revert "docs: update release changelog)/i.test(subject)) continue;
    const match = /^([a-z]+)(?:\(([^)]+)\))?(!)?:\s*(.+)$/i.exec(subject);
    const type = match?.[1].toLowerCase();
    const breaking = Boolean(match?.[3]);
    if (!breaking && /^(?:build|chore|ci|docs|style|test)$/.test(type ?? '')) continue;
    let message = match ? `${match[2] ? `${match[2]}: ` : ''}${match[4]}` : subject;
    message = message.replace(/\s+\(#\d+\)$/, '').trim();
    message = message.charAt(0).toUpperCase() + message.slice(1);
    if (!/[.!?]$/.test(message)) message += '.';
    const category = categories[type] ?? 'Changed';
    groups.get(category).add(`${breaking ? '**Breaking:** ' : ''}${escapeMarkdown(message)}`);
  }
  return [...groups].filter(([, entries]) => entries.size)
    .map(([category, entries]) => `### ${category}\n\n${[...entries].map((entry) => `- ${entry}`).join('\n')}`)
    .join('\n\n');
}

export async function prepareChangelog({ cwd = root } = {}) {
  const git = (args) => run('git', args, { cwd, capture: true });
  const release = JSON.parse(await readFile(path.join(cwd, 'app-release.json'), 'utf8'));
  if (!releaseTag.test(`v${release.version}`) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(release.releasedAt ?? '')) {
    throw new Error('Expected release version YYYY.MM.DD with an optional -rN revision and releasedAt YYYY-MM-DD.');
  }
  if ((await git(['rev-parse', '--is-shallow-repository'])).trim() === 'true') {
    throw new Error('Changelog generation requires full history. Run git fetch --unshallow --tags first.');
  }
  const tags = (await git(['tag', '--merged', 'HEAD'])).trim().split('\n').filter((tag) => releaseTag.test(tag));
  if (tags.includes(`v${release.version}`)) {
    throw new Error('This version already has a release tag. Choose a new release revision.');
  }
  // Describe chooses the nearest reachable release, not the lexically largest tag.
  const previous = tags.length
    ? (await git(['describe', '--tags', '--abbrev=0', ...tags.flatMap((tag) => ['--match', tag]), 'HEAD'])).trim()
    : undefined;
  const commits = (await git(['log', '--reverse', '--no-merges', '--format=%s', previous ? `${previous}..HEAD` : 'HEAD']))
    .trim().split('\n').filter(Boolean);
  if (!commits.length) throw new Error('No commits found since the previous release.');
  const changes = formatChanges(commits);
  const generated = `${generatedStart}
${changes}
${generatedEnd}`;
  const releaseUrl = previous
    ? `${repositoryUrl}/compare/${previous}...v${release.version}`
    : `${repositoryUrl}/releases/tag/v${release.version}`;
  const title = `## [${release.version}](${releaseUrl}) - ${release.releasedAt}`;
  const filename = path.join(cwd, 'CHANGELOG.md');
  let source;
  try {
    source = await readFile(filename, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    source = introduction;
  }
  source = source.replace('# Changelog\n\nRelease changes generated from Git commit subjects. Review before publishing.',
    introduction.trimEnd());
  let unreleasedNotes = '';
  if ([...source.matchAll(heading)].some((match) => match[1] === 'Unreleased')) {
    const unreleased = changelogEntry(source, 'Unreleased');
    unreleasedNotes = unreleased.text.replace(/^## [^\r\n]+\r?\n?/, '').trim();
    source = source.slice(0, unreleased.start) + source.slice(unreleased.end);
  }
  const headings = [...source.matchAll(heading)];
  if (headings.some((match) => match[1] === release.version)) {
    const existing = changelogEntry(source, release.version);
    if (headings[0][1] !== release.version) throw new Error('Cannot rewrite a historical changelog entry.');
    const start = existing.text.indexOf(generatedStart);
    const end = existing.text.indexOf(generatedEnd);
    if (start < 0 || end < start) throw new Error('Current changelog entry is missing generated commit markers.');
    const updated = (existing.text.slice(0, start) + generated +
      existing.text.slice(end + generatedEnd.length)).replace(/^## [^\r\n]+/, title);
    if (!changes && !unreleasedNotes && !(existing.text.slice(0, start).replace(/^## [^\r\n]+/, '') +
        existing.text.slice(end + generatedEnd.length)).trim()) {
      throw new Error('No notable changes found. Add curated notes under Unreleased before publishing.');
    }
    source = `${source.slice(0, existing.start)}${updated}${unreleasedNotes ? `\n\n${unreleasedNotes}` : ''}\n\n${source.slice(existing.end)}`;
  } else {
    if (!changes && !unreleasedNotes) {
      throw new Error('No notable changes found. Add curated notes under Unreleased before publishing.');
    }
    const start = headings[0]?.index ?? source.length;
    const entry = `${title}\n\n${generated}${unreleasedNotes ? `\n\n${unreleasedNotes}` : ''}\n`;
    source = `${source.slice(0, start).trimEnd()}\n\n${entry}\n${source.slice(start)}`;
  }
  const firstRelease = [...source.matchAll(heading)][0].index;
  source = `${source.slice(0, firstRelease).trimEnd()}\n\n## [Unreleased](${repositoryUrl}/compare/v${release.version}...HEAD)\n\n${source.slice(firstRelease)}`;
  await writeFile(filename, source);
  return { version: release.version, previous, count: commits.length };
}

export async function commitReleaseChangelog({ cwd = root, expectedCommit, branch, requireValidation = false } = {}) {
  const git = (args) => run('git', args, { cwd, capture: true });
  if (!/^[0-9a-f]{40}$/.test(expectedCommit ?? '') || !branch) {
    throw new Error('Expected the verified workflow commit and target branch.');
  }
  await git(['check-ref-format', `refs/heads/${branch}`]);
  if ((await git(['rev-parse', 'HEAD'])).trim() !== expectedCommit) {
    throw new Error('Checked-out HEAD must match the verified workflow commit.');
  }
  if ((await git(['status', '--porcelain'])).trim()) {
    throw new Error('Release changelog generation requires a clean working tree.');
  }
  if (requireValidation) {
    const { receipt, reason } = await validationReceipt(cwd, localValidationFile);
    if (!receipt) throw new Error(`Release publication requires successful --check validation. ${reason}`);
    await writeFile(path.join(cwd, validationFile), `${JSON.stringify(receipt, null, 2)}\n`);
  }
  await prepareChangelog({ cwd });
  await git(['add', '--', 'CHANGELOG.md', ...(requireValidation ? [validationFile] : [])]);
  if ((await git(['diff', '--cached', '--name-only'])).trim()) {
    await git(['-c', 'user.name=github-actions[bot]',
      '-c', 'user.email=41898282+github-actions[bot]@users.noreply.github.com',
      '-c', 'commit.gpgsign=false', 'commit', '-m',
      'docs: update release changelog\n\nCo-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>']);
  }
  // An ordinary push rejects concurrent branch updates; never force verified source over them.
  await git(['push', 'origin', `HEAD:refs/heads/${branch}`]);
  return (await git(['rev-parse', 'HEAD'])).trim();
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  prepareChangelog().then(({ version, count }) => {
    console.log(`Prepared CHANGELOG.md for ${version} from ${count} commits. Review and commit before publishing.`);
  }).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
