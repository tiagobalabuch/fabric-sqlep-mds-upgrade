import { beforeEach, describe, expect, it, vi } from 'vitest';
import { scanFabric } from './fabric-discovery';
import type { DiscoveryEventDraft } from './discovery-audit';

const api = vi.hoisted(() => ({ workspaces: vi.fn(), endpoints: vi.fn(), capacities: vi.fn(), domains: vi.fn(), audited: vi.fn() }));
vi.mock('@/lib/rayfin-client', () => ({
  getRayfinClient: async () => ({ functions: {
    discoverWorkspaces: { invoke: api.workspaces }, discoverEndpoints: { invoke: api.endpoints }, discoverCapacities: { invoke: api.capacities }, discoverDomains: { invoke: api.domains },
    discoverInventoryPage: { invoke: api.audited },
  } }),
}));

const workspace = { id: '17e76960-6fa5-4347-8144-ba23bda1f79e', displayName: 'Workspace',
  description: '', type: 'Workspace', capacityId: '96f3f0ff-4fe2-4712-b61b-05a456ba9357', capacityRegion: null, tags: [] };
const endpoint = { id: 'df7ad3c9-412a-41a0-97a8-09fd591bc241', displayName: 'Endpoint', workspaceId: workspace.id, tags: null, description: '' };
const capacity = { id: workspace.capacityId, displayName: 'Analytics', sku: 'F16', region: 'West US 3', state: 'Active' };
const denied = { code: 'HTTP403', message: 'Access denied', requestId: 'trace', retryAfterSeconds: null };
const signal = () => new AbortController().signal;

