import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DiscoveryEvent, DiscoveryIssue, DiscoveryRun, EvidenceChunk, InventoryWorkspace, MigrationRecord } from '@rayfin-app/shared';
import { archiveDiscoveryRun, countDiscoveryRuns, discoveryManifest, getDiscoveryRun, initialHistoryFilter, InventoryRemovalError, listDiscoveryContext, listDiscoveryPage, listDiscoveryRuns, loadDiscoveryInventory, persistDiscovery, queueDiscovery, removeInventoryItem, resolvedRegistration, updateDiscovery } from './discovery-store';
import { acknowledgeIssue, listIssuePage, loadIssueSummary, reopenIssue, resolveIssue, reconcileDiscoveryIssues } from './discovery-issues';
import type { DiscoverySnapshot } from './fabric-discovery';
import { stableId } from './evidence-blobs';
import { initialPlan } from '@/lib/migration';
import { saveMigration } from './migration-store';
import { inventoryEndpointWorkspaces } from '@/lib/inventory';
import { exportDiscoveryEvents, listDiscoveryEventPage, recordDiscoveryEvent } from './discovery-audit';

const state = vi.hoisted(() => ({
  runs: [] as DiscoveryRun[], inventory: [] as InventoryWorkspace[], chunks: [] as EvidenceChunk[], rejectInventory: false, hydrateDates: false,
  issues: [] as DiscoveryIssue[], records: [] as MigrationRecord[], rejectDelete: false, rejectDeleteId: '',
  events: [] as DiscoveryEvent[],
  userId: 'owner',
}));
vi.mock('@/lib/rayfin-client', () => {
  function collection<T extends { id: string }>(rows: T[], inventory = false) {
    function response(row: object) {
      return Object.fromEntries(Object.entries(row).map(([key, value]) => [key,
        state.hydrateDates && key.endsWith('At') && typeof value === 'string' && value ? new Date(value) : value]));
    }
    return {
      aggregate: (spec: Record<string, { count: string }>) => ({
        execute: async () => [{ fields: {}, aggregations: Object.fromEntries(Object.entries(spec).map(([alias, operation]) => [
          alias, rows.filter(row => Reflect.get(row, operation.count) !== null && Reflect.get(row, operation.count) !== undefined).length,
        ])) }],
      }),
      create: async (value: T) => {
        if (inventory && state.rejectInventory) throw new Error('Inventory write rejected');
        if (rows.some(row => row.id === value.id)) throw new Error('Duplicate key');
        rows.push({ ...value }); return response(value);
      },
      update: async ({ id }: { id: string }, patch: Partial<T>) => {
        if (inventory && state.rejectInventory) throw new Error('Inventory write rejected');
        const index = rows.findIndex(row => row.id === id);
        if (index < 0) throw new Error('Record not found');
        rows[index] = { ...rows[index], ...patch }; return response({ id, ...patch });
      },
      delete: async ({ id }: { id: string }) => {
        if (state.rejectDelete || state.rejectDeleteId === id) throw new Error('Delete rejected');
        const index = rows.findIndex(row => row.id === id);
        if (index >= 0) rows.splice(index, 1);
      },
      select: () => {
        type Filter = { and?: Filter[]; or?: Filter[]; [key: string]: unknown };
        let where: Filter = {};
        let limit = 100;
        let offset = 0;
        let order: Record<string, 'asc' | 'desc'> = {};
        function matches(row: T, filter: Filter): boolean {
          return (!filter.and || filter.and.every(part => matches(row, part)))
            && (!filter.or || filter.or.some(part => matches(row, part)))
            && Object.entries(filter).every(([key, test]) => {
              if (key === 'and' || key === 'or') return true;
              const value = Reflect.get(row, key);
              if (!test || typeof test !== 'object') return value === test;
              return Object.entries(test).every(([operator, expected]) => {
                if (operator === 'eq') return value === expected;
                if (operator === 'neq') return value !== expected;
                if (operator === 'isNull') return (value === null || value === undefined) === expected;
                if (operator === 'in') return Array.isArray(expected) && expected.includes(value);
                if (operator === 'contains') return typeof value === 'string' && value.includes(String(expected));
                if (operator === 'gte') return String(value) >= String(expected);
                if (operator === 'lt') return String(value) < String(expected);
                throw new Error(`Unsupported mock filter ${operator}`);
              });
            });
        }
        const query = {
          where: (value: typeof where) => { where = value; return query; },
          orderBy: (value: typeof order) => { order = value; return query; },
          first: (value: number) => { limit = value; return query; },
          after: (value: string) => { offset = Number(value); return query; },
          executePaginated: async () => {
            const selected = rows.filter(row => matches(row, where)).sort((a, b) => {
              for (const [key, direction] of Object.entries(order)) {
                const comparison = String(Reflect.get(a, key)).localeCompare(String(Reflect.get(b, key)));
                if (comparison) return direction === 'asc' ? comparison : -comparison;
              }
              return 0;
            });
            return { items: selected.slice(offset, offset + limit).map(response), hasNextPage: selected.length > offset + limit, endCursor: selected.length > offset + limit ? String(offset + limit) : undefined };
          },
        };
        return query;
      },
    };
  }
  return { getRayfinClient: async () => ({
    auth: { getSession: () => ({ isAuthenticated: true, user: { id: state.userId } }) },
    data: { DiscoveryRun: collection(state.runs), DiscoveryIssue: collection(state.issues), MigrationRecord: collection(state.records),
      DiscoveryEvent: collection(state.events),
      InventoryWorkspace: collection(state.inventory, true), EvidenceChunk: collection(state.chunks) },
  }) };
});

const workspace = { id: '00000000-0000-0000-0000-000000000001', displayName: 'Workspace', type: 'Workspace',
  description: '', tags: [], capacityId: null, capacityRegion: null };
