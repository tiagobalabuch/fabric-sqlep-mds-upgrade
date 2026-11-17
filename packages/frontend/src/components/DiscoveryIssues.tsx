import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Copy } from 'lucide-react';
import type { DiscoveryIssue, MigrationRecord } from '@rayfin-app/shared';
import { acknowledgeIssue, listIssuePage, reopenIssue, resolveIssue, type IssueFilter } from '@/services/discovery-issues';
import { issueAffectedItems } from '@/lib/discovery-issues';
import type { WorkspaceInventory } from '@/services/fabric-discovery';
import { CursorPagination } from './InventoryNavigation';
import { Identifier, RelativeTime, StatePill } from './MetadataPresentation';

const control = 'min-h-control min-w-0 rounded-lg border border-border bg-card px-300 py-200 text-200';
const action = 'inline-flex min-h-control items-center rounded-lg px-200 text-200 font-medium text-primary hover:bg-accent disabled:opacity-50';
const reviewAction = 'inline-flex min-h-control items-center rounded-lg px-200 text-200 font-medium text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50';
const resolutionAction = `${action} border border-border focus-visible:outline-2 focus-visible:outline-ring`;
type Target = { id: string; name: string };
type Props = {
  revision?: number; latestRunId?: string; workspaces: WorkspaceInventory[]; records: MigrationRecord[];
  onWorkspace(item: WorkspaceInventory): void; onRecord(record: MigrationRecord): void; onRun(id: string): void; onChanged?(): void;
};

