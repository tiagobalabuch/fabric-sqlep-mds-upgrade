import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAssessment } from '../dist/assessment.js';

const workspaceId = '00000000-0000-0000-0000-000000000001';
const endpointId = '00000000-0000-0000-0000-000000000002';
const operationId = '00000000-0000-0000-0000-000000000003';
const json = (body, status = 200, headers = {}) => new Response(body === null ? null : JSON.stringify(body),
  { status, headers: { 'content-type': 'application/json', ...headers } });
const status = { syncArchitectureVersion: 'V1', tableFailures: [] };
const preflight = { evaluatedTableCount: 1250, eligibleTableCount: 1248, blockers: [
  { schema: 'dbo', tableName: 'LegacyAudit', correctiveAction: 'Remove the unsupported column type before upgrading, then rerun preflight.' },
  { schema: 'sales', tableName: 'ArchivedOrders', correctiveAction: 'Recreate the table with a supported Delta writer version, then rerun preflight.' },
] };
const partial = { syncArchitectureVersion: 'V2', itemMigrationStatus: 'PartiallySucceeded', tableStatuses: [
  { schema: 'dbo', tableName: 'Orders', syncArchitectureVersion: 'V2', lastSuccessfulSyncDateTime: '2026-06-09T14:31:25Z' },
  { schema: 'dbo', tableName: 'OrderDetails', syncArchitectureVersion: 'V1',
    error: { errorCode: 'DeltaTableNotFound', message: 'Delta table was not found.' } },
] };

test('maps published status including active direction, failures and the last completed attempt', async () => {
  const body = { ...status, itemMigrationDirection: 'MigratingToV2',
    tableFailures: [{ schema: 'dbo', tableName: 'OrderDetails', error: { errorCode: 'DeltaTableNotFound', message: 'Not found.' } }],
    lastMigrationAttempt: { sourceSyncArchitectureVersion: 'V1', targetSyncArchitectureVersion: 'V2',
      itemMigrationStatus: 'PartiallySucceeded', completedDateTime: '2026-06-09T14:31:25Z' } };
  const service = createAssessment(() => 'test-only', async (url, options) => {
    assert.match(url, /\/metadataSyncMigrationStatus$/);
    assert.equal(options.method, 'GET');
    return json(body);
  });
  const result = await service(workspaceId, endpointId, 'version');
  assert.equal(result.attempt.state, 'Succeeded');
  assert.equal(result.version, 'V1');
  assert.equal(result.migrationStatus.itemMigrationDirection, 'MigratingToV2');
  assert.equal(result.migrationStatus.lastMigrationAttempt.itemMigrationStatus, 'PartiallySucceeded');
});

test('preflight preserves published aggregate counts and blockers without inventing eligible table rows', async () => {
  const service = createAssessment(() => 'test-only', async (_, options) => {
    assert.equal(options.method, 'POST');
    assert.equal(options.body, undefined);
    return json(preflight);
  });
  const result = await service(workspaceId, endpointId, 'preflight');
  assert.equal(result.attempt.state, 'Succeeded');
  assert.deepEqual(result.preflight, preflight);
  assert.equal(result.tables.length, 2);
  assert(result.tables.every(table => table.readiness === 'fail'));
  assert.equal(result.tables[0].name, 'dbo.LegacyAudit');
});

test('upgrade checks for an active migration, POSTs without a body, and retains partial per-table results', async () => {
  const calls = [];
  const service = createAssessment(() => 'test-only', async (url, options) => {
    calls.push(options.method);
    if (url.endsWith('metadataSyncMigrationStatus')) return json(status);
    assert.match(url, /\/upgradeMetadataSync$/);
    assert.equal(options.body, undefined);
    return json(partial);
  });
  const result = await service(workspaceId, endpointId, 'upgrade');
  assert.deepEqual(calls, ['GET', 'POST']);
  assert.equal(result.attempt.state, 'Succeeded');
  assert.equal(result.upgrade.itemMigrationStatus, 'PartiallySucceeded');
  assert.equal(result.upgrade.tableStatuses[1].syncArchitectureVersion, 'V1');
  assert.equal(result.upgrade.tableStatuses[1].lastSuccessfulSyncDateTime, null);
});

