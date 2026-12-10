import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { sourceFingerprint } from '../../../scripts/deployment-preparation.mjs';

const browserChannel = process.env.PERF_BROWSER || 'msedge';
if (!['msedge', 'chrome'].includes(browserChannel)) throw new Error('PERF_BROWSER must be msedge or chrome.');
const budgets = { initialMs: 2000, interactionMs: 300, scrollGapMs: 100 };
const repositoryRoot = fileURLToPath(new URL('../../../', import.meta.url));
const sourceHash = await sourceFingerprint(repositoryRoot);
const server = await preview({
  configFile: fileURLToPath(new URL('../vite.performance.config.ts', import.meta.url)),
  preview: { host: '127.0.0.1', port: 0 },
});
let browser;
try {
  const address = server.httpServer.address();
  assert(address && typeof address !== 'string', 'Preview did not expose a TCP address.');
  const origin = `http://127.0.0.1:${address.port}`;
  browser = await chromium.launch({ channel: browserChannel, headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-US', reducedMotion: 'reduce' });
  const unexpectedRequests = [];
  const errors = [];
  await context.route('**/*', route => {
    const request = route.request();
    if (new URL(request.url()).origin !== origin || request.method() !== 'GET'
      || !['document', 'script', 'stylesheet', 'image', 'font'].includes(request.resourceType())) {
      unexpectedRequests.push({ url: request.url(), method: request.method(), type: request.resourceType() });
      return route.abort('blockedbyclient');
    }
    return route.continue();
  });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.addInitScript(() => {
    window.__performanceReady = new Promise(resolve => {
      let finishing = false;
      const observer = new MutationObserver(() => {
        if (finishing || !document.querySelector('.endpoint-grouped')
          || /Loading evidence|Reading saved checks/.test(document.body.textContent)) return;
        finishing = true;
        requestAnimationFrame(() => requestAnimationFrame(() => {
          finishing = false;
          if (/Loading evidence|Reading saved checks/.test(document.body.textContent)) return;
          observer.disconnect();
          resolve(performance.now());
        }));
      });
      observer.observe(document, { childList: true, subtree: true, characterData: true });
    });
  });

  async function measure(event, selector, text, action) {
    await page.evaluate(({ event, selector, text }) => {
      window.__performanceMeasurement = new Promise((resolve, reject) => {
        document.addEventListener(event, () => {
          const start = performance.now();
          let finishing = false;
          const timer = setTimeout(() => {
            observer.disconnect();
            reject(new Error(`UI did not reach expected state: ${selector} / ${text}`));
          }, 10000);
          const check = () => {
            if (finishing || !Array.from(document.querySelectorAll(selector)).some(element => text === null || element.textContent.includes(text))) return;
            finishing = true;
            observer.disconnect();
            requestAnimationFrame(() => requestAnimationFrame(() => {
              clearTimeout(timer);
              resolve(performance.now() - start);
            }));
          };
          const observer = new MutationObserver(check);
          observer.observe(document.body, { childList: true, subtree: true, attributes: true, characterData: true });
          queueMicrotask(check);
        }, { capture: true, once: true });
      });
    }, { event, selector, text });
    await action();
    return Math.round(await page.evaluate(() => window.__performanceMeasurement) * 10) / 10;
  }

  async function scrollSample() {
    return page.evaluate(async gapBudget => {
      if (document.visibilityState !== 'visible') throw new Error('Paint measurements require a visible, unthrottled page.');
      const gaps = [];
      let previous;
      const start = performance.now();
      await new Promise(resolve => {
        function frame(now) {
          if (previous !== undefined) gaps.push(now - previous);
          previous = now;
          const progress = Math.min(1, (now - start) / 1200);
          scrollTo(0, (document.documentElement.scrollHeight - innerHeight) * progress);
          if (progress < 1) requestAnimationFrame(frame); else resolve();
        }
        requestAnimationFrame(frame);
      });
      scrollTo(0, 0);
      return { frames: gaps.length, maxGapMs: Math.round(Math.max(...gaps) * 10) / 10,
        gapsOverBudget: gaps.filter(gap => gap > gapBudget).length };
    }, budgets.scrollGapMs);
  }

  const scenarios = [];
  for (const [size, endpoints, entries] of [['typical', 500, 200], ['large', 1500, 600]]) {
    const endpointCount = endpoints.toLocaleString('en-US');
    const scenario = { size, endpoints, historyEntries: entries, inventoryReadyMs: [],
      inventorySearchMs: [], flatSearchMs: [], flatMs: [], groupedMs: [], pageMs: [], expandMs: [],
      historyMountMs: [], historySearchMs: [], inventoryScroll: [], flatScroll: [], historyScroll: [] };
    for (let repeat = 0; repeat < 3; repeat++) {
      await page.goto(`${origin}/?size=${size}`);
      scenario.inventoryReadyMs.push(Math.round(await page.evaluate(() => window.__performanceReady)));
      assert.equal(await page.evaluate(() => document.visibilityState), 'visible', 'Hidden pages throttle paint timing.');
    }
    for (let repeat = 0; repeat < 3; repeat++) {
      scenario.inventorySearchMs.push(await measure('input', '[role="status"]', `10 of ${endpointCount} endpoints match`,
        () => page.getByRole('textbox', { name: 'Search discovered inventory' }).fill('Synthetic workspace 001')));
      await page.getByRole('textbox', { name: 'Search discovered inventory' }).fill('');
      await page.getByRole('status').filter({ hasText: `${endpointCount} of ${endpointCount} endpoints match` }).waitFor();
      scenario.flatMs.push(await measure('change', '.endpoint-flat', null, () => page.getByText('Flat list', { exact: true }).click()));
      scenario.flatSearchMs.push(await measure('input', '[role="status"]', `10 of ${endpointCount} endpoints match`,
        () => page.getByRole('textbox', { name: 'Search discovered inventory' }).fill('Synthetic workspace 001')));
      await page.getByRole('textbox', { name: 'Search discovered inventory' }).fill('');
      await page.getByRole('status').filter({ hasText: `${endpointCount} of ${endpointCount} endpoints match` }).waitFor();
      scenario.flatScroll.push(await scrollSample());
      scenario.groupedMs.push(await measure('change', '.endpoint-grouped', null, () => page.getByText('By workspace', { exact: true }).click()));
      scenario.pageMs.push(await measure('click', '[role="status"]', `26-50 of ${endpointCount}`,
        () => page.getByRole('button', { name: 'Next sql endpoints page' }).click()));
      await page.getByRole('button', { name: 'Previous sql endpoints page' }).click();
      const endpointName = 'Synthetic endpoint 1-1 with a deliberately long analytics reporting name';
      scenario.expandMs.push(await measure('click', '.endpoint-detail-row', null,
        () => page.getByRole('button', { name: `Expand endpoint ${endpointName}`, exact: true }).click()));
      await page.getByRole('button', { name: `Collapse endpoint ${endpointName}`, exact: true }).click();
      scenario.inventoryScroll.push(await scrollSample());
      scenario.historyMountMs.push(await measure('click', '[role="status"]', `Showing ${entries} of ${entries}`,
        () => page.getByRole('button', { name: 'History scenario', exact: true }).click()));
      scenario.historyScroll.push(await scrollSample());
      scenario.historySearchMs.push(await measure('input', '[role="status"]', `Showing 11 of ${entries}`,
        () => page.getByRole('searchbox', { name: 'Search history', exact: true }).fill('Synthetic saved event 10')));
      await page.getByRole('button', { name: 'Inventory scenario', exact: true }).click();
    }
    scenarios.push(scenario);
  }
  const probe = await context.newPage();
  await probe.goto(origin);
  const isolation = await probe.evaluate(async () => {
    const violation = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('No connect-src violation was reported.')), 2000);
      document.addEventListener('securitypolicyviolation', event => { clearTimeout(timer); resolve(event.effectiveDirective); }, { once: true });
    });
    let blocked = false;
    try { await fetch('/__synthetic_connection_probe__'); }
    catch (error) { if (!(error instanceof TypeError)) throw error; blocked = true; }
    return { blocked, directive: await violation };
  });
  assert.deepEqual(isolation, { blocked: true, directive: 'connect-src' });
  assert.deepEqual(unexpectedRequests, [], 'The lab attempted a non-static or remote request.');
  assert.deepEqual(errors, [], 'Application errors occurred.');
  const failures = [];
  for (const scenario of scenarios) {
    for (const [key, values] of Object.entries(scenario)) {
      if (key.endsWith('Ms')) {
        const budget = ['inventoryReadyMs', 'historyMountMs'].includes(key) ? budgets.initialMs : budgets.interactionMs;
        if (values.some(value => value >= budget)) failures.push(`${scenario.size}: ${key} exceeded ${budget} ms`);
      }
      if (key.endsWith('Scroll') && values.some(value => value.gapsOverBudget > 1)) failures.push(`${scenario.size}: ${key} had repeated gaps over ${budgets.scrollGapMs} ms`);
    }
  }
  assert.equal(await sourceFingerprint(repositoryRoot), sourceHash, 'Source changed during measurement; rerun against a stable revision.');
  const report = { measuredAt: new Date().toISOString(), sourceHash, browser: { channel: browserChannel, version: browser.version(),
    ...await page.evaluate(() => ({ userAgent: navigator.userAgent, cores: navigator.hardwareConcurrency,
      memoryGB: navigator.deviceMemory, viewport: [innerWidth, innerHeight], dpr: devicePixelRatio })) },
    conditions: 'Headless installed browser; 1280x900; reduced motion; no CPU/network throttling; routing disables HTTP cache. Synthetic in-memory evidence only.',
    method: 'Capture event to expected DOM state plus two animation frames. Navigation start to inventory evidence rendered. Automated estimates, not INP or a production SLA.',
    budgets, isolation, unexpectedRequests, errors, scenarios, failures, passed: failures.length === 0 };
  await writeFile(new URL('../dist-performance/performance-results.json', import.meta.url), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
  if (failures.length) process.exitCode = 1;
} finally {
  await browser?.close();
  await server.close();
}