export function DiscoveryIssues({ revision = 0, latestRunId, workspaces, records, onWorkspace, onRecord, onRun, onChanged }: Props) {
  const [filter, setFilter] = useState<IssueFilter>({ state: 'unreviewed', query: '' });
  const [scope, setScope] = useState<'latest' | 'all'>('latest');
  const [grouped, setGrouped] = useState(false);
  const runId = scope === 'latest' ? latestRunId : undefined;
  const [savedNavigation, setNavigation] = useState<{ runId?: string; cursor?: string; previous: (string | undefined)[] }>({ runId, previous: [] });
  const navigation = savedNavigation.runId === runId ? savedNavigation : { runId, previous: [] };
  const selectionKey = JSON.stringify([filter, runId]);
  const [savedSelection, setSelection] = useState<{ key: string; items: Map<string, Target> }>({ key: selectionKey, items: new Map() });
  const selected = savedSelection.key === selectionKey ? savedSelection.items : new Map<string, Target>();
  const [batch, setBatch] = useState<Target[]>();
  const [localRevision, setLocalRevision] = useState(0);
  const [saving, setSaving] = useState('');
  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState('');
  const key = JSON.stringify([filter, runId, navigation.cursor, revision, localRevision]);
  const [response, setResponse] = useState<{ key: string; items: DiscoveryIssue[]; next?: string; scopeEmpty: boolean; error: string }>({ key: '', items: [], scopeEmpty: false, error: '' });
  const pending = response.key !== key;
  const issues = pending ? [] : response.items;
  useEffect(() => {
    let active = true;
    listIssuePage({ ...filter, runId }, navigation.cursor).then(async result => {
      for (const issue of result.items) issueAffectedItems(issue);
      let scopeEmpty = !result.items.length && !result.hasNextPage && !navigation.cursor && !filter.query.trim() && filter.state === 'all';
      if (active && !result.items.length && !result.hasNextPage && !navigation.cursor && !filter.query.trim() && filter.state === 'unreviewed') {
        const unfiltered = await listIssuePage({ state: 'all', query: '', runId });
        scopeEmpty = !unfiltered.items.length && !unfiltered.hasNextPage;
      }
      if (active) setResponse({ key, items: result.items, next: result.hasNextPage ? result.endCursor ?? undefined : undefined, scopeEmpty, error: '' });
    }).catch(cause => {
      if (active) setResponse({ key, items: [], scopeEmpty: false, error: `Could not load discovery issues. ${cause instanceof Error ? cause.message : 'Check the data service and retry.'}` });
    });
    return () => { active = false; };
  }, [key, filter, runId, navigation.cursor]);
  function change(patch: Partial<IssueFilter>) {
    setFilter(current => ({ ...current, ...patch })); setNavigation({ runId, previous: [] }); setBatch(undefined);
  }
  function refresh() { setLocalRevision(value => value + 1); onChanged?.(); }
  async function perform(id: string, operation: () => Promise<unknown>, message: string) {
    setSaving(id); setNotice(''); setActionError('');
    try { await operation(); select([{ id, name: '' }], false); refresh(); setNotice(message); return true; }
    catch (cause) { setActionError(`Could not save finding review. ${cause instanceof Error ? cause.message : 'Check the data service and retry.'}`); return false; }
    finally { setSaving(''); }
  }
  function target(issue: DiscoveryIssue): Target {
    return { id: issue.id, name: issueAffectedItems(issue).map(item => item.name).join(', ') || issue.area };
  }
  function select(targets: Target[], checked: boolean) {
    const next = new Map(selected);
    for (const item of targets) { if (checked) next.set(item.id, item); else next.delete(item.id); }
    setSelection({ key: selectionKey, items: next });
  }
  async function acknowledgeBatch() {
    if (!batch) return;
    setSaving('batch'); setNotice(''); setActionError('');
    const failures: string[] = [];
    const successful: Target[] = [];
    try {
      for (const item of batch) {
        try { await acknowledgeIssue(item.id, true); successful.push(item); }
        catch (cause) { failures.push(`${item.name}: ${cause instanceof Error ? cause.message : 'Review write failed.'}`); }
      }
      select(successful, false); refresh();
      setNotice(`${successful.length} findings acknowledged; ${failures.length} not acknowledged. Acknowledgement does not resolve findings.`);
      if (failures.length) setActionError(failures.join(' '));
    } finally { setSaving(''); setBatch(undefined); }
  }
  const reviewable = issues.filter(issue => !issue.resolvedAt && !issue.acknowledgedAt).map(target);
  const filtersActive = Boolean(filter.query) || filter.state !== 'unreviewed' || Boolean(latestRunId && scope !== 'latest');
  const noReviewNeeded = !response.scopeEmpty && !filter.query.trim() && filter.state === 'unreviewed' && !navigation.previous.length;
  const groups = new Map<string, DiscoveryIssue[]>();
  for (const issue of issues) {
    const groupKey = grouped ? `${issue.kind}:${issue.code}` : 'all';
    const rows = groups.get(groupKey) ?? []; rows.push(issue); groups.set(groupKey, rows);
  }
  return <section aria-labelledby="discovery-issues-heading" className="min-w-0 rounded-2xl border border-border bg-card p-400">
    <div className="flex flex-wrap items-baseline gap-x-300 gap-y-100"><h2 id="discovery-issues-heading" className="text-400 font-semibold">Findings</h2><p className="text-200 text-metadata-foreground">Acknowledgement does not resolve findings.</p></div>
    <div role="group" aria-label="Discovery issue filters" className="mt-300 flex flex-wrap items-center gap-200">
      <input aria-label="Search discovery issues" placeholder="Finding, workspace, or error" className={`${control} w-full sm:w-80 sm:max-w-[420px]`} value={filter.query} onChange={event => change({ query: event.target.value })} />
      <select aria-label="Finding scope" title="Latest scan: findings last reported by the last finished scan, not an immutable historical list." className={`${control} max-w-full`} value={latestRunId ? scope : 'all'} onChange={event => {
        setScope(event.target.value === 'latest' ? 'latest' : 'all'); change({ state: 'unresolved' });
      }}><option value="latest" disabled={!latestRunId}>Latest scan findings</option><option value="all">All saved findings</option></select>
      <select aria-label="Issue review state" className={`${control} max-w-full`} value={filter.state} onChange={event => {
        const state = event.target.value;
        if (state === 'unreviewed' || state === 'unresolved' || state === 'acknowledged' || state === 'resolved' || state === 'all') change({ state });
      }}><option value="unreviewed">Needs review</option><option value="unresolved">All unresolved</option><option value="acknowledged">Acknowledged (still open)</option><option value="resolved">Resolved</option><option value="all">All issues</option></select>
      {filtersActive && <button className={action} onClick={() => { setScope('latest'); change({ state: 'unreviewed', query: '' }); }}>Reset filters</button>}
    </div>
    {issues.length > 0 && <div className="mt-200 flex flex-wrap items-center justify-between gap-200">
      <label className="inline-flex min-h-control items-center gap-200 text-200 text-metadata-foreground"><span className="finding-selection"><input type="checkbox" className="accent-primary" disabled={pending || !!saving || !reviewable.length}
        checked={reviewable.length > 0 && reviewable.every(item => selected.has(item.id))} onChange={event => select(reviewable, event.target.checked)} /></span>Select this page's unreviewed findings</label>
      <div className="flex flex-wrap gap-200">
        {selected.size > 0 && <button className={action} disabled={!!saving} onClick={() => setBatch([...selected.values()])}>Acknowledge selected ({selected.size})</button>}
        <label className="flex flex-wrap items-center gap-200 text-200 text-metadata-foreground">Group by<select aria-label="Group findings by" className={control} value={grouped ? 'type' : 'resource'} onChange={event => setGrouped(event.target.value === 'type')}><option value="resource">Workspace / resource</option><option value="type">Finding type</option></select></label>
      </div>
    </div>}
    {batch && <section aria-label="Confirm batch acknowledgement" className="mt-200 rounded-xl border border-border bg-muted/40 p-300 text-200">
      <p className="font-medium">Acknowledge {batch.length} selected findings?</p><p className="mt-100 text-metadata-foreground">Only the resources listed below will be acknowledged. No findings will be resolved.</p>
      <ul className="mt-200 max-h-48 overflow-auto">{batch.map(item => <li key={item.id} className="break-words">{item.name}</li>)}</ul>
      <div className="mt-200 flex flex-wrap gap-200"><button className={action} disabled={!!saving} onClick={() => void acknowledgeBatch()}>{saving === 'batch' ? 'Saving reviews...' : 'Confirm acknowledgement'}</button><button className={action} disabled={!!saving} onClick={() => setBatch(undefined)}>Cancel</button></div>
    </section>}
    {notice && <p role="status" className="mt-200 text-200 text-metadata-foreground">{notice}</p>}
    {(actionError || !pending && response.error) && <p role="alert" className="mt-200 break-words text-warning">{actionError || response.error}<button className={action} onClick={() => { setActionError(''); setLocalRevision(value => value + 1); }}>Reload issues</button></p>}
    {pending && <p role="status" className="mt-200 text-metadata-foreground">Loading discovery issues...</p>}
    {!pending && !response.error && !issues.length && <div role="status" className="rounded-xl bg-muted/30 px-400 py-600 text-center text-metadata-foreground">
      <p className="font-medium">{navigation.previous.length ? 'No findings on this page.' : response.scopeEmpty ? runId ? 'No findings recorded for this scan.' : 'No saved discovery findings.' : noReviewNeeded ? 'No findings need review.' : 'No findings match your filters.'}</p>
      {noReviewNeeded && <><p className="mt-100 text-200">Acknowledged findings may remain unresolved.</p><button className={`${action} mt-200`} onClick={() => change({ state: 'unresolved' })}>View all unresolved</button></>}
    </div>}
    {issues.length > 0 && <div aria-hidden="true" className="finding-headings mt-200 hidden items-center gap-200 border-b border-border text-200 font-medium text-metadata-foreground xl:grid">
      <span /><div className="grid grid-cols-[minmax(0,1fr)_200px_110px] items-center gap-200 px-200 py-200"><span>Workspace / Finding</span><span>Review state</span><span>Last reported</span></div><span className="px-200">Actions</span>
    </div>}
    {[...groups].map(([groupKey, rows]) => <section key={groupKey} aria-label={grouped ? `${rows[0].code} findings on this page` : undefined}>
      {grouped && <div className="mt-200 flex flex-wrap items-center justify-between gap-200 rounded-lg bg-muted/50 px-200 py-100 text-200">
        <h3 className="font-medium">{rows[0].area} · {rows[0].code} · {rows.length} on this page</h3>
        {rows.some(issue => !issue.resolvedAt && !issue.acknowledgedAt) && <button className={action} disabled={!!saving} onClick={() => setBatch(rows.filter(issue => !issue.resolvedAt && !issue.acknowledgedAt).map(target))}>Acknowledge unreviewed in this group</button>}
      </div>}
      <ul className="divide-y divide-border" aria-label={grouped ? `${rows[0].code} findings` : 'Discovery issues'}>
        {rows.map(issue => <FindingRow key={issue.id} issue={issue} selected={selected.has(issue.id)} saving={saving}
          onSelect={checked => select([target(issue)], checked)} workspaces={workspaces} records={records} onWorkspace={onWorkspace} onRecord={onRecord} onRun={onRun}
          onAcknowledge={() => perform(issue.id, () => acknowledgeIssue(issue.id, !issue.acknowledgedAt), issue.acknowledgedAt ? 'Finding returned to Needs review.' : 'Finding acknowledged. It remains unresolved.')}
          onResolve={note => perform(issue.id, () => resolveIssue(issue.id, note), 'User-reported resolution saved. This is not proof of recovery or migration success.')}
          onReopen={() => perform(issue.id, () => reopenIssue(issue.id), 'Finding reopened and returned to Needs review.')} />)}
      </ul>
    </section>)}
    {(issues.length > 0 || navigation.previous.length > 0) && <CursorPagination label="Discovery issues" noun="findings" page={navigation.previous.length} count={issues.length} pending={pending} hasNext={!pending && Boolean(response.next)}
      onFirst={() => setNavigation({ runId, previous: [] })}
      onPrevious={() => setNavigation({ runId, cursor: navigation.previous.at(-1), previous: navigation.previous.slice(0, -1) })}
      onNext={() => { if (response.next) setNavigation({ runId, cursor: response.next, previous: [...navigation.previous, navigation.cursor] }); }} />}
  </section>;
}