test('active or unrecognized migration directions prevent upgrade submission server-side', async () => {
  for (const direction of ['MigratingToV2', 'MigratingToV1', 'FutureDirection']) {
    const calls = [];
    const service = createAssessment(() => 'test-only', async (_, options) => {
      calls.push(options.method); return json({ ...status, itemMigrationDirection: direction });
    });

    const result = await service(workspaceId, endpointId, 'upgrade');
    assert.deepEqual(calls, ['GET']);
    assert.equal(result.attempt.state, 'Failed');
    assert.match(result.attempt.message, /No upgrade was submitted/);
  }
});

test('preserves complete, failed and future migration outcomes separately from successful HTTP transport', async () => {
  for (const outcome of ['Succeeded', 'Failed', 'FutureOutcome']) {
    const tableVersion = outcome === 'Succeeded' ? 'V2' : 'V1';
    const body = { syncArchitectureVersion: tableVersion, itemMigrationStatus: outcome,
      tableStatuses: [{ schema: 'dbo', tableName: 'Orders', syncArchitectureVersion: tableVersion }] };
    const service = createAssessment(() => 'test-only', async url => json(url.endsWith('metadataSyncMigrationStatus') ? status : body));
    const result = await service(workspaceId, endpointId, 'upgrade');
    assert.equal(result.attempt.state, 'Succeeded');
    assert.equal(result.upgrade.itemMigrationStatus, outcome);
    assert.equal(result.upgrade.tableStatuses[0].lastSuccessfulSyncDateTime, null);
    assert.equal(result.upgrade.tableStatuses[0].error, null);
  }
});

test('resumes documented LROs with GET and obtains results using the operation ID without requiring Location', async () => {
  for (const kind of ['preflight', 'upgrade']) {
    const calls = [];
    const service = createAssessment(() => 'test-only', async (url, options) => {
      calls.push({ url, method: options.method });
      if (url.endsWith('metadataSyncMigrationStatus')) return json(status);
      if (options.method === 'POST') return json(null, 202, { 'x-ms-operation-id': operationId, 'Retry-After': '12' });
      if (url.endsWith('/result')) return json(kind === 'upgrade' ? partial : preflight);
      return json({ status: 'Succeeded' });
    });
    const accepted = await service(workspaceId, endpointId, kind);
    assert.equal(accepted.attempt.state, 'Pending');
    assert.equal(accepted.attempt.operationId, operationId);
    assert.equal(accepted.attempt.retryAfterSeconds, 12);
    const completed = await service(workspaceId, endpointId, kind, operationId);
    assert.equal(completed.attempt.state, 'Succeeded');
    assert.equal(calls.filter(call => call.method === 'POST').length, 1);
    assert(calls.at(-1).url.endsWith(`/operations/${operationId}/result`));
  }
});

test('running, failed and temporarily unavailable LRO results never become successful assessments', async () => {
  for (const operationStatus of ['NotStarted', 'Running', 'Failed', 'FutureState']) {
    const service = createAssessment(() => 'test-only', async () => json({ status: operationStatus }));
    const result = await service(workspaceId, endpointId, 'upgrade', operationId);
    assert.equal(result.attempt.state, ['NotStarted', 'Running'].includes(operationStatus) ? 'Pending'
      : operationStatus === 'Failed' ? 'Failed' : 'Unknown');
    assert.equal(result.upgrade, undefined);
  }
  const service = createAssessment(() => 'test-only', async url => url.endsWith('/result')
    ? json(null, 202, { 'Retry-After': '8' }) : json({ status: 'Succeeded' }));
  const result = await service(workspaceId, endpointId, 'preflight', operationId);
  assert.equal(result.attempt.state, 'Pending');
  assert.equal(result.attempt.operationId, operationId);
});

test('unsafe result locations are not followed and accepted requests without references remain uncertain', async () => {
  let calls = 0;
  const service = createAssessment(() => 'test-only', async () => {
    calls++; return json({ status: 'Succeeded' }, 200, { Location: 'https://outside.invalid/private' });
  });
  assert.equal((await service(workspaceId, endpointId, 'upgrade', operationId)).attempt.state, 'Unknown');
  assert.equal(calls, 1);
  for (const headers of [{}, { Location: 'https://outside.invalid/private' }]) {
    const result = await createAssessment(() => 'test-only', async () => json(null, 202, headers))(workspaceId, endpointId, 'preflight');
    assert.equal(result.attempt.state, 'Unknown');
  }
});

