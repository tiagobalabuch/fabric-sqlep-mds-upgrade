import { useEffect, useState } from 'react';
import { ChevronDown, CircleHelp, Radar } from 'lucide-react';
import type { MigrationRecord } from '@rayfin-app/shared';
import type { DiscoveryController } from '@/hooks/use-persistent-discovery';
import type { WorkspaceInventory } from '@/services/fabric-discovery';
import { DiscoveryHistory, type DiscoveryFocus } from './DiscoveryHistory';
import { DiscoveryIssues } from './DiscoveryIssues';
import { Identifier, RelativeTime, StatePill } from './MetadataPresentation';
import { isGuid } from '@/lib/migration';
import type { DiscoveryRun } from '@rayfin-app/shared';
import { countDiscoveryRuns } from '@/services/discovery-store';
import type { IssueSummary } from '@/services/discovery-issues';
import { discoveryRunReason, discoveryRunTitle } from '@/lib/discovery-issues';

function runOutcome(run: DiscoveryRun) {
  if (run.status === 'Failed') return { label: 'Scan failed', description: discoveryRunReason(run), tone: 'danger' as const };
  if (run.status === 'Cancelled') return { label: 'Scan stopped', description: run.message || 'Saved observations may be incomplete.', tone: 'warning' as const };
  if (run.status === 'Completed') return { label: 'Discovery succeeded', description: '', tone: 'success' as const };
  return { label: run.status, description: discoveryRunReason(run), tone: 'warning' as const };
}

