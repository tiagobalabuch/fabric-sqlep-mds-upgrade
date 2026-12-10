import { useEffect, useRef } from 'react';
import { CircleHelp, Clock3, Database, Info, RefreshCw } from 'lucide-react';
import { v1AssessmentLabels, type V1Assessment } from '@/lib/migration';
import { StatePill } from './MetadataPresentation';

const assessmentCategories: V1Assessment[] = ['ready', 'blocked', 'unassessed', 'inconclusive'];

export interface MigrationCounts {
  total: number; v1: number; v2: number; unconfirmed: number;
  unchecked: number; inconclusive: number; checking: number;
  assessments: Record<V1Assessment, number>;
}
export function MigrationCountsHelp() {
  const help = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && help.current && !help.current.contains(event.target)) help.current.open = false;
    }
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, []);
  return <div className="relative inline-flex shrink-0 text-200 text-metadata-foreground">
    <details ref={help} onKeyDown={event => {
      if (event.key === 'Escape' && help.current?.open) {
        event.preventDefault(); help.current.open = false; help.current.querySelector('summary')?.focus();
      }
    }}>
      <summary aria-label="About these counts" className="inline-flex min-h-control cursor-pointer list-none items-center rounded-lg px-200 hover:text-primary focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
        <Info aria-hidden="true" className="icon-size-200" /><span className="sr-only">About these counts</span>
      </summary>
      <div tabIndex={0} className="absolute right-0 top-full z-30 max-h-96 w-80 max-w-[calc(100vw-var(--spacing-800))] space-y-200 overflow-y-auto rounded-xl border border-border bg-popover p-400 text-popover-foreground shadow-lg focus-visible:outline-2 focus-visible:outline-ring">
        <p>Counts use saved observations, not live monitoring. They cover identified endpoints in the current search, domain, workspace, capacity, and tag scope across all pages. Status and preflight filters affect only the endpoint list.</p>
        <p>Preflight ready requires a successful assessment, reconciled inventory, and passing table evidence. It does not authorize an upgrade or retry. Inconclusive includes unavailable, failed, pending, unverified, or incomplete assessments.</p>
        <p>A V2 endpoint label does not establish successful migration or synchronization of every table, freshness, or consumer validation. The percentage is the V2 share of identified endpoints, not migration completion. Capacity context counts only reported assignments.</p>
      </div>
    </details>
  </div>;
}

