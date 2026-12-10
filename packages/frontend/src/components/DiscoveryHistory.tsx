import { useEffect, useRef, useState } from 'react';
import { Archive, ArchiveRestore, ChevronDown, Download, Ellipsis, Radar, X } from 'lucide-react';
import type { DiscoveryRun, MigrationRecord } from '@rayfin-app/shared';
import { archiveDiscoveryRun, discoveryManifest, getDiscoveryRun, initialHistoryFilter, listDiscoveryPage, type DiscoveryHistoryFilter } from '@/services/discovery-store';
import { Identifier, StatePill } from './MetadataPresentation';
import { CursorPagination } from './InventoryNavigation';
import type { WorkspaceInventory } from '@/services/fabric-discovery';
import { discoveryRunReason, discoveryRunTitle } from '@/lib/discovery-issues';
import { exportDiscoveryEvents } from '@/services/discovery-audit';
import { DiscoveryRunAudit } from './DiscoveryRunAudit';

export interface DiscoveryFocus { id: string; revision: number }
const control = 'min-h-control min-w-0 rounded-lg border border-border bg-card px-300 py-200 text-200';
const action = 'inline-flex min-h-control items-center justify-center gap-200 rounded-lg px-200 text-left text-primary hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50';
const runAction = `${action} border border-border bg-card text-200`;

