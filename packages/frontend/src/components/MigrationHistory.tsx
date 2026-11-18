import { useMemo, useState, type ReactNode } from 'react';
import { AlertTriangle, CircleCheck, CircleX, Clock3, Copy, Download, Flag } from 'lucide-react';
import { Identifier, StatePill, type StatusTone } from './MetadataPresentation';
import type { MigrationEvent } from '@/lib/migration';
import {
  historyActivities, historyEvidence, historyEvidenceText, matchesHistoryFilter,
  type HistoryActivity, type HistoryContext, type HistoryFilter,
} from '@/lib/migration-history';

const filters: { value: HistoryFilter; label: string }[] = [
  { value: 'all', label: 'All' }, { value: 'attention', label: 'Needs attention' },
  { value: 'version', label: 'Version' }, { value: 'preflight', label: 'Preflight' }, { value: 'upgrade', label: 'Upgrade' }, { value: 'milestone', label: 'Milestones' },
];
const button = 'inline-flex min-h-control items-center justify-center gap-200 rounded-lg border border-border bg-card px-300 py-200 text-200 font-medium hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50';
const iconTones: Record<StatusTone, string> = {
  neutral: 'border-border bg-muted text-muted-foreground',
  info: 'border-info/20 bg-info-background text-info',
  warning: 'border-warning/20 bg-warning-background text-warning',
  danger: 'border-destructive/20 bg-destructive/10 text-destructive',
  success: 'border-success/20 bg-success-background text-success',
};

function appearance(item: HistoryActivity) {
  if (item.state === 'Unavailable' || item.httpStatus === 404 || item.state === 'Unknown' || item.state === 'Unmapped'
    || item.requestOnly || item.correlationIssue) return { tone: 'warning' as const, Icon: AlertTriangle };
  if (item.state === 'Failed') return { tone: 'danger' as const, Icon: CircleX };
  if (item.state === 'Succeeded') return { tone: item.category === 'upgrade' ? 'info' as const : 'success' as const, Icon: CircleCheck };
  if (item.category === 'milestone') return { tone: 'info' as const, Icon: Flag };
  return { tone: item.state === 'Pending' ? 'info' as const : 'neutral' as const, Icon: Clock3 };
}
function utc(value: string) {
  return new Date(value).toLocaleString(undefined, { timeZone: 'UTC', dateStyle: 'medium', timeStyle: 'short' }) + ' UTC';
}

