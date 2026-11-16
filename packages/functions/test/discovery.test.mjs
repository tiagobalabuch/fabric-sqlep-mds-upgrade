import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDiscovery } from '../dist/discovery.js';

const workspaceId = '17e76960-6fa5-4347-8144-ba23bda1f79e';
const endpointId = 'df7ad3c9-412a-41a0-97a8-09fd591bc241';
const capacityId = '96f3f0ff-4fe2-4712-b61b-05a456ba9357';
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

test('workspace discovery preserves tags, capacity assignment and opaque paging tokens', async () => {
  let observed;
  const service = createDiscovery(() => 'test-only', async (url, options) => {
    observed = { url, options };
    return json({ value: [{ id: workspaceId, displayName: 'Finance', type: 'Workspace', capacityId,
      capacityRegion: 'West Central US', tags: [{ id: endpointId, displayName: 'Finance' }] }], continuationToken: 'next/+==' });
  });
  const result = await service.workspaces('opaque+/==');
  assert.equal(result.error, null);
  assert.equal(result.workspaces[0].tags[0].displayName, 'Finance');
  assert.equal(result.workspaces[0].capacityId, capacityId);
  assert.equal(result.continuationToken, 'next/+==');
  assert.match(observed.url, /continuationToken=opaque%2B%2F%3D%3D$/);
  assert.equal(observed.options.redirect, 'error');
  assert.equal(JSON.stringify(result).includes('test-only'), false);
});

test('endpoint discovery includes nested folders and rejects cross-workspace results', async () => {
  let requested;
  const service = createDiscovery(() => 'test-only', async url => {
    requested = url;
    return json({ value: [{ id: endpointId, displayName: 'Sales', workspaceId: capacityId, type: 'SQLEndpoint' }] });
  });
  const result = await service.endpoints(workspaceId, '');
  assert.match(requested, /sqlEndpoints\?recursive=true$/);
  assert.equal(result.error.code, 'InvalidScope');
  assert.deepEqual(result.endpoints, []);
});

test('capacity list preserves metadata and encodes pagination tokens', async () => {
  let requested;
  const service = createDiscovery(() => 'test-only', async url => {
    requested = url;
    return json({ value: [{ id: capacityId, displayName: 'Analytics', sku: 'F16', region: 'West US 3', state: 'Active' }], continuationToken: 'next' });
  });
  const result = await service.capacities('opaque+/==');
  assert.match(requested, /\/capacities\?continuationToken=opaque%2B%2F%3D%3D$/);
  assert.equal(result.capacities[0].sku, 'F16');
  assert.equal(result.continuationToken, 'next');
  assert.equal(result.error, null);
});

test('capacity list permission failures retain a safe actionable error and request ID', async () => {
  const service = createDiscovery(() => 'test-only', async () => json(
    { errorCode: 'InsufficientPrivileges', message: 'Sensitive provider body not for display' }, 403, { 'x-ms-request-id': 'trace-123' }));
  const result = await service.capacities('');
  assert.deepEqual(result.capacities, []);
  assert.equal(result.error.requestId, 'trace-123');
  assert.match(result.error.message, /Capacity.Read.All/);
  assert.equal(JSON.stringify(result).includes('Sensitive provider'), false);
});

test('429 retry honors server delay and explicit non-retriable errors', async () => {
  const waits = [];
  let calls = 0;
  const service = createDiscovery(() => 'test-only', async () => {
    calls++;
    return calls === 1 ? json({ errorCode: 'RequestBlocked' }, 429, { 'Retry-After': '4' }) : json({ value: [] });
  }, async ms => { waits.push(ms); });
  assert.equal((await service.workspaces('')).error, null);
  assert.deepEqual(waits, [4000]);
  const blocked = createDiscovery(() => 'test-only', async () => json({ errorCode: 'Blocked', isRetriable: false }, 429), async () => { assert.fail('Must not retry'); });
  assert.equal((await blocked.workspaces('')).error.code, 'Blocked');
});

test('invalid input makes no request and missing response collections do not imply empty inventory', async () => {
  let calls = 0;
  const service = createDiscovery(() => 'test-only', async () => { calls++; return json({}); });
  assert.equal((await service.endpoints('../workspaces', '')).error.code, 'InvalidId');
  assert.equal(calls, 0);
  assert.equal((await service.workspaces('')).error.code, 'InvalidResponse');
});

test('unreturned tags remain distinct from an explicitly empty collection', async () => {
  const service = createDiscovery(() => 'test-only', async () => json({ value: [
    { id: workspaceId, displayName: 'One', type: 'Workspace' },
    { id: capacityId, displayName: 'Two', type: 'Workspace', tags: [] },
  ] }));
  const result = await service.workspaces('');
  assert.equal(result.workspaces[0].tags, null);
  assert.deepEqual(result.workspaces[1].tags, []);
});

test('workspace domain IDs distinguish assigned, explicitly unassigned and unreported metadata', async () => {
  const service = createDiscovery(() => 'test-only', async () => json({ value: [
    { id: workspaceId, displayName: 'Assigned', type: 'Workspace', domainId: endpointId },
    { id: capacityId, displayName: 'Unassigned', type: 'Workspace', domainId: null },
    { id: endpointId, displayName: 'Unreported', type: 'Workspace' },
  ] }));
  const result = await service.workspaces('');
  assert.equal(result.workspaces[0].domainId, endpointId);
  assert.equal(result.workspaces[1].domainId, null);
  assert.equal(result.workspaces[2].domainId, undefined);
});

test('domain discovery preserves parent IDs, names and opaque paging tokens without trusting continuation URLs', async () => {
  let requested;
  const service = createDiscovery(() => 'test-only', async url => {
    requested = url;
    return json({ value: [{ id: endpointId, displayName: 'Reporting', description: 'Domain fixture', parentDomainId: capacityId }],
      continuationToken: 'next', continuationUri: 'https://untrusted.example/next' });
  });
  const result = await service.domains('opaque+/==');
  assert.equal(requested, 'https://api.fabric.microsoft.com/v1/domains?continuationToken=opaque%2B%2F%3D%3D');
  assert.equal(result.domains[0].parentDomainId, capacityId);
  assert.equal(result.continuationToken, 'next');
  assert.equal(result.error, null);
});

test('domain failures preserve permission guidance and reject malformed domain IDs', async () => {
  const denied = createDiscovery(() => 'test-only', async () => json({ errorCode: 'Denied' }, 403, { 'x-ms-request-id': 'domain-trace' }));
  const result = await denied.domains('');
  assert.match(result.error.message, /Domain.Read.All/);
  assert.equal(result.error.requestId, 'domain-trace');
  assert.deepEqual(result.domains, []);
  const invalid = createDiscovery(() => 'test-only', async () => json({ value: [{ id: 'not-a-guid', displayName: 'Invalid' }] }));
  assert.equal((await invalid.domains('')).error.code, 'InvalidId');
});