export function MigrationSummary({ counts, pending, unavailable, status, assessment, incomplete, pendingLookups, scope,
  onStatus, onAssessment, onDiscovery }: {
  counts: MigrationCounts; pending: boolean; unavailable: boolean; status: string; assessment: string;
  incomplete: boolean; pendingLookups: number;
  scope?: { workspaces: number; capacities: number };
  onStatus(status: string): void; onAssessment(value: V1Assessment): void; onDiscovery?(): void;
}) {
  const tile = 'min-h-control w-full min-w-0 rounded-t-xl px-400 py-300 text-left transition-colors hover:bg-accent/40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none';
  const subfilter = 'summary-subfilter min-h-control rounded-md px-100 text-left text-200 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring';
  const assessmentShortLabels = { ready: 'Ready', blocked: 'Blocked', unassessed: 'Not run', inconclusive: 'Inconclusive' };
  const percentage = counts.total ? counts.v2 / counts.total * 100 : 0;
  const percentageLabel = percentage.toLocaleString(undefined, { maximumFractionDigits: 1 });
  return <section aria-label="Migration summary" className="min-w-0">
    <div className="grid grid-cols-1 gap-300 sm:grid-cols-2 xl:grid-cols-4">
      {[{ id: 'all', label: 'SQL endpoints', title: 'SQL endpoints', count: counts.total, icon: Database, accent: 'border-t-primary', iconTone: 'bg-accent text-primary' },
        { id: 'v1', label: 'Legacy · V1', title: 'Legacy', count: counts.v1, icon: Clock3, accent: 'border-t-warning', iconTone: 'bg-warning-background text-warning' },
        { id: 'v2', label: 'New · V2', title: 'New', count: counts.v2, icon: RefreshCw, accent: 'border-t-success', iconTone: 'bg-success-background text-success' },
        { id: 'unconfirmed', label: 'Version not confirmed', title: 'Version not confirmed', count: counts.unconfirmed, icon: CircleHelp, accent: 'border-t-metadata-foreground', iconTone: 'bg-muted text-metadata-foreground' }].map(item => {
          const selected = status === item.id && assessment === 'all' || item.id === 'v1' && assessment !== 'all'
            || item.id === 'unconfirmed' && ['unassessed', 'inconclusive', 'checking'].includes(status);
          return <div key={item.id} role="group" aria-label={`${item.label} summary`}
          className={`surface-panel interactive-card flex min-w-0 flex-col overflow-hidden rounded-xl border border-border border-t-2 ${item.accent} ${selected ? 'ring-1 ring-primary' : ''}`}>
          <button
          className={tile}
          aria-label={item.label} aria-pressed={status === item.id && assessment === 'all'} onClick={() => onStatus(item.id)}
          title={item.id === 'v2' ? 'Confirmed V2 is not verified migration completion.' : item.id === 'unconfirmed'
            ? 'Includes checks not started, unavailable or unverified results, and checks in progress.' : 'Counts unique identified endpoints in the current filter scope, across every page.'}>
          <span className="flex min-h-800 items-center gap-200 text-300 font-medium text-metadata-foreground">
            <span className={`card-icon rounded-lg p-200 ${item.iconTone}`}><item.icon aria-hidden="true" className="icon-size-200 shrink-0" /></span>
            <span className="min-w-0">{item.title}</span>
            {item.id === 'v1' && <StatePill tone="warning">V1</StatePill>}
            {item.id === 'v2' && <StatePill tone="success">V2</StatePill>}
          </span>
          <span className="mt-200 flex min-h-control flex-wrap items-center justify-between gap-100">
            <span className={`break-words font-numeric font-semibold ${!pending && !unavailable && !item.count ? 'text-metadata-foreground' : 'text-foreground'} ${unavailable ? 'text-300' : 'text-hero-800 leading-hero-800'}`}>{unavailable ? 'Unavailable' : pending && (item.id !== 'all' || !counts.total) ? '—' : item.count.toLocaleString()}</span>
            {selected && item.id !== 'all' && <StatePill tone="neutral">Filtered</StatePill>}
          </span>
          </button>
          <div className="flex-1 space-y-200 border-t border-border/60 bg-muted/20 px-400 py-300 text-200 text-metadata-foreground">
          {!unavailable && item.id === 'all' && <>
            <p className="font-medium">Inventory scope</p>
            <p>{scope ? `${scope.workspaces.toLocaleString()} workspace${scope.workspaces === 1 ? '' : 's'} · ${scope.capacities.toLocaleString()} known capacit${scope.capacities === 1 ? 'y' : 'ies'}` : 'Identified endpoints across all pages'}</p>
          </>}
          {!pending && !unavailable && item.id === 'v1' && counts.v1 > 0 && <section aria-label="V1 preflight assessment">
            <h3 className="text-200 font-medium">V1 preflight</h3>
            <div className="flex flex-wrap gap-x-200">
              {assessmentCategories.map(id => <button key={id} aria-label={v1AssessmentLabels[id]} aria-pressed={assessment === id}
                className={`${subfilter} ${assessment === id ? 'bg-accent font-semibold text-primary' : !counts.assessments[id] ? 'text-muted-foreground' : id === 'ready' ? 'text-success' : id === 'blocked' ? 'text-warning' : 'text-metadata-foreground'}`}
                onClick={() => onAssessment(id)}>
                <span className={`font-numeric ${counts.assessments[id] ? 'font-semibold' : ''}`}>{counts.assessments[id].toLocaleString()}</span> {assessmentShortLabels[id]}
              </button>)}
            </div>
          </section>}
          {!pending && !unavailable && item.id === 'v1' && !counts.v1 && <p>No confirmed legacy endpoints</p>}
          {!pending && !unavailable && item.id === 'v2' && <>
            <p className="font-medium">{counts.v2.toLocaleString()} of {counts.total.toLocaleString()} confirmed V2 · {percentageLabel}%</p>
            <div role="progressbar" aria-label="Confirmed V2 share of identified endpoints" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percentage}
              aria-valuetext={`${percentageLabel}% confirmed V2; not migration completion`} className="h-100 overflow-hidden rounded-full bg-muted">
              <div className="h-full bg-success" style={{ width: `${percentage}%` }} />
            </div>
            <p>{counts.unconfirmed.toLocaleString()} version{counts.unconfirmed === 1 ? '' : 's'} unconfirmed · Not acceptance</p>
          </>}
          {!pending && !unavailable && item.id === 'unconfirmed' && counts.unconfirmed > 0 && <>
          <p className="font-medium">Version observations</p>
          <div role="group" aria-label="Unconfirmed version breakdown" className="flex flex-wrap gap-x-200">
            {[{ id: 'unassessed', label: 'Not checked', count: counts.unchecked },
              { id: 'inconclusive', label: 'Unavailable / unverified', count: counts.inconclusive },
              { id: 'checking', label: 'Check in progress', count: counts.checking }].map(subitem => <button key={subitem.id}
                aria-label={subitem.label} aria-pressed={status === subitem.id} onClick={() => onStatus(subitem.id)}
                className={`${subfilter} ${status === subitem.id ? 'bg-accent font-semibold text-primary' : !subitem.count ? 'text-muted-foreground' : 'text-metadata-foreground'}`}>
                <span className={`font-numeric ${subitem.count ? 'font-semibold' : ''}`}>{subitem.count.toLocaleString()}</span> {subitem.label}
              </button>)}
          </div></>}
          {pending && !unavailable && item.id !== 'all' && <p>Reading saved checks...</p>}
          {unavailable && <p>Review discovery and retry.</p>}
          {!pending && !unavailable && item.id === 'unconfirmed' && !counts.unconfirmed && <p>Every identified endpoint has a saved version.</p>}
          </div>
        </div>; })}
    </div>
    {(pending && !unavailable || pendingLookups > 0 || incomplete) && <div className="flex flex-wrap items-center gap-x-300 gap-y-100 px-300 py-100 text-200 text-metadata-foreground">
      {pending && !unavailable && <span role="status">Reading saved checks across this scope...</span>}
      {pendingLookups > 0 && <span>{pendingLookups} pending lookup{pendingLookups === 1 ? '' : 's'} excluded from endpoint counts</span>}
      {incomplete && <button className="min-h-control rounded-lg text-warning hover:underline" onClick={onDiscovery} disabled={!onDiscovery}
        title="Known endpoint counts are not proof of a complete inventory. Review the affected workspaces in Discovery.">Endpoint list incomplete</button>}
    </div>}
    <div className="mt-100 px-300 text-200 text-metadata-foreground">
      {!pending && !unavailable && counts.total > 0 && !counts.v1 && <span tabIndex={0} className="rounded-lg focus-visible:outline-2 focus-visible:outline-ring" aria-description="Confirm endpoint versions to identify upgrade candidates. V2 alone does not establish table-level migration or validation." title="Confirm endpoint versions to identify upgrade candidates. V2 alone does not establish table-level migration or validation.">No confirmed V1 endpoints</span>}
    </div>
  </section>;
}
