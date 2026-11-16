import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { DiscoveryRun, MigrationRecord } from '@rayfin-app/shared';
import { archiveDiscoveryRun, discoveryManifest, getDiscoveryRun, initialHistoryFilter, listDiscoveryPage, type DiscoveryHistoryFilter } from '@/services/discovery-store';
import { Identifier, RelativeTime, StatePill } from './MetadataPresentation';
import { CursorPagination } from './InventoryNavigation';
import type { WorkspaceInventory } from '@/services/fabric-discovery';

export interface DiscoveryFocus { id: string; revision: number }
const control = 'min-h-control min-w-0 rounded-lg border border-border bg-card px-300 py-200 text-200';
const action = 'min-h-control rounded-lg px-200 text-left text-primary hover:bg-accent disabled:opacity-50';

export function DiscoveryHistory({ runs, records, onRetry, focus, workspaces = [] }: {
  runs: DiscoveryRun[]; records: MigrationRecord[]; onRetry(record?: MigrationRecord): void;
  focus?: DiscoveryFocus; workspaces?: WorkspaceInventory[];
}) {
  const [filter, setFilter] = useState(initialHistoryFilter);
  const [navigation, setNavigation] = useState<{ cursor?: string; previous: (string | undefined)[] }>({ previous: [] });
  const [consumedFocus, setConsumedFocus] = useState(0);
  const [revision, setRevision] = useState(0);
  const [saving, setSaving] = useState('');
  const [actionError, setActionError] = useState('');
  const requestedSource = focus && consumedFocus !== focus.revision ? focus : undefined;
  const key = JSON.stringify([filter, navigation.cursor, requestedSource, revision, runs.map(run => [run.id, run.status, run.finishedAt, run.archivedAt])]);
  const [response, setResponse] = useState<{ key: string; items: DiscoveryRun[]; next?: string; error: string }>({ key: '', items: [], error: '' });
  const pending = response.key !== key;
  const items = pending ? [] : response.items;
  const list = useRef<HTMLUListElement>(null);
  const appliedFocus = useRef<DiscoveryFocus | undefined>(undefined);
  useEffect(() => {
    let active = true;
    const load = requestedSource
      ? getDiscoveryRun(requestedSource.id).then(run => {
        if (!run) throw new Error('This source run is not available to the signed-in user.');
        return { items: [run], hasNextPage: false, endCursor: undefined };
      })
      : listDiscoveryPage(filter, navigation.cursor);
    load.then(result => {
      if (active) setResponse({ key, items: result.items, next: result.hasNextPage ? result.endCursor ?? undefined : undefined, error: '' });
    }).catch(cause => {
      if (active) setResponse({ key, items: [], error: `Could not load discovery history. ${cause instanceof Error ? cause.message : 'Check the data service and retry.'}` });
    });
    return () => { active = false; };
  }, [key, filter, navigation.cursor, requestedSource]);
  useEffect(() => {
    if (pending || !requestedSource || appliedFocus.current?.revision === requestedSource.revision && appliedFocus.current.id === requestedSource.id) return;
    const target = Array.from(list.current?.children ?? []).find(element => element.getAttribute('data-run-id') === requestedSource.id);
    if (target instanceof HTMLElement) { target.focus(); appliedFocus.current = requestedSource; }
  }, [pending, requestedSource, response]);

  function changeFilter(patch: Partial<DiscoveryHistoryFilter>) {
    setFilter(current => ({ ...current, ...patch })); setNavigation({ previous: [] });
    setConsumedFocus(focus?.revision ?? 0);
  }
  async function archive(run: DiscoveryRun) {
    setSaving(run.id); setActionError('');
    try { await archiveDiscoveryRun(run.id, !run.archivedAt); setRevision(value => value + 1); }
    catch (cause) { setActionError(`Could not change archive state. ${cause instanceof Error ? cause.message : 'Check the data service and retry.'}`); }
    finally { setSaving(''); }
  }
  async function download(run: DiscoveryRun) {
    try {
      const manifest: unknown = JSON.parse(await discoveryManifest(run));
      const url = URL.createObjectURL(new Blob([JSON.stringify({ run, manifest }, null, 2)], { type: 'application/json' }));
      const link = document.createElement('a'); link.href = url; link.download = `discovery-${run.id}.json`; link.click(); URL.revokeObjectURL(url);
      setActionError('');
    } catch (cause) { setActionError(`Could not export this discovery. ${cause instanceof Error ? cause.message : 'Check saved history and retry.'}`); }
  }
  return <section aria-labelledby="discovery-history-heading" className="min-w-0 rounded-2xl border border-border bg-card p-400">
    <h2 id="discovery-history-heading" className="text-400 font-semibold">Run history</h2>
    <p className="mt-100 text-200 text-metadata-foreground">Newest first. Archived runs remain available through source-run links.</p>
    {requestedSource && <p className="mt-300 text-200">Showing the selected source run, including archived history. <button className={action} onClick={() => { setConsumedFocus(focus?.revision ?? 0); setNavigation({ previous: [] }); }}>Show all runs</button></p>}
    <div role="group" aria-label="Discovery history filters" className="mt-300 flex flex-wrap items-end gap-200">
      <label className="min-w-0 w-full text-200 sm:w-80 sm:max-w-[420px]">Search<input aria-label="Search discovery history" className={`${control} w-full`} value={filter.query} onChange={event => changeFilter({ query: event.target.value })} placeholder="Target, message, or run ID" /></label>
      <label className="text-200">Status<select aria-label="Discovery status" className={control} value={filter.status} onChange={event => changeFilter({ status: event.target.value })}>{['all', 'Queued', 'Running', 'Completed', 'Partial', 'Failed', 'Cancelled', 'Not found', 'Needs selection', 'Incomplete lookup'].map(value => <option key={value} value={value}>{value === 'all' ? 'All statuses' : value}</option>)}</select></label>
      <label className="text-200">Scope<select aria-label="Discovery scope" className={control} value={filter.scope} onChange={event => changeFilter({ scope: event.target.value })}><option value="all">All scopes</option><option value="environment">Environment</option><option value="workspace">Workspace</option><option value="endpoint">SQL endpoint</option></select></label>
      <label className="min-w-0 text-200">Workspace<select aria-label="Discovery workspace" className={`${control} max-w-56`} value={filter.workspaceId} onChange={event => changeFilter({ workspaceId: event.target.value })}><option value="all">All workspaces</option>{workspaces.map(item => <option key={item.workspace.id} value={item.workspace.id}>{item.workspace.displayName}</option>)}</select></label>
      <label className="text-200">From (UTC)<input type="date" aria-label="Discovery from date" className={control} value={filter.from} onChange={event => changeFilter({ from: event.target.value })} /></label>
      <label className="text-200">Through (UTC)<input type="date" aria-label="Discovery through date" className={control} value={filter.to} onChange={event => changeFilter({ to: event.target.value })} /></label>
      <label className="text-200">History<select aria-label="Discovery archive filter" className={control} value={filter.archive} onChange={event => changeFilter({ archive: event.target.value === 'archived' ? 'archived' : event.target.value === 'all' ? 'all' : 'current' })}><option value="current">Not archived</option><option value="archived">Archived</option><option value="all">All history</option></select></label>
      <button className={action} disabled={!requestedSource && JSON.stringify(filter) === JSON.stringify(initialHistoryFilter)} onClick={() => changeFilter(initialHistoryFilter)}>Reset filters</button>
    </div>
    {(actionError || (!pending && response.error)) && <p role="alert" className="mt-300 text-warning">{actionError || response.error}    <button className={action} onClick={() => { setActionError(''); setRevision(value => value + 1); }}>Reload history</button></p>}
    {pending && <p role="status" className="mt-300 text-metadata-foreground">Loading discovery history...</p>}
    {!pending && !response.error && !items.length && <p className="mt-300 text-metadata-foreground">No discovery runs match these filters.</p>}
    <ul ref={list} aria-label="Discovery runs" className="mt-300 divide-y divide-border">
      {items.map(run => <li key={run.id} tabIndex={-1} data-run-id={run.id} aria-label={`Discovery run ${run.id}`} className={`min-w-0 rounded-lg py-200 ${requestedSource?.id === run.id ? 'bg-accent ring-1 ring-primary/30' : ''}`}>
        <details className="group min-w-0">
          <summary className="flex min-h-control cursor-pointer list-none flex-wrap items-center gap-300 rounded-lg px-200 py-200 hover:bg-muted [&::-webkit-details-marker]:hidden">
            <ChevronDown aria-hidden="true" className="icon-size-200 shrink-0 transition-transform group-open:rotate-180" />
            <span className="min-w-0 flex-1 basis-48 break-words font-medium">{run.scope === 'environment' ? 'Environment discovery' : `${run.scope === 'workspace' ? 'Workspace' : 'SQL endpoint'} enrichment`}{run.target && <span className="block text-200 font-normal text-metadata-foreground">{run.target}</span>}</span>
            <StatePill tone={run.status === 'Completed' ? 'success' : ['Queued', 'Running'].includes(run.status) ? 'info' : run.status === 'Failed' ? 'danger' : 'warning'}>{run.status}</StatePill>
            <span className="text-200 text-metadata-foreground">{run.workspaceCount} workspaces · {run.endpointCount} endpoints</span><RelativeTime value={run.queuedAt} />
            {run.archivedAt && <span className="text-200 text-metadata-foreground">Archived</span>}
          </summary>
          <div className="space-y-200 border-t border-border px-300 py-300 text-200">
            <Identifier label="discovery run ID" value={run.id} />
            <p>{run.added} new, {run.changed} updated, {run.unchanged} unchanged workspaces</p>
            {run.workspaceFailures > 0 && <p className="text-warning">{run.workspaceFailures} workspace scans failed. Export the source run for request references.</p>}
            {run.message && <p className="break-words text-metadata-foreground">{run.message}</p>}
            <div className="flex flex-wrap gap-200">
              {run.snapshotId && <button className={action} onClick={() => void download(run)}>Export run</button>}
              {!['Queued', 'Running'].includes(run.status) && <>
                <button className={action} disabled={Boolean(run.registrationId && !records.some(record => record.id === run.registrationId))}
                  onClick={() => onRetry(records.find(record => record.id === run.registrationId))}>Discover again</button>
                <button className={action} disabled={Boolean(saving)} onClick={() => void archive(run)}>{saving === run.id ? 'Saving...' : run.archivedAt ? 'Restore run' : 'Archive run'}</button>
              </>}
            </div>
          </div>
        </details>
      </li>)}
    </ul>
    {!requestedSource && <CursorPagination label="Discovery history" noun="runs" page={navigation.previous.length} count={items.length} pending={pending} hasNext={!pending && Boolean(response.next)}
      onFirst={() => setNavigation({ previous: [] })}
      onPrevious={() => setNavigation(current => ({ cursor: current.previous.at(-1), previous: current.previous.slice(0, -1) }))}
      onNext={() => { if (response.next) setNavigation(current => ({ cursor: response.next, previous: [...current.previous, current.cursor] })); }} />}
  </section>;
}
