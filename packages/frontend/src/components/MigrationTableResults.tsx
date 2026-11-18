import { useState } from 'react';
import { StatePill } from '@/components/MetadataPresentation';
import { preflightRemediationTarget } from '@/lib/migration-guide';
import type { Outcome } from '@/lib/migration';

// Normalized API outcomes; synchronization and consumer validation remain separate.
export interface MigrationResultRow {
  name: string;
  outcome: Outcome;
  finding: string;
  details?: string;
}

export function MigrationTableResults({ kind, rows, complete, onRemediation }: {
  kind: 'preflight' | 'upgrade'; rows: MigrationResultRow[]; complete: boolean;
  onRemediation?(id: string): void;
}) {
  const labels = kind === 'preflight'
    ? { pass: 'Ready', fail: 'Blocked', unknown: 'Unresolved' }
    : { pass: 'Upgraded', fail: 'Failed', unknown: 'Unresolved' };
  const counts = { pass: 0, fail: 0, unknown: 0 };
  for (const row of rows) counts[row.outcome]++;
  const [filter, setFilter] = useState<Outcome | 'all'>(counts.fail ? 'fail' : counts.unknown ? 'unknown' : 'all');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const search = query.trim().toLowerCase();
  const matching = rows.filter(row => (filter === 'all' || row.outcome === filter)
    && (!search || `${row.name}\n${row.finding}\n${row.details || ''}`.toLowerCase().includes(search)));
  const pages = Math.max(1, Math.ceil(matching.length / 25));
  const currentPage = Math.min(page, pages - 1);
  const pageRows = matching.slice(currentPage * 25, (currentPage + 1) * 25);
  const conclusive = complete && rows.length > 0 && counts.unknown === 0;
  const headline = !conclusive ? 'Results incomplete'
    : kind === 'preflight' ? counts.fail ? 'Blockers found' : 'All tables ready'
    : counts.pass === rows.length ? 'All tables upgraded' : counts.pass > 0 ? 'Partially upgraded' : 'No tables upgraded';
  const action = 'min-h-control rounded-lg px-300 py-200 text-200 font-medium text-primary hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50';
  function changeFilter(value: Outcome | 'all') { setFilter(value); setPage(0); }
  return <section aria-label={kind === 'preflight' ? 'Preflight table results' : 'Upgrade table results'} className="min-w-0 space-y-400">
    <div role="status" className={`rounded-xl p-300 text-200 ${conclusive && !counts.fail ? 'bg-success-background text-success' : 'bg-warning-background text-warning'}`}>
      <p className="font-semibold">{headline}</p>
      {!conclusive && <p className="mt-100">{rows.length ? 'Counts reflect returned results, not verified coverage of the entire endpoint.' : 'No table results were returned. Readiness or upgrade completion cannot be established.'}</p>}
    </div>
    <div role="group" aria-label="Result count filters" className="grid grid-cols-3 gap-200 sm:gap-300">
      {(['pass', 'fail', 'unknown'] as const).map(outcome => <button key={outcome} aria-label={`${labels[outcome]}: ${counts[outcome]} table${counts[outcome] === 1 ? '' : 's'}`} aria-pressed={filter === outcome}
        onClick={() => changeFilter(outcome)}
        className={`min-w-0 rounded-xl border bg-card p-200 text-left transition-colors focus-visible:outline-2 focus-visible:outline-ring sm:p-400 ${filter === outcome ? 'border-primary ring-1 ring-primary' : 'border-border hover:border-primary/60'}`}>
        <span className={`block font-numeric text-600 font-semibold ${outcome === 'pass' ? 'text-success' : outcome === 'fail' ? 'text-warning' : 'text-muted-foreground'}`}>{counts[outcome]}</span>
        <span className="mt-100 block text-200 font-medium [overflow-wrap:anywhere]">{labels[outcome]}</span>
      </button>)}
    </div>
    <div className="flex flex-wrap items-center justify-between gap-300">
      <h4 className="font-semibold">Tables</h4>
      <div className="flex w-full flex-wrap gap-200 sm:w-auto">
        <button className={`${action} border ${filter === 'all' ? 'border-primary bg-accent' : 'border-border'}`} aria-pressed={filter === 'all'} onClick={() => changeFilter('all')}>All results ({rows.length})</button>
        <input aria-label="Search table results" placeholder="Search tables or findings" value={query} onChange={event => { setQuery(event.target.value); setPage(0); }}
          className="min-h-control min-w-0 flex-1 rounded-lg border border-input bg-card px-300 py-200 text-200 sm:w-64" />
      </div>
    </div>
    <p role="status" className="text-200 text-muted-foreground">Showing {matching.length} of {rows.length} returned tables - {filter === 'all' ? 'All outcomes' : labels[filter]}{search ? ' - Search applied' : ''}</p>
    <div className="overflow-x-auto rounded-xl border border-border">
      <table className="w-full table-fixed text-left text-200">
        <caption className="sr-only">{kind === 'preflight' ? 'Preflight readiness by table' : 'Upgrade outcomes by table'}</caption>
        <thead className="border-b border-border bg-background [overflow-wrap:anywhere]"><tr>
          <th scope="col" className="w-[32%] p-200 font-medium sm:p-300">Table</th>
          <th scope="col" className="w-[24%] p-200 font-medium sm:p-300">{kind === 'preflight' ? 'Readiness' : 'Upgrade outcome'}</th>
          <th scope="col" className="p-200 font-medium sm:p-300">Finding / details</th>
        </tr></thead>
        <tbody className="divide-y divide-border">{pageRows.map(row => {
          const target = kind === 'preflight' && row.outcome === 'fail' ? preflightRemediationTarget(row.finding) : 'guide-blockers';
          return <tr key={row.name} className="align-top">
            <th scope="row" className="p-200 font-monospace font-medium [overflow-wrap:anywhere] sm:p-300">{row.name}</th>
            <td className="p-200 [overflow-wrap:anywhere] sm:p-300"><StatePill tone={row.outcome === 'pass' ? 'success' : row.outcome === 'fail' ? 'warning' : 'neutral'}>{labels[row.outcome]}</StatePill></td>
            <td className="p-200 [overflow-wrap:anywhere] sm:p-300">
              <details>
                <summary aria-label={`Details for ${row.name}`} className="min-h-control cursor-pointer rounded-lg focus-visible:outline-2 focus-visible:outline-ring">
                  <span className="line-clamp-2 text-muted-foreground">{row.finding || 'No additional finding.'}</span>
                  <span className="mt-100 block font-medium text-primary">View details</span>
                </summary>
                <div className="mt-200 space-y-200">
                  <p className="whitespace-pre-wrap">{row.finding || 'No finding returned.'}</p>
                  {row.details && <p className="whitespace-pre-wrap text-muted-foreground">{row.details}</p>}
                  {onRemediation && target !== 'guide-blockers' && <button className={action} aria-label={`Review remediation guidance for ${row.name}`} onClick={() => onRemediation(target)}>Review remediation guidance</button>}
                </div>
              </details>
            </td>
          </tr>;
        })}</tbody>
      </table>
      {!matching.length && <p className="p-500 text-center text-200 text-muted-foreground">{rows.length ? 'No tables match these filters.' : 'No returned table results.'}</p>}
    </div>
    {matching.length > 25 && <nav aria-label="Table result pages" className="flex flex-wrap items-center justify-between gap-200 text-200">
      <button className={action} disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous results</button>
      <span>Page {currentPage + 1} of {pages} - Rows {currentPage * 25 + 1}-{Math.min((currentPage + 1) * 25, matching.length)}</span>
      <button className={action} disabled={currentPage === pages - 1} onClick={() => setPage(currentPage + 1)}>Next results</button>
    </nav>}
    {kind === 'preflight' && counts.fail > 0 && onRemediation && <button className={action} onClick={() => onRemediation('guide-blockers')}>Review common preflight blockers</button>}
    {kind === 'upgrade' && <p className="text-200 text-muted-foreground">Endpoint version and synchronization are separate checks. V2 alone does not mean every table upgraded or is synchronizing.</p>}
  </section>;
}
