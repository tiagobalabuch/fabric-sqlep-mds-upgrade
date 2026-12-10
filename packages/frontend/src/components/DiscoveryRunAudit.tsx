import { useDeferredValue, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Activity, ArrowDownToLine, ArrowLeftRight, Building2, ChevronDown, CircleAlert, Database, FileDiff, Link2, ListChecks, ListFilter, RefreshCw, Save, UserRound, Waypoints, type LucideIcon } from 'lucide-react';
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
type EventView = Exclude<View, 'overview'>;
interface AuditPage { items: ParsedDiscoveryEvent[]; next?: string; error: string }
const stageNames: Record<string, string> = { run: 'Run lifecycle', workspaces: 'List workspaces', endpoints: 'List SQL endpoints',
  capacities: 'Capacity enrichment', domains: 'Domain enrichment', inventory: 'Save inventory' };
const returnedLabels: Record<string, string> = { workspaces: 'Workspaces returned', endpoints: 'Endpoints returned',
  capacities: 'Capacities returned', domains: 'Domains returned' };

export function DiscoveryRunAudit({ run, workspaces }: { run: DiscoveryRun; workspaces: WorkspaceInventory[] }) {
  const [view, setView] = useState<View>('overview');
  const [attention, setAttention] = useState(false);
  const [keyEvents, setKeyEvents] = useState(true);
  const [stage, setStage] = useState('all');
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [revision, setRevision] = useState(0);
  const [navigation, setNavigation] = useState<{ cursor?: string; previous: (string | undefined)[] }>({ previous: [] });
  const overviewKey = JSON.stringify([run.id, run.status, run.finishedAt, revision]);
  const [overview, setOverview] = useState<{ key: string; items: ParsedDiscoveryEvent[]; error: string }>({ key: '', items: [], error: '' });
  const filter = useMemo(() => ({ runId: run.id, view, attention: view === 'api' && attention,
    keyEvents: view === 'activity' && keyEvents, stage, query: deferredQuery }),
    [run.id, view, attention, keyEvents, stage, deferredQuery]);
  const key = JSON.stringify([filter, navigation.cursor, overviewKey]);
  const [response, setResponse] = useState<{ key: string; items: ParsedDiscoveryEvent[]; next?: string; error: string }>({ key: '', items: [], error: '' });
  const [samples, setSamples] = useState<{ key: string; pages: Partial<Record<EventView, AuditPage>> }>({ key: '', pages: {} });
  const pages = samples.key === overviewKey ? samples.pages : {};
  const baseline = view === 'overview' ? undefined : pages[view];
  const unfiltered = stage === 'all' && !deferredQuery.trim() && !(view === 'api' && attention) && !(view === 'activity' && keyEvents);
  const page = unfiltered && !navigation.cursor ? baseline : response.key === key ? response : undefined;
  const pending = !page;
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
    let active = true;
    for (const target of ['activity', 'api', 'changes'] as const) {
      listDiscoveryEventPage({ runId: run.id, view: target }).then(result => {
        if (active) setSamples(current => ({ key: overviewKey, pages: { ...(current.key === overviewKey ? current.pages : {}),
          [target]: { items: result.items, next: result.hasNextPage ? result.endCursor ?? undefined : undefined, error: '' } } }));
      }).catch(cause => {
        if (active) setSamples(current => ({ key: overviewKey, pages: { ...(current.key === overviewKey ? current.pages : {}),
          [target]: { items: [], error: auditError(cause) } } }));
      });
    }
    return () => { active = false; };
  }, [run.id, overviewKey]);
  useEffect(() => {
    if (view === 'overview' || unfiltered && !navigation.cursor) return;
    let active = true;
    listDiscoveryEventPage(filter, navigation.cursor).then(result => {
      if (active) setResponse({ key, items: result.items, next: result.hasNextPage ? result.endCursor ?? undefined : undefined, error: '' });
    }).catch(cause => { if (active) setResponse({ key, items: [], error: auditError(cause) }); });
    return () => { active = false; };
  }, [filter, key, navigation.cursor, view, unfiltered]);
  useEffect(() => {
    if (!['Running', 'Queued'].includes(run.status) || overview.error || page?.error) return;
    const timer = setInterval(() => setRevision(value => value + 1), 5000);
    return () => clearInterval(timer);
  }, [run.status, overview.error, page?.error]);
  const detailed = !overviewPending && !overview.error && overview.items.some(event => ['started', 'resumed', 'collection-completed'].includes(event.action));
  const newest = overviewPending || overview.error ? [] : [...overview.items].reverse();
  const coverageEvent = newest.find(event => event.details.coverage);
  const saved = newest.find(event => event.action === 'inventory-saved');
  const error = view === 'overview' ? !overviewPending && overview.error : page?.error;
  function choose(next: View) { setView(next); setStage('all'); setQuery(''); setNavigation({ previous: [] }); }
  const active = ['Running', 'Queued'].includes(run.status);
  const noRecords = baseline && !baseline.error && !baseline.items.length && !baseline.next;
  const showFilters = !noRecords || Boolean(query || stage !== 'all' || attention && view === 'api');
  function emptyMessage() {
    if (page?.next) return 'No records on this page. Use Next to continue through saved history.';
    if ((!unfiltered && !noRecords) || query.trim() || stage !== 'all' || navigation.cursor) return view === 'api' ? 'No recorded attempts match these filters.'
      : view === 'changes' ? 'No recorded changes match these filters.' : 'No activity matches these filters.';
    if (view === 'api') return active ? 'No API attempts have been recorded yet.'
      : !overviewPending && !overview.error && !detailed ? 'Detailed API tracing is unavailable for this run.'
        : 'No API attempts were recorded.';
    if (view === 'changes') return active ? 'No inventory changes have been recorded yet.'
      : !overviewPending && !overview.error && !detailed ? 'Detailed inventory-change history is unavailable for this run.'
        : saved ? 'No resource changes recorded.' : 'No change events recorded; inventory save is unconfirmed.';
    return 'No activity was recorded for this run.';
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
    {overviewPending && view === 'overview' && <p role="status" className="text-metadata-foreground">Loading run audit...</p>}
    <div role="tabpanel" id={`audit-panel-${run.id}`} aria-labelledby={`audit-${run.id}-${view}`} tabIndex={0} className="min-w-0 focus-visible:outline-2 focus-visible:outline-ring">
      {view === 'overview' ? <div className="space-y-400">
        <dl className="grid gap-300 sm:grid-cols-2 lg:grid-cols-4">
          <Property label="Observed run duration">{duration(run.startedAt, run.finishedAt)}</Property>
          <Property label="Workspaces checked">{run.scannedWorkspaces} / {run.totalWorkspaces}</Property>
          <Property label="Included inventory">{run.workspaceCount} workspace{run.workspaceCount === 1 ? '' : 's'} · {run.endpointCount} endpoint{run.endpointCount === 1 ? '' : 's'}</Property>
          <Property label="Inventory save">{overviewPending ? 'Checking saved audit...' : overview.error ? 'Save audit could not be loaded.'
            : saved ? <span className="text-success">Confirmed</span>
              : detailed ? <span className="text-warning">Unconfirmed</span> : 'Audit unavailable'}</Property>
        </dl>
        {coverageEvent?.details.coverage && <details aria-label="Discovery coverage" className="border-t border-border pt-200">
          <summary className="flex min-h-control cursor-pointer list-none flex-wrap items-center justify-between gap-200 text-primary focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
            <span className="flex items-center gap-200"><ChevronDown aria-hidden="true" className="disclosure-chevron icon-size-200" />Collection breakdown</span>
            <time dateTime={coverageEvent.at} className="text-200 text-metadata-foreground">{utc(coverageEvent.at)}</time>
          </summary>
          <Coverage coverage={coverageEvent.details.coverage} />
        </details>}
        {!overviewPending && !overview.error && detailed && !coverageEvent && <p className="text-warning">Completed collection coverage not recorded.</p>}
        {!overviewPending && !overview.error && !detailed && <p className="text-metadata-foreground">Detailed collection audit is unavailable for this run.</p>}
        <details className="border-t border-border pt-200"><summary className="min-h-control cursor-pointer text-primary">Technical run details</summary>
          <dl className="grid gap-300 py-200 sm:grid-cols-2">
            <Property label="Run ID"><Identifier label="discovery run ID" value={run.id} /></Property>
            <Property label="Initiated by"><Identifier label="discovery initiator ID" value={run.owner_id} /></Property>
            <Property label="Fabric API identity">App owner</Property>
            <Property label="Queued">{utc(run.queuedAt)}</Property><Property label="Started">{utc(run.startedAt)}</Property>
            <Property label="Finished">{utc(run.finishedAt)}</Property>
            {saved && <Property label="Save event recorded">{utc(saved.at)}</Property>}
            {run.message && <Property label="Saved outcome message">{run.message}</Property>}
          </dl>
        </details>
      </div> : <div className="space-y-300">
        {showFilters && <div className="flex flex-wrap items-end gap-200">
          {view === 'api' && <label className="grid gap-100">Show<select aria-label="API attempt filter" className={control} value={attention ? 'attention' : 'all'}
            onChange={event => { setAttention(event.target.value === 'attention'); setNavigation({ previous: [] }); }}>
            <option value="all">All recorded attempts</option><option value="attention">Needs attention</option>
          </select></label>}
          {view === 'activity' && <label className="grid gap-100">Show<select aria-label="Activity event filter" className={control} value={keyEvents ? 'key' : 'all'}
            onChange={event => { setKeyEvents(event.target.value === 'key'); setNavigation({ previous: [] }); }}>
            <option value="all">All recorded activity</option><option value="key">Key events</option>
          </select></label>}
          {view !== 'changes' && <label className="grid gap-100">Stage<select aria-label="Audit stage" className={control} value={stage} onChange={event => {
            setStage(event.target.value); setNavigation({ previous: [] });
          }}><option value="all">All stages</option>{Object.entries(stageNames).filter(([id]) => view !== 'api' || !['run', 'inventory'].includes(id))
              .map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>}
          <label className="grid min-w-0 flex-1 gap-100">Search<input aria-label="Search run audit" className={control} value={query} maxLength={200} placeholder="Resource, error, request ID or correlation ID"
            onChange={event => { setQuery(event.target.value); setNavigation({ previous: [] }); }} /></label>
        </div>}
        {pending && <p role="status" className="text-metadata-foreground">Loading audit events...</p>}
        {!pending && !page.error && !page.items.length && <p className="py-200 text-metadata-foreground">{emptyMessage()}</p>}
        {!pending && !page.error && <div>
          {view === 'api' && page.items.length > 0 && <div aria-hidden="true" className="audit-api-heading gap-200 border-b border-border py-200 text-200 text-metadata-foreground">
            <span>Time · UTC</span><span>API</span><span>Workspace</span><span>Result</span><span>Duration</span><span />
          </div>}
          <ol aria-label={view === 'api' ? 'Recorded API attempts' : view === 'changes' ? 'Recorded inventory changes' : 'Discovery activity timeline'} className="divide-y divide-border">
          {page.items.map((event, index) => <li key={event.id}>
            {(!index || utcDay(event.at) !== utcDay(page.items[index - 1].at)) && <h5 className="pt-300 font-semibold">{utcDay(event.at)} · UTC</h5>}
            {view === 'api' ? <ApiAttempt event={event} workspaces={workspaces} run={run} />
              : <EventDetails event={event} workspaces={workspaces} run={run} />}
          </li>)}
          </ol>
        </div>}
        {(Boolean(page?.items.length || page?.next) || !unfiltered && !noRecords || Boolean(navigation.previous.length)) && <CursorPagination label={`${view} audit`} noun={view === 'api' ? 'attempts' : 'events'} page={navigation.previous.length}
          count={page?.items.length ?? 0} pending={pending} hasNext={!pending && Boolean(page?.next)}
          onFirst={() => setNavigation({ previous: [] })}
          onPrevious={() => setNavigation(current => ({ cursor: current.previous.at(-1), previous: current.previous.slice(0, -1) }))}
          onNext={() => { if (page?.next) setNavigation(current => ({ cursor: page.next, previous: [...current.previous, current.cursor] })); }} />}
      </div>}
    </div>
  </section>;
}

function ApiAttempt({ event, workspaces, run }: { event: ParsedDiscoveryEvent; workspaces: WorkspaceInventory[]; run: DiscoveryRun }) {
  const data = event.details;
  const state = data.phase === 'request' ? 'Unconfirmed' : data.httpStatus != null ? `HTTP ${data.httpStatus}` : 'No HTTP response';
  const workspace = workspaces.find(item => item.workspace.id === event.workspaceId);
  const route = data.path?.replace(/^(\/workspaces\/)[0-9a-f-]{36}(\/sqlEndpoints)/i, '$1{id}$2');
  return <details>
    <summary className="audit-api-summary min-h-control cursor-pointer list-none gap-200 py-200 focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
      <time dateTime={event.at} aria-label={utc(event.at)} className="text-200 text-metadata-foreground">{new Date(event.at).toLocaleTimeString(undefined, { timeZone: 'UTC', hour12: false })}</time>
      <span className="min-w-0 break-all font-monospace text-200" title="Saved route; expand for actual URL">{data.method && route ? `${data.method} /v1${route}` : event.title}</span>
      <span className="min-w-0 truncate text-200 text-metadata-foreground" title={workspace?.workspace.displayName || event.workspaceId || undefined}>{workspace?.workspace.displayName || (event.workspaceId ? event.workspaceId : 'Shared metadata')}</span>
      <span className="min-w-0 justify-self-start">
        <StatePill tone={tone(event)} compact>{state}</StatePill>
        {data.willRetry && <span className="block text-200 text-warning">Retry scheduled</span>}
      </span>
      <span className="text-200 text-metadata-foreground">{data.phase === 'result' && data.durationMs != null ? `${data.durationMs} ms` : 'Not recorded'}</span>
      <ChevronDown aria-hidden="true" className="disclosure-chevron icon-size-200 shrink-0" />
    </summary>
    <div className="space-y-200 border-t border-border p-300">
      {(event.severity === 'warning' || event.severity === 'error' || !['Response received', 'Fabric API response recorded.', 'Fabric API request attempt recorded.'].includes(data.message))
        && <p className="break-words text-metadata-foreground">{data.message}</p>}
      {data.path && <Identifier label="Fabric API URL" value={`https://api.fabric.microsoft.com/v1${data.path}`} full />}
      <dl className="grid gap-300 sm:grid-cols-2">
        <Property label="Page">{data.page ?? 'Not recorded'}</Property><Property label="Attempt">{data.attempt ?? 'Not recorded'}</Property>
        {workspace && <Property label="Workspace">{workspace.workspace.displayName}</Property>}
        {event.workspaceId && <Property label="Workspace ID"><Identifier label="API workspace ID" value={event.workspaceId} /></Property>}
        <Property label="Attempt prepared">{utc(data.requestedAt)}</Property>
        <Property label="Response observed">{utc(data.observedAt)}</Property>
        <Property label="Returned resources">{data.returnedCount ?? 'Not established'}</Property>
        <Property label="Retry-After">{data.retryAfterSeconds == null ? 'Not returned' : `${data.retryAfterSeconds}s`}</Property>
        {data.retryDelaySeconds != null && <Property label="Scheduled retry delay">{data.retryDelaySeconds}s</Property>}
        {data.errorCode && <Property label="Error code">{data.errorCode}</Property>}
        <Property label="Fabric request ID">{data.requestId ? <Identifier label="Fabric request ID" value={data.requestId} full /> : 'Not returned'}</Property>
        {event.correlationId !== run.id && <Property label="Invocation correlation ID"><Identifier label="invocation correlation ID" value={event.correlationId} full /></Property>}
        {event.owner_id !== run.owner_id && <Property label="Recorded by"><Identifier label="API event actor ID" value={event.owner_id} /></Property>}
      </dl>
    </div>
  </details>;
}
function EventDetails({ event, workspaces, run }: { event: ParsedDiscoveryEvent; workspaces: WorkspaceInventory[]; run: DiscoveryRun }) {
  const data = event.details;
  const workspace = workspaces.find(item => item.workspace.id === event.workspaceId);
  const exceptional = event.severity === 'warning' || event.severity === 'error';
  const hasDetails = Boolean(!exceptional && data.message && data.message !== event.title || event.owner_id !== run.owner_id
    || event.correlationId !== run.id || event.workspaceId || data.resourceId || data.returnedCount != null
    || data.retainedCount != null || data.excludedCount != null || data.fields?.length || data.errorCode || data.coverage);
  const Summary = hasDetails ? 'summary' : 'div';
  const summary = <Summary className={`audit-event-summary min-h-control list-none gap-200 py-200 ${hasDetails ? 'cursor-pointer focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden' : ''}`}>
      <time dateTime={event.at} aria-label={utc(event.at)} className="text-metadata-foreground">{new Date(event.at).toLocaleTimeString(undefined, { timeZone: 'UTC', hour12: false })} UTC</time>
      <StatePill tone={tone(event)} compact>{event.kind === 'change' ? data.change : stageNames[event.stage]}</StatePill>
      <span className="min-w-0 break-words">
        <span className="font-medium">{event.title}</span>
        {workspace && !event.title.includes(workspace.workspace.displayName) && <span className="block text-metadata-foreground">{workspace.workspace.displayName}</span>}
        {exceptional && <span className="block text-warning">{data.message}</span>}
      </span>
      {hasDetails && <ChevronDown aria-hidden="true" className="disclosure-chevron icon-size-200 shrink-0" />}
    </Summary>;
  if (!hasDetails) return summary;
  return <details>
    {summary}
    <div className="rounded-lg bg-muted/40 p-300">
    {!exceptional && <p className="text-metadata-foreground">{data.message}</p>}
    <dl className="grid gap-200 py-200 sm:grid-cols-2">
      {event.workspaceId && <Property label="Workspace ID" icon={Building2}><Identifier label="event workspace ID" value={event.workspaceId} full /></Property>}
      {event.correlationId !== run.id && <Property label="Correlation ID" icon={Link2}><Identifier label="event correlation ID" value={event.correlationId} full /></Property>}
      {event.owner_id !== run.owner_id && <Property label="Recorded by" icon={UserRound}><Identifier label="event actor ID" value={event.owner_id} full /></Property>}
      {data.resourceId && <Property label="Resource ID" icon={Database}><Identifier label="event resource ID" value={data.resourceId} full /></Property>}
      {data.fields?.length ? <Property label="Changed observation fields" icon={FileDiff}>{data.fields.join(', ')}</Property> : null}
      {data.errorCode && <Property label="Error code" icon={CircleAlert}>{data.errorCode}</Property>}
    </dl>
    {(data.returnedCount != null || data.retainedCount != null || data.excludedCount != null) && <dl className="grid gap-300 py-200 sm:grid-cols-3">
      {data.returnedCount != null && <Property label={returnedLabels[event.stage] || 'Resources returned'} icon={ArrowDownToLine}>{data.returnedCount}</Property>}
      {data.retainedCount != null && <Property label={event.action === 'inventory-saved' ? 'Workspaces saved' : event.stage === 'endpoints' ? 'Endpoints retained' : 'Resources retained'} icon={event.action === 'inventory-saved' ? Save : ListChecks}>{data.retainedCount}</Property>}
      {data.excludedCount != null && <Property label={event.action === 'workspace-completed' ? 'Staging endpoints excluded' : 'Resources excluded'} icon={ListFilter}>{data.excludedCount}</Property>}
    </dl>}
    {data.coverage && <Coverage coverage={data.coverage} />}
    </div>
  </details>;
}
function Coverage({ coverage }: { coverage: DiscoveryCoverage }) {
  const labels: Record<keyof DiscoveryCoverage, string> = {
    workspacesReturned: 'Unique workspaces returned', personalExcluded: 'Personal workspaces excluded', outsideScope: 'Outside requested scope',
    eligibleWorkspaces: 'Eligible workspaces', checkedWorkspaces: 'Workspaces checked', workspacesWithEndpoints: 'Workspaces with endpoints',
    emptyWorkspaces: 'Empty workspaces', filteredOnlyWorkspaces: 'Staging-only workspaces', failedWorkspaces: 'Failed workspace scans',
    endpointsReturned: 'Unique endpoints returned', endpointsExcluded: 'Staging endpoints excluded',
  };
  return <div className="grid gap-400 sm:grid-cols-2">{(['Workspaces', 'SQL endpoints'] as const).map(group =>
    <section key={group} aria-label={`${group} coverage`} className="min-w-0">
      <h5 className="mb-200 font-semibold">{group}</h5>
      <dl className="divide-y divide-border">{(Object.keys(labels) as (keyof DiscoveryCoverage)[])
        .filter(key => group === 'SQL endpoints' ? key.startsWith('endpoints') : !key.startsWith('endpoints')).map(key =>
        <div key={key} className="flex items-center justify-between gap-200 py-200">
          <dt className="text-metadata-foreground">{labels[key]}</dt>
          <dd className={`font-numeric font-semibold ${key === 'failedWorkspaces' && coverage[key] ? 'text-warning' : 'text-foreground'}`}>{coverage[key]}</dd>
        </div>)}</dl>
    </section>)}</div>;
}
function Property({ label, children, icon: Icon }: { label: string; children: ReactNode; icon?: LucideIcon }) {
  return <div className="min-w-0"><dt className="flex items-center gap-200 text-metadata-foreground">{Icon && <Icon aria-hidden="true" className="icon-size-200 shrink-0" />}{label}</dt><dd className="mt-100 break-words">{children}</dd></div>;
}
function utc(value: string | null | undefined) {
  return value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString(undefined, { timeZone: 'UTC' }) + ' UTC' : 'Not recorded';
}
function utcDay(value: string) { return new Date(value).toISOString().slice(0, 10); }
function duration(start: string, end: string) {
  const elapsed = (Date.parse(end) - Date.parse(start)) / 1000;
  if (!Number.isFinite(elapsed) || elapsed < 0) return 'Not established';
  return elapsed < 60 ? `${Math.floor(elapsed)}s` : `${Math.floor(elapsed / 60)}m ${Math.floor(elapsed % 60)}s`;
}
function tone(event: ParsedDiscoveryEvent) {
  return event.severity === 'error' ? 'danger' : event.severity === 'warning' ? 'warning' : event.severity === 'success' ? 'success' : 'info';
}
function auditError(cause: unknown) {
  return cause instanceof Error ? cause.message : 'Check the data service and audit schema, then retry.';
}
