import { useCallback, useEffect, useRef, useState } from 'react';
import type { DiscoveryRun, MigrationRecord } from '@rayfin-app/shared';
import { scanFabric, type DiscoverySnapshot } from '@/services/fabric-discovery';
import { getDiscoveryRun, listDiscoveryContext, loadDiscoveryInventory, persistDiscovery, queueDiscovery, updateDiscovery } from '@/services/discovery-store';
import { reconcileDiscoveryIssues } from '@/services/discovery-issues';

export interface DiscoveryController {
  snapshot?: DiscoverySnapshot;
  progress?: DiscoverySnapshot;
  runs: DiscoveryRun[];
  running: boolean;
  loading: boolean;
  error: string;
  revision?: number;
  enqueue(record?: MigrationRecord): Promise<void>;
  stop(): void;
  reload(): Promise<void>;
}

export function usePersistentDiscovery(): DiscoveryController {
  const [snapshot, setSnapshot] = useState<DiscoverySnapshot>();
  const [progress, setProgress] = useState<DiscoverySnapshot>();
  const [runs, setRuns] = useState<DiscoveryRun[]>([]);
  const [running, setRunning] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const mounted = useRef(false);
  const working = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const stopped = useRef(false);
  const halted = useRef(false);

  const reload = useCallback(async () => {
    const savedRuns = await listDiscoveryContext();
    const inventory = await loadDiscoveryInventory(savedRuns);
    if (mounted.current) { setRuns(savedRuns); setSnapshot(inventory); }
    await reconcileDiscoveryIssues(inventory, savedRuns);
    if (mounted.current) setRevision(value => value + 1);
  }, []);

  useEffect(() => {
    mounted.current = true;
    reload().catch(cause => {
      if (mounted.current) setError(`Could not load persisted discovery. ${message(cause)}`);
    }).finally(() => { if (mounted.current) setLoading(false); });
    return () => { mounted.current = false; controller.current?.abort(); };
  }, [reload]);

  useEffect(() => {
    if (loading || working.current || halted.current) return;
    const next = [...runs].reverse().find(run => run.status === 'Queued' || run.status === 'Running');
    if (!next) return;
    working.current = true;
    const active = new AbortController();
    controller.current = active; stopped.current = false;
    async function execute() {
      if (active.signal.aborted) return;
      setRunning(true); setError(''); setProgress(undefined);
      let run = next!;
      let latest: DiscoverySnapshot | undefined;
      let persisting = false;
      try {
        const fresh = await getDiscoveryRun(run.id);
        if (!fresh || !['Queued', 'Running'].includes(fresh.status)) return;
        run = fresh;
        run = await updateDiscovery(run, { status: 'Running', startedAt: run.startedAt || new Date().toISOString(), message: '' });
        if (mounted.current) setRuns(current => current.map(item => item.id === run.id ? run : item));
        const result = await scanFabric(value => {
          latest = value;
          if (mounted.current) setProgress(value);
        }, active.signal, { scope: run.scope === 'workspace' ? 'workspace' : run.scope === 'endpoint' ? 'endpoint' : 'environment',
          target: run.target, workspaceId: run.workspaceId });
        persisting = true;
        await persistDiscovery(run, result, stopped.current);
      } catch (cause) {
        if (active.signal.aborted && !stopped.current) return;
        if (persisting) {
          halted.current = true;
          if (mounted.current) setError(`Discovery result could not be saved; its outcome is uncertain. Reload saved discovery before retrying. ${message(cause)}`);
          return;
        }
        try {
          if (latest) await persistDiscovery(run, latest, stopped.current);
          await updateDiscovery(run, { status: stopped.current ? 'Cancelled' : 'Failed', finishedAt: new Date().toISOString(),
            message: stopped.current ? 'Stopped by user; saved inventory remains available.' : message(cause).slice(0, 2000) });
        } catch (saveError) {
          halted.current = true;
          if (mounted.current) setError(`Discovery result could not be saved; its outcome is uncertain. Reload before retrying. ${message(saveError)}`);
          return;
        }
        if (mounted.current && !stopped.current) setError(`Discovery failed. Saved inventory was retained. ${message(cause)}`);
      } finally {
        working.current = false;
        if (mounted.current) {
          controller.current = null; setRunning(false); setProgress(undefined);
          try { await reload(); }
          catch (cause) { setError(`Could not reload persisted discovery. ${message(cause)}`); }
        }
      }
    }
    // Web Locks serialize app tabs. Durable queued/running runs resume after reopening.
    const task = navigator.locks
      ? navigator.locks.request('syncshift-discovery', { signal: active.signal }, execute)
      : execute();
    task.catch(cause => {
      working.current = false;
      if (mounted.current && !active.signal.aborted) setError(`Discovery worker failed. ${message(cause)}`);
    });
  }, [runs, loading, reload]);

  async function enqueue(record?: MigrationRecord) {
    try {
      const run = await queueDiscovery(record);
      if (mounted.current) {
        halted.current = false;
        setRuns(current => [run, ...current.filter(item => item.id !== run.id)].sort((a, b) => b.queuedAt.localeCompare(a.queuedAt)));
        setError('');
      }
    } catch (cause) {
      if (mounted.current) setError(`Could not queue discovery. ${message(cause)}`);
      throw cause;
    }
  }
  function stop() {
    stopped.current = true;
    controller.current?.abort();
  }
  return { snapshot, progress, runs, running, loading, error, revision, enqueue, stop,
    reload: async () => { halted.current = false; await reload(); if (mounted.current) setError(''); } };
}

function message(cause: unknown) {
  return cause instanceof Error ? cause.message : 'Unexpected discovery failure. Retry after checking service access.';
}
