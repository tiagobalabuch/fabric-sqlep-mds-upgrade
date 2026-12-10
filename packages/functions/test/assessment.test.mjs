import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAssessment } from '../dist/assessment.js';
import { assertAssessmentAttempt } from '@rayfin-app/shared';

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
const errorPreflight = { evaluatedTableCount: 8, eligibleTableCount: 7, blockers: [{
  schema: 'dbo', tableName: 'repro_multipart_9825124c',
  error: { errorCode: 'InternalError',
    message: "The SQL query failed while running. Message=<ccon>Can't access the table as the latest checkpoint is a multi-part checkpoint that isn't supported.</ccon>, Code=24795, State=3" },
}] };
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

test('maps the observed migration-status attempt field names while preserving its outcome', async () => {
  const body = { syncArchitectureVersion: 'V2', tableFailures: [], lastMigrationAttempt: {
    sourceVersion: 'V1', targetVersion: 'V2', status: 'succeeded', completedAt: '2026-11-21T14:39:57.9869476Z',
  } };
  const result = await createAssessment(() => 'test-only', async (_, options) => {
    assert.equal(options.method, 'GET');
    return json(body);
  })(workspaceId, endpointId, 'version');
  assert.equal(result.attempt.state, 'Succeeded');
  assert.deepEqual(result.migrationStatus.lastMigrationAttempt, {
    sourceSyncArchitectureVersion: 'V1', targetSyncArchitectureVersion: 'V2',
    itemMigrationStatus: 'succeeded', completedDateTime: body.lastMigrationAttempt.completedAt,
  });
});

test('rejects contradictory successful upgrade results regardless of outcome casing', async () => {
  for (const outcome of ['Succeeded', 'succeeded', 'SUCCEEDED']) {
    const result = await createAssessment(() => 'test-only', async () => json({
      ...partial, itemMigrationStatus: outcome,
    }))(workspaceId, endpointId, 'upgrade', operationId);
    assert.equal(result.attempt.state, 'Unmapped');
    assert.equal(result.upgrade, undefined);
  }
});

test('recovers an observed error-only preflight blocker from the saved operation result without another POST', async () => {
  const calls = [];
  const service = createAssessment(() => 'test-only', async (url, options) => {
    calls.push({ url, method: options.method });
    return url.endsWith('/result') ? json(errorPreflight) : json({ status: 'Succeeded' });
  });
  const result = await service(workspaceId, endpointId, 'preflight', operationId);
  assert.equal(result.attempt.state, 'Succeeded');
  assert.deepEqual(result.preflight, errorPreflight);
  assert.deepEqual(result.tables, [{ name: 'dbo.repro_multipart_9825124c', readiness: 'fail',
    finding: errorPreflight.blockers[0].error.message }]);
  assert.deepEqual(calls, [
    { url: `https://api.fabric.microsoft.com/v1/operations/${operationId}`, method: 'GET' },
    { url: `https://api.fabric.microsoft.com/v1/operations/${operationId}/result`, method: 'GET' },
  ]);
});

