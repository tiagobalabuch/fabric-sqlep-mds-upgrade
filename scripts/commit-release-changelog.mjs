import { appendFile } from 'node:fs/promises';
import { commitReleaseChangelog } from './prepare-changelog.mjs';

try {
  if (process.env.GITHUB_ACTIONS !== 'true' || !process.env.GITHUB_OUTPUT) {
    throw new Error('Run Publish release in GitHub Actions; this command commits and pushes the changelog.');
  }
  const commit = await commitReleaseChangelog({
    expectedCommit: process.env.GITHUB_SHA,
    branch: process.env.RELEASE_BRANCH,
    requireValidation: true,
  });
  await appendFile(process.env.GITHUB_OUTPUT, `commit=${commit}\n`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
