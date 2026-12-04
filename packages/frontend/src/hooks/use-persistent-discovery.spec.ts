import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DiscoveryRun } from '@rayfin-app/shared';
import { usePersistentDiscovery } from './use-persistent-discovery';
import { scanFabric, type DiscoverySnapshot } from '@/services/fabric-discovery';
import { persistDiscovery } from '@/services/discovery-store';

const state = vi.hoisted(() => ({ runs: [] as DiscoveryRun[] }));
vi.mock('@/services/discovery-store', () => ({
  listDiscoveryContext: async () => state.runs.map(run => ({ ...run })),
  getDiscoveryRun: async (id: string) => state.runs.find(run => run.id === id),
  loadDiscoveryInventory: async () => undefined,
  updateDiscovery: async (run: DiscoveryRun, patch: Partial<DiscoveryRun>) => {
    const updated = { ...run, ...patch }; state.runs = state.runs.map(row => row.id === run.id ? updated : row); return updated;
  },
  persistDiscovery: vi.fn(async (run: DiscoveryRun) => {
    const updated = { ...run, status: 'Completed' }; state.runs = state.runs.map(row => row.id === run.id ? updated : row); return updated;
  }),
  queueDiscovery: vi.fn(),
}));
vi.mock('@/services/discovery-issues', () => ({ reconcileDiscoveryIssues: vi.fn(async () => {}) }));
vi.mock('@/services/discovery-audit', () => ({
  recordDiscoveryEvent: vi.fn(async () => {}),
  discoveryAuditWriter: (runId: string) => ({ runId, record: vi.fn(async () => {}) }),
}));
vi.mock('@/services/fabric-discovery', () => ({ scanFabric: vi.fn() }));
const empty: DiscoverySnapshot = { startedAt: '2026-11-14T10:00:00Z', completedAt: '2026-11-14T10:01:00Z',
  scannedWorkspaces: 0, totalWorkspaces: 0, workspaceErrors: [], workspaces: [] };
const run: DiscoveryRun = { id: 'run', scope: 'workspace', target: 'Workspace', registrationId: 'registration', workspaceId: null,
  resolvedEndpointId: null, status: 'Running', queuedAt: '2026-11-14T10:00:00Z', startedAt: '2026-11-14T10:00:00Z',
  finishedAt: '', message: '', scannedWorkspaces: 0, totalWorkspaces: 0, workspaceCount: 0, endpointCount: 0, workspaceFailures: 0,
  added: 0, changed: 0, unchanged: 0, snapshotId: null, chunkCount: 0, owner_id: 'owner' };

describe('durable browser discovery worker', () => {
  beforeEach(() => {
    vi.clearAllMocks(); state.runs = [{ ...run }];
    vi.mocked(scanFabric).mockImplementation(async publish => { publish(empty); return empty; });
  });

  it('resumes an interrupted durable run on mount and keeps its original run identity', async () => {
    const { result, unmount } = renderHook(() => usePersistentDiscovery());
    await waitFor(() => expect(result.current.runs[0]?.status).toBe('Completed'));
    expect(scanFabric).toHaveBeenCalledWith(expect.any(Function), expect.any(AbortSignal), { scope: 'workspace', target: 'Workspace', workspaceId: null },
      expect.objectContaining({ runId: run.id }));
    expect(persistDiscovery).toHaveBeenCalledWith(expect.objectContaining({ id: run.id, startedAt: run.startedAt }), empty, false);
    expect(scanFabric).toHaveBeenCalledTimes(1);
    unmount();
  });

  it('pauses on an uncertain persistence failure rather than automatically rerunning discovery forever', async () => {
    vi.mocked(persistDiscovery).mockRejectedValueOnce(new Error('Data offline'));
    const { result, unmount } = renderHook(() => usePersistentDiscovery());
    await waitFor(() => expect(result.current.error).toContain('outcome is uncertain'));
    expect(result.current.error).toContain('Data offline');
    expect(result.current.runs[0].status).toBe('Running');
    expect(scanFabric).toHaveBeenCalledTimes(1);
    expect(persistDiscovery).toHaveBeenCalledTimes(1);
    unmount();
  });

  it('stops without claiming completion and retains an explicit cancelled task', async () => {
    vi.mocked(scanFabric).mockImplementationOnce(async (publish, signal) => {
      publish({ ...empty, completedAt: null });
      return new Promise((_, reject) => signal.addEventListener('abort', () => reject(new DOMException('Stopped', 'AbortError')), { once: true }));
    });
    const { result, unmount } = renderHook(() => usePersistentDiscovery());
    await waitFor(() => expect(result.current.running).toBe(true));
    await waitFor(() => expect(scanFabric).toHaveBeenCalledTimes(1));
    act(() => result.current.stop());
    await waitFor(() => expect(result.current.runs[0]?.status).toBe('Cancelled'));
    expect(persistDiscovery).toHaveBeenCalledWith(expect.objectContaining({ id: run.id }), expect.objectContaining({ completedAt: null }), true);
    unmount();
  });
});