const endpoint = { id: '00000000-0000-0000-0000-000000000002', workspaceId: workspace.id, displayName: 'Endpoint', description: '', tags: [] };
const snapshot: DiscoverySnapshot = { startedAt: '2026-11-14T10:00:00Z', completedAt: '2026-11-14T10:01:00Z',
  scannedWorkspaces: 1, totalWorkspaces: 1, workspaceErrors: [], workspaces: [{
    workspace, endpoints: [endpoint], endpointState: 'complete', endpointError: null, capacity: null, capacityError: null,
  }] };
const registration: MigrationRecord = { id: '00000000-0000-0000-0000-000000000003', name: 'Endpoint', workspaceId: null,
  endpointId: null, kind: 'endpoint', owner_id: 'owner', snapshotId: 'snapshot', chunkCount: 1, updatedAt: '' };

describe('persisted discovery and registration lookup', () => {
  afterEach(() => vi.useRealTimers());
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-15T10:00:00Z'));
    state.runs.length = 0; state.inventory.length = 0; state.chunks.length = 0; state.issues.length = 0; state.records.length = 0;
    state.events.length = 0;
    state.rejectInventory = false; state.hydrateDates = false; state.rejectDelete = false; state.rejectDeleteId = '';
    state.userId = 'owner';
  });

  it('loads another user\'s legacy discovery but writes rediscovery to the shared workspace key', async () => {
    const run = await persistDiscovery(await queueDiscovery(), snapshot);
    const row = state.inventory[0];
    const legacyId = await stableId(`owner/workspace/${workspace.id}`);
    state.inventory[0] = { ...row, id: legacyId };
    for (const chunk of state.chunks) if (chunk.recordId === row.id) {
      chunk.recordId = legacyId;
      chunk.id = await stableId(`${legacyId}/${chunk.snapshotId}/${chunk.ordinal}`);
    }
    state.userId = 'colleague';
    const loaded = await loadDiscoveryInventory(await listDiscoveryContext());
    expect(loaded?.workspaces[0].endpoints).toEqual([endpoint]);
    expect((await listDiscoveryRuns())[0].id).toBe(run.id);
    await persistDiscovery(await queueDiscovery(), snapshot);
    expect(state.inventory).toHaveLength(2);
    expect(state.inventory.some(value => value.id === row.id)).toBe(true);
    expect((await loadDiscoveryInventory(await listDiscoveryContext()))?.workspaces).toHaveLength(1);
    await persistDiscovery(await queueDiscovery(), snapshot);
    expect(state.inventory).toHaveLength(2);
  });

  it('pages and exports the complete run audit, filters attention and finds invocation correlation IDs', async () => {
    const run = await queueDiscovery();
    const correlationId = '00000000-0000-0000-0000-000000000099';
    for (let index = 0; index < 28; index++) await recordDiscoveryEvent(run.id, {
      kind: 'api', stage: 'workspaces', action: 'response-recorded', title: 'GET /workspaces',
      severity: index % 2 ? 'warning' : 'success', correlationId: index === 27 ? correlationId : run.id,
      data: { message: 'Response observed', httpStatus: index % 2 ? 429 : 200, phase: 'result', path: '/workspaces', attempt: 1, page: index + 1 },
    });
    const first = await listDiscoveryEventPage({ runId: run.id, view: 'api' });
    expect(first.items).toHaveLength(25);
    expect(first.hasNextPage).toBe(true);
    expect((await listDiscoveryEventPage({ runId: run.id, view: 'api' }, first.endCursor)).items).toHaveLength(3);
    expect((await listDiscoveryEventPage({ runId: run.id, view: 'api', attention: true })).items).toHaveLength(14);
    expect((await listDiscoveryEventPage({ runId: run.id, view: 'api', query: correlationId })).items).toHaveLength(1);
    expect((await exportDiscoveryEvents(run)).events).toHaveLength(29);
    state.hydrateDates = true;
    expect((await listDiscoveryEventPage({ runId: run.id, view: 'api' })).items[0].at).toMatch(/Z$/);
    state.events[1].data = '{"message":"Invalid","httpStatus":0}';
    await expect(exportDiscoveryEvents(run)).rejects.toThrow(/HTTP status/);
  });

  it('deduplicates keyed activity but rejects reuse with different evidence', async () => {
    const run = await queueDiscovery();
    const draft = { key: 'manual', kind: 'lifecycle' as const, stage: 'run' as const, action: 'started', title: 'Started',
      data: { message: 'Started' } };
    await recordDiscoveryEvent(run.id, draft);
    await recordDiscoveryEvent(run.id, draft);
    expect(state.events).toHaveLength(2);
    await expect(recordDiscoveryEvent(run.id, { ...draft, data: { message: 'Different evidence' } })).rejects.toThrow(/different evidence/);
  });

  it('filters key activity on the server without losing warnings, findings, save events or chronological order', async () => {
    const run = await queueDiscovery();
    for (const [action, stage, severity, kind] of [
      ['scan-started', 'endpoints', 'info', 'lifecycle'],
      ['scan-failed', 'endpoints', 'warning', 'lifecycle'],
      ['finding', 'domains', 'info', 'finding'],
      ['inventory-saved', 'inventory', 'success', 'lifecycle'],
      ['workspace-completed', 'endpoints', 'info', 'lifecycle'],
      ['enrichment-completed', 'domains', 'info', 'lifecycle'],
      ['collection-completed', 'run', 'info', 'coverage'],
    ] as const) await recordDiscoveryEvent(run.id, { kind, stage, severity, action, title: action, data: { message: action } });
    state.events.forEach((event, index) => { event.at = new Date(Date.UTC(2026, 10, 15, 10, 0, index)).toISOString(); });
    const filtered = await listDiscoveryEventPage({ runId: run.id, view: 'activity', keyEvents: true });
    expect(filtered.items.map(event => event.action)).toEqual(['queued', 'scan-failed', 'finding', 'inventory-saved', 'workspace-completed', 'enrichment-completed', 'collection-completed']);
    expect((await listDiscoveryEventPage({ runId: run.id, view: 'activity' })).items).toHaveLength(8);
  });

  it('audits missing endpoints in excluded empty or failed workspaces without deleting saved inventory', async () => {
    await persistDiscovery(await queueDiscovery(), snapshot);
    const empty = { ...snapshot.workspaces[0], endpoints: [] };
    const complete = await queueDiscovery();
    await persistDiscovery(complete, { ...snapshot, workspaces: [], checkedWorkspaceResults: [empty] });
    expect(state.events.filter(row => row.runId === complete.id && row.kind === 'change').map(row => JSON.parse(row.data)))
      .toEqual([expect.objectContaining({ resourceId: endpoint.id, change: 'not-observed', message: expect.stringContaining('previous saved inventory was retained') })]);
    const failed = await queueDiscovery();
    await persistDiscovery(failed, { ...snapshot, workspaces: [], checkedWorkspaceResults: [{ ...empty, endpointState: 'error' }] });
    expect(state.events.filter(row => row.runId === failed.id && row.kind === 'change').map(row => JSON.parse(row.data)))
      .toEqual([expect.objectContaining({ resourceId: endpoint.id, change: 'retained' })]);
    expect((await loadDiscoveryInventory(await listDiscoveryContext()))?.workspaces[0].endpoints).toEqual([endpoint]);
  });

  it('loads the newest duplicate workspace once, retains first-seen metadata, and does not group by display name', async () => {
    await persistDiscovery(await queueDiscovery(), snapshot);
    const row = state.inventory[0];
    const legacy = { ...row, id: 'legacy', firstSeenAt: '2026-11-01T10:00:00Z', lastSeenAt: '2026-11-14T10:00:00Z' };
    state.inventory.push(legacy);
    state.chunks.push(...state.chunks.filter(chunk => chunk.recordId === row.id).map(chunk => ({
      ...chunk, id: `legacy-${chunk.id}`, recordId: legacy.id,
    })));
    const other = { ...snapshot.workspaces[0], workspace: { ...workspace, id: '00000000-0000-0000-0000-000000000011' }, endpoints: [] };
    await persistDiscovery(await queueDiscovery(), { ...snapshot, workspaces: [other] });
    const loaded = await loadDiscoveryInventory([]);
    expect(loaded?.workspaces).toHaveLength(2);
    expect(loaded?.workspaces.find(item => item.workspace.id === workspace.id)?.observation).toMatchObject({
      firstSeenAt: legacy.firstSeenAt, lastSeenAt: row.lastSeenAt,
    });
    expect(inventoryEndpointWorkspaces([snapshot.workspaces[0], snapshot.workspaces[0]]).get(endpoint.id)).toBe(workspace.id);
    expect(inventoryEndpointWorkspaces([snapshot.workspaces[0], { ...other, endpoints: [endpoint] }]).get(endpoint.id)).toBeNull();
  });

  it('enforces a single workspace primary key during concurrent first discoveries and allows retry without duplicating evidence', async () => {
    const runs = await Promise.all([queueDiscovery(), queueDiscovery()]);
    const results = await Promise.allSettled(runs.map(run => persistDiscovery(run, snapshot)));
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find(result => result.status === 'rejected');
    expect(rejected).toMatchObject({ reason: new Error('Duplicate key') });
    expect(state.inventory).toHaveLength(1);
    const failedRun = runs[results.findIndex(result => result.status === 'rejected')];
    await persistDiscovery(failedRun, snapshot);
    expect(state.inventory).toHaveLength(1);
    expect(new Set(state.chunks.map(chunk => chunk.id)).size).toBe(state.chunks.length);
    expect((await loadDiscoveryInventory([]))?.workspaces[0].endpoints).toEqual([endpoint]);
  });

  it('prevents duplicate known-target registrations and concurrent first registrations without overwriting existing evidence', async () => {
    const document = { plan: { ...initialPlan, name: endpoint.displayName, workspaceId: workspace.id, endpointId: endpoint.id }, events: [] };
    const results = await Promise.allSettled([saveMigration(document), saveMigration(document)]);
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter(result => result.status === 'rejected')).toHaveLength(1);
    expect(state.records).toHaveLength(1);
    const before = structuredClone(state.records);
    await expect(saveMigration(document)).rejects.toThrow('already registered');
    expect(state.records).toEqual(before);
    await saveMigration({ plan: { ...document.plan, kind: 'workspace', endpointId: '' }, events: [] });
    expect(state.records).toHaveLength(2);
    await expect(saveMigration({ plan: { ...document.plan, kind: 'workspace', endpointId: '' }, events: [] })).rejects.toThrow('already registered');
  });

  it('uses the same new workspace key regardless of which user discovers it first', async () => {
    await persistDiscovery(await queueDiscovery(), snapshot);
    const id = state.inventory[0].id;
    state.runs.length = 0; state.inventory.length = 0; state.chunks.length = 0;
    state.userId = 'colleague';
    await persistDiscovery(await queueDiscovery(), snapshot);
    expect(state.inventory[0].id).toBe(id);
  });

  it('preserves legacy resolved finding review state when another user reconciles it', async () => {
    const failed = { ...snapshot, workspaces: [{ ...snapshot.workspaces[0],
      capacityError: { code: 'HTTP403', message: 'Access denied', requestId: null, retryAfterSeconds: null },
    }] };
    await reconcileDiscoveryIssues(failed, []);
    const legacyId = await stableId(`owner/discovery-issue/capacity:${workspace.id}:HTTP403`);
    state.issues[0].id = legacyId;
    await resolveIssue(legacyId, 'Access reviewed');
    const resolved = { ...state.issues[0] };
    state.userId = 'colleague';
    await reconcileDiscoveryIssues(failed, []);
    expect(state.issues).toEqual([resolved]);
    await reconcileDiscoveryIssues({ ...failed, completedAt: '2026-11-15T10:01:00Z' }, []);
    expect(state.issues).toHaveLength(1);
    expect(state.issues[0]).toMatchObject({ id: legacyId, resolvedAt: '', resolutionNote: 'Access reviewed' });
  });

  it('removes only the selected endpoint and every page of its evidence while preserving discovery history', async () => {
    const otherEndpoint = { ...endpoint, id: '00000000-0000-0000-0000-000000000022', displayName: 'Keep endpoint' };
    const run = await persistDiscovery(await queueDiscovery(), { ...snapshot, workspaces: [{
      ...snapshot.workspaces[0], endpoints: [endpoint, otherEndpoint],
    }] });
    const selected = { ...registration, workspaceId: workspace.id, endpointId: endpoint.id };
    const keep = { ...registration, id: 'keep-record', workspaceId: workspace.id, endpointId: otherEndpoint.id };
    state.records.push(selected, keep);
    state.chunks.push(...Array.from({ length: 205 }, (_, i) => ({ id: `evidence-${i}`, recordId: selected.id, snapshotId: `version-${i}`,
      ordinal: 0, content: 'saved evidence', owner_id: 'owner' })), {
      id: 'keep-evidence', recordId: keep.id, snapshotId: 'snapshot', ordinal: 0, content: 'keep', owner_id: 'owner',
    });
    const manifest = await discoveryManifest(run);
    await removeInventoryItem({ kind: 'endpoint', name: endpoint.displayName, workspaceId: workspace.id, endpointId: endpoint.id });
    expect(state.records.map(record => record.id)).toEqual([keep.id]);
    expect(state.chunks.some(chunk => chunk.recordId === selected.id)).toBe(false);
    expect(state.chunks.some(chunk => chunk.id === 'keep-evidence')).toBe(true);
    const reloaded = await loadDiscoveryInventory(await listDiscoveryContext());
    expect(reloaded?.workspaces[0].endpoints.map(endpoint => endpoint.id)).toEqual([otherEndpoint.id]);
    expect(reloaded?.workspaces[0].endpointError?.code).toBe('AppInventoryRemoval');
    expect(await discoveryManifest(run)).toBe(manifest);
    expect(state.runs.map(run => run.id)).toEqual([run.id]);
    await persistDiscovery(await queueDiscovery(), snapshot);
    expect((await loadDiscoveryInventory(await listDiscoveryContext()))?.workspaces[0].endpoints[0].id).toBe(endpoint.id);
    expect(state.records.map(record => record.id)).toEqual([keep.id]);
  });

  it('removes a workspace and its resolved child registrations without deleting another workspace', async () => {
    const otherWorkspace = { ...workspace, id: '00000000-0000-0000-0000-000000000011', displayName: 'Keep workspace' };
    const run = await persistDiscovery(await queueDiscovery(), { ...snapshot, workspaces: [
      snapshot.workspaces[0], { ...snapshot.workspaces[0], workspace: otherWorkspace, endpoints: [] },
    ] });
    const workspaceRecord = { ...registration, id: 'workspace-record', kind: 'workspace', workspaceId: workspace.id };
    const keep = { ...registration, id: 'keep-record', kind: 'workspace', workspaceId: otherWorkspace.id };
    const inferred = { ...registration, id: 'endpoint-id-only', endpointId: endpoint.id };
    const unresolved = { ...registration, id: 'unresolved' };
    state.records.push(registration, workspaceRecord, keep, inferred, unresolved);
    state.runs.push({ ...run, id: 'resolved-run', registrationId: registration.id, scope: 'endpoint',
      workspaceId: workspace.id, resolvedEndpointId: endpoint.id, queuedAt: '2026-11-16T10:00:00Z', snapshotId: null, chunkCount: 0 });
    await removeInventoryItem({ kind: 'workspace', name: workspace.displayName, workspaceId: workspace.id });
    expect(state.records.map(record => record.id)).toEqual([keep.id, unresolved.id]);
    expect((await loadDiscoveryInventory(await listDiscoveryContext()))?.workspaces.map(item => item.workspace.id)).toEqual([otherWorkspace.id]);
    expect(state.runs).toHaveLength(2);
  });

  it('removes a name-only registration without needing a discovery snapshot and rejects untargeted removal', async () => {
    state.records.push(registration);
    await expect(removeInventoryItem({ kind: 'endpoint', name: '', workspaceId: '' })).rejects.toThrow('exact Fabric identifiers');
    expect(state.records).toHaveLength(1);
    await removeInventoryItem({ kind: 'endpoint', name: registration.name, workspaceId: '', recordId: registration.id });
    expect(state.records).toHaveLength(0);
  });

  it('blocks removal before mutations during discovery and surfaces backend deletion errors', async () => {
    state.records.push(registration);
    const run = await queueDiscovery();
    await expect(removeInventoryItem({ kind: 'endpoint', name: registration.name, workspaceId: '', recordId: registration.id }))
      .rejects.toThrow('queued or running discovery');
    expect(state.records).toHaveLength(1);
    await updateDiscovery(run, { status: 'Completed' });
    state.rejectDelete = true;
    await expect(removeInventoryItem({ kind: 'endpoint', name: registration.name, workspaceId: '', recordId: registration.id }))
      .rejects.toThrow('Delete rejected');
    expect(state.records).toHaveLength(1);
  });

  it.each(['child-record', 'child-evidence'])('keeps an exact cleanup target after a partial %s failure for explicit retry', async rejectId => {
    await persistDiscovery(await queueDiscovery(), snapshot);
    state.records.push({ ...registration, id: 'child-record', endpointId: endpoint.id });
    state.chunks.push({ id: 'child-evidence', recordId: 'child-record', snapshotId: 'snapshot', ordinal: 0, content: 'evidence', owner_id: 'owner' });
    state.rejectDeleteId = rejectId;
    let interrupted: InventoryRemovalError | undefined;
    try { await removeInventoryItem({ kind: 'workspace', name: workspace.displayName, workspaceId: workspace.id }); }
    catch (error) {
      expect(error).toBeInstanceOf(InventoryRemovalError);
      if (error instanceof InventoryRemovalError) interrupted = error;
    }
    expect(interrupted?.target.cleanupRecordIds).toEqual(['child-record']);
    expect(state.inventory).toHaveLength(0);
    expect(state.chunks.some(chunk => chunk.id === 'child-evidence')).toBe(true);
    if (rejectId === 'child-record') expect(state.records).toHaveLength(1);
    state.rejectDeleteId = '';
    expect(interrupted).toBeDefined();
    await removeInventoryItem(interrupted!.target);
    expect(state.records).toHaveLength(0);
    expect(state.chunks.some(chunk => chunk.id === 'child-evidence')).toBe(false);
    expect(state.runs).toHaveLength(1);
  });

  it('fetches bounded history pages and archives without deleting source runs or active tasks', async () => {
    const base = await queueDiscovery();
    state.runs = Array.from({ length: 125 }, (_, i) => ({ ...base, id: `00000000-0000-0000-0000-${String(i + 100).padStart(12, '0')}`,
      status: 'Completed', target: `Workspace ${i}`, queuedAt: new Date(Date.UTC(2026, 10, 1, 0, i)).toISOString() }));
    const first = await listDiscoveryPage(initialHistoryFilter);
    expect(first.items).toHaveLength(10); expect(first.hasNextPage).toBe(true);
    const second = await listDiscoveryPage(initialHistoryFilter, first.endCursor);
    expect(second.items).toHaveLength(10);
    expect(second.items.some(run => first.items.some(previous => previous.id === run.id))).toBe(false);
    const archived = first.items[0];
    await archiveDiscoveryRun(archived.id, true);
    expect(state.runs).toHaveLength(125);
    expect(await countDiscoveryRuns()).toBe(125);
    expect((await getDiscoveryRun(archived.id))?.archivedAt).toBeTruthy();
    expect((await listDiscoveryPage(initialHistoryFilter)).items.some(run => run.id === archived.id)).toBe(false);
    expect((await listDiscoveryPage({ ...initialHistoryFilter, archive: 'archived' })).items.map(run => run.id)).toEqual([archived.id]);
    const filtered = await listDiscoveryPage({ ...initialHistoryFilter, query: 'Workspace 124', archive: 'all' });
    expect(filtered.items.map(run => run.id)).toEqual([archived.id]);
    state.runs[0].status = 'Running';
    await expect(archiveDiscoveryRun(state.runs[0].id, true)).rejects.toThrow('Active discovery runs cannot be archived');
    await expect(listDiscoveryPage({ ...initialHistoryFilter, from: '2026-11-15', to: '2026-11-14' })).rejects.toThrow('through date');
    await archiveDiscoveryRun(archived.id, false);
    expect((await getDiscoveryRun(archived.id))?.archivedAt).toBeNull();
  });

  it('loads queue and old registration references without hydrating the entire history', async () => {
    const base = await persistDiscovery(await queueDiscovery(), snapshot);
    const oldQueued = { ...base, id: '00000000-0000-0000-0000-000000000088', status: 'Queued', queuedAt: '2026-11-01T10:00:00Z', snapshotId: null, chunkCount: 0 };
    const oldLookup = { ...base, id: '00000000-0000-0000-0000-000000000089', registrationId: registration.id,
      queuedAt: '2026-11-02T10:00:00Z', snapshotId: null, chunkCount: 0 };
    state.records.push(registration);
    state.runs.push(oldQueued, oldLookup, ...Array.from({ length: 120 }, (_, i) => ({ ...base,
      id: `00000000-0000-0000-0000-${String(i + 500).padStart(12, '0')}`, snapshotId: null, chunkCount: 0,
      queuedAt: new Date(Date.UTC(2026, 10, 15, 11, i)).toISOString() })));
    const context = await listDiscoveryContext();
    expect(context.length).toBeLessThan(20);
    expect(context.map(run => run.id)).toEqual(expect.arrayContaining([base.id, oldQueued.id, oldLookup.id]));
    expect((await loadDiscoveryInventory(context))?.workspaces[0].observation?.runId).toBe(base.id);
  });

  it('deduplicates findings, persists acknowledgement, and resolves only after newer successful observations', async () => {
    state.hydrateDates = true;
    const capacityId = '00000000-0000-0000-0000-000000000009';
    const failure = { code: 'HTTP403', message: 'Capacity access denied', requestId: 'trace', retryAfterSeconds: null };
    const failed: DiscoverySnapshot = { ...snapshot, workspaces: [workspace.id, '00000000-0000-0000-0000-000000000010'].map((id, i) => ({
      ...snapshot.workspaces[0], workspace: { ...workspace, id, displayName: `Workspace ${i}`, capacityId },
      endpoints: [], capacityError: failure,
    })) };
    await reconcileDiscoveryIssues(failed, []);
    expect(state.issues).toHaveLength(1);
    const issue = state.issues[0];
    expect(JSON.parse(issue.affectedItems)).toHaveLength(2);
    await acknowledgeIssue(issue.id, true);
    await reconcileDiscoveryIssues(failed, []);
    expect((await listIssuePage({ state: 'unreviewed', query: '' })).items).toHaveLength(0);
    expect((await listIssuePage({ state: 'acknowledged', query: '' })).items).toHaveLength(1);
    const clean = { ...failed, workspaces: failed.workspaces.map(item => ({ ...item, capacityError: null,
      capacity: { id: capacityId, displayName: 'Capacity', sku: 'F16', state: 'Active', region: 'West US 3' } })) };
    await reconcileDiscoveryIssues(clean, []);
    expect(state.issues[0].resolvedAt).toBe('');
    await reconcileDiscoveryIssues({ ...clean, workspaces: clean.workspaces.map(item => ({ ...item, observation: {
      runId: '00000000-0000-0000-0000-000000000011', firstSeenAt: snapshot.startedAt,
      lastSeenAt: snapshot.completedAt!, changedAt: snapshot.completedAt!, notSeenInLatestFullScan: false,
    } })) }, []);
    expect(state.issues[0].resolvedAt).toBe('');
    const fresh = { ...clean, workspaces: clean.workspaces.map(item => ({ ...item, observation: {
      runId: '00000000-0000-0000-0000-000000000011', firstSeenAt: snapshot.startedAt, lastSeenAt: '2026-11-15T10:01:00Z', changedAt: '2026-11-15T10:01:00Z', notSeenInLatestFullScan: false,
    } })) };
    await reconcileDiscoveryIssues(fresh, []);
    expect((await listIssuePage({ state: 'resolved', query: '' })).items).toHaveLength(1);
    expect(state.issues[0].resolvedAt).toBe('2026-11-15T10:01:00.000Z');
    await expect(acknowledgeIssue(issue.id, true)).rejects.toThrow('Only an unresolved issue');
    await reconcileDiscoveryIssues({ ...failed, completedAt: '2026-11-15T10:00:30Z' }, []);
    expect(state.issues[0].resolvedAt).toBe('2026-11-15T10:01:00.000Z');
    await reconcileDiscoveryIssues({ ...failed, completedAt: '2026-11-15T10:02:00Z' }, []);
    expect(state.issues).toHaveLength(1);
    expect(state.issues[0]).toMatchObject({ resolvedAt: '', acknowledgedAt: '' });
  });

  it('pages last-reported scan findings separately from all unresolved findings, including acknowledgements and code search', async () => {
    const run = await queueDiscovery();
    const base: DiscoveryIssue = { id: '00000000-0000-0000-0000-000000000020', kind: 'capacity',
      resourceId: workspace.id, area: 'Capacity metadata unavailable', code: 'HTTP403', message: 'Access denied',
      affectedItems: JSON.stringify([{ id: workspace.id, name: workspace.displayName }]), firstSeenAt: snapshot.startedAt,
      lastSeenAt: snapshot.completedAt!, lastRunId: run.id, acknowledgedAt: '', resolvedAt: '', owner_id: 'owner' };
    state.issues.push(...Array.from({ length: 27 }, (_, i) => ({ ...base,
      id: `00000000-0000-0000-0000-${String(i + 20).padStart(12, '0')}`,
      lastRunId: i < 26 ? run.id : '00000000-0000-0000-0000-000000000019',
      acknowledgedAt: i === 0 ? snapshot.completedAt! : '',
    })));
    const filter = { state: 'unresolved' as const, query: 'HTTP403', runId: run.id };
    const first = await listIssuePage(filter);
    expect(first.items).toHaveLength(25);
    const second = await listIssuePage(filter, first.endCursor);
    expect(second.items).toHaveLength(1);
    expect([...first.items, ...second.items].every(issue => issue.lastRunId === run.id)).toBe(true);
    expect([...first.items, ...second.items].some(issue => issue.acknowledgedAt)).toBe(true);
    const all = await listIssuePage({ state: 'unresolved', query: '' });
    expect((await listIssuePage({ state: 'unresolved', query: '' }, all.endCursor)).items).toHaveLength(2);
    expect((await listIssuePage({ state: 'unreviewed', query: '', runId: run.id })).hasNextPage).toBe(false);
  });

  it('records user-reported resolution, ignores stale failures, reopens on newer failures, and preserves the last resolution reason', async () => {
    state.hydrateDates = true;
    const failed = { ...snapshot, workspaces: [{
      ...snapshot.workspaces[0], workspace: { ...workspace, capacityId: '00000000-0000-0000-0000-000000000009' },
      capacityError: { code: 'CapacityNotListed', message: 'Capacity not accessible', requestId: null, retryAfterSeconds: null },
    }] };
    await reconcileDiscoveryIssues(failed, []);
    const finding = state.issues[0];
    await expect(resolveIssue(finding.id, ' ')).rejects.toThrow('resolution reason');
    await resolveIssue(finding.id, 'Capacity access remediated; awaiting another scan.');
    expect(state.issues[0]).toMatchObject({ resolvedAt: '2026-11-15T10:00:00.000Z', userResolvedAt: '2026-11-15T10:00:00.000Z' });
    expect(await loadIssueSummary()).toEqual({ unreviewed: 0, unresolved: 0 });
    await reconcileDiscoveryIssues(failed, []);
    expect(state.issues[0].resolvedAt).toBeTruthy();
    await reconcileDiscoveryIssues({ ...failed, completedAt: '2026-11-15T10:02:00Z' }, []);
    expect(state.issues[0]).toMatchObject({ resolvedAt: '', acknowledgedAt: '', resolutionNote: 'Capacity access remediated; awaiting another scan.' });
    expect(await loadIssueSummary()).toEqual({ unreviewed: 1, unresolved: 1 });
    vi.setSystemTime(new Date('2026-11-15T10:03:00Z'));
    await resolveIssue(finding.id, 'Reviewed again.');
    const recovered = { ...failed, completedAt: '2026-11-15T10:04:00Z', workspaces: failed.workspaces.map(item => ({
      ...item, capacityError: null, capacity: { id: item.workspace.capacityId, displayName: 'Capacity', sku: 'F16', state: 'Active', region: 'West US 3' },
      observation: { runId: '00000000-0000-0000-0000-000000000011', firstSeenAt: snapshot.startedAt, lastSeenAt: '2026-11-15T10:04:00Z',
        changedAt: '2026-11-15T10:04:00Z', notSeenInLatestFullScan: false },
    })) };
    await reconcileDiscoveryIssues(recovered, []);
    expect(state.issues[0]).toMatchObject({ resolvedAt: '2026-11-15T10:04:00.000Z', userResolvedAt: '2026-11-15T10:03:00.000Z' });
    await reopenIssue(finding.id);
    expect(state.issues[0]).toMatchObject({ resolvedAt: '', acknowledgedAt: '', resolutionNote: 'Reviewed again.' });
  });

  it('counts unreviewed and acknowledged unresolved findings across every page, independent of the latest scan', async () => {
    const base: DiscoveryIssue = { id: '', kind: 'capacity', resourceId: workspace.id, area: 'Capacity unavailable', code: 'HTTP403',
      message: 'Capacity access denied', affectedItems: '[]', firstSeenAt: snapshot.startedAt, lastSeenAt: snapshot.completedAt!,
      lastRunId: null, acknowledgedAt: snapshot.completedAt!, resolvedAt: '', owner_id: 'owner' };
    state.issues.push(...Array.from({ length: 251 }, (_, index) => ({ ...base, id: `finding-${String(index).padStart(3, '0')}`,
      acknowledgedAt: index === 250 ? '' : base.acknowledgedAt })));
    expect(await loadIssueSummary()).toEqual({ unreviewed: 1, unresolved: 251 });
    await acknowledgeIssue('finding-250', true);
    expect(await loadIssueSummary()).toEqual({ unreviewed: 0, unresolved: 251 });
  });

  it('updates one canonical workspace, reuses unchanged content and retains distinct traceable runs across reloads', async () => {
    const first = await persistDiscovery(await queueDiscovery(), snapshot);
    const workspaceChunks = state.chunks.filter(chunk => chunk.recordId === state.inventory[0].id);
    const second = await persistDiscovery(await queueDiscovery(), { ...snapshot, startedAt: '2026-11-15T10:00:00Z' });
    expect(first.id).not.toBe(second.id);
    expect(state.runs).toHaveLength(2); expect(state.inventory).toHaveLength(1);
    expect(state.chunks.filter(chunk => chunk.recordId === state.inventory[0].id)).toEqual(workspaceChunks);
    expect(second).toMatchObject({ added: 0, changed: 0, unchanged: 1 });
    expect(state.inventory[0]).toMatchObject({ firstRunId: first.id, lastRunId: second.id });
    const reloaded = await loadDiscoveryInventory(await listDiscoveryRuns());
    expect(reloaded?.workspaces[0].endpoints).toEqual([endpoint]);
    expect(JSON.parse(await discoveryManifest(second)).versions[0].snapshotId).toBe(state.inventory[0].snapshotId);
  });

  it('normalizes SDK dates and merges sparse update responses before rendering or ordering history', async () => {
    state.hydrateDates = true;
    const queued = await queueDiscovery();
    expect(queued.queuedAt).toBe('2026-11-15T10:00:00.000Z');
    const run = await persistDiscovery(queued, snapshot);
    expect(typeof run.finishedAt).toBe('string');
    expect(run.queuedAt).toBe(queued.queuedAt);
    expect(run.scope).toBe('environment');
    expect(run.status).toBe('Completed');
    vi.advanceTimersByTime(1000);
    await persistDiscovery(await queueDiscovery(), snapshot);
    const runs = await listDiscoveryRuns();
    expect(runs.map(item => typeof item.queuedAt)).toEqual(['string', 'string']);
    const restored = await loadDiscoveryInventory(runs);
    expect(typeof restored?.workspaces[0].observation?.firstSeenAt).toBe('string');
    expect(typeof restored?.workspaces[0].observation?.lastSeenAt).toBe('string');
    expect(typeof restored?.workspaces[0].observation?.changedAt).toBe('string');
  });

  it('versions changed metadata without duplicating the workspace and preserves old run references', async () => {
    const first = await persistDiscovery(await queueDiscovery(), snapshot);
    const originalVersion = state.inventory[0].snapshotId;
    const next = { ...snapshot, workspaces: [{ ...snapshot.workspaces[0], endpoints: [{ ...endpoint, displayName: 'Renamed' }] }] };
    const second = await persistDiscovery(await queueDiscovery(), next);
    expect(state.inventory).toHaveLength(1);
    expect(second).toMatchObject({ added: 0, changed: 1, unchanged: 0 });
    expect(state.inventory[0].snapshotId).not.toBe(originalVersion);
    expect(JSON.parse(await discoveryManifest(first)).versions[0].snapshotId).toBe(originalVersion);
    expect(state.chunks.some(chunk => chunk.snapshotId === originalVersion)).toBe(true);
    expect((await loadDiscoveryInventory(await listDiscoveryRuns()))?.workspaces[0].endpoints[0].displayName).toBe('Renamed');
  });

  it('retains previous endpoints when a later workspace scan is partial and retains workspaces not returned by a failed scan', async () => {
    await persistDiscovery(await queueDiscovery(), snapshot);
    vi.advanceTimersByTime(1000);
    const failure = { code: 'HTTP403', message: 'Denied', requestId: 'trace', retryAfterSeconds: null };
    const partial: DiscoverySnapshot = { ...snapshot, workspaceErrors: [{ workspace, error: failure }], workspaces: [{
      ...snapshot.workspaces[0], endpoints: [], endpointState: 'error', endpointError: failure,
    }] };
    const run = await persistDiscovery(await queueDiscovery(), partial);
    expect(run.status).toBe('Partial');
    let restored = await loadDiscoveryInventory(await listDiscoveryRuns());
    expect(restored?.workspaces[0].endpoints).toEqual([endpoint]);
    expect(restored?.workspaceErrors).toEqual(partial.workspaceErrors);
    vi.advanceTimersByTime(1000);
    await persistDiscovery(await queueDiscovery(), { ...partial, workspaces: [] });
    restored = await loadDiscoveryInventory(await listDiscoveryRuns());
    expect(restored?.workspaces).toHaveLength(1);
    expect(restored?.workspaces[0].endpoints).toEqual([endpoint]);
  });

  it('deduplicates active requests and resolves a registration without creating another inventory entry', async () => {
    const run = await queueDiscovery(registration);
    expect((await queueDiscovery(registration)).id).toBe(run.id);
    expect(state.runs).toHaveLength(1);
    await persistDiscovery(run, snapshot);
    expect(await resolvedRegistration(registration.id, await listDiscoveryRuns())).toEqual({ workspace, endpoint });
    await persistDiscovery(await queueDiscovery(), snapshot);
    expect(state.inventory).toHaveLength(1);
  });

  it('does not guess between duplicate names or adopt an old resolution after a newer ambiguous lookup', async () => {
    await persistDiscovery(await queueDiscovery(registration), snapshot);
    const otherWorkspace = { ...workspace, id: '00000000-0000-0000-0000-000000000004' };
    const ambiguous = { ...snapshot, workspaces: [...snapshot.workspaces, { ...snapshot.workspaces[0], workspace: otherWorkspace,
      endpoints: [{ ...endpoint, workspaceId: otherWorkspace.id }] }] };
    const run = await persistDiscovery(await queueDiscovery(registration), ambiguous);
    expect(run.status).toBe('Needs selection');
    expect(run.resolvedEndpointId).toBeNull();
    expect(await resolvedRegistration(registration.id, [run, ...await listDiscoveryRuns()])).toBeUndefined();
  });

  it('does not mark a run successful or publish a canonical pointer when inventory persistence fails', async () => {
    const run = await queueDiscovery();
    state.rejectInventory = true;
    await expect(persistDiscovery(run, snapshot)).rejects.toThrow('Inventory write rejected');
    expect(state.inventory).toHaveLength(0);
    expect(state.runs[0].status).toBe('Queued');
    expect(state.runs[0].snapshotId).toBeNull();
  });

  it('does not resolve a name as unique when another workspace could not be scanned', async () => {
    const run = await persistDiscovery(await queueDiscovery(registration), { ...snapshot, workspaceErrors: [{
      workspace: { ...workspace, id: 'other' }, error: { code: 'HTTP403', message: 'Denied', requestId: null, retryAfterSeconds: null },
    }] });
    expect(run.status).toBe('Incomplete lookup');
    expect(run.resolvedEndpointId).toBeNull();
    expect(await resolvedRegistration(registration.id, [run])).toBeUndefined();
  });

  it('flags missing workspaces after a complete endpoint scan even if capacity metadata is unavailable', async () => {
    await persistDiscovery(await queueDiscovery(), snapshot);
    vi.advanceTimersByTime(1000);
    const run = await updateDiscovery(await queueDiscovery(), { startedAt: new Date().toISOString() });
    const otherWorkspace = { ...workspace, id: '00000000-0000-0000-0000-000000000004', capacityId: 'capacity' };
    const final = await persistDiscovery(run, { ...snapshot, workspaces: [{
      ...snapshot.workspaces[0], workspace: otherWorkspace, endpoints: [{ ...endpoint, workspaceId: otherWorkspace.id }],
      capacityError: { code: 'HTTP403', message: 'Denied', requestId: 'trace', retryAfterSeconds: null },
    }] });
    expect(final.status).toBe('Partial');
    const loaded = await loadDiscoveryInventory([final, ...await listDiscoveryRuns()]);
    expect(loaded?.workspaces.find(item => item.workspace.id === workspace.id)?.observation?.notSeenInLatestFullScan).toBe(true);
    expect(JSON.parse(await discoveryManifest(final)).capacityErrors[0]).toMatchObject({ capacityId: 'capacity', error: { requestId: 'trace' } });
  });

  it('persists versioned domain assignments, catalogs and lookup failures without losing endpoints or old history', async () => {
    const parent = { id: '00000000-0000-0000-0000-000000000010', displayName: 'Finance', description: '', parentDomainId: null };
    const child = { id: '00000000-0000-0000-0000-000000000011', displayName: 'Reporting', description: '', parentDomainId: parent.id };
    const enriched: DiscoverySnapshot = { ...snapshot, domains: [parent, child], domainError: null, workspaces: [{
      ...snapshot.workspaces[0], workspace: { ...workspace, domainId: child.id }, domain: child, domainPath: [parent, child], domainError: null,
    }] };
    const first = await persistDiscovery(await queueDiscovery(), enriched);
    expect((await loadDiscoveryInventory([first]))?.workspaces[0].domainPath).toEqual([parent, child]);
    const failure = { code: 'HTTP403', message: 'Domain.Read.All required', requestId: 'domain-trace', retryAfterSeconds: null };
    const second = await persistDiscovery(await queueDiscovery(), { ...enriched, domains: [], domainError: failure, workspaces: [{
      ...enriched.workspaces[0], domain: null, domainPath: [], domainError: failure,
    }] });
    expect(second.status).toBe('Partial');
    const restored = await loadDiscoveryInventory([second, first]);
    expect(restored?.domainError).toEqual(failure);
    expect(restored?.workspaces[0].workspace.domainId).toBe(child.id);
    expect(restored?.workspaces[0].endpoints).toEqual([endpoint]);
    expect(restored?.workspaces[0].domain).toBeNull();
    expect(JSON.parse(await discoveryManifest(first)).domains).toEqual([parent, child]);
    expect(JSON.parse(await discoveryManifest(second)).domainError.requestId).toBe('domain-trace');
    expect(state.inventory).toHaveLength(1);
  });

  it('rejects persisted domain metadata for a different assignment rather than attaching its name', async () => {
    const domain = { id: '00000000-0000-0000-0000-000000000010', displayName: 'Wrong scope', description: '', parentDomainId: null };
    const run = await persistDiscovery(await queueDiscovery(), { ...snapshot, workspaces: [{
      ...snapshot.workspaces[0], workspace: { ...workspace, domainId: endpoint.id }, domain, domainPath: [domain], domainError: null,
    }] });
    await expect(loadDiscoveryInventory([run])).rejects.toThrow('different workspace assignment');
  });

  it('does not restore a truncated ancestor path as a successful domain hierarchy', async () => {
    const child = { id: '00000000-0000-0000-0000-000000000010', displayName: 'Reporting', description: '', parentDomainId: endpoint.id };
    const run = await persistDiscovery(await queueDiscovery(), { ...snapshot, workspaces: [{
      ...snapshot.workspaces[0], workspace: { ...workspace, domainId: child.id }, domain: child, domainPath: [child], domainError: null,
    }] });
    await expect(loadDiscoveryInventory([run])).rejects.toThrow('hierarchy is inconsistent');
  });
});
