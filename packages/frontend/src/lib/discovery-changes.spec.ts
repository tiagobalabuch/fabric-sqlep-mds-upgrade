import { describe, expect, it } from 'vitest';
import { parseDiscoveryAuditData } from '@rayfin-app/shared';
import { discoveryInventoryChanges } from './discovery-changes';
import type { WorkspaceInventory } from '@/services/fabric-discovery';

const previous: WorkspaceInventory = {
  workspace: { id: 'workspace', displayName: 'Finance', description: '', type: 'Workspace', capacityId: 'capacity', capacityRegion: null, tags: [] },
  endpoints: [{ id: 'endpoint', workspaceId: 'workspace', displayName: 'Sales', description: '', tags: [] }],
  endpointState: 'complete', endpointError: null, capacity: null, capacityError: null,
};
describe('discovery observation changes', () => {
  it('distinguishes first app observations, changed fields and unchanged resources', () => {
    expect(discoveryInventoryChanges(undefined, previous).map(item => [item.resourceKind, item.change])).toEqual([['workspace', 'added'], ['endpoint', 'added']]);
    expect(discoveryInventoryChanges(previous, previous)).toEqual([]);
    const changed = discoveryInventoryChanges(previous, { ...previous, workspace: { ...previous.workspace, displayName: 'Finance renamed', capacityId: null },
      endpoints: [{ ...previous.endpoints[0], description: 'Updated' }] });
    expect(changed.map(item => [item.resourceId, item.fields])).toEqual([['workspace', ['displayName', 'capacityId']], ['endpoint', ['description']]]);
  });
  it('only declares endpoints not observed after a complete workspace scan, never deleted', () => {
    const complete = discoveryInventoryChanges(previous, { ...previous, endpoints: [] });
    const incomplete = discoveryInventoryChanges(previous, { ...previous, endpoints: [], endpointState: 'error' });
    expect(complete[0]).toMatchObject({ resourceId: 'endpoint', change: 'not-observed' });
    expect(complete[0].message).toContain('does not prove');
    expect(incomplete[0]).toMatchObject({ resourceId: 'endpoint', change: 'retained' });
  });
  it('does not interpret unreported tags or domain assignments as changes', () => {
    expect(discoveryInventoryChanges(previous, { ...previous, workspace: { ...previous.workspace, tags: null },
      endpoints: [{ ...previous.endpoints[0], tags: null }] })).toEqual([]);
  });
});
describe('saved discovery audit guards', () => {
  it.each([{ httpStatus: 0 }, { httpStatus: 600 }, { attempt: 0 }, { page: 0 }, { durationMs: -1 }, { returnedCount: 1.5 },
    { requestedAt: 'not a date' }, { path: '/workspaces?continuationToken=private' }, { authorization: 'private' }])('rejects invalid or unsanitized fields: %j', invalid => {
    expect(() => parseDiscoveryAuditData(JSON.stringify({ message: 'Observation', ...invalid }))).toThrow();
  });
  it('accepts safe status observations and rejects oversized stored payloads', () => {
    expect(parseDiscoveryAuditData(JSON.stringify({ message: 'Received', httpStatus: 429, attempt: 2, page: 1, observedAt: null, path: '/workspaces' })))
      .toMatchObject({ httpStatus: 429, attempt: 2 });
    expect(() => parseDiscoveryAuditData(' '.repeat(4001))).toThrow(/4,000/);
  });
});
