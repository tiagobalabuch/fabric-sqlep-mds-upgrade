import { useEffect, useRef } from 'react';
import { Info } from 'lucide-react';
import { v1AssessmentLabels, type V1Assessment } from '@/lib/migration';

const assessmentCategories: V1Assessment[] = ['ready', 'blocked', 'unassessed', 'inconclusive'];

export interface MigrationCounts {
  total: number; v1: number; v2: number; unconfirmed: number;
  unchecked: number; inconclusive: number; checking: number;
  assessments: Record<V1Assessment, number>;
}
export function MigrationSummary({ counts, pending, unavailable, status, assessment, incomplete, pendingLookups,
  onStatus, onAssessment, onDiscovery }: {
  counts: MigrationCounts; pending: boolean; unavailable: boolean; status: string; assessment: string;
  incomplete: boolean; pendingLookups: number;
  onStatus(status: string): void; onAssessment(value: V1Assessment): void; onDiscovery?(): void;
}) {
  const help = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && help.current && !help.current.contains(event.target)) help.current.open = false;
    }
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, []);
  const tile = 'min-h-control w-full min-w-0 rounded-lg p-200 text-left transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring motion-reduce:transition-none';
  const subfilter = 'summary-subfilter min-h-control rounded-md px-100 text-left text-200 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring';
  const assessmentShortLabels = { ready: 'Ready', blocked: 'Blocked', unassessed: 'Not run', inconclusive: 'Inconclusive' };
  return <section aria-label="Migration summary" className="min-w-0">
    <div className="grid grid-cols-2 gap-200 sm:grid-cols-4">
      {[{ id: 'all', label: 'SQL endpoints', count: counts.total },
        { id: 'v1', label: 'Legacy · V1', count: counts.v1 },
        { id: 'v2', label: 'New · V2', count: counts.v2 },
        { id: 'unconfirmed', label: 'Version not confirmed', count: counts.unconfirmed }].map(item => <div key={item.id} role="group" aria-label={`${item.label} summary`}
          className={`min-w-0 rounded-xl border bg-card ${status === item.id && assessment === 'all' || item.id === 'v1' && assessment !== 'all' ? 'border-primary' : 'border-border'}`}>
          <button
          className={`${tile} ${status === item.id && assessment === 'all' ? 'bg-accent' : ''}`}
          aria-label={item.label} aria-pressed={status === item.id && assessment === 'all'} onClick={() => onStatus(item.id)}
          title={item.id === 'v2' ? 'Confirmed V2 is not verified migration completion.' : item.id === 'unconfirmed'
            ? 'Includes checks not started, unavailable or unverified results, and checks in progress.' : 'Counts unique identified endpoints in the current filter scope, across every page.'}>
          <span className="block text-200 font-medium text-metadata-foreground">{item.label}</span>
          <span className={`mt-100 block break-words font-numeric font-semibold ${!pending && !unavailable && !item.count ? 'text-metadata-foreground' : 'text-foreground'} ${unavailable ? 'text-300' : 'text-600'}`}>{unavailable ? 'Unavailable' : pending && (item.id !== 'all' || !counts.total) ? '—' : item.count.toLocaleString()}</span>
          </button>
          {!pending && !unavailable && item.id === 'v1' && counts.v1 > 0 && <section aria-label="V1 preflight assessment" className="border-t border-border/60 px-200 pb-100 text-200">
            <h3 className="pt-200 text-200 font-medium text-metadata-foreground">V1 preflight</h3>
            <div className="flex flex-wrap gap-x-200">
              {assessmentCategories.map(id => <button key={id} aria-label={v1AssessmentLabels[id]} aria-pressed={assessment === id}
                className={`${subfilter} ${assessment === id ? 'bg-accent font-semibold text-primary' : !counts.assessments[id] ? 'text-muted-foreground' : id === 'ready' ? 'text-success' : id === 'blocked' ? 'text-warning' : 'text-metadata-foreground'}`}
                onClick={() => onAssessment(id)}>
                <span className="font-numeric">{counts.assessments[id].toLocaleString()}</span> {assessmentShortLabels[id]}
              </button>)}
            </div>
          </section>}
          {!pending && !unavailable && item.id === 'unconfirmed' && counts.unconfirmed > 0 && <div role="group" aria-label="Unconfirmed version breakdown" className="flex flex-wrap gap-x-200 border-t border-border/60 px-200 pb-100">
            {[{ id: 'unassessed', label: 'Not checked', count: counts.unchecked },
              { id: 'inconclusive', label: 'Unavailable / unverified', count: counts.inconclusive },
              { id: 'checking', label: 'Check in progress', count: counts.checking }].map(subitem => <button key={subitem.id}
                aria-label={subitem.label} aria-pressed={status === subitem.id} onClick={() => onStatus(subitem.id)}
                className={`${subfilter} ${status === subitem.id ? 'bg-accent font-semibold text-primary' : !subitem.count ? 'text-muted-foreground' : 'text-metadata-foreground'}`}>
                <span className="font-numeric">{subitem.count.toLocaleString()}</span> {subitem.label}
              </button>)}
          </div>}
        </div>)}
    </div>
    {(pending && !unavailable || pendingLookups > 0 || incomplete) && <div className="flex flex-wrap items-center gap-x-300 gap-y-100 px-300 py-100 text-200 text-metadata-foreground">
      {pending && !unavailable && <span role="status">Reading saved checks across this scope...</span>}
      {pendingLookups > 0 && <span>{pendingLookups} pending lookup{pendingLookups === 1 ? '' : 's'} excluded from endpoint counts</span>}
      {incomplete && <button className="min-h-control rounded-lg text-warning hover:underline" onClick={onDiscovery} disabled={!onDiscovery}
        title="Known endpoint counts are not proof of a complete inventory. Review the affected workspaces in Discovery.">Endpoint list incomplete</button>}
    </div>}
    <div className="relative mt-100 flex flex-wrap items-center justify-between gap-x-300 px-300 text-200 text-metadata-foreground">
      {!pending && !unavailable && counts.total > 0 && !counts.v1 && <span tabIndex={0} className="rounded-lg focus-visible:outline-2 focus-visible:outline-ring" aria-description="Confirm endpoint versions to identify upgrade candidates. V2 alone does not establish table-level migration or validation." title="Confirm endpoint versions to identify upgrade candidates. V2 alone does not establish table-level migration or validation.">No confirmed V1 endpoints</span>}
      <details ref={help} className="ml-auto" onKeyDown={event => {
        if (event.key === 'Escape' && help.current?.open) {
          event.preventDefault(); help.current.open = false; help.current.querySelector('summary')?.focus();
        }
      }}>
      <summary className="inline-flex min-h-control cursor-pointer list-none items-center gap-100 rounded-lg py-200 font-medium hover:text-primary focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">About these counts<Info aria-hidden="true" className="icon-size-100" /></summary>
      <div tabIndex={0} className="absolute right-0 top-full z-30 max-h-96 w-80 max-w-full space-y-200 overflow-y-auto rounded-xl border border-border bg-popover p-400 text-popover-foreground shadow-lg focus-visible:outline-2 focus-visible:outline-ring">
        <p>Counts use saved observations, not live monitoring. They cover identified endpoints in the current search, domain, workspace, capacity, and tag scope across all pages. Status and preflight filters affect only the endpoint list.</p>
        <p>Preflight ready requires a successful assessment, reconciled inventory, and passing table evidence. It does not authorize an upgrade or retry. Inconclusive includes unavailable, failed, pending, unverified, or incomplete assessments.</p>
        <p>A V2 endpoint label does not establish successful migration or synchronization of every table, freshness, or consumer validation.</p>
      </div>
      </details>
    </div>
  </section>;
}