test('rejects malformed, contradictory, duplicate or unrecognized success payloads', async () => {
  for (const body of [
    { evaluatedTableCount: 1, eligibleTableCount: 2, blockers: [] },
    { evaluatedTableCount: 1, eligibleTableCount: 1, blockers: [preflight.blockers[0]] },
    { ...preflight, blockers: [preflight.blockers[0], preflight.blockers[0]] },
    { evaluatedTableCount: -1, eligibleTableCount: 0, blockers: [] },
    { evaluatedTableCount: 1, eligibleTableCount: 1 },
  ]) {
    const result = await createAssessment(() => 'test-only', async () => json(body))(workspaceId, endpointId, 'preflight');
    assert.equal(result.attempt.state, 'Unmapped');
    assert.equal(result.preflight, undefined);
  }
  const service = createAssessment(() => 'test-only', async url => json(url.endsWith('metadataSyncMigrationStatus')
    ? status : { ...partial, itemMigrationStatus: 'Succeeded' }));
  assert.equal((await service(workspaceId, endpointId, 'upgrade')).attempt.state, 'Unmapped');
});

test('connection failures are not retried as POSTs and do not expose provider bodies or tokens', async () => {
  for (const kind of ['preflight', 'upgrade']) {
    let posts = 0;
    const service = createAssessment(() => 'test-only', async (_, options) => {
      if (options.method === 'GET') return json(status);
      posts++; throw new Error('Private provider details');
    });
    const result = await service(workspaceId, endpointId, kind);
    assert.equal(posts, 1);
    assert.equal(result.attempt.state, 'Unknown');
    assert(!JSON.stringify(result).includes('Private provider'));
    assert(!JSON.stringify(result).includes('test-only'));
  }
});

test('upgrade status checks and POST retries share one time budget below the client timeout', async t => {
  let time = 0, gets = 0, posts = 0;
  t.mock.method(Date, 'now', () => time);
  const waits = [];
  const service = createAssessment(() => 'test-only', async (_, options) => {
    if (options.method === 'GET') return ++gets < 3 ? json({}, 429, { 'Retry-After': '40' }) : json(status);
    return ++posts === 1 ? json({}, 429, { 'Retry-After': '15' }) : json(partial);
  }, async ms => { waits.push(ms); time += ms; });
  const result = await service(workspaceId, endpointId, 'upgrade');
  assert.deepEqual(waits, [40000, 40000]);
  assert.equal(posts, 1);
  assert.equal(result.attempt.state, 'Failed');
  assert.equal(result.attempt.httpStatus, 429);
  assert.equal(result.attempt.retryAfterSeconds, 15);
});

test('an exhausted status-check budget cannot start an upgrade POST', async t => {
  let time = 0;
  t.mock.method(Date, 'now', () => time);
  const calls = [];
  const service = createAssessment(() => 'test-only', async (_, options) => {
    calls.push(options.method);
    time = 90001;
    return json(status);
  });
  const result = await service(workspaceId, endpointId, 'upgrade');
  assert.deepEqual(calls, ['GET']);
  assert.equal(result.attempt.state, 'Failed');
  assert.match(result.attempt.message, /No upgrade was submitted/);
});

test('invalid IDs never make requests; 404 and permission errors are distinguished', async () => {
  let calls = 0;
  const service = createAssessment(() => 'test-only', async () => { calls++; return json({ message: 'Private error' }, 403); });
  const invalid = await service('../workspaces', endpointId, 'upgrade');
  assert.equal(invalid.attempt.state, 'Failed');
  assert.equal(calls, 0);
  assert(!JSON.stringify(invalid).includes('../workspaces'));
  assert.equal((await service(workspaceId, endpointId, 'version')).attempt.state, 'Failed');
  const unavailable = createAssessment(() => 'test-only', async () => json({}, 404));
  assert.equal((await unavailable(workspaceId, endpointId, 'version')).attempt.state, 'Unavailable');
});