export function DiscoveryPage({ discovery, review, records, focus, onWorkspace, onRecord, onRun }: {
  discovery: DiscoveryController; records: MigrationRecord[]; focus?: DiscoveryFocus;
  review?: { summary?: IssueSummary; pending: boolean; refresh(): void };
  onWorkspace(item: WorkspaceInventory): void; onRecord(record: MigrationRecord): void; onRun(id: string): void;
}) {
  const [choice, setChoice] = useState<{ tab: 'issues' | 'history'; focus?: DiscoveryFocus }>({ tab: 'issues' });
  const tab = focus && (choice.focus?.id !== focus.id || choice.focus?.revision !== focus.revision) ? 'history' : choice.tab;
  const [error, setError] = useState('');
  const [countRevision, setCountRevision] = useState(0);
  const countKey = JSON.stringify([discovery.revision, discovery.runs.map(run => [run.id, run.status, run.finishedAt]), countRevision]);
  const [historyCount, setHistoryCount] = useState<{ key: string; count?: number; error: string }>({ key: '', error: '' });
  useEffect(() => {
    let active = true;
    countDiscoveryRuns().then(count => { if (active) setHistoryCount({ key: countKey, count, error: '' }); })
      .catch(cause => { if (active) setHistoryCount({ key: countKey, error: `Could not count saved discovery runs. ${cause instanceof Error ? cause.message : 'Check the data service and retry.'}` }); });
    return () => { active = false; };
  }, [countKey]);
  const active = discovery.runs.filter(run => ['Queued', 'Running'].includes(run.status));
  const latest = discovery.runs.filter(run => run.finishedAt && !['Queued', 'Running'].includes(run.status))
    .sort((a, b) => Date.parse(b.finishedAt) - Date.parse(a.finishedAt) || b.id.localeCompare(a.id))[0];
  const outcome = latest && runOutcome(latest);
  const workspaceId = latest?.scope === 'workspace' ? latest.workspaceId || (isGuid(latest.target) ? latest.target : '') : '';
  const workspace = workspaceId ? discovery.snapshot?.workspaces.find(item => item.workspace.id.toLowerCase() === workspaceId.toLowerCase())?.workspace : undefined;
  return <div className="min-w-0 space-y-400">
    {discovery.loading && <p role="status" className="text-200 text-metadata-foreground">Loading saved scan outcome...</p>}
    {!discovery.loading && latest && outcome && <section aria-labelledby="latest-scan-heading" className="surface-panel grid min-w-0 items-center gap-500 rounded-2xl border border-border border-t-2 border-t-primary p-400 md:p-500 lg:grid-cols-[minmax(0,1fr)_auto]">
      <div className="min-w-0">
        <div className="flex min-w-0 flex-wrap items-center gap-200"><Radar aria-hidden="true" className="icon-size-300 text-primary" /><h2 id="latest-scan-heading" className="text-400 font-semibold">Last finished scan</h2><StatePill tone={outcome.tone}>{outcome.label}</StatePill></div>
        {latest.scope === 'workspace' && workspaceId ? <div className="mt-100 flex min-w-0 flex-wrap items-center gap-200 text-200 text-metadata-foreground">
          <span>{discoveryRunTitle(latest.scope)}</span>
          <span className="min-w-0 break-words">{workspace ? `Workspace: ${workspace.displayName}` : 'Workspace lookup:'}</span>
          <Identifier label="workspace ID" value={workspaceId} />
        </div> : <p className="mt-100 break-words text-200 text-metadata-foreground">{discoveryRunTitle(latest.scope)}{latest.target ? `: ${latest.target}` : ''}</p>}
        {outcome.description && <p className="mt-100 break-words text-200 text-metadata-foreground">{outcome.description}</p>}
      </div>
      <div className="grid min-w-0 grid-cols-2 items-center gap-x-400 gap-y-200 border-t border-border pt-300 text-200 sm:grid-cols-3 lg:border-l lg:border-t-0 lg:pl-400 lg:pt-0">
        <p><strong className="block font-numeric text-400 font-semibold">{latest.scannedWorkspaces.toLocaleString()} / {latest.totalWorkspaces.toLocaleString()}</strong>{' '}<span className="text-metadata-foreground">{latest.totalWorkspaces === 1 ? 'Workspace' : 'Workspaces'} checked</span></p>
        <p><strong className="block font-numeric text-400 font-semibold">{latest.endpointCount.toLocaleString()}</strong>{' '}<span className="text-metadata-foreground">Endpoints found</span></p>
        <p><RelativeTime value={latest.finishedAt} metric /><span className="text-metadata-foreground">Finished</span></p>
        <button className="min-h-control justify-self-start rounded-lg px-200 text-200 font-medium text-primary hover:bg-accent sm:col-span-3 sm:justify-self-end" onClick={() => onRun(latest.id)}>View run details</button>
      </div>
    </section>}
    {!discovery.loading && !latest && !active.length && <p className="text-200 text-metadata-foreground">No finished scans yet. Select Rediscover environment to inventory accessible SQL endpoints.</p>}
    {active.length > 0 && <section aria-label="Active discovery tasks" className="rounded-xl border border-primary/20 bg-accent p-400">
      <p role="status" className="font-medium">{discovery.running ? discovery.progress?.completedAt ? 'Saving discovery and its trace...' : `Scanning ${discovery.progress?.scannedWorkspaces ?? 0} of ${discovery.progress?.totalWorkspaces ?? 0} workspaces` : 'Discovery is queued'}</p>
      <ul className="mt-200 text-200">{active.map(run => <li key={run.id} className="break-words">{run.scope === 'environment' ? 'Environment discovery' : run.target}: {run.status}</li>)}</ul>
    </section>}
    {(discovery.error || error) && <p role="alert" className="rounded-xl border border-warning/30 bg-warning-background p-300 text-warning">{discovery.error || error}<button className="ml-200 min-h-control rounded-lg text-primary hover:underline" onClick={() => void discovery.reload().then(() => setError('')).catch(cause => setError(`Could not reload discovery. ${String(cause)}`))}>Reload saved discovery</button></p>}
    <div className="flex min-w-0 flex-wrap items-start justify-between gap-200 border-b border-border">
    <div role="tablist" aria-label="Discovery sections" className="flex flex-wrap gap-200">
      {(['issues', 'history'] as const).map((id, index) => <button key={id} role="tab" id={`discovery-${id}-tab`} aria-selected={tab === id} aria-controls="discovery-panel" tabIndex={tab === id ? 0 : -1}
        aria-label={id === 'issues' ? 'Issues' : 'Run history'} aria-describedby={`discovery-${id}-count`} title={id === 'issues' ? 'Findings needing review across all saved scans. Acknowledged and resolved findings do not contribute.' : 'All saved runs, including archived history.'}
        className={`inline-flex min-h-control items-center gap-200 border-b-2 px-400 py-200 text-200 font-medium ${tab === id ? 'border-primary bg-accent text-primary' : 'border-transparent text-metadata-foreground hover:bg-muted'}`}
        onClick={() => setChoice({ tab: id, focus })}
        onKeyDown={event => {
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
          event.preventDefault();
          const next = event.key === 'Home' ? 'issues' : event.key === 'End' ? 'history' : index === 0 ? 'history' : 'issues';
          setChoice({ tab: next, focus }); event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(`#discovery-${next}-tab`)?.focus();
        }}>{id === 'issues' ? 'Issues' : 'Run history'}{(id === 'history' || review) && <span className={`rounded-full px-200 py-100 font-numeric ${id === 'issues' && review?.summary?.unreviewed ? 'bg-warning-background font-semibold text-warning' : 'bg-muted'}`} aria-hidden="true">{id === 'issues' ? review?.summary?.unreviewed ?? '—' : historyCount.key === countKey ? historyCount.count ?? 'Unavailable' : '—'}</span>}<span id={`discovery-${id}-count`} className="sr-only">{id === 'issues' && review?.summary ? `${review.summary.unreviewed} need review; ${review.summary.unresolved} remain unresolved` : id === 'history' && historyCount.key === countKey && historyCount.count !== undefined ? `${historyCount.count} saved runs including archives` : 'Count not confirmed'}</span></button>)}
    </div>
    <details className="group min-w-0 max-w-full rounded-lg">
      <summary className="flex min-h-control cursor-pointer list-none items-center gap-200 rounded-lg px-200 text-200 text-primary hover:bg-accent [&::-webkit-details-marker]:hidden"><CircleHelp aria-hidden="true" className="icon-size-200" />Discovery help<ChevronDown aria-hidden="true" className="icon-size-100 transition-transform group-open:rotate-180" /></summary>
      <div className="max-w-lg space-y-200 rounded-xl border border-border bg-card p-300 text-200 text-metadata-foreground">
        <p>Discovery is read-only. Queued or interrupted tasks resume while the app is open; migration operations are separate.</p>
        <p>Findings are grouped by resource and error code. Acknowledgement changes review state, not resolution. Record resolution saves a user-reported closure with a reason; only a newer successful observation confirms recovery. A newer failure reopens a resolved finding.</p>
        <p>Latest scan findings are deduplicated findings last reported by the last finished scan. Source-run details retain its original trace. All unresolved findings can include earlier scans.</p>
        <p>Last reported is the finding's latest discovery observation, not a synchronization or capacity health-check timestamp.</p>
        <h3 className="font-semibold text-foreground">Run evidence</h3>
        <p>History is shared editable app data, not an immutable compliance audit. Refresh audit only reloads saved evidence; Discover again and Repeat lookup start new discovery operations.</p>
        <p>Workspace snapshots count first observations, updates and unchanged saved snapshots, not Fabric resource creation or deletion. Resource change events compare selected metadata; incomplete scans retain prior observations.</p>
        <p>Coverage counts unique resources, not HTTP attempts. Environment inventory omits empty and staging-only workspaces; explicit lookups may retain empty workspaces. Expected exclusions do not explain Partial by themselves.</p>
        <p>Run duration includes client work, waits and saving. API duration measures observed transport/response handling, excluding audit writes and retry waits; neither is Fabric execution time. An HTTP response does not establish complete collection or a successful save, and an unconfirmed attempt does not establish dispatch or cancellation.</p>
        <p>API rows shorten saved routes using {'{id}'} for workspace IDs; expand for the actual saved URL. Workspace names come from currently loaded inventory. Key events hides routine collection ticks; All activity and exports retain them.</p>
        <p>No credentials, raw provider bodies or continuation tokens are collected. Missing historical traces cannot be reconstructed.</p>
      </div>
    </details>
    </div>
    {historyCount.key === countKey && historyCount.error && <p role="alert" className="text-200 text-warning">{historyCount.error}<button className="ml-200 min-h-control rounded-lg text-primary hover:underline" onClick={() => setCountRevision(value => value + 1)}>Retry history count</button></p>}
    <div id="discovery-panel" role="tabpanel" aria-labelledby={`discovery-${tab}-tab`}>
      {tab === 'history' ? <DiscoveryHistory runs={discovery.runs} records={records} focus={focus} workspaces={discovery.snapshot?.workspaces}
        findingsRunId={latest?.id} onFindings={() => {
          setChoice({ tab: 'issues', focus }); document.getElementById('discovery-issues-tab')?.focus();
        }}
        totalCount={historyCount.key === countKey ? historyCount.count : undefined}
        onRetry={(record, retryOf) => void discovery.enqueue(record, retryOf).then(() => setError('')).catch(cause => setError(`Could not queue discovery. ${String(cause)}`))} />
        : <DiscoveryIssues latestRunId={latest?.id} revision={discovery.revision} workspaces={discovery.snapshot?.workspaces ?? []} records={records} onWorkspace={onWorkspace} onRecord={onRecord} onRun={onRun} onChanged={review?.refresh} />}
    </div>
  </div>;
}
