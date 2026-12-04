import { test } from 'node:test';
import assert from 'node:assert/strict';
import { discoverAuditedPage } from '../dist/discovery-audit.js';
import { createFabricRequest, FabricAuditFailure } from '../dist/fabric-request.js';

const runId = '00000000-0000-0000-0000-000000000001';
const input = { runId, callId: '00000000-0000-0000-0000-000000000002', operation: 'workspaces',
  workspaceId: '', continuationToken: 'opaque+/==', pageNumber: 2 };
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers });
function client({ status = 'Running', rejectCreate = false, rejectUpdate = false } = {}) {
  const rows = [];
  const data = {
    DiscoveryRun: { select: () => ({ where: () => ({ first: () => ({
      executePaginated: async () => ({ items: [{ id: runId, status, owner_id: 'initiator' }] }),
    }) }) }) },
    DiscoveryEvent: {
      create: async row => {
        if (rejectCreate || rows.some(item => item.id === row.id)) throw new Error('Rejected');
        rows.push({ ...row }); return row;
      },
      update: async ({ id }, patch) => {
        if (rejectUpdate) throw new Error('Rejected');
        const index = rows.findIndex(row => row.id === id);
        assert.ok(index >= 0);
        rows[index] = { ...rows[index], ...patch };
        return rows[index];
      },
    },
  };
  return { data, rows };
}
test('each real retry has durable preparation and response evidence without raw tokens or bodies', async () => {
  const { data, rows } = client();
  const waits = [];
  let calls = 0;
  const fetcher = async () => {
    assert.equal(JSON.parse(rows.at(-1).data).phase, 'request');
    assert.equal(rows.length, ++calls);
    return calls === 1 ? json({ errorCode: 'Throttled', message: 'private-provider-body' }, 429, { 'Retry-After': '4', 'x-ms-request-id': 'first' })
      : json({ value: [], continuationToken: 'private-next-token' }, 200, { requestId: 'second' });
  };
  const result = await discoverAuditedPage(data, () => 'private-bearer-token', input, fetcher, async ms => { waits.push(ms); });
  assert.equal(result.error, null);
  assert.deepEqual(waits, [4000]);
  assert.equal(rows.length, 2);
  const attempts = rows.map(row => JSON.parse(row.data));
  assert.deepEqual(attempts.map(row => [row.attempt, row.page, row.httpStatus, row.requestId, row.willRetry, row.returnedCount]),
    [[1, 2, 429, 'first', true, null], [2, 2, 200, 'second', false, 0]]);
  assert.ok(attempts.every(row => row.phase === 'result' && row.path === '/workspaces' && row.durationMs >= 0));
  assert.notEqual(rows[0].id, rows[1].id);
  assert.ok(rows.every(row => row.owner_id === 'initiator' && row.correlationId === input.callId));
  assert.doesNotMatch(JSON.stringify(rows), /opaque|private-|Authorization|Bearer/);
  await assert.rejects(discoverAuditedPage(data, () => '', input, () => assert.fail('Duplicate invocation must not dispatch')), FabricAuditFailure);
});
test('audit write failures stop dispatch or leave the response explicitly unconfirmed', async () => {
  const before = client({ rejectCreate: true });
  await assert.rejects(discoverAuditedPage(before.data, () => '', input, () => assert.fail('Must not dispatch')), FabricAuditFailure);
  const after = client({ rejectUpdate: true });
  let calls = 0;
  await assert.rejects(discoverAuditedPage(after.data, () => '', input, async () => { calls++; return json({ value: [] }); }), FabricAuditFailure);
  assert.equal(calls, 1);
  assert.equal(JSON.parse(after.rows[0].data).phase, 'request');
  assert.equal(JSON.parse(after.rows[0].data).httpStatus, null);
});
test('inactive or invalid run requests never dispatch', async () => {
  const { data } = client({ status: 'Completed' });
  const fetcher = () => assert.fail('Must not dispatch');
  await assert.rejects(discoverAuditedPage(data, () => '', input, fetcher), /not active/);
  await assert.rejects(discoverAuditedPage(data, () => '', { ...input, pageNumber: 0 }, fetcher), /Invalid discovery/);
});
test('HTTP success and collection validation remain separate observations', async () => {
  const { data, rows } = client();
  const result = await discoverAuditedPage(data, () => '', input, async () => json({ unexpected: 'private-provider-body' }));
  assert.equal(result.error.code, 'InvalidResponse');
  assert.equal(JSON.parse(rows[0].data).httpStatus, 200);
  assert.equal(JSON.parse(rows[0].data).returnedCount, null);
  assert.doesNotMatch(JSON.stringify(rows), /private-provider-body/);
});
test('failed HTTP and connection attempts retain safe status and error codes', async () => {
  for (const [fetcher, status, code] of [
    [async () => json({ errorCode: 'Denied', message: 'private-provider-body' }, 403, { 'x-ms-request-id': 'denied' }), 403, 'Denied'],
    [async () => { throw new Error('private-provider-body'); }, null, 'ConnectionFailed'],
  ]) {
    const { data, rows } = client();
    const result = await discoverAuditedPage(data, () => '', input, fetcher);
    assert.equal(result.error.code, code);
    const saved = JSON.parse(rows[0].data);
    assert.equal(saved.httpStatus, status);
    assert.equal(saved.errorCode, code);
    assert.equal(saved.phase, 'result');
    assert.doesNotMatch(JSON.stringify(rows), /private-provider-body/);
  }
});
test('audit preparation cannot dispatch after the shared request deadline expires', async context => {
  const events = [];
  let now = Date.now();
  context.mock.method(Date, 'now', () => now);
  const request = createFabricRequest(() => '', () => assert.fail('Must not dispatch'), undefined, undefined, async event => {
    events.push(event);
    if (event.phase === 'request') now += 30;
  });
  await assert.rejects(request('/workspaces', 'GET', Date.now() + 10), /time budget expired after audit preparation/);
  assert.equal(events.at(-1).errorCode, 'TimeBudgetExceeded');
  assert.equal(events.at(-1).httpStatus, null);
});