function FindingRow({ issue, selected, saving, onSelect, workspaces, records, onWorkspace, onRecord, onRun, onAcknowledge, onResolve, onReopen }: {
  issue: DiscoveryIssue; selected: boolean; saving: string; onSelect(checked: boolean): void;
  workspaces: WorkspaceInventory[]; records: MigrationRecord[]; onWorkspace: Props['onWorkspace']; onRecord: Props['onRecord']; onRun: Props['onRun'];
  onAcknowledge(): Promise<boolean>; onResolve(note: string): Promise<boolean>; onReopen(): Promise<boolean>;
}) {
  const disclosure = useRef<HTMLDetailsElement>(null);
  const [resolving, setResolving] = useState(false);
  const [reason, setReason] = useState('');
  const [copyFeedback, setCopyFeedback] = useState({ copied: false, error: '' });
  const affected = issueAffectedItems(issue);
  const name = affected.map(item => item.name).join(', ') || issue.area;
  const userReported = !!issue.resolvedAt && !!issue.userResolvedAt && Date.parse(issue.resolvedAt) === Date.parse(issue.userResolvedAt);
  const metadataOnly = ['capacity', 'domain', 'catalog'].includes(issue.kind);
  const detailsId = `finding-${issue.id}`;
  return <li className="finding-row grid min-w-0 items-start gap-200 py-200">
    <label className="finding-selection"><input type="checkbox" className="accent-primary" aria-label={`Select finding ${name}`} disabled={!!saving || !!issue.acknowledgedAt || !!issue.resolvedAt} checked={selected} onChange={event => onSelect(event.target.checked)} /></label>
    <details ref={disclosure} className="group min-w-0">
      <summary className="grid min-h-control cursor-pointer list-none items-center gap-200 rounded-lg px-200 py-200 hover:bg-muted md:grid-cols-[minmax(0,1fr)_200px_110px] [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-0 items-start gap-200"><ChevronDown aria-hidden="true" className="icon-size-200 mt-100 shrink-0 transition-transform group-open:rotate-180" /><span className="min-w-0 break-words font-medium">{name}<span className="mt-100 block text-200 font-normal text-metadata-foreground">{issue.area}{metadataOnly && <span title="This finding concerns metadata enrichment, not proof of missing endpoints or a failed migration."> · Metadata only</span>}</span></span></span>
        <span><StatePill tone={issue.resolvedAt ? userReported ? 'neutral' : 'success' : issue.acknowledgedAt ? 'neutral' : 'warning'}>{issue.resolvedAt ? userReported ? 'Resolved · user reported' : 'Resolved · observed' : issue.acknowledgedAt ? 'Acknowledged · unresolved' : 'Needs review'}</StatePill></span>
        <span className="text-200"><span className="mr-100 text-metadata-foreground xl:hidden">Last reported:</span><RelativeTime value={issue.lastSeenAt} /></span>
      </summary>
      <div id={detailsId} className="space-y-200 border-t border-border px-300 py-300 text-200">
        <div className="rounded-lg border border-warning/25 bg-warning-background p-300">
          <div className="flex flex-wrap items-center justify-between gap-100"><p className="font-semibold text-warning">{issue.code}</p><button className={action} onClick={async () => {
            setCopyFeedback({ copied: false, error: '' });
            try { await navigator.clipboard.writeText(`${issue.area}\n${issue.code}\n${issue.message}\nResources: ${name}\nLast reported: ${issue.lastSeenAt}\nSource run: ${issue.lastRunId || 'Not recorded'}`); setCopyFeedback({ copied: true, error: '' }); }
            catch (cause) { setCopyFeedback({ copied: false, error: `Could not copy error details. ${cause instanceof Error ? cause.message : 'Check browser clipboard permissions.'}` }); }
          }}><Copy aria-hidden="true" className="mr-100 icon-size-200" />Copy error details</button></div>
          <p className="mt-100 break-words text-metadata-foreground">{issue.message}</p>
          {copyFeedback.copied && <p role="status" className="mt-100 text-metadata-foreground">Error details copied.</p>}
          {copyFeedback.error && <p role="alert" className="mt-100 break-words text-warning">{copyFeedback.error}</p>}
        </div>
        {metadataOnly && <details className="rounded-lg border border-border p-200">
          <summary className="min-h-control cursor-pointer font-medium text-primary">{issue.kind === 'capacity' ? 'Review capacity access' : 'Review domain discovery'}</summary>
          <p className="mt-100 text-metadata-foreground">{issue.kind === 'capacity'
            ? 'Check the assigned capacity ID, the app discovery identity, Capacity.Read.All, and access to that capacity. An absent capacity in List Capacities does not prove which permission is missing. Rerun discovery after remediation.'
            : 'Check domain-listing access for the app discovery identity and workspace domain assignments. Rerun discovery after remediation. Missing domain details do not establish missing endpoints.'}</p>
        </details>}
        <p>Resource: <Identifier label="finding resource" value={issue.resourceId} full /></p>
        <p>First observed: <RelativeTime value={issue.firstSeenAt} /></p>
        {issue.resolvedAt && <p>{userReported ? 'User-reported resolution:' : 'Recovery observed:'} <RelativeTime value={issue.resolvedAt} /></p>}
        {issue.userResolvedAt && <p className="break-words text-metadata-foreground">Last user-reported resolution: <RelativeTime value={issue.userResolvedAt} /> · {issue.resolutionNote}</p>}
        {resolving && !issue.resolvedAt && <form aria-label={`Resolve finding for ${name}`} className="rounded-xl border border-border bg-muted/30 p-300" onSubmit={event => {
          event.preventDefault(); void onResolve(reason).then(saved => { if (saved) { setResolving(false); setReason(''); } });
        }}>
          <label className="block font-medium">Resolution reason<textarea aria-label={`Resolution reason for ${name}`} autoFocus className={`${control} mt-200 block min-h-24 w-full`} maxLength={1000} value={reason} onChange={event => setReason(event.target.value)} required /></label>
          <p className="mt-200 text-metadata-foreground">This records your reported resolution. It does not change Fabric, prove recovery, or validate migration. A newer failed observation will reopen this finding.</p>
          <div className="mt-200 flex flex-wrap gap-200"><button className={action} disabled={!!saving || !reason.trim()} type="submit">{saving === issue.id ? 'Saving...' : 'Confirm resolution'}</button><button className={action} disabled={!!saving} type="button" onClick={() => setResolving(false)}>Cancel resolution</button></div>
        </form>}
        <div className="flex flex-wrap gap-200">
          {issue.lastRunId && <button className={action} onClick={() => onRun(issue.lastRunId!)}>View source run</button>}
          {affected.map(resource => {
            const workspace = workspaces.find(item => item.workspace.id === resource.id);
            const record = records.find(item => item.id === resource.id);
            return workspace || record ? <button key={resource.id} className={`${action} max-w-full text-left`} onClick={() => workspace ? onWorkspace(workspace) : record && onRecord(record)}><span className="min-w-0 [overflow-wrap:anywhere]">View {resource.name}</span></button> : null;
          })}
        </div>
      </div>
    </details>
    <div className="finding-actions flex flex-wrap items-center gap-100 px-200 xl:py-200">
      {issue.resolvedAt ? <button className={action} disabled={!!saving} onClick={() => void onReopen()}>Reopen finding</button> : <>
        <button className={reviewAction} disabled={!!saving} onClick={() => void onAcknowledge()}>{saving === issue.id ? 'Saving...' : issue.acknowledgedAt ? 'Mark unreviewed' : 'Acknowledge'}</button>
        <button className={resolutionAction} aria-controls={detailsId} disabled={!!saving} onClick={() => { setResolving(true); if (disclosure.current) disclosure.current.open = true; }}>Record resolution</button>
      </>}
    </div>
  </li>;
}