describe('live inventory orchestration', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.capacities.mockResolvedValue({ capacities: [capacity], error: null, continuationToken: null });
    api.domains.mockResolvedValue({ domains: [], error: null, continuationToken: null });
  });

  it('uses the audited server function with fresh invocation IDs and records coverage separately from saving', async () => {
    api.audited.mockImplementation(async ({ operation }) => ({ workspaces: operation === 'workspaces' ? [workspace] : [],
      endpoints: operation === 'endpoints' ? [endpoint] : [], capacities: operation === 'capacities' ? [capacity] : [], domains: [],
      continuationToken: null, error: null }));
    const record = vi.fn<(draft: DiscoveryEventDraft) => Promise<void>>().mockResolvedValue(undefined);
    const result = await scanFabric(vi.fn(), signal(), undefined, { runId: 'run', record });
    expect(api.workspaces).not.toHaveBeenCalled();
    expect(api.audited).toHaveBeenCalledTimes(4);
    expect(new Set(api.audited.mock.calls.map(([request]) => request.callId)).size).toBe(4);
    expect(api.audited).toHaveBeenCalledWith(expect.objectContaining({ runId: 'run', operation: 'endpoints', workspaceId: workspace.id, pageNumber: 1 }), expect.anything());
    expect(result.coverage).toMatchObject({ workspacesReturned: 1, checkedWorkspaces: 1, workspacesWithEndpoints: 1, endpointsReturned: 1 });
    expect(record.mock.calls.map(([draft]) => draft.action)).toContain('collection-completed');
    expect(record.mock.calls.map(([draft]) => draft.action)).not.toContain('inventory-saved');
  });

  it('narrows workspace registration enrichment and includes a verified empty workspace', async () => {
    api.workspaces.mockResolvedValue({ workspaces: [workspace, { ...workspace, id: 'other', displayName: 'Other' }], error: null, continuationToken: null });
    api.endpoints.mockResolvedValue({ endpoints: [], error: null, continuationToken: null });
    const result = await scanFabric(vi.fn(), signal(), { scope: 'workspace', target: workspace.displayName });
    expect(api.endpoints).toHaveBeenCalledTimes(1);
    expect(result.workspaces).toHaveLength(1);
    expect(result.workspaces[0].workspace.id).toBe(workspace.id);
    expect(result.workspaces[0].endpointState).toBe('complete');
  });

  it('uses the parent workspace ID to avoid scanning unrelated workspaces for endpoint enrichment', async () => {
    api.workspaces.mockResolvedValue({ workspaces: [workspace, { ...workspace, id: 'other' }], error: null, continuationToken: null });
    api.endpoints.mockResolvedValue({ endpoints: [endpoint], error: null, continuationToken: null });
    const result = await scanFabric(vi.fn(), signal(), { scope: 'endpoint', target: endpoint.id, workspaceId: workspace.id });
    expect(api.endpoints).toHaveBeenCalledTimes(1);
    expect(result.workspaces[0].endpoints).toEqual([endpoint]);
  });

  it('paginates inventories, deduplicates results and joins shared capacity with one list call', async () => {
    api.workspaces.mockResolvedValueOnce({ workspaces: [workspace], continuationToken: 'next', error: null })
      .mockResolvedValueOnce({ workspaces: [workspace, { ...workspace, id: 'second', displayName: 'Workspace 2' }], continuationToken: null, error: null });
    api.endpoints.mockImplementation(async ({ workspaceId, continuationToken }) => ({
      endpoints: [{ ...endpoint, workspaceId }], continuationToken: workspaceId === workspace.id && !continuationToken ? 'next' : null, error: null,
    }));
    const result = await scanFabric(vi.fn(), signal());
    expect(api.workspaces.mock.calls[1][0]).toEqual({ continuationToken: 'next' });
    expect(api.endpoints).toHaveBeenCalledWith({ workspaceId: workspace.id, continuationToken: 'next' }, expect.anything());
    expect(result.workspaces).toHaveLength(2);
    expect(result.workspaces[0].endpoints).toHaveLength(1);
    expect(result.workspaces.map(item => item.capacity)).toEqual([capacity, capacity]);
    expect(api.capacities).toHaveBeenCalledTimes(1);
    expect(api.capacities.mock.calls[0][0]).toEqual({ continuationToken: '' });
    expect(result.scannedWorkspaces).toBe(2);
    expect(result.completedAt).toBeTruthy();
  });

  it('excludes personal workspaces, staging endpoints and workspaces without remaining endpoints', async () => {
    api.workspaces.mockResolvedValue({ workspaces: [
      workspace, { ...workspace, id: 'empty' }, { ...workspace, id: 'staging' },
      { ...workspace, id: 'personal', type: 'Personal', displayName: 'Localized personal name' },
      { ...workspace, id: 'mine', displayName: ' My Workspace ' },
    ], error: null, continuationToken: null });
    api.endpoints.mockImplementation(async ({ workspaceId }) => ({
      endpoints: workspaceId === 'empty' ? [] : workspaceId === 'staging'
        ? [{ ...endpoint, displayName: 'staginglakehousefordataflows_20260101' }]
        : [endpoint, { ...endpoint, id: 'excluded', displayName: 'StagingLakehouseForDataflows_20260101' }],
      error: null, continuationToken: null,
    }));
    const updates = vi.fn();
    const result = await scanFabric(updates, signal());
    expect(api.endpoints).toHaveBeenCalledTimes(3);
    expect(result.workspaces).toHaveLength(1);
    expect(result.workspaces[0].endpoints).toEqual([endpoint]);
    expect(result.totalWorkspaces).toBe(3);
    expect(result.coverage).toMatchObject({ workspacesReturned: 5, personalExcluded: 2, eligibleWorkspaces: 3, checkedWorkspaces: 3,
      workspacesWithEndpoints: 1, emptyWorkspaces: 1, filteredOnlyWorkspaces: 1, endpointsReturned: 3, endpointsExcluded: 2 });
    expect(result.checkedWorkspaceResults).toHaveLength(3);
    for (const [snapshot] of updates.mock.calls) {
      expect(snapshot.workspaces.every((item: { endpoints: unknown[] }) => item.endpoints.length > 0)).toBe(true);
    }
  });

  it('keeps endpoint scan failures explicit even when the workspace has no returned endpoints', async () => {
    api.workspaces.mockResolvedValue({ workspaces: [workspace, { ...workspace, id: 'second', displayName: 'Workspace 2' }], error: null, continuationToken: null });
    api.endpoints.mockImplementation(async ({ workspaceId }) => workspaceId === workspace.id
      ? { endpoints: [], error: denied, continuationToken: null }
      : { endpoints: [{ ...endpoint, workspaceId }], error: null, continuationToken: null });
    const result = await scanFabric(vi.fn(), signal());
    expect(result.workspaceErrors).toEqual([{ workspace, error: denied }]);
    expect(result.workspaces).toHaveLength(1);
    expect(result.workspaces[0].workspace.id).toBe('second');
  });

  it('does not delay endpoint scanning behind capacity listing and bounds endpoint concurrency to four', async () => {
    const workspaces = Array.from({ length: 12 }, (_, i) => ({ ...workspace, id: `workspace-${i}` }));
    api.workspaces.mockResolvedValue({ workspaces, error: null, continuationToken: null });
    let active = 0;
    let peak = 0;
    api.endpoints.mockImplementation(async ({ workspaceId }) => {
      active++; peak = Math.max(peak, active);
      await Promise.resolve(); active--;
      return { endpoints: [{ ...endpoint, workspaceId }], error: null, continuationToken: null };
    });
    let release!: () => void;
    api.capacities.mockImplementation(() => new Promise(resolve => {
      release = () => resolve({ capacities: [capacity], error: null, continuationToken: null });
    }));
    const scan = scanFabric(vi.fn(), signal());
    await vi.waitFor(() => expect(api.endpoints).toHaveBeenCalledTimes(12));
    release();
    expect((await scan).workspaces).toHaveLength(12);
    expect(peak).toBe(4);
    expect(api.capacities).toHaveBeenCalledTimes(1);
  });

  it('joins subsequent capacity pages and flags assignments missing from the accessible list', async () => {
    api.workspaces.mockResolvedValue({ workspaces: [workspace, { ...workspace, id: 'second', capacityId: 'unlisted' }], error: null, continuationToken: null });
    api.endpoints.mockImplementation(async ({ workspaceId }) => ({ endpoints: [{ ...endpoint, workspaceId }], error: null, continuationToken: null }));
    api.capacities.mockResolvedValueOnce({ capacities: [], error: null, continuationToken: 'next' })
      .mockResolvedValueOnce({ capacities: [capacity], error: null, continuationToken: null });
    const result = await scanFabric(vi.fn(), signal());
    expect(api.capacities.mock.calls[1][0]).toEqual({ continuationToken: 'next' });
    expect(result.workspaces[0].capacity).toEqual(capacity);
    expect(result.workspaces[1].capacityError?.code).toBe('CapacityNotListed');
    expect(result.workspaces[1].workspace.capacityId).toBe('unlisted');
  });

  it('preserves endpoint results on capacity list failure and rejects repeated capacity tokens', async () => {
    api.workspaces.mockResolvedValue({ workspaces: [workspace], error: null, continuationToken: null });
    api.endpoints.mockResolvedValue({ endpoints: [endpoint], error: null, continuationToken: null });
    api.capacities.mockResolvedValueOnce({ capacities: [], error: denied, continuationToken: null });
    const deniedResult = await scanFabric(vi.fn(), signal());
    expect(deniedResult.workspaces[0].endpoints).toEqual([endpoint]);
    expect(deniedResult.workspaces[0].capacityError).toEqual(denied);
    api.capacities.mockResolvedValue({ capacities: [], error: null, continuationToken: 'same' });
    const repeated = await scanFabric(vi.fn(), signal());
    expect(repeated.workspaces[0].capacityError?.message).toContain('repeated');
  });

  it('rejects repeated workspace pagination tokens instead of silently truncating discovery', async () => {
    api.workspaces.mockResolvedValue({ workspaces: [workspace], error: null, continuationToken: 'same' });
    await expect(scanFabric(vi.fn(), signal())).rejects.toThrow('repeated');
    expect(api.endpoints).not.toHaveBeenCalled();
    expect(api.capacities).not.toHaveBeenCalled();
  });

  it('stops issuing requests after cancellation', async () => {
    const controller = new AbortController();
    api.workspaces.mockImplementation(async () => { controller.abort(); return { workspaces: [workspace], error: null, continuationToken: null }; });
    await expect(scanFabric(vi.fn(), controller.signal)).rejects.toThrow();
    expect(api.endpoints).not.toHaveBeenCalled();
    expect(api.capacities).not.toHaveBeenCalled();
  });

  it('scans more than 2,000 workspaces with bounded progress updates and a complete final publication', async () => {
    const workspaces = Array.from({ length: 3001 }, (_, i) => ({ ...workspace, id: `workspace-${i}` }));
    api.workspaces.mockResolvedValueOnce({ workspaces: workspaces.slice(0, 2000), error: null, continuationToken: 'next' })
      .mockResolvedValueOnce({ workspaces: workspaces.slice(2000), error: null, continuationToken: null });
    api.endpoints.mockImplementation(async ({ workspaceId }) => ({
      endpoints: [{ ...endpoint, workspaceId }], error: null, continuationToken: null,
    }));
    const clock = vi.spyOn(Date, 'now').mockReturnValue(0);
    const progress = vi.fn();
    try {
      const result = await scanFabric(progress, signal());
      expect(api.endpoints).toHaveBeenCalledTimes(3001);
      expect(result.workspaces).toHaveLength(3001);
      expect(result.scannedWorkspaces).toBe(3001);
      expect(progress).toHaveBeenCalledTimes(2);
      expect(progress.mock.calls[0][0].workspaces).toHaveLength(0);
      const final = progress.mock.calls[1][0];
      expect(final.completedAt).toBeTruthy();
      expect(final.workspaces).toHaveLength(3001);
      expect(final.workspaces.every((item: { capacity: unknown }) => item.capacity === capacity)).toBe(true);
    } finally {
      clock.mockRestore();
    }
  });

  it('joins paginated domains by ID, resolves shared ancestors once per scan and never expands workspace access', async () => {
    const parent = { id: capacity.id, displayName: 'Finance', description: '', parentDomainId: null };
    const child = { id: endpoint.id, displayName: 'Reporting', description: '', parentDomainId: parent.id };
    api.workspaces.mockResolvedValue({ workspaces: [ { ...workspace, domainId: child.id },
      { ...workspace, id: 'second', domainId: child.id } ], error: null, continuationToken: null });
    api.endpoints.mockImplementation(async ({ workspaceId }) => ({ endpoints: [{ ...endpoint, workspaceId }], error: null, continuationToken: null }));
    api.domains.mockResolvedValueOnce({ domains: [child], error: null, continuationToken: 'next' })
      .mockResolvedValueOnce({ domains: [parent, { ...parent, id: workspace.id, displayName: 'Unrelated domain' }], error: null, continuationToken: null });
    const result = await scanFabric(vi.fn(), signal());
    expect(api.domains.mock.calls.map(call => call[0])).toEqual([{ continuationToken: '' }, { continuationToken: 'next' }]);
    expect(result.workspaces).toHaveLength(2);
    expect(result.workspaces.map(item => item.domainPath)).toEqual([[parent, child], [parent, child]]);
    expect(result.workspaces.every(item => item.domainError === null)).toBe(true);
    expect(result.domains).toHaveLength(3);
  });

  it('retains endpoints and assignment IDs on domain permission failure or repeated tokens', async () => {
    api.workspaces.mockResolvedValue({ workspaces: [{ ...workspace, domainId: endpoint.id }], error: null, continuationToken: null });
    api.endpoints.mockResolvedValue({ endpoints: [endpoint], error: null, continuationToken: null });
    api.domains.mockResolvedValueOnce({ domains: [], error: denied, continuationToken: null });
    const result = await scanFabric(vi.fn(), signal());
    expect(result.workspaces[0]).toMatchObject({ endpoints: [endpoint], workspace: { domainId: endpoint.id }, domain: null, domainError: denied });
    expect(result.domainError).toEqual(denied);
    api.domains.mockResolvedValue({ domains: [], error: null, continuationToken: 'same' });
    const repeated = await scanFabric(vi.fn(), signal());
    expect(repeated.domainError?.message).toContain('repeated');
    expect(repeated.workspaces[0].workspace.domainId).toBe(endpoint.id);
  });

  it('continues endpoint discovery while the shared domain catalog is still pending', async () => {
    let finishDomains!: (value: { domains: []; error: null; continuationToken: null }) => void;
    api.workspaces.mockResolvedValue({ workspaces: [workspace], error: null, continuationToken: null });
    api.domains.mockReturnValueOnce(new Promise(resolve => { finishDomains = resolve; }));
    api.endpoints.mockResolvedValue({ endpoints: [endpoint], error: null, continuationToken: null });
    const publish = vi.fn();
    const scan = scanFabric(publish, signal());
    await vi.waitFor(() => expect(api.endpoints).toHaveBeenCalledOnce());
    expect(api.endpoints).toHaveBeenCalledOnce();
    expect(api.domains).toHaveBeenCalledOnce();
    finishDomains({ domains: [], error: null, continuationToken: null });
    expect((await scan).workspaces[0].endpoints).toEqual([endpoint]);
  });

  it.each(['cycle', 'missing parent'])('surfaces an invalid domain hierarchy instead of inventing ancestors (%s)', async finding => {
    const domain = { id: endpoint.id, displayName: 'Reporting', description: '', parentDomainId: finding === 'cycle' ? endpoint.id : capacity.id };
    api.workspaces.mockResolvedValue({ workspaces: [{ ...workspace, domainId: domain.id }], error: null, continuationToken: null });
    api.endpoints.mockResolvedValue({ endpoints: [endpoint], error: null, continuationToken: null });
    api.domains.mockResolvedValue({ domains: [domain], error: null, continuationToken: null });
    const result = await scanFabric(vi.fn(), signal());
    expect(result.workspaces[0].domainPath).toEqual([domain]);
    expect(result.workspaces[0].domainError?.code).toBe(finding === 'cycle' ? 'DomainHierarchyInvalid' : 'DomainNotListed');
  });
});