export function MigrationHistory({ events, context }: { events: MigrationEvent[]; context: HistoryContext }) {
  const activities = useMemo(() => historyActivities(events), [events]);
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [scope, setScope] = useState<'all' | 'filtered'>('all');
  const [copying, setCopying] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const matching = activities.filter(item => matchesHistoryFilter(item, filter));
  const exportItems = scope === 'all' ? activities : matching;
  const scopeLabel = scope === 'all' ? 'all history' : `filtered activities (${filters.find(item => item.value === filter)?.label})`;
  const exportCount = `${exportItems.length} ${exportItems.length === 1 ? 'activity' : 'activities'}`;
  async function copyEvidence() {
    setCopying(true); setFeedback(''); setError('');
    try {
      await navigator.clipboard.writeText(historyEvidenceText(historyEvidence(context, exportItems, scope, filter)));
      setFeedback(`Copied ${scopeLabel}: ${exportCount}.`);
    } catch (cause) {
      setError(`Could not copy evidence. ${cause instanceof Error ? cause.message : 'Check clipboard permissions and retry.'}`);
    } finally { setCopying(false); }
  }
  function downloadEvidence() {
    setFeedback(''); setError('');
    try {
      const evidence = historyEvidence(context, exportItems, scope, filter);
      const url = URL.createObjectURL(new Blob([JSON.stringify(evidence, null, 2)], { type: 'application/json' }));
      try {
        const link = document.createElement('a');
        link.href = url; link.download = `mdsynclens-history-${context.endpointId || context.workspaceId || 'item'}.json`;
        link.click();
      } finally { setTimeout(() => URL.revokeObjectURL(url), 0); }
      setFeedback(`JSON download requested for ${scopeLabel}: ${exportCount}.`);
    } catch (cause) {
      setError(`Could not export evidence. ${cause instanceof Error ? cause.message : 'Check browser download permissions and retry.'}`);
    }
  }
  return <div className="mt-500 min-w-0 space-y-400">
    <div role="group" aria-label="History filters" className="flex flex-wrap gap-200">
      {filters.map(item => <button key={item.value} aria-pressed={filter === item.value}
        className={`${button} ${filter === item.value ? 'border-primary bg-accent text-primary' : 'text-muted-foreground'}`}
        onClick={() => { setFilter(item.value); setFeedback(''); setError(''); }}>
        {item.label} ({activities.filter(activity => matchesHistoryFilter(activity, item.value)).length})
      </button>)}
    </div>
    <div className="flex flex-wrap items-end justify-between gap-300">
      <label className="flex flex-col gap-100 text-200 text-muted-foreground">Export scope
        <select value={scope} className="min-h-control max-w-full rounded-lg border border-input bg-card px-300 text-foreground"
          onChange={event => { setScope(event.target.value === 'filtered' ? 'filtered' : 'all'); setFeedback(''); setError(''); }}>
          <option value="all">All history</option><option value="filtered">Filtered activities</option>
        </select>
      </label>
      <div className="flex flex-wrap gap-200">
        <button className={button} disabled={copying || !exportItems.length} onClick={() => void copyEvidence()}><Copy className="icon-size-200" />{copying ? 'Copying evidence...' : 'Copy evidence summary'}</button>
        <button className={button} disabled={!exportItems.length} onClick={downloadEvidence}><Download className="icon-size-200" />Download JSON</button>
      </div>
    </div>
    <p role="status" className="text-200 text-muted-foreground">Showing {matching.length} of {activities.length} activities ({matching.reduce((sum, item) => sum + item.entries.length, 0)} saved entries). Exports include {scopeLabel}.</p>
    {feedback && <p role="status" className="text-200 text-success">{feedback}</p>}
    {error && <p role="alert" className="text-200 text-destructive">{error}</p>}
    {matching.length ? <ol key={filter} aria-label="Item evidence timeline" className="history-timeline-enter">
      {matching.map((item, index) => {
        const { tone, Icon } = appearance(item);
        return <li key={item.id} className="relative flex min-w-0 gap-300 pb-500 last:pb-0">
          {index < matching.length - 1 && <span aria-hidden="true" className="absolute -bottom-400 left-400 top-400 w-px bg-border" />}
          <span aria-hidden="true" className={`relative z-10 flex h-800 w-800 shrink-0 items-center justify-center rounded-full border ${iconTones[tone]}`}><Icon className="icon-size-200" /></span>
          <article className="min-w-0 flex-1">
            <header className="flex flex-col gap-200 md:flex-row md:items-start md:justify-between">
              <div className="flex min-w-0 flex-wrap items-center gap-200">
                <h3 className="text-300 font-semibold [overflow-wrap:anywhere]">{item.title}</h3>
                <StatePill tone={tone}>{item.httpStatus ? `HTTP ${item.httpStatus}` : item.requestOnly ? 'No outcome recorded' : item.state || (item.category === 'milestone' ? 'Milestone' : 'Recorded')}</StatePill>
              </div>
              <time dateTime={item.at} title={item.at} className="text-200 text-muted-foreground md:shrink-0">{utc(item.at)}</time>
            </header>
            <p className="mt-200 text-200 text-muted-foreground">{item.summary}</p>
            {item.correlationIssue && <p className="mt-200 text-200 text-warning">Recorded correlation could not be reconciled. Original entries remain separate.</p>}
            <HistoryDetails item={item} />
          </article>
        </li>;
      })}
    </ol> : <p className="py-600 text-center text-200 text-muted-foreground">{activities.length ? 'No activities match this filter.' : 'No saved activity for this item yet.'}</p>}
  </div>;
}

