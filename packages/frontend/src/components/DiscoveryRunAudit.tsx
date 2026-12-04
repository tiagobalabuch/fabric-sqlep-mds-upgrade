import { useDeferredValue, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Activity, ArrowLeftRight, ListChecks, RefreshCw, Waypoints } from 'lucide-react';
import type { DiscoveryCoverage, DiscoveryRun } from '@rayfin-app/shared';
import { listDiscoveryEventPage, loadDiscoveryAuditOverview, type ParsedDiscoveryEvent } from '@/services/discovery-audit';
import type { WorkspaceInventory } from '@/services/fabric-discovery';
import { CursorPagination } from './InventoryNavigation';
import { Identifier, StatePill } from './MetadataPresentation';

const button = 'inline-flex min-h-control items-center justify-center gap-200 rounded-lg px-300 py-200 text-200 font-medium hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50';
const control = 'min-h-control min-w-0 rounded-lg border border-border bg-card px-300 py-200 text-200 focus-visible:outline-2 focus-visible:outline-ring';
const views = [
  { id: 'overview', label: 'Overview', icon: ListChecks },
  { id: 'activity', label: 'Activity', icon: Activity },
  { id: 'api', label: 'API calls', icon: Waypoints },
  { id: 'changes', label: 'Inventory changes', icon: ArrowLeftRight },
] as const;
type View = typeof views[number]['id'];
const stageNames: Record<string, string> = { run: 'Run lifecycle', workspaces: 'List workspaces', endpoints: 'List SQL endpoints',
  capacities: 'Capacity enrichment', domains: 'Domain enrichment', inventory: 'Save inventory' };