export function DiscoveryHistory({ runs, records, onRetry, focus, workspaces = [], totalCount, findingsRunId, onFindings }: {
  runs: DiscoveryRun[]; records: MigrationRecord[]; onRetry(record?: MigrationRecord, retryOf?: string): void;
  focus?: DiscoveryFocus; workspaces?: WorkspaceInventory[]; totalCount?: number;
  findingsRunId?: string; onFindings?(): void;
}) {
  const [filter, setFilter] = useState(initialHistoryFilter);
  const [navigation, setNavigation] = useState<{ cursor?: string; previous: (string | undefined)[] }>({ previous: [] });
  const [consumedFocus, setConsumedFocus] = useState(0);
  const [revision, setRevision] = useState(0);
  const [saving, setSaving] = useState('');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [actionError, setActionError] = useState('');
  const [archiveFeedback, setArchiveFeedback] = useState<DiscoveryRun>();
  const requestedSource = focus && consumedFocus !== focus.revision ? focus : undefined;
  const context = JSON.stringify([filter, navigation.cursor, requestedSource]);
  const key = JSON.stringify([context, revision, runs.map(run => [run.id, run.status, run.finishedAt, run.archivedAt])]);
  const [response, setResponse] = useState<{ key: string; context: string; items: DiscoveryRun[]; next?: string; error: string }>({ key: '', context: '', items: [], error: '' });
  const pending = response.key !== key;
  const items = response.context === context ? response.items : [];
  const list = useRef<HTMLUListElement>(null);
  const dateRange = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && dateRange.current && !dateRange.current.contains(event.target)) dateRange.current.open = false;
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, []);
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
      if (active) setResponse({ key, context, items: result.items, next: result.hasNextPage ? result.endCursor ?? undefined : undefined, error: '' });
    }).catch(cause => {
      if (active) setResponse({ key, context, items: [], error: `Could not load discovery history. ${cause instanceof Error ? cause.message : 'Check the data service and retry.'}` });
    });
    return () => { active = false; };
  }, [key, context, filter, navigation.cursor, requestedSource]);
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
    try { const updated = await archiveDiscoveryRun(run.id, !run.archivedAt); setArchiveFeedback(updated); setRevision(value => value + 1); }
    catch (cause) { setActionError(`Could not change archive state. ${cause instanceof Error ? cause.message : 'Check the data service and retry.'}`); }
    finally { setSaving(''); }
  }
  async function download(run: DiscoveryRun) {
    try {
      const manifest: unknown = run.snapshotId ? JSON.parse(await discoveryManifest(run)) : null;
      const audit = await exportDiscoveryEvents(run);
      const url = URL.createObjectURL(new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), run,
        manifestStatus: run.snapshotId ? 'saved' : 'not-recorded', manifest, audit }, null, 2)], { type: 'application/json' }));
      const link = document.createElement('a'); link.href = url; link.download = `discovery-${run.id}.json`; link.click(); URL.revokeObjectURL(url);
      setActionError('');
    } catch (cause) { setActionError(`Could not export this discovery. ${cause instanceof Error ? cause.message : 'Check saved history and retry.'}`); }
  }
  return <section aria-label="Run history" className="min-w-0 rounded-2xl border border-border bg-card p-400">
    <div className="flex flex-wrap items-center justify-between gap-200 text-200">
      {requestedSource ? <div className="inline-flex max-w-full flex-wrap items-center gap-200 rounded-lg border border-primary/20 bg-accent px-200">
        <span title={requestedSource.id}>Source run: {requestedSource.id.slice(0, 8)}...</span>
        <button className={action} aria-label="Clear source run filter" onClick={() => { setConsumedFocus(focus?.revision ?? 0); setNavigation({ previous: [] }); }}><X aria-hidden="true" className="icon-size-200" /></button>
      </div> : <span className="text-metadata-foreground">Newest first</span>}
      {!pending && !response.error && <p role="status" aria-label="History result count" className="text-metadata-foreground">
        {requestedSource ? `${items.length} source run${items.length === 1 ? '' : 's'} shown` : `${items.length} run${items.length === 1 ? '' : 's'} on this page`}
        {totalCount !== undefined && ` · ${totalCount.toLocaleString()} saved runs (including archives)`}
      </p>}
    </div>
    {requestedSource && <p id="source-run-filter-hint" className="mt-200 text-200 text-metadata-foreground">Other filters are paused while viewing this source run, including archived history. Clear the source run filter to restore them.</p>}
    <fieldset disabled={Boolean(requestedSource)} aria-describedby={requestedSource ? 'source-run-filter-hint' : undefined}
      aria-label="Discovery history filters" className="discovery-history-filters mt-300 grid min-w-0 items-end gap-200 disabled:opacity-60">
      <label className="grid min-w-0 gap-100 text-200">Search<input aria-label="Search discovery history" className={`${control} w-full`} value={requestedSource ? '' : filter.query} onChange={event => changeFilter({ query: event.target.value })} placeholder="Target, message, or run ID" /></label>
      <label className="grid min-w-0 gap-100 text-200">Status<select aria-label="Discovery status" className={control} value={requestedSource ? 'all' : filter.status} onChange={event => changeFilter({ status: event.target.value })}>{['all', 'Queued', 'Running', 'Completed', 'Partial', 'Failed', 'Cancelled', 'Not found', 'Needs selection', 'Incomplete lookup'].map(value => <option key={value} value={value}>{value === 'all' ? 'All statuses' : value}</option>)}</select></label>
      <label className="grid min-w-0 gap-100 text-200">Scope<select aria-label="Discovery scope" className={control} value={requestedSource ? 'all' : filter.scope} onChange={event => changeFilter({ scope: event.target.value })}><option value="all">All scopes</option><option value="environment">Environment</option><option value="workspace">Workspace</option><option value="endpoint">SQL endpoint</option></select></label>
      <label className="grid min-w-0 gap-100 text-200">Workspace<select aria-label="Discovery workspace" className={control} value={requestedSource ? 'all' : filter.workspaceId} onChange={event => changeFilter({ workspaceId: event.target.value })}><option value="all">All workspaces</option>{workspaces.map(item => <option key={item.workspace.id} value={item.workspace.id}>{item.workspace.displayName}</option>)}</select></label>
      <label className="grid min-w-0 gap-100 text-200">History<select aria-label="Discovery archive filter" className={control} value={requestedSource ? 'all' : filter.archive} onChange={event => changeFilter({ archive: event.target.value === 'archived' ? 'archived' : event.target.value === 'all' ? 'all' : 'current' })}><option value="current">Not archived</option><option value="archived">Archived</option><option value="all">All history</option></select></label>
      <div className="min-w-0"><span className="mb-100 block text-200">Date range</span><details ref={dateRange} className="relative" onKeyDown={event => {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); event.currentTarget.open = false; event.currentTarget.querySelector('summary')?.focus(); }
      }}>
        <summary className={`${control} flex cursor-pointer list-none items-center justify-between gap-200 [&::-webkit-details-marker]:hidden`}>{!requestedSource && (filter.from || filter.to) ? 'Custom dates' : 'All time'}<ChevronDown aria-hidden="true" className="icon-size-200 shrink-0" /></summary>
        <div className="discovery-date-range absolute right-0 top-full z-20 mt-100 grid gap-200 rounded-xl border border-border bg-popover p-300 shadow-lg">
          <label className="grid min-w-0 gap-100 text-200">From (UTC)<input type="date" aria-label="Discovery from date" className={control} value={requestedSource ? '' : filter.from} onChange={event => changeFilter({ from: event.target.value })} /></label>
          <label className="grid min-w-0 gap-100 text-200">Through (UTC)<input type="date" aria-label="Discovery through date" className={control} value={requestedSource ? '' : filter.to} onChange={event => changeFilter({ to: event.target.value })} /></label>
          <p className="text-200 text-metadata-foreground">Includes both UTC dates.</p>
          <button className={action} disabled={Boolean(requestedSource) || !filter.from && !filter.to} onClick={() => changeFilter({ from: '', to: '' })}>Clear dates</button>
        </div>
      </details></div>
    </fieldset>
    {!requestedSource && JSON.stringify(filter) !== JSON.stringify(initialHistoryFilter) && <button className={`${action} mt-200 text-200`} onClick={() => changeFilter(initialHistoryFilter)}>Reset filters</button>}
    {archiveFeedback && <div role="status" className="mt-300 flex flex-wrap items-center gap-200 text-200"><span>{archiveFeedback.archivedAt ? 'Run archived.' : 'Run restored.'}</span>
      <button className={action} disabled={Boolean(saving)} onClick={() => void archive(archiveFeedback)}>Undo</button>
    </div>}
    {(actionError || (!pending && response.error)) && <p role="alert" className="mt-300 text-warning">{actionError || response.error}    <button className={action} onClick={() => { setActionError(''); setRevision(value => value + 1); }}>Reload history</button></p>}
    {pending && <p role="status" className="mt-300 text-metadata-foreground">Loading discovery history...</p>}
    {!pending && !response.error && !items.length && <p className="mt-300 text-metadata-foreground">No discovery runs match these filters.</p>}
    <ul ref={list} aria-label="Discovery runs" className="mt-300 divide-y divide-border">
      {items.map(run => {
        const workspace = workspaces.find(item => item.workspace.id === run.workspaceId);
        const endpoint = workspace?.endpoints.find(item => item.id === run.resolvedEndpointId);
        const record = records.find(item => item.id === run.registrationId);
        const repeatBlocked = run.scope !== 'environment' && !record;
        return <li key={run.id} tabIndex={-1} data-run-id={run.id} aria-label={`Discovery run ${run.id}`} className={`min-w-0 rounded-lg py-200 ${requestedSource?.id === run.id ? 'bg-accent ring-1 ring-primary/30' : ''}`}>
        <details className="group min-w-0" open={expanded.has(run.id)} onToggle={event => {
          const open = event.currentTarget.open;
          setExpanded(current => {
            if (current.has(run.id) === open) return current;
            const next = new Set(current); if (open) next.add(run.id); else next.delete(run.id); return next;
          });
        }}>
          <summary aria-label={`${expanded.has(run.id) ? 'Collapse' : 'Expand'} ${discoveryRunTitle(run.scope)} ${run.id}`}
            className="discovery-run-summary min-h-control cursor-pointer list-none gap-x-300 gap-y-100 rounded-lg px-200 py-200 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
            <span className="min-w-0 break-words font-medium">
              <time dateTime={run.queuedAt}>{runDate(run.queuedAt)}</time>{' · '}<span>{discoveryRunTitle(run.scope)}</span>
            </span>
            <StatePill tone={run.status === 'Completed' ? 'success' : ['Queued', 'Running'].includes(run.status) ? 'info' : run.status === 'Failed' ? 'danger' : 'warning'}>{run.status}</StatePill>
            <span className="discovery-run-inventory text-200 text-metadata-foreground">{run.workspaceCount} workspace{run.workspaceCount === 1 ? '' : 's'} · {run.endpointCount} endpoint{run.endpointCount === 1 ? '' : 's'}{run.archivedAt ? ' · Archived' : ''}</span>
            <span className="inventory-disclosure discovery-run-toggle"><ChevronDown aria-hidden="true" className="disclosure-chevron icon-size-200" /></span>
            <span role="group" aria-label="Workspace snapshots" title="Saved workspace snapshot comparison" className="discovery-run-delta flex flex-wrap gap-x-200 text-200 text-metadata-foreground">
              {run.added > 0 && <span>{run.added} first observed</span>}
              {run.changed > 0 && <span>{run.changed} updated</span>}
              {run.unchanged > 0 && <span>{run.unchanged} unchanged</span>}
              {!run.added && !run.changed && !run.unchanged && <span>No comparison recorded</span>}
            </span>
          </summary>
          <div className="space-y-200 border-t border-border px-300 py-300 text-200">
            {!['Completed', 'Queued', 'Running'].includes(run.status) && <section aria-label="Run outcome" className="rounded-lg border border-warning/30 bg-warning-background p-300">
              <p className="break-words font-medium text-warning">{discoveryRunReason(run)}</p>
              {run.workspaceFailures > 0 && !run.message.includes(`${run.workspaceFailures} workspace`)
                && <p className="text-warning">{run.workspaceFailures} workspace scans failed.</p>}
              {findingsRunId === run.id && onFindings && <button className={action} onClick={onFindings}>View scan findings</button>}
            </section>}
            {run.workspaceFailures > 0 && ['Completed', 'Queued', 'Running'].includes(run.status)
              && <p className="text-warning">{run.workspaceFailures} workspace scans failed. Review saved activity before retrying.</p>}
            {run.scope !== 'environment' && <dl className="grid min-w-0 gap-300 sm:grid-cols-2">
              <div><dt className="text-metadata-foreground">{run.scope === 'endpoint' ? 'Target SQL endpoint' : 'Target workspace'}</dt>
                <dd className="grid min-w-0 gap-100">
                  {(run.scope === 'endpoint' ? endpoint?.displayName : workspace?.workspace.displayName) || 'Name not returned'}
                  <Identifier label="lookup target" value={(run.scope === 'endpoint' ? run.resolvedEndpointId : run.workspaceId) || run.target} full />
                  {run.target && run.target !== ((run.scope === 'endpoint' ? run.resolvedEndpointId : run.workspaceId) || run.target)
                    && <span className="break-words text-metadata-foreground">Requested lookup: {run.target}</span>}
                </dd>
              </div>
              {run.scope === 'endpoint' && <div><dt className="text-metadata-foreground">Parent workspace</dt><dd className="grid min-w-0 gap-100">{workspace?.workspace.displayName || 'Name not returned'}{run.workspaceId && <Identifier label="resolved workspace ID" value={run.workspaceId} full />}</dd></div>}
            </dl>}
            {expanded.has(run.id) && <DiscoveryRunAudit run={run} workspaces={workspaces} />}
            <div role="group" aria-label="Run actions" className="flex flex-wrap items-center gap-200">
              <button className={runAction} onClick={() => void download(run)}><Download aria-hidden="true" className="icon-size-200" />Export run</button>
              {!['Queued', 'Running'].includes(run.status) && <>
                <button className="inline-flex min-h-control items-center justify-center gap-200 rounded-lg bg-foreground px-300 py-200 text-200 font-semibold text-background enabled:hover:opacity-90 focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50" disabled={repeatBlocked} title={repeatBlocked ? 'The saved registration is unavailable. Register this item before repeating its lookup.' : 'Starts a new discovery operation using the app owner permissions.'}
                  onClick={() => onRetry(record, run.id)}><Radar aria-hidden="true" className="icon-size-200" />{run.scope === 'environment' ? 'Discover again' : 'Repeat lookup'}</button>
                <details className="relative ml-auto" onBlur={event => {
                  if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
                }} onKeyDown={event => {
                  if (event.key === 'Escape') { event.preventDefault(); event.currentTarget.open = false; event.currentTarget.querySelector('summary')?.focus(); }
                }}>
                  <summary aria-label={`More actions for run ${run.id}`} className={`${runAction} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}><Ellipsis aria-hidden="true" className="icon-size-200" />More</summary>
                  <div className="absolute bottom-full right-0 z-20 mb-100 rounded-lg border border-border bg-popover p-200 shadow-lg">
                    <button className={`${action} whitespace-nowrap`} disabled={Boolean(saving)} onClick={event => {
                      const disclosure = event.currentTarget.closest('details');
                      if (disclosure) { disclosure.open = false; disclosure.querySelector('summary')?.focus(); }
                      void archive(run);
                    }}>{run.archivedAt ? <ArchiveRestore aria-hidden="true" className="icon-size-200" /> : <Archive aria-hidden="true" className="icon-size-200" />}{saving === run.id ? 'Saving...' : run.archivedAt ? 'Restore run' : 'Archive run'}</button>
                  </div>
                </details>
              </>}
            </div>
            {repeatBlocked && !['Queued', 'Running'].includes(run.status) && <p className="text-metadata-foreground">Repeat lookup unavailable: the saved registration is missing.</p>}
          </div>
        </details>
      </li>; })}
    </ul>
    {!requestedSource && <CursorPagination label="Discovery history" noun="runs" page={navigation.previous.length} count={items.length} pending={pending} hasNext={!pending && Boolean(response.next)}
      onFirst={() => setNavigation({ previous: [] })}
      onPrevious={() => setNavigation(current => ({ cursor: current.previous.at(-1), previous: current.previous.slice(0, -1) }))}
      onNext={() => { if (response.next) setNavigation(current => ({ cursor: response.next, previous: [...current.previous, current.cursor] })); }} />}
  </section>;
}

function runDate(value: string) {
  return Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString(undefined, {
    timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
  }) + ' UTC' : 'Run date unavailable';
}
