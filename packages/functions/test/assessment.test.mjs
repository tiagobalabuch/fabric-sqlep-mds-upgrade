import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAssessment } from '../dist/assessment.js';

const workspaceId = '00000000-0000-0000-0000-000000000001';
const endpointId = '00000000-0000-0000-0000-000000000002';
const operationId = '00000000-0000-0000-0000-000000000003';
const json = (body, status = 200, headers = {}) => new Response(body === null ? null : JSON.stringify(body),
  { status, headers: { 'content-type': 'application/json', ...headers } });
// Synthetic adapter fixture, not a claim about the unpublished Fabric payload.
const contract = { versionPath: ['fixtureVersion'], tablesPath: ['fixtureRows'], tableNamePath: ['name'],
  readinessPath: ['ready'], readyValues: [true], blockedValues: [false], findingPath: ['finding'] };

test('version GET and preflight POST preserve 404 as unavailable, with no fabricated results or provider body', async () => {
  const observed = [];
  const service = createAssessment(() => 'test-only', async (url, options) => {
    observed.push({ url, options });
    return json({ message: 'Sensitive provider response', errorCode: 'NotFound' }, 404, { 'x-ms-request-id': 'trace-404' });
  });
  for (const kind of ['version', 'preflight']) {
    const result = await service(workspaceId, endpointId, kind);
    assert.equal(result.attempt.state, 'Unavailable');
    assert.equal(result.attempt.httpStatus, 404);
    assert.equal(result.attempt.requestId, 'trace-404');
    assert.equal(result.version, null);
    assert.equal(result.tables, null);
    assert.equal(JSON.stringify(result).includes('Sensitive provider'), false);
    assert.equal(JSON.stringify(result).includes('test-only'), false);
  }
  assert.match(observed[0].url, /\/metadataSyncMigrationStatus$/);
  assert.match(observed[1].url, /\/preflightMetadataSyncUpgrade$/);
  assert.deepEqual(observed.map(call => call.options.method), ['GET', 'POST']);
  assert.ok(observed.every(call => call.options.redirect === 'error'));
});

test('unconfigured or mismatched success schemas are unverified, never version/table success', async () => {
  const service = createAssessment(() => 'test-only', async () => json({ version: 'V2', tables: [{ isReady: true }] }));
  assert.equal((await service(workspaceId, endpointId, 'version')).attempt.state, 'Unmapped');
  const configured = createAssessment(() => 'test-only', async () => json({ unexpected: [] }), undefined, contract);
  const result = await configured(workspaceId, endpointId, 'preflight');
  assert.equal(result.attempt.state, 'Unmapped');
  assert.equal(result.tables, null);
});

test('an explicit adapter populates version and separate successful, blocked and unknown readiness', async () => {
  const service = createAssessment(() => 'test-only', async () => json({ fixtureVersion: 'V2', fixtureRows: [
    { name: 'dbo.Ready', ready: true, finding: '' },
    { name: 'dbo.Blocked', ready: false, finding: 'Checkpoint remediation required.' },
    { name: 'dbo.Unknown', ready: 'unrecognized', finding: '' },
  ] }), undefined, contract);
  const version = await service(workspaceId, endpointId, 'version');
  assert.equal(version.attempt.state, 'Succeeded');
  assert.equal(version.version, 'V2');
  const assessment = await service(workspaceId, endpointId, 'preflight');
  assert.equal(assessment.attempt.state, 'Succeeded');
  assert.deepEqual(assessment.tables.map(table => table.readiness), ['pass', 'fail', 'unknown']);
  assert.match(assessment.tables[2].finding, /Unrecognized/);
});

test('accepted assessments are resumed with GET and only follow a matching returned result link', async () => {
  const calls = [];
  const service = createAssessment(() => 'test-only', async (url, options) => {
    calls.push({ url, method: options.method });
    if (url.endsWith('preflightMetadataSyncUpgrade')) return json(null, 202, { 'x-ms-operation-id': operationId, 'Retry-After': '0' });
    if (url.endsWith('/result')) return json({ fixtureRows: [{ name: 'dbo.Ready', ready: true, finding: '' }] });
    return json({ status: 'Succeeded' }, 200, { Location: `https://api.fabric.microsoft.com/v1/operations/${operationId}/result` });
  }, undefined, contract);
  const accepted = await service(workspaceId, endpointId, 'preflight');
  assert.equal(accepted.attempt.state, 'Pending');
  assert.equal(accepted.attempt.operationId, operationId);
  const completed = await service(workspaceId, endpointId, 'preflight', operationId);
  assert.equal(completed.attempt.state, 'Succeeded');
  assert.deepEqual(calls.map(call => call.method), ['POST', 'GET', 'GET']);
  assert.equal(completed.tables[0].readiness, 'pass');
});

test('a terminal operation without per-table results is not readiness and never guesses /result', async () => {
  let calls = 0;
  const service = createAssessment(() => 'test-only', async () => { calls++; return json({ status: 'Succeeded' }); }, undefined, contract);
  const result = await service(workspaceId, endpointId, 'preflight', operationId);
  assert.equal(result.attempt.state, 'Unmapped');
  assert.equal(result.tables, null);
  assert.equal(calls, 1);
});

test('missing or unsafe operation locations and ambiguous POST failures prohibit resubmission', async () => {
  for (const headers of [{}, { Location: 'https://outside.invalid/operations/private' }]) {
    const service = createAssessment(() => 'test-only', async () => json(null, 202, headers));
    const result = await service(workspaceId, endpointId, 'preflight');
    assert.equal(result.attempt.state, 'Unknown');
    assert.match(result.attempt.message, /do not submit another/);
  }
  let calls = 0;
  const service = createAssessment(() => 'test-only', async () => { calls++; throw new Error('Do not expose connection details'); });
  const result = await service(workspaceId, endpointId, 'preflight');
  assert.equal(result.attempt.state, 'Unknown');
  assert.equal(calls, 1);
  assert.equal(JSON.stringify(result).includes('Do not expose'), false);
  const malformed = createAssessment(() => 'test-only', async () => new Response('invalid JSON', { status: 202 }));
  assert.equal((await malformed(workspaceId, endpointId, 'preflight')).attempt.state, 'Unknown');
});

test('invalid scope makes no HTTP request and permissions are not reported as rollout unavailability', async () => {
  let calls = 0;
  const service = createAssessment(() => 'test-only', async () => { calls++; return json({ message: 'Private error' }, 403); });
  const invalid = await service('../workspaces', endpointId, 'preflight');
  assert.equal(invalid.attempt.state, 'Failed');
  assert.equal(JSON.stringify(invalid).includes('../workspaces'), false);
  assert.equal(calls, 0);
  const denied = await service(workspaceId, endpointId, 'version');
  assert.equal(denied.attempt.state, 'Failed');
  assert.equal(denied.attempt.httpStatus, 403);
  assert.match(denied.attempt.message, /Access denied/);
});

test('duplicate or oversized table results cannot pass a configured assessment', async () => {
  for (const rows of [
    [{ name: 'dbo.Same', ready: true, finding: '' }, { name: 'dbo.Same', ready: true, finding: '' }],
    Array.from({ length: 501 }, (_, index) => ({ name: `dbo.T${index}`, ready: true, finding: '' })),
  ]) {
    const service = createAssessment(() => 'test-only', async () => json({ fixtureRows: rows }), undefined, contract);
    const result = await service(workspaceId, endpointId, 'preflight');
    assert.equal(result.attempt.state, 'Unmapped');
    assert.equal(result.tables, null);
  }
});