test('preserves correctiveAction and diagnostic error together, with correctiveAction as the primary finding', async () => {
  const blocker = { ...errorPreflight.blockers[0], correctiveAction: 'Create a supported checkpoint, then rerun preflight.' };
  const body = { ...errorPreflight, blockers: [blocker] };
  const result = await createAssessment(() => 'test-only', async () => json(body))(workspaceId, endpointId, 'preflight');
  assert.equal(result.attempt.state, 'Succeeded');
  assert.deepEqual(result.preflight, body);
  assert.equal(result.tables[0].finding, blocker.correctiveAction);
  for (const malformed of [
    { schema: 'dbo', tableName: 'MissingDetails' },
    { ...blocker, correctiveAction: 123 },
    { ...blocker, error: { errorCode: 'InternalError' } },
  ]) {
    const rejected = await createAssessment(() => 'test-only', async () => json({ ...errorPreflight, blockers: [malformed] }))(workspaceId, endpointId, 'preflight');
    assert.equal(rejected.attempt.state, 'Unmapped');
    assert.equal(rejected.preflight, undefined);
  }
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

test('preserves failed operation diagnostics and non-retriable remediation without fetching a result or resubmitting', async () => {
  const error = { errorCode: 'AdalRefreshTokenException',
    message: 'Couldn\u2019t\u202frun query.\u202fThe\u202fMicrosoft\u202fEntra\u202fID\u202ftoken\u202fneeds to be refreshed.\u202fHave the warehouse owner\u202flog in again.\u202fIf\u202fthey\u2019re\u202funavailable,\u202fuse the takeover feature.',
    isRetriable: false };
  for (const kind of ['preflight', 'upgrade']) {
    const calls = [];
    const result = await createAssessment(() => 'test-only', async (url, options) => {
      calls.push({ url, method: options.method });
      return json({ status: 'Failed', createdTimeUtc: '2026-12-09T10:26:42.6054206',
        lastUpdatedTimeUtc: '2026-12-09T10:26:43.353535', percentComplete: null,
        error, blobInfoId: null, resultContentType: null }, 200, { requestId: 'operation-request' });
    })(workspaceId, endpointId, kind, operationId);
    assert.equal(result.attempt.state, 'Failed');
    assert.equal(result.attempt.httpStatus, 200);
    assert.equal(result.attempt.requestId, 'operation-request');
    assert.equal(result.attempt.operationId, operationId);
    assert(result.attempt.message.includes(`${error.errorCode}: ${error.message}`));
    assert.match(result.attempt.message, /non-retriable.*Resolve the cause/);
    assert.equal(result.preflight, undefined);
    assert.equal(result.upgrade, undefined);
    assert.deepEqual(calls, [{ url: `https://api.fabric.microsoft.com/v1/operations/${operationId}`, method: 'GET' }]);
    assertAssessmentAttempt(result.attempt);
  }
});

test('failed operation diagnostics tolerate missing or malformed details and respect the persisted message limit', async () => {
  for (const error of [undefined, null, 'invalid', {}, { errorCode: 123, message: {}, isRetriable: 'false' }]) {
    const result = await createAssessment(() => 'test-only', async () => json({ status: 'Failed', error }))
      (workspaceId, endpointId, 'preflight', operationId);
    assert.equal(result.attempt.state, 'Failed');
    assert.match(result.attempt.message, /Fabric did not return usable error details/);
    assert.doesNotMatch(result.attempt.message, /non-retriable|\[object Object\]/);
    assertAssessmentAttempt(result.attempt);
  }
  const result = await createAssessment(() => 'test-only', async () => json({ status: 'Failed',
    error: { errorCode: 'Error'.repeat(100), message: 'Detail'.repeat(1000), isRetriable: false } }))
    (workspaceId, endpointId, 'preflight', operationId);
  assert.match(result.attempt.message, /non-retriable/);
  assertAssessmentAttempt(result.attempt);
});

test('resumes a saved preflight when the operation endpoint returns the completed result directly', async () => {
  const body = { evaluatedTableCount: 36, eligibleTableCount: 36, blockers: [] };
  const calls = [];
  const service = createAssessment(() => 'test-only', async (url, options) => {
    calls.push({ url, method: options.method });
    return json(body);
  });
  const result = await service(workspaceId, endpointId, 'preflight', operationId);
  assert.equal(result.attempt.state, 'Succeeded');
  assert.equal(result.attempt.httpStatus, 200);
  assert.equal(result.attempt.operationId, operationId);
  assert.deepEqual(result.preflight, body);
  assert.deepEqual(result.tables, []);
  assert.deepEqual(calls, [{ url: `https://api.fabric.microsoft.com/v1/operations/${operationId}`, method: 'GET' }]);
});

test('direct operation results retain upgrade outcomes and reject malformed or contradictory payloads', async () => {
  const upgraded = await createAssessment(() => 'test-only', async () => json(partial))(workspaceId, endpointId, 'upgrade', operationId);
  assert.equal(upgraded.attempt.state, 'Succeeded');
  assert.deepEqual(upgraded.upgrade.tableStatuses.map(table => table.syncArchitectureVersion), ['V2', 'V1']);
  for (const body of [
    {},
    { evaluatedTableCount: 36, eligibleTableCount: 37, blockers: [] },
    { evaluatedTableCount: 36, eligibleTableCount: 36, blockers: [], status: 'FutureState' },
  ]) {
    const result = await createAssessment(() => 'test-only', async () => json(body))(workspaceId, endpointId, 'preflight', operationId);
    assert(['Unmapped', 'Unknown'].includes(result.attempt.state));
    assert.equal(result.preflight, undefined);
  }
});

test('a pending progress response keeps the saved operation reference when headers are absent', async () => {
  const result = await createAssessment(() => 'test-only', async (_, options) => {
    assert.equal(options.method, 'GET');
    return json(null, 202, { 'Retry-After': '20' });
  })(workspaceId, endpointId, 'preflight', operationId);
  assert.equal(result.attempt.state, 'Pending');
  assert.equal(result.attempt.operationId, operationId);
  assert.equal(result.attempt.retryAfterSeconds, 20);
  const mismatched = await createAssessment(() => 'test-only', async () => json(null, 202, {
    'x-ms-operation-id': workspaceId,
  }))(workspaceId, endpointId, 'preflight', operationId);
  assert.equal(mismatched.attempt.state, 'Unknown');
  assert.equal(mismatched.attempt.operationId, operationId);
});

test('accepted requests without usable operation references remain uncertain', async () => {
  for (const headers of [{}, { Location: 'https://outside.invalid/private' }]) {
    const result = await createAssessment(() => 'test-only', async () => json(null, 202, headers))(workspaceId, endpointId, 'preflight');
    assert.equal(result.attempt.state, 'Unknown');
    assert.match(result.attempt.message, /No operation ID was saved. You can run preflight again/);
  }
});

test('accepts documented operation locations without v1 and retrieves results through the canonical API', async () => {
  for (const kind of ['preflight', 'upgrade']) {
    for (const prefix of ['', '/v1']) {
      const calls = [];
      const service = createAssessment(() => 'test-only', async (url, options) => {
        calls.push({ url, method: options.method });
        if (url.endsWith('metadataSyncMigrationStatus')) return json(status);
        if (options.method === 'POST') return json(null, 202, {
          Location: `https://api.fabric.microsoft.com${prefix}/operations/${operationId}`, 'Retry-After': '20',
        });
        if (url.endsWith('/result')) return json(kind === 'upgrade' ? partial : preflight);
        return json({ status: 'Succeeded', percentComplete: 100 }, 200, {
          Location: `https://api.fabric.microsoft.com${prefix}/operations/${operationId}/result`,
        });
      });
      const accepted = await service(workspaceId, endpointId, kind);
      assert.equal(accepted.attempt.state, 'Pending');
      assert.equal(accepted.attempt.operationId, operationId);
      const completed = await service(workspaceId, endpointId, kind, operationId);
      assert.equal(completed.attempt.state, 'Succeeded');
      assert.equal(calls.filter(call => call.method === 'POST').length, 1);
      assert.equal(calls.at(-1).url, `https://api.fabric.microsoft.com/v1/operations/${operationId}/result`);
    }
  }
});

test('ignores advertised result locations and retrieves only the saved operation from the canonical API', async () => {
  for (const location of [
    `https://wabi-west-us3-a-primary-redirect.analysis.windows.net/v1/operations/${operationId}/result`,
    `https://api.fabric.microsoft.com/operations/${workspaceId}/result`,
    `https://outside.invalid/operations/${operationId}/result`,
    `https://api.fabric.microsoft.com/operations/${operationId}/result?unexpected=true`,
    `https://api.fabric.microsoft.com/operations/${operationId}/result#unexpected`,
  ]) {
    const calls = [];
    const service = createAssessment(() => 'test-only', async (url, options) => {
      calls.push({ url, method: options.method });
      if (url.endsWith('/result')) return json({ evaluatedTableCount: 36, eligibleTableCount: 36, blockers: [] });
      return json({ status: 'Succeeded' }, 200, { Location: location });
    });
    const result = await service(workspaceId, endpointId, 'preflight', operationId);
    assert.equal(result.attempt.state, 'Succeeded');
    assert.equal(result.attempt.operationId, operationId);
    assert.deepEqual(result.preflight, { evaluatedTableCount: 36, eligibleTableCount: 36, blockers: [] });
    assert.deepEqual(calls, [
      { url: `https://api.fabric.microsoft.com/v1/operations/${operationId}`, method: 'GET' },
      { url: `https://api.fabric.microsoft.com/v1/operations/${operationId}/result`, method: 'GET' },
    ]);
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
