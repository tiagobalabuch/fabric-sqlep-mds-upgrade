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
  const tile = 'min-h-control min-w-0 rounded-lg border p-300 text-left transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring';
  return <section aria-label="Migration summary" className="min-w-0 rounded-xl border border-border bg-card p-200">
    <div className="grid grid-cols-2 gap-200 sm:grid-cols-4">
      {[{ id: 'all', label: 'Inventoried endpoints', count: counts.total },
        { id: 'v1', label: 'Legacy · V1', count: counts.v1 },
        { id: 'v2', label: 'New · V2', count: counts.v2 },
        { id: 'unconfirmed', label: 'Version not confirmed', count: counts.unconfirmed }].map(item => <button key={item.id}
          className={`${tile} ${status === item.id && assessment === 'all' ? 'border-primary bg-accent' : 'border-transparent'}`}
          aria-label={item.label} aria-pressed={status === item.id && assessment === 'all'} onClick={() => onStatus(item.id)}
          title={item.id === 'v2' ? 'Confirmed V2 is not verified migration completion.' : item.id === 'unconfirmed'
            ? 'Includes checks not started, unavailable or unverified results, and checks in progress.' : 'Counts unique identified endpoints in the current filter scope, across every page.'}>
          <span className="block min-h-[2.5em] text-200 font-medium text-metadata-foreground"><span aria-hidden="true" className={`mr-100 inline-block h-100 w-100 rounded-full ${item.id === 'v2' ? 'bg-info' : item.id === 'all' ? 'bg-primary' : 'bg-metadata-foreground'}`} />{item.label}</span>
          <span className={`mt-100 block break-words font-numeric font-semibold text-foreground ${unavailable ? 'text-300' : 'text-600'}`}>{unavailable ? 'Unavailable' : pending && (item.id !== 'all' || !counts.total) ? '—' : item.count.toLocaleString()}</span>
        </button>)}
    </div>
    {(pending && !unavailable || pendingLookups > 0 || incomplete) && <div className="flex flex-wrap items-center gap-x-300 gap-y-100 px-300 py-100 text-200 text-metadata-foreground">
      {pending && !unavailable && <span role="status">Reading saved checks across this scope...</span>}
      {pendingLookups > 0 && <span>{pendingLookups} pending lookup{pendingLookups === 1 ? '' : 's'} excluded from endpoint counts</span>}
      {incomplete && <button className="min-h-control rounded-lg text-warning hover:underline" onClick={onDiscovery} disabled={!onDiscovery}
        title="Known endpoint counts are not proof of a complete inventory. Review the affected workspaces in Discovery.">Endpoint list incomplete</button>}
    </div>}
    {!pending && !unavailable && counts.unconfirmed > 0 && <div role="group" aria-label="Unconfirmed version breakdown" className="flex flex-wrap items-center gap-x-300 gap-y-100 border-t border-border px-300 py-200 text-200 text-metadata-foreground">
      <span className="font-medium">Unconfirmed versions</span>
      <span>Not checked: {counts.unchecked.toLocaleString()}</span><span>Unavailable / unverified: {counts.inconclusive.toLocaleString()}</span><span>Check in progress: {counts.checking.toLocaleString()}</span>
    </div>}
    {!pending && !unavailable && counts.total > 0 && <section aria-label="V1 preflight assessment" className="border-t border-border p-300 text-200">
      {counts.v1 > 0 && <h3 className="font-medium text-metadata-foreground">Preflight assessment - confirmed V1 endpoints only</h3>}
      {counts.v1 ? <div className="mt-200 grid grid-cols-2 gap-200 sm:grid-cols-4">
        {assessmentCategories.map(id =>
          <button key={id} aria-label={v1AssessmentLabels[id]} aria-pressed={assessment === id}
            className={`flex min-h-control min-w-0 flex-wrap items-center justify-between gap-200 rounded-lg border px-200 py-100 text-left hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring ${assessment === id ? 'border-primary bg-accent' : 'border-transparent'}`} onClick={() => onAssessment(id)}
            title={id === 'ready' ? 'Successful preflight, expected inventory reconciled, and all required tables pass. Not permission to resubmit an active upgrade.'
              : id === 'blocked' ? 'Successful reconciled assessment reports a required-table blocker.'
              : id === 'inconclusive' ? 'Assessment unavailable, failed, pending, unverified, or missing required coverage.' : 'No preflight assessment recorded.'}>
            <span className="text-metadata-foreground">{v1AssessmentLabels[id]}</span>
            <span className={`font-numeric text-300 font-semibold ${id === 'ready' ? 'text-success' : id === 'blocked' ? 'text-warning' : 'text-foreground'}`}>{counts.assessments[id].toLocaleString()}</span>
          </button>)}
      </div> : <p className="text-metadata-foreground">{counts.unconfirmed
        ? 'No confirmed V1 endpoints yet. Confirm endpoint versions to identify upgrade candidates.'
        : 'No confirmed V1 endpoints in this scope. V2 does not establish table-level migration or validation.'}</p>}
    </section>}
    <details className="border-t border-border px-300 text-200 text-metadata-foreground">
      <summary className="min-h-control cursor-pointer rounded-lg py-200 font-medium focus-visible:outline-2 focus-visible:outline-ring">How to read these counts</summary>
      <div className="space-y-200 pb-300">
        <p>Counts use saved observations, not live monitoring. They cover identified endpoints in the current search, domain, workspace, capacity, and tag scope across all pages. Status and preflight filters affect only the endpoint list.</p>
        <p>Preflight ready requires a successful assessment, reconciled inventory, and passing table evidence. It does not authorize an upgrade or retry. Inconclusive includes unavailable, failed, pending, unverified, or incomplete assessments.</p>
        <p>A V2 endpoint label does not establish successful migration or synchronization of every table, freshness, or consumer validation.</p>
      </div>
    </details>
  </section>;
}