function HistoryDetails({ item }: { item: HistoryActivity }) {
  const request = item.entries.find(entry => entry.event.assessment?.phase === 'request')?.event;
  const result = item.entries.find(entry => entry.event.assessment?.phase === 'result')?.event;
  const evidence = result?.assessment || request?.assessment;
  const snapshot = evidence?.attempt;
  const requestSnapshot = request?.assessment?.attempt;
  const route = snapshot?.kind === 'version' ? 'metadataSyncMigrationStatus' : 'preflightMetadataSyncUpgrade';
  const reference = snapshot ? `${snapshot.kind === 'version' ? 'GET' : 'POST'} https://api.fabric.microsoft.com/v1/workspaces/${snapshot.workspaceId}/sqlEndpoints/${snapshot.endpointId}/${route}` : undefined;
  const requestReference = requestSnapshot?.operationId ? `GET https://api.fabric.microsoft.com/v1/operations/${requestSnapshot.operationId}` : reference;
  const savedIds = evidence ? [] : [...new Set(item.entries.flatMap(entry =>
    entry.event.detail.match(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi) || []))].slice(0, 8);
  return <details className="mt-200 min-w-0 text-200">
    <summary className="min-h-control cursor-pointer rounded-lg py-200 font-medium text-primary focus-visible:outline-2 focus-visible:outline-ring">{item.category === 'version' || item.category === 'preflight' ? 'Request & trace details' : 'Saved evidence details'}</summary>
    <div className="mt-200 min-w-0 space-y-300 rounded-xl border border-border bg-background p-300">
      {evidence && snapshot ? <>
        <p className="text-muted-foreground">{item.entries.length === 2 ? 'These saved entries share an app-generated attempt ID, not a Fabric request ID.' : 'Only this saved entry is available. It does not establish a complete request/response history.'} Request bodies and authorization headers are not captured here.</p>
        <dl className="grid min-w-0 gap-300 sm:grid-cols-2">
          <HistoryField label="App attempt ID"><Identifier value={evidence.correlationId} label="App attempt ID" /></HistoryField>
          <HistoryField label="Assessment">{snapshot.kind === 'version' ? 'Version' : 'Preflight'}</HistoryField>
          <HistoryField label="Recorded workspace ID"><Identifier value={snapshot.workspaceId} label="Recorded workspace ID" /></HistoryField>
          <HistoryField label="Recorded SQL endpoint ID"><Identifier value={snapshot.endpointId} label="Recorded SQL endpoint ID" /></HistoryField>
          <HistoryField label="Request recorded at">{request ? utc(request.at) : 'Not recorded'}</HistoryField>
          <HistoryField label="Result recorded at">{result ? utc(result.at) : 'Not recorded'}</HistoryField>
          <HistoryField label="HTTP status">{result ? snapshot.httpStatus ?? 'No response recorded' : 'No outcome recorded'}</HistoryField>
          <HistoryField label="Fabric request ID">{snapshot.requestId ? <Identifier value={snapshot.requestId} label="Fabric request ID" /> : 'Not recorded'}</HistoryField>
          <HistoryField label="Operation ID">{snapshot.operationId ? <Identifier value={snapshot.operationId} label="Operation ID" /> : 'Not recorded'}</HistoryField>
          <HistoryField label="Retry-After (seconds)">{snapshot.retryAfterSeconds ?? 'Not recorded'}</HistoryField>
        </dl>
        <div className="min-w-0"><p className="text-muted-foreground">{request ? 'Recorded request API reference' : 'Endpoint API reference (request record unavailable)'}</p>
          <code className="mt-100 block whitespace-pre-wrap [overflow-wrap:anywhere]">{request ? requestReference : reference}</code></div>
        <div><p className="text-muted-foreground">{result ? 'Recorded response message' : 'Recorded request note'}</p><p className="mt-100 whitespace-pre-wrap [overflow-wrap:anywhere]">{snapshot.message}</p></div>
        <details><summary className="min-h-control cursor-pointer font-medium">Original saved entries ({item.entries.length})</summary><SavedEntries item={item} /></details>
      </> : <>
        <p className="text-muted-foreground">Older entry: structured request/result correlation was not recorded. No pairing was inferred.</p>
        {!!savedIds.length && <div><p className="text-muted-foreground">Identifiers found in saved text (up to 8; roles not inferred)</p>
          <div className="mt-200 flex flex-wrap gap-300">{savedIds.map((id, index) => <Identifier key={id} value={id} label={`Saved identifier ${index + 1}`} />)}</div></div>}
        <SavedEntries item={item} />
      </>}
    </div>
  </details>;
}

function HistoryField({ label, children }: { label: string; children: ReactNode }) {
  return <div className="min-w-0"><dt className="text-muted-foreground">{label}</dt><dd className="mt-100 [overflow-wrap:anywhere]">{children}</dd></div>;
}

function SavedEntries({ item }: { item: HistoryActivity }) {
  return <ol className="mt-200 space-y-300">{item.entries.map(({ index, event }) => <li key={index} className="min-w-0">
    <p className="font-medium [overflow-wrap:anywhere]">Saved action: {event.action}</p>
    <time dateTime={event.at} title={event.at} className="text-muted-foreground">{utc(event.at)}</time>
    <pre className="mt-200 whitespace-pre-wrap rounded-lg border border-border bg-card p-300 font-monospace text-200 [overflow-wrap:anywhere]">{event.detail || 'No saved text.'}</pre>
  </li>)}</ol>;
}
