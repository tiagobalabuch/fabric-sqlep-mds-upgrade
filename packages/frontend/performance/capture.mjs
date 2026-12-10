import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const destination = fileURLToPath(new URL('../../../docs/images/', import.meta.url));
const temporary = await mkdtemp(join(tmpdir(), 'md-synclens-media-'));
const output = join(temporary, 'stills');
let server;
let browser;
let context;
try {
  server = await preview({
    configFile: fileURLToPath(new URL('../vite.performance.config.ts', import.meta.url)),
    mode: 'documentation',
    preview: { host: '127.0.0.1', port: 0 },
  });
  const address = server.httpServer.address();
  assert(address && typeof address !== 'string', 'Preview did not expose a TCP address.');
  const origin = `http://127.0.0.1:${address.port}`;
  browser = await chromium.launch({ channel: 'msedge', headless: true });
  context = await browser.newContext({
    viewport: { width: 1440, height: 1100 }, locale: 'en-US', reducedMotion: 'reduce',
    recordVideo: { dir: temporary, size: { width: 1440, height: 1100 } },
  });
  const unexpectedRequests = [];
  const errors = [];
  await context.route('**/*', route => {
    const request = route.request();
    if (new URL(request.url()).origin !== origin || request.method() !== 'GET'
      || !['document', 'script', 'stylesheet', 'image', 'font'].includes(request.resourceType())) {
      unexpectedRequests.push(`${request.method()} ${request.url()}`);
      return route.abort('blockedbyclient');
    }
    return route.continue();
  });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await mkdir(output, { recursive: true });
  await page.goto(`${origin}/documentation.html`);
  await page.getByRole('status').filter({ hasText: '4 of 4 endpoints match' }).waitFor();
  const caption = page.locator('#tour-caption');
  const screenshots = [];
  async function scene(text, action) {
    await caption.evaluate((element, value) => { element.textContent = value; }, text);
    await action?.();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(3000);
  }
  async function screenshot(name, selector) {
    await page.evaluate(() => scrollTo(0, 0));
    const box = selector ? await page.locator(selector).boundingBox() : {
      x: 0, y: 0, width: 1440, height: await page.evaluate(() => document.documentElement.scrollHeight),
    };
    assert(box && box.y >= 0, `Cannot capture ${name}.`);
    await page.screenshot({ path: join(output, name), fullPage: true,
      clip: { x: box.x, y: box.y, width: box.width, height: Math.min(box.height, selector ? 1100 : 1600) } });
    screenshots.push(name);
  }
  const navigation = page.getByRole('navigation', { name: 'Main navigation' });
  async function openEndpoint(name) {
    await navigation.getByRole('button', { name: 'Migration overview', exact: true }).click();
    await page.getByRole('button', { name: `Review ${name}`, exact: true }).click();
    await page.getByRole('heading', { name, exact: true, level: 1 }).waitFor();
    await page.getByRole('tab', { name: 'Migration workflow', exact: true }).click();
  }
  async function step(name) {
    await page.getByRole('navigation', { name: 'Migration steps', exact: true })
      .getByRole('button', { name: new RegExp(name) }).click();
  }
  await scene('Current full app UI with generated saved states. No live discovery, checks, upgrades or saves.');
  await scene('Inventory: saved version counts are not migration completion. Search and filters narrow the scope.');
  await screenshot('migration-overview.png');
  await scene('Search inventory without starting Fabric requests.', async () => {
    await page.getByRole('textbox', { name: 'Search discovered inventory' }).fill('Synthetic Finance');
    await page.getByRole('status').filter({ hasText: '2 of 4 endpoints match' }).waitFor();
  });
  await scene('Switch between grouped and flat layouts without changing records.', async () => {
    await page.getByText('Flat list', { exact: true }).click();
  });
  await scene('Workspace names open saved information. Inspection does not run discovery or checks.', async () => {
    await page.getByText('By workspace', { exact: true }).click();
    await page.getByRole('button', { name: 'Inspect workspace Synthetic Finance', exact: true }).first().click();
    await page.getByRole('dialog').waitFor();
  });
  await page.getByRole('dialog').screenshot({ path: join(output, 'resource-inspector.png') });
  screenshots.push('resource-inspector.png');
  await page.getByRole('button', { name: 'Close resource information', exact: true }).click();
  await scene('Dark appearance uses the same inventory and evidence; it does not change outcomes.', async () => {
    await page.getByRole('textbox', { name: 'Search discovered inventory' }).fill('');
    await page.getByRole('button', { name: 'Theme settings', exact: true }).click();
    await page.getByRole('dialog', { name: 'Theme settings', exact: true }).getByText('Dark', { exact: true }).click();
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.documentElement.classList.contains('dark'));
  });
  await screenshot('inventory-dark.png');
  await page.getByRole('button', { name: 'Theme settings', exact: true }).click();
  await page.getByRole('dialog', { name: 'Theme settings', exact: true }).getByText('Light', { exact: true }).click();
  await page.keyboard.press('Escape');
  await scene('Discovery: a successful endpoint lookup does not repair an earlier partial environment scan.', async () => {
    await navigation.getByRole('button', { name: 'Discovery', exact: true }).click();
    await page.getByRole('tab', { name: 'Run history', exact: true }).click();
    await page.getByRole('status', { name: 'History result count', exact: true }).filter({ hasText: '2 runs' }).waitFor();
  });
  await screenshot('discovery.png');
  await scene('Check version starts unchecked. Browsing steps does not submit a readiness request.', async () => {
    await openEndpoint('Synthetic unchecked endpoint');
    await page.getByRole('button', { name: 'Check readiness', exact: true }).waitFor();
  });
  await screenshot('check-version.png', '#item-detail-panel');
  await scene('Blocked preflight: seven eligible tables out of eight is not readiness for the endpoint.', async () => {
    await openEndpoint('Synthetic blocked endpoint');
    await step('Run preflight');
    await page.getByRole('heading', { name: 'Blockers need attention', exact: true }).waitFor();
  });
  await screenshot('preflight-blocked.png', '#item-detail-panel');
  await scene('Upgrade review: a passing preflight still requires explicit confirmation. No upgrade is submitted here.', async () => {
    await openEndpoint('Synthetic ready endpoint');
    await step('Run upgrade');
    await page.getByRole('button', { name: 'Review and confirm upgrade', exact: true }).waitFor();
  });
  await screenshot('upgrade-confirmation.png', '#item-detail-panel');
  await scene('Saved completed example: post-upgrade V2 plus all 36 table outcomes establishes technical completion.', async () => {
    await openEndpoint('Synthetic completed endpoint');
    await page.getByRole('region', { name: 'Upgrade results', exact: true }).getByText('Migration complete', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Upgraded: 36 tables', exact: true }).waitFor();
  });
  await screenshot('migration-complete.png', '#item-detail-panel');
  await scene('The saved preflight evaluated 36 tables. After completion, Review results replaces another upgrade.', async () => {
    await step('Run preflight');
    await page.getByRole('region', { name: 'Preflight summary', exact: true }).waitFor();
    await page.getByRole('button', { name: 'Review results', exact: true }).waitFor();
  });
  await screenshot('preflight-ready.png', '#item-detail-panel');
  await scene('Item history groups saved activity by date. Outcomes are recorded evidence, not live status.', async () => {
    await page.getByRole('tab', { name: 'Item history', exact: true }).click();
    await page.getByRole('status').filter({ hasText: 'Showing 3 of 3' }).waitFor();
  });
  await screenshot('item-history.png');
  await scene('View evidence opens the details of an activity. Expand the saved trace without submitting an operation.', async () => {
    await page.getByRole('button', { name: /^View evidence:/ }).first().click();
    await page.getByRole('dialog').waitFor();
    await page.getByText('Request & trace details', { exact: true }).click();
  });
  await page.getByRole('dialog').screenshot({ path: join(output, 'history-evidence.png') });
  screenshots.push('history-evidence.png');
  await page.getByRole('button', { name: 'Close evidence', exact: true }).click();
  await scene('The focused guide explains one step at a time. It does not execute the migration workflow.', async () => {
    await navigation.getByRole('button', { name: 'Migration guide', exact: true }).click();
    await page.getByRole('tab', { name: /Check version/ }).waitFor();
  });
  await screenshot('migration-guide.png');
  await scene('Preflight guidance explains endpoint-wide coverage, blockers and safe recovery.', async () => {
    await page.getByRole('tab', { name: /Preflight/ }).click();
  });
  await scene('Real upgrades still require approval and explicit confirmation in the authenticated app.', async () => {
    await page.getByRole('tab', { name: /Upgrade/ }).click();
  });
  await scene('Validate results: V2 alone is not proof of complete table outcomes or organizational acceptance.', async () => {
    await page.getByRole('tab', { name: /Validate results/ }).click();
  });
  assert.deepEqual(await page.evaluate(() => window.__documentation.operationalAttempts), [],
    'An operational action or backend access was attempted.');
  assert.deepEqual(screenshots.toSorted(), (await readdir(destination)).filter(name => /\.png$/i.test(name)).toSorted(),
    'Every documentation screenshot must be refreshed.');
  assert.deepEqual(unexpectedRequests, [], 'Capture attempted a non-static or remote request.');
  assert.deepEqual(errors, [], 'Application errors occurred while capturing.');
  const video = page.video();
  assert(video, 'Video recording did not start.');
  await context.close();
  const videoPath = await video.path();
  const videoBytes = await readFile(videoPath);
  const verification = await browser.newPage();
  const videoUrl = `${origin}/__captured_tour.webm`;
  await verification.route('**/*', route => {
    if (route.request().url() !== videoUrl) return route.abort('blockedbyclient');
    const range = route.request().headers().range;
    if (!range) return route.fulfill({ body: videoBytes, contentType: 'video/webm',
      headers: { 'accept-ranges': 'bytes' } });
    const match = /^bytes=(\d+)-(\d*)$/.exec(range);
    assert(match, `Unsupported video range: ${range}`);
    const start = Number(match[1]);
    const end = match[2] ? Math.min(Number(match[2]), videoBytes.length - 1) : videoBytes.length - 1;
    return route.fulfill({ status: 206, contentType: 'video/webm', body: videoBytes.subarray(start, end + 1),
      headers: { 'accept-ranges': 'bytes', 'content-range': `bytes ${start}-${end}/${videoBytes.length}` } });
  });
  await verification.setContent(`<video src="${videoUrl}" preload="auto"></video>`);
  await verification.waitForFunction(() => document.querySelector('video').readyState >= 2);
  const media = await verification.locator('video').evaluate(video => ({
    width: video.videoWidth, height: video.videoHeight, durationSeconds: video.duration,
  }));
  assert.equal(media.width, 1440);
  assert.equal(media.height, 1100);
  assert(media.durationSeconds >= 30 && media.durationSeconds < 180, 'Video duration is outside the expected walkthrough range.');
  await verification.locator('video').evaluate(video => { video.currentTime = video.duration - 1; });
  await verification.waitForFunction(() => {
    const video = document.querySelector('video');
    return !video.seeking && video.readyState >= 2 && video.currentTime >= video.duration - 2;
  }).catch(async error => {
    throw new Error(`Recorded video could not seek to its final scene: ${JSON.stringify(await verification.locator('video')
      .evaluate(video => ({ currentTime: video.currentTime, duration: video.duration, seeking: video.seeking,
        readyState: video.readyState, error: video.error?.message })))}`, { cause: error });
  });
  for (const name of screenshots) await copyFile(join(output, name), join(destination, name));
  await copyFile(videoPath, join(destination, 'ui-walkthrough.webm'));
  console.log(JSON.stringify({ screenshots, video: 'ui-walkthrough.webm',
    browser: browser.version(), viewport: [1440, 1100], media, unexpectedRequests, errors,
    scope: 'Current full App with synthetic saved states; no authentication, backend access, live operations or saves.' }, null, 2));
} finally {
  await context?.close();
  await browser?.close();
  await server?.close();
  await rm(temporary, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