export function DiscoveryRunAudit({ run, workspaces }: { run: DiscoveryRun; workspaces: WorkspaceInventory[] }) {
  const [view, setView] = useState<View>('overview');
  const [attention, setAttention] = useState(true);
  const [stage, setStage] = useState('all');
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [revision, setRevision] = useState(0);
  const [navigation, setNavigation] = useState<{ cursor?: string; previous: (string | undefined)[] }>({ previous: [] });
  const overviewKey = JSON.stringify([run.id, run.status, run.finishedAt, revision]);
  const [overview, setOverview] = useState<{ key: string; items: ParsedDiscoveryEvent[]; error: string }>({ key: '', items: [], error: '' });
  const filter = useMemo(() => ({ runId: run.id, view, attention: view === 'api' && attention, stage, query: deferredQuery }),
    [run.id, view, attention, stage, deferredQuery]);
  const key = JSON.stringify([filter, navigation.cursor, overviewKey]);
  const [response, setResponse] = useState<{ key: string; items: ParsedDiscoveryEvent[]; next?: string; error: string }>({ key: '', items: [], error: '' });
  const pending = response.key !== key;
  const overviewPending = overview.key !== overviewKey;
  useEffect(() => {
    let active = true;
    loadDiscoveryAuditOverview(run.id).then(items => {
      if (active) setOverview({ key: overviewKey, items, error: '' });
    }).catch(cause => {
      if (active) setOverview({ key: overviewKey, items: [], error: auditError(cause) });
    });
    return () => { active = false; };
  }, [run.id, overviewKey]);
  useEffect(() => {
    if (view === 'overview') return;
    let active = true;
    listDiscoveryEventPage(filter, navigation.cursor).then(result => {
      if (active) setResponse({ key, items: result.items, next: result.hasNextPage ? result.endCursor ?? undefined : undefined, error: '' });
    }).catch(cause => { if (active) setResponse({ key, items: [], error: auditError(cause) }); });
    return () => { active = false; };
  }, [filter, key, navigation.cursor, view]);
  useEffect(() => {
    if (!['Running', 'Queued'].includes(run.status) || overview.error || response.error) return;
    const timer = setInterval(() => setRevision(value => value + 1), 5000);
    return () => clearInterval(timer);
  }, [run.status, overview.error, response.error]);
  const detailed = overview.items.some(event => ['started', 'resumed', 'collection-completed'].includes(event.action));
  const newest = [...overview.items].reverse();
  const coverageEvent = newest.find(event => event.details.coverage);
  const saved = newest.find(event => event.action === 'inventory-saved');
  const error = !overviewPending && overview.error || view !== 'overview' && !pending && response.error;
  function choose(next: View) { setView(next); setStage('all'); setQuery(''); setNavigation({ previous: [] }); }
  const groups = new Map<string, ParsedDiscoveryEvent[]>();
  for (const event of response.items) {
    const groupKey = event.workspaceId || event.stage;
    const group = groups.get(groupKey) ?? [];
    group.push(event); groups.set(groupKey, group);
  }
  return <section aria-label={`Audit for discovery run ${run.id}`} className="space-y-300 rounded-xl border border-border bg-card p-300">
    <div className="flex flex-wrap items-center justify-between gap-200 border-b border-border pb-200">
      <div role="tablist" aria-label="Run detail views" className="flex flex-wrap gap-100">
        {views.map(({ id, label, icon: Icon }, index) => <button key={id} role="tab" id={`audit-${run.id}-${id}`}
          aria-controls={`audit-panel-${run.id}`} aria-selected={view === id} tabIndex={view === id ? 0 : -1}
          className={`${button} ${view === id ? 'bg-accent text-primary' : 'text-metadata-foreground'}`}
          onClick={() => choose(id)} onKeyDown={event => {
            const next = event.key === 'ArrowRight' ? (index + 1) % views.length : event.key === 'ArrowLeft' ? (index + views.length - 1) % views.length
              : event.key === 'Home' ? 0 : event.key === 'End' ? views.length - 1 : undefined;
            if (next === undefined) return;
            event.preventDefault(); choose(views[next].id);
            event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
          }}><Icon aria-hidden="true" className="icon-size-200" />{label}</button>)}
      </div>
      <button className={button} aria-label={`Refresh audit for run ${run.id}`} onClick={() => setRevision(value => value + 1)}>
        <RefreshCw aria-hidden="true" className="icon-size-200" />Refresh audit
      </button>
    </div>
    {error && <p role="alert" className="text-warning">Could not load discovery audit. {error} Use Refresh audit to retry.</p>}
    {overviewPending && <p role="status" className="text-metadata-foreground">Loading run audit...</p>}
    {!overviewPending && !overview.error && !detailed && <p className="rounded-lg bg-muted p-300 text-metadata-foreground">
      {run.status === 'Queued' ? 'Detailed API tracing begins when this queued run starts.' : 'Detailed API tracing was not collected for this run.'}
      {' '}Saved summary counts and any later lifecycle actions remain available.
    </p>}
    <div role="tabpanel" id={`audit-panel-${run.id}`} aria-labelledby={`audit-${run.id}-${view}`} tabIndex={0} className="min-w-0 focus-visible:outline-2 focus-visible:outline-ring">
      {view === 'overview' ? <div className="space-y-400">
        <dl className="grid gap-300 sm:grid-cols-2 lg:grid-cols-3">
          <Property label="Started by (saved initiator)"><Identifier label="discovery initiator ID" value={run.owner_id} /></Property>
          <Property label="Fabric API identity">App item owner, not the viewer</Property>
          <Property label="Inventory persistence">{saved ? <span className="text-success">Recorded saved · {utc(saved.at)}</span>
            : detailed ? 'No successful save event recorded. Review activity before retrying.' : 'Detailed save audit unavailable; see the saved run summary.'}</Property>
          <Property label="Queued">{utc(run.queuedAt)}</Property>
          <Property label="Started">{utc(run.startedAt)}</Property>
          <Property label="Finished">{utc(run.finishedAt)}</Property>
          <Property label="Observed run duration">{duration(run.startedAt, run.finishedAt)}</Property>
          <Property label="Workspaces checked">{run.scannedWorkspaces} / {run.totalWorkspaces}</Property>
          <Property label="Saved run scope">{run.workspaceCount} workspaces · {run.endpointCount} endpoints</Property>
        </dl>
        {coverageEvent?.details.coverage && <section aria-label="Discovery coverage" className="space-y-200 border-t border-border pt-300">
          <h4 className="font-semibold">Coverage and exclusions</h4>
          <p className="text-metadata-foreground">Last collected {utc(coverageEvent.at)}. Unique resource counts, not HTTP request counts.</p>
          <Coverage coverage={coverageEvent.details.coverage} />
          <p className="text-metadata-foreground">Empty and staging-only workspaces are omitted from environment inventory. Explicit workspace lookups can retain empty workspaces.
            Workspaces with returned endpoints can also have an incomplete scan.</p>
        </section>}
        {detailed && !coverageEvent && <p className="text-warning">No completed collection coverage was recorded. This run may be queued, active, interrupted, or failed.</p>}
      </div> : <div className="space-y-300">
        <div className="flex flex-wrap items-end gap-200">
          {view === 'api' && <label className="grid gap-100">Show<select aria-label="API attempt filter" className={control} value={attention ? 'attention' : 'all'}
            onChange={event => { setAttention(event.target.value === 'attention'); setNavigation({ previous: [] }); }}>
            <option value="attention">Failures, retries and unconfirmed</option><option value="all">All API attempts</option>
          </select></label>}
          {view !== 'changes' && <label className="grid gap-100">Stage<select aria-label="Audit stage" className={control} value={stage} onChange={event => {
            setStage(event.target.value); setNavigation({ previous: [] });
          }}><option value="all">All stages</option>{Object.entries(stageNames).filter(([id]) => view !== 'api' || !['run', 'inventory'].includes(id))
              .map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>}
          <label className="grid min-w-0 flex-1 gap-100">Search<input aria-label="Search run audit" className={control} value={query} maxLength={200} placeholder="Resource, error, request ID or correlation ID"
            onChange={event => { setQuery(event.target.value); setNavigation({ previous: [] }); }} /></label>
        </div>
        {view === 'api' && <p className="text-metadata-foreground">Actual server-observed HTTP attempts, grouped on this page by workspace or shared metadata stage.
          Successful HTTP responses do not prove complete inventory or successful persistence.</p>}
        {view === 'changes' && <p className="text-metadata-foreground">Changes to saved observations, not proof of resource creation or deletion in Fabric.
          Incomplete scans retain previous endpoint observations.</p>}
        {pending && <p role="status" className="text-metadata-foreground">Loading audit events...</p>}
        {!pending && !response.error && !response.items.length && <p className="rounded-lg bg-muted p-300 text-metadata-foreground">
          {view === 'api' && attention ? 'No failed, retried or unconfirmed attempts match this page filter. Select All API attempts to review successful responses.'
            : view === 'changes' ? 'No inventory changes were recorded for these filters. Check collection and save activity before concluding there were no changes.'
              : 'No activity matches these filters.'}
        </p>}
        {!pending && !response.error && (view === 'api' ? [...groups].map(([groupKey, events]) => {
          const workspace = workspaces.find(item => item.workspace.id === groupKey);
          const name = workspace?.workspace.displayName || stageNames[groupKey] || 'Workspace endpoint discovery';
          return <section key={groupKey} aria-label={`API calls: ${name}`} className="space-y-200 rounded-lg border border-border p-300">
            <div className="flex flex-wrap items-center justify-between gap-200"><h4 className="font-semibold">{name}</h4>
              {events[0].workspaceId && <Identifier label="API workspace ID" value={events[0].workspaceId} />}</div>
            {events.map(event => <ApiAttempt key={event.id} event={event} />)}
          </section>;
        }) : <ol aria-label={view === 'changes' ? 'Recorded inventory changes' : 'Discovery activity timeline'} className="space-y-300 border-l border-border pl-300">
          {response.items.map(event => <li key={event.id} className="space-y-100 rounded-lg bg-muted/40 p-300">
            <div className="flex flex-wrap items-center gap-200"><StatePill tone={tone(event)} compact>{event.kind === 'change' ? event.details.change : stageNames[event.stage]}</StatePill>
              <span className="min-w-0 break-words font-medium">{event.title}</span><time dateTime={event.at} className="text-metadata-foreground">{utc(event.at)}</time></div>
            <p className="text-metadata-foreground">{event.details.message}</p>
            <EventDetails event={event} />
          </li>)}
        </ol>)}
        <CursorPagination label={`${view} audit`} noun={view === 'api' ? 'attempts' : 'events'} page={navigation.previous.length}
          count={pending ? 0 : response.items.length} pending={pending} hasNext={!pending && Boolean(response.next)}
          onFirst={() => setNavigation({ previous: [] })}
          onPrevious={() => setNavigation(current => ({ cursor: current.previous.at(-1), previous: current.previous.slice(0, -1) }))}
          onNext={() => { if (response.next) setNavigation(current => ({ cursor: response.next, previous: [...current.previous, current.cursor] })); }} />
      </div>}
    </div>
    <p className="border-t border-border pt-200 text-metadata-foreground">Operational audit trail in shared editable app records, not an immutable compliance log.
      No credentials, authorization headers, raw provider bodies or continuation-token values are collected. Older request details are never reconstructed.</p>
  </section>;
}

function ApiAttempt({ event }: { event: ParsedDiscoveryEvent }) {
  const data = event.details;
  const state = data.phase === 'request' ? 'Unconfirmed' : data.httpStatus != null ? `HTTP ${data.httpStatus}` : 'No HTTP response';
  return <details className="rounded-lg border border-border bg-card">
    <summary className="flex min-h-control cursor-pointer flex-wrap items-center gap-200 px-300 py-200">
      <span className="min-w-0 flex-1 break-words font-monospace">{event.title}</span>
      <span className="text-metadata-foreground">Page {data.page} · Attempt {data.attempt}</span>
      <StatePill tone={tone(event)} compact>{state}</StatePill>
      {data.willRetry && <StatePill tone="warning" compact>Retry scheduled</StatePill>}
      <span className="text-metadata-foreground">{data.phase !== 'result' ? 'No result recorded' : data.durationMs == null ? 'Duration unavailable' : `${data.durationMs} ms`}</span>
    </summary>
    <div className="space-y-200 border-t border-border p-300">
      <p className="text-metadata-foreground">{data.message}</p>
      {data.path && <Identifier label="Fabric API URL" value={`https://api.fabric.microsoft.com/v1${data.path}`} full />}
      <dl className="grid gap-300 sm:grid-cols-2">
        <Property label="Attempt prepared">{utc(data.requestedAt)}</Property>
        <Property label="Response observed">{utc(data.observedAt)}</Property>
        <Property label="Returned resources">{data.returnedCount ?? 'Not established'}</Property>
        <Property label="Retry-After">{data.retryAfterSeconds == null ? 'Not returned' : `${data.retryAfterSeconds}s`}</Property>
        {data.retryDelaySeconds != null && <Property label="Scheduled retry delay">{data.retryDelaySeconds}s</Property>}
        {data.errorCode && <Property label="Error code">{data.errorCode}</Property>}
        <Property label="Fabric request ID">{data.requestId ? <Identifier label="Fabric request ID" value={data.requestId} full /> : 'Not returned'}</Property>
        <Property label="Invocation correlation ID"><Identifier label="invocation correlation ID" value={event.correlationId} full /></Property>
      </dl>
      <p className="text-metadata-foreground">Duration measures server-observed transport and response handling, excluding audit writes and retry waits.
        It is not Fabric server execution time. An unfinished attempt does not prove a request was dispatched or cancelled.</p>
    </div>
  </details>;
}
function EventDetails({ event }: { event: ParsedDiscoveryEvent }) {
  const data = event.details;
  return <details><summary className="min-h-control cursor-pointer text-primary">Event details</summary>
    <dl className="grid gap-200 py-200 sm:grid-cols-2">
      <Property label="Recorded by"><Identifier label="event actor ID" value={event.owner_id} /></Property>
      <Property label="Correlation ID"><Identifier label="event correlation ID" value={event.correlationId} /></Property>
      {event.workspaceId && <Property label="Workspace ID"><Identifier label="event workspace ID" value={event.workspaceId} /></Property>}
      {data.resourceId && <Property label="Resource ID"><Identifier label="event resource ID" value={data.resourceId} /></Property>}
      {data.returnedCount != null && <Property label="Returned">{data.returnedCount}</Property>}
      {data.retainedCount != null && <Property label="Retained">{data.retainedCount}</Property>}
      {data.excludedCount != null && <Property label="Excluded">{data.excludedCount}</Property>}
      {data.fields?.length ? <Property label="Changed observation fields">{data.fields.join(', ')}</Property> : null}
      {data.errorCode && <Property label="Error code">{data.errorCode}</Property>}
    </dl>
    {data.coverage && <Coverage coverage={data.coverage} />}
  </details>;
}
function Coverage({ coverage }: { coverage: DiscoveryCoverage }) {
  const labels: Record<keyof DiscoveryCoverage, string> = {
    workspacesReturned: 'Unique workspaces returned', personalExcluded: 'Personal workspaces excluded', outsideScope: 'Outside requested scope',
    eligibleWorkspaces: 'Eligible workspaces', checkedWorkspaces: 'Workspaces checked', workspacesWithEndpoints: 'Workspaces with endpoints',
    emptyWorkspaces: 'Empty workspaces', filteredOnlyWorkspaces: 'Staging-only workspaces', failedWorkspaces: 'Failed workspace scans',
    endpointsReturned: 'Unique endpoints returned', endpointsExcluded: 'Staging endpoints excluded',
  };
  return <dl className="grid gap-200 sm:grid-cols-2 lg:grid-cols-3">{(Object.keys(labels) as (keyof DiscoveryCoverage)[]).map(key =>
    <div key={key} className="flex items-center justify-between gap-200 rounded-lg bg-muted/50 px-300 py-200">
      <dt className="text-metadata-foreground">{labels[key]}</dt><dd className={`font-numeric font-semibold ${key === 'failedWorkspaces' && coverage[key] ? 'text-warning' : ''}`}>{coverage[key]}</dd>
    </div>)}</dl>;
}
function Property({ label, children }: { label: string; children: ReactNode }) {
  return <div className="min-w-0"><dt className="text-metadata-foreground">{label}</dt><dd className="mt-100 break-words">{children}</dd></div>;
}
function utc(value: string | null | undefined) {
  return value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString(undefined, { timeZone: 'UTC' }) + ' UTC' : 'Not recorded';
}
function duration(start: string, end: string) {
  const elapsed = (Date.parse(end) - Date.parse(start)) / 1000;
  if (!Number.isFinite(elapsed) || elapsed < 0) return 'Not established';
  return `${Math.floor(elapsed / 60)}m ${Math.floor(elapsed % 60)}s (includes client, waiting and save time)`;
}
function tone(event: ParsedDiscoveryEvent) {
  return event.severity === 'error' ? 'danger' : event.severity === 'warning' ? 'warning' : event.severity === 'success' ? 'success' : 'info';
}
function auditError(cause: unknown) {
  return cause instanceof Error ? cause.message : 'Check the data service and audit schema, then retry.';
}
