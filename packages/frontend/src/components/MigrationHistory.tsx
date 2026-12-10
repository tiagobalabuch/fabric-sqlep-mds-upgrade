import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { AlertTriangle, ChevronDown, ChevronRight, CircleCheck, CircleX, Clock3, Copy, Download, Flag, X } from 'lucide-react';
import { Identifier, StatePill, type StatusTone } from './MetadataPresentation';
import type { MigrationEvent } from '@/lib/migration';
import {
  defaultHistoryCriteria, groupHistoryActivities, historyActivities, historyEvidence, historyEvidenceText, matchesHistoryFilter, selectHistoryActivities,
  type HistoryActivity, type HistoryContext, type HistoryCriteria, type HistoryFilter, type HistoryOrder, type HistoryOutcome,
} from '@/lib/migration-history';

const filters: { value: HistoryFilter; label: string }[] = [
  { value: 'all', label: 'All' }, { value: 'attention', label: 'Needs attention' },
  { value: 'version', label: 'Version' }, { value: 'preflight', label: 'Preflight' }, { value: 'upgrade', label: 'Upgrade' }, { value: 'milestone', label: 'Milestones' },
];
const button = 'inline-flex min-h-control items-center justify-center gap-200 rounded-lg border border-border bg-card px-300 py-200 text-200 font-medium hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50';
const control = 'min-h-control min-w-0 max-w-full rounded-lg border border-input bg-card px-300 py-200 text-300 text-foreground focus-visible:outline-2 focus-visible:outline-ring';
const outcomes: { value: HistoryOutcome; label: string }[] = [
  { value: 'all', label: 'All outcomes' },
  ...(['Succeeded', 'Pending', 'Unavailable', 'Failed', 'Unknown', 'Unmapped'] as const).map(value => ({ value, label: value })),
  { value: 'request-only', label: 'No outcome recorded' }, { value: 'unrecorded', label: 'Other recorded activity' },
];
const iconTones: Record<StatusTone, string> = {
  neutral: 'border-border bg-muted text-muted-foreground',
  info: 'border-info/20 bg-info-background text-info',
  warning: 'border-warning/20 bg-warning-background text-warning',
  danger: 'border-destructive/20 bg-destructive/10 text-destructive',
  success: 'border-success/20 bg-success-background text-success',
};
const categoryTones: Record<HistoryActivity['category'], string> = { version: 'category-blue', preflight: 'category-violet', upgrade: 'category-teal', milestone: 'category-blue', other: 'category-neutral' };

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
  const [criteria, setCriteria] = useState<HistoryCriteria>(defaultHistoryCriteria);
  const filter = criteria.category;
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const timelineId = useId();
  const closePanel = useCallback(() => setSelectedId(null), []);
  const [scope, setScope] = useState<'all' | 'filtered'>('all');
  const [copying, setCopying] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const matching = useMemo(() => selectHistoryActivities(activities, criteria), [activities, criteria]);
  const groups = groupHistoryActivities(matching);
  const selected = matching.find(item => item.id === selectedId);
  if (selectedId !== null && !selected) setSelectedId(null);
  function updateCriteria(change: Partial<HistoryCriteria>) {
    setCriteria(current => ({ ...current, ...change }));
    setFeedback(''); setError('');
  }
  const exportItems = scope === 'all' ? activities : matching;
  const scopeLabel = scope === 'all' ? 'all history' : `filtered activities (${filters.find(item => item.value === filter)?.label})`;
  const exportCount = `${exportItems.length} ${exportItems.length === 1 ? 'activity' : 'activities'}`;
  async function copyEvidence() {
    setCopying(true); setFeedback(''); setError('');
    try {
      await navigator.clipboard.writeText(historyEvidenceText(historyEvidence(context, exportItems, scope, filter, criteria)));
      setFeedback(`Copied ${scopeLabel}: ${exportCount}.`);
    } catch (cause) {
      setError(`Could not copy evidence. ${cause instanceof Error ? cause.message : 'Check clipboard permissions and retry.'}`);
    } finally { setCopying(false); }
  }
  function downloadEvidence() {
    setFeedback(''); setError('');
    try {
      const evidence = historyEvidence(context, exportItems, scope, filter, criteria);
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
    <div className="surface-panel flex flex-col gap-300 rounded-xl border border-border p-400 sm:flex-row sm:flex-wrap sm:items-end">
      <label className="flex min-w-0 flex-1 flex-col gap-100 text-200 font-medium">Search history
        <input ref={searchRef} type="search" className={control} value={criteria.search}
          placeholder="Search recorded text or identifiers" onChange={event => updateCriteria({ search: event.target.value })} />
      </label>
      <label className="flex flex-col gap-100 text-200 font-medium">Recorded outcome
        <select className={control} value={criteria.outcome} onChange={event => updateCriteria({ outcome: event.target.value as HistoryOutcome })}>
          {outcomes.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
        </select>
      </label>
      <label className="flex flex-col gap-100 text-200 font-medium">Activity order
        <select className={control} value={criteria.order} onChange={event => updateCriteria({ order: event.target.value as HistoryOrder })}>
          <option value="newest">Newest first</option><option value="oldest">Oldest first</option>
        </select>
      </label>
      <button className={button} onClick={() => { updateCriteria(defaultHistoryCriteria); searchRef.current?.focus(); }}>Reset filters</button>
    </div>
    <div role="group" aria-label="History filters" className="flex flex-wrap gap-200">
      {filters.map(item => <button key={item.value} aria-pressed={filter === item.value}
        className={`${button} ${filter === item.value ? 'border-primary bg-accent text-primary' : 'text-muted-foreground'}`}
        onClick={() => updateCriteria({ category: item.value })}>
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
    {matching.length ? <ol aria-label="Item evidence timeline" className="space-y-500">
      {groups.map(({ day, items }) => <li key={day}>
        <h3 className="mb-300">
          <button className={`${button} group-band w-full justify-start text-foreground`} aria-expanded={!collapsed.has(day)}
            aria-controls={`${timelineId}-${day}`} onClick={() => setCollapsed(current => {
              const next = new Set(current);
              if (next.has(day)) next.delete(day); else next.add(day);
              return next;
            })}>
            {collapsed.has(day) ? <ChevronRight className="icon-size-200" /> : <ChevronDown className="icon-size-200" />}
            {day} UTC <span className="font-normal text-muted-foreground">({items.length} {items.length === 1 ? 'activity' : 'activities'})</span>
          </button>
        </h3>
        <ol id={`${timelineId}-${day}`} hidden={collapsed.has(day)} className="history-timeline-enter">
      {items.map((item, index) => {
        const { tone, Icon } = appearance(item);
        return <li key={item.id} className="relative flex min-w-0 gap-300 pb-500 last:pb-0">
          {index < items.length - 1 && <span aria-hidden="true" className="absolute bottom-0 left-400 top-400 w-px bg-border" />}
          <span aria-hidden="true" className={`card-icon relative z-10 flex h-800 w-800 shrink-0 items-center justify-center rounded-full border ${iconTones[tone]}`}><Icon className="icon-size-200" /></span>
          <article className={`${categoryTones[item.category]} group-band interactive-card min-w-0 flex-1 rounded-xl border border-border p-400 text-card-foreground`}>
            <header className="flex flex-col gap-200 md:flex-row md:items-start md:justify-between">
              <div className="flex min-w-0 flex-wrap items-center gap-200">
                <h4 className="font-heading text-300 font-semibold [overflow-wrap:anywhere]">{item.title}</h4>
                <StatePill tone={tone}>{item.requestOnly ? 'No outcome recorded' : item.state || (item.category === 'milestone' ? 'Milestone' : 'Recorded')}</StatePill>
                {item.httpStatus && <StatePill tone={tone}>HTTP {item.httpStatus}</StatePill>}
              </div>
              <div className="flex items-center justify-between gap-200 md:shrink-0">
                <time dateTime={item.at} title={item.at} className="text-200 text-muted-foreground">{utc(item.at)}</time>
                <button aria-label={`Activity details: ${item.title}`} aria-expanded={expanded.has(item.id)} aria-controls={`${timelineId}-activity-${item.id}`}
                  className={`${button} shrink-0 text-primary`} onClick={() => setExpanded(current => {
                    const next = new Set(current); if (next.has(item.id)) next.delete(item.id); else next.add(item.id); return next;
                  })}><ChevronDown aria-hidden="true" className={`icon-size-200 transition-transform motion-reduce:transition-none ${expanded.has(item.id) ? 'rotate-180' : ''}`} /></button>
              </div>
            </header>
            <p className="mt-200 text-200 text-muted-foreground">{item.summary}</p>
            {item.correlationIssue && <p className="mt-200 text-200 text-warning">Recorded correlation could not be reconciled. Original entries remain separate.</p>}
            {expanded.has(item.id) && <div id={`${timelineId}-activity-${item.id}`} className="mt-300 border-t border-border pt-200"><HistoryDetails item={item} inline /></div>}
            <button className={`${button} mt-300 text-primary`} aria-label={`View evidence: ${item.title}`}
              onClick={event => { openerRef.current = event.currentTarget; setSelectedId(item.id); }}>View evidence</button>
          </article>
        </li>;
      })}
        </ol>
      </li>)}
    </ol> : <div className="rounded-xl border border-dashed border-border p-600 text-center">
      <p className="text-200 text-muted-foreground">{activities.length ? 'No activities match this filter.' : 'No saved activity for this item yet.'}</p>
      <p className="mt-200 text-200 text-muted-foreground">{activities.length ? 'Try another search or outcome, or reset the filters above.' : 'Recorded actions will appear here after they are saved.'}</p>
    </div>}
    {selected && <EvidencePanel item={selected} onClose={closePanel} openerRef={openerRef} fallbackRef={searchRef} />}
  </div>;
}

function EvidencePanel({ item, onClose, openerRef, fallbackRef }: {
  item: HistoryActivity; onClose: () => void; openerRef: RefObject<HTMLElement | null>; fallbackRef: RefObject<HTMLElement | null>;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  useEffect(() => {
    const dialog = dialogRef.current!;
    const opener = openerRef.current;
    const fallback = fallbackRef.current;
    dialog.showModal();
    closeRef.current?.focus();
    return () => {
      dialog.close();
      (opener?.isConnected && !opener.closest('[hidden]') ? opener : fallback)?.focus();
    };
  }, [openerRef, fallbackRef]);
  return <dialog ref={dialogRef} aria-labelledby={titleId} aria-describedby={descriptionId} onClose={onClose}
    onCancel={event => { event.preventDefault(); onClose(); }}
    onKeyDown={event => {
      if (event.key === 'Escape') { event.preventDefault(); onClose(); }
      if (event.key !== 'Tab') return;
      const controls = [...event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), summary, [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]')]
        .filter(element => {
          let ancestor = element.parentElement?.closest('details:not([open])');
          while (ancestor) {
            if (element !== ancestor.querySelector(':scope > summary')) return false;
            ancestor = ancestor.parentElement?.closest('details:not([open])');
          }
          return !element.closest('[hidden]');
        });
      const first = controls[0], last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }}
    className="fixed inset-y-0 left-auto right-0 m-0 h-dvh max-h-dvh w-full max-w-panel overflow-y-auto overscroll-contain border-0 border-l border-border bg-background bg-surface p-400 text-foreground shadow-2xl backdrop:bg-foreground/40 sm:p-600">
    <header className="flex items-start justify-between gap-300">
      <div className="min-w-0">
        <p className="text-200 font-medium text-primary">Saved activity evidence</p>
        <h2 id={titleId} className="mt-200 font-heading text-500 font-semibold [overflow-wrap:anywhere]">{item.title}</h2>
      </div>
      <button ref={closeRef} className={`${button} shrink-0`} aria-label="Close evidence" onClick={onClose}><X className="icon-size-200" /></button>
    </header>
    <p id={descriptionId} className="mt-300 text-200 text-muted-foreground">User-recorded evidence, not an immutable platform audit log or live operation monitor.</p>
    <time dateTime={item.at} className="mt-300 block text-200 text-muted-foreground">{utc(item.at)}</time>
    <p className="mt-300 text-300">{item.summary}</p>
    {item.correlationIssue && <p className="mt-300 text-200 text-warning">Recorded correlation could not be reconciled. Original entries remain separate.</p>}
    <HistoryDetails item={item} />
  </dialog>;
}

function HistoryDetails({ item, inline = false }: { item: HistoryActivity; inline?: boolean }) {
  const recovery = item.entries.find(entry => entry.event.preflightRecovery)?.event.preflightRecovery;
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
  const content = <div className="mt-200 min-w-0 space-y-300 rounded-xl border border-border bg-background p-300">
      {recovery ? <>
        <p className="text-muted-foreground">Operator-recorded recovery, not a Fabric completion or cancellation result.</p>
        <dl className="grid min-w-0 gap-300 sm:grid-cols-2">
          <HistoryField label="Recovery action">{recovery.action === 'close' ? 'Close unresolved attempt' : 'Track original operation'}</HistoryField>
          <HistoryField label="Recorded by">{recovery.recordedBy}</HistoryField>
          <HistoryField label="Original request time">{utc(recovery.attempt.requestedAt)}</HistoryField>
          <HistoryField label="Original Fabric outcome">{recovery.attempt.state}</HistoryField>
          <HistoryField label="Recorded workspace ID"><Identifier value={recovery.attempt.workspaceId} label="Recorded workspace ID" /></HistoryField>
          <HistoryField label="Recorded SQL endpoint ID"><Identifier value={recovery.attempt.endpointId} label="Recorded SQL endpoint ID" /></HistoryField>
          <HistoryField label="Operator-supplied operation ID">{recovery.operationId
            ? <Identifier value={recovery.operationId} label="Operator-supplied operation ID" /> : 'Not supplied'}</HistoryField>
        </dl>
        <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{recovery.note}</p>
        <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">Original response: {recovery.attempt.message}</p>
        <SavedEntries item={item} />
      </> : evidence && snapshot ? <>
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
    </div>;
  return inline ? <section aria-label={`Inline evidence: ${item.title}`} className="min-w-0 text-200">{content}</section> : <details className="mt-200 min-w-0 text-200">
    <summary className="min-h-control cursor-pointer rounded-lg py-200 font-medium text-primary focus-visible:outline-2 focus-visible:outline-ring">{item.category === 'version' || item.category === 'preflight' ? 'Request & trace details' : 'Saved evidence details'}</summary>
    {content}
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
