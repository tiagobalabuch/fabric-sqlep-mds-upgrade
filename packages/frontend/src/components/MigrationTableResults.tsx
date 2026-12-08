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

export function MigrationTableResults({ kind, rows, complete, onRemediation, blockersOnly = false, successSummarized = false }: {
  kind: 'preflight' | 'upgrade'; rows: MigrationResultRow[]; complete: boolean;
  onRemediation?(id: string): void;
  blockersOnly?: boolean;
  successSummarized?: boolean;
}) {
  const onlyBlockers = kind === 'preflight' && blockersOnly;
  const labels = kind === 'preflight'
    ? { pass: 'Ready', fail: 'Blocked', unknown: 'Unresolved' }
    : { pass: 'Upgraded', fail: 'Failed', unknown: 'Unresolved' };
  const counts = { pass: 0, fail: 0, unknown: 0 };
  for (const row of rows) counts[row.outcome]++;
  const [filter, setFilter] = useState<Outcome | 'all'>(counts.fail ? 'fail' : counts.unknown ? 'unknown' : 'all');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  const search = query.trim().toLowerCase();
  const matching = rows.filter(row => (filter === 'all' || row.outcome === filter)
    && (!search || `${row.name}\n${row.finding}\n${row.details || ''}`.toLowerCase().includes(search)));
  const pages = Math.max(1, Math.ceil(matching.length / pageSize));
  const currentPage = Math.min(page, pages - 1);
  const pageRows = matching.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
  const firstRow = matching.length ? currentPage * pageSize + 1 : 0;
  const lastRow = Math.min((currentPage + 1) * pageSize, matching.length);
  const conclusive = complete && rows.length > 0 && counts.unknown === 0;
  const headline = !conclusive ? 'Results incomplete'
    : kind === 'preflight' ? counts.fail ? 'Blockers found' : 'All tables ready'
    : counts.pass === rows.length ? 'All tables upgraded' : counts.pass > 0 ? 'Partially upgraded' : 'No tables upgraded';
  const action = 'min-h-control rounded-lg px-300 py-200 text-200 font-medium text-primary hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50';
  function changeFilter(value: Outcome | 'all') { setFilter(value); setPage(0); }
  return <section aria-label={kind === 'preflight' ? 'Preflight table results' : 'Upgrade table results'} className="min-w-0 space-y-400">
    {!onlyBlockers && <>{!(successSummarized && conclusive && counts.pass === rows.length) && <div role="status" className={`rounded-xl p-300 text-200 ${conclusive && !counts.fail ? 'bg-success-background text-success' : 'bg-warning-background text-warning'}`}>
      <p className="font-semibold">{headline}</p>
      {!conclusive && <p className="mt-100">{rows.length ? 'Counts reflect returned results, not verified coverage of the entire endpoint.' : 'No table results were returned. Readiness or upgrade completion cannot be established.'}</p>}
    </div>}
    <div role="group" aria-label="Result count filters" className="grid grid-cols-3 gap-200 sm:gap-300">
      {(['pass', 'fail', 'unknown'] as const).map(outcome => <button key={outcome} aria-label={`${labels[outcome]}: ${counts[outcome]} table${counts[outcome] === 1 ? '' : 's'}`} aria-pressed={filter === outcome}
        onClick={() => changeFilter(outcome)}
        className={`min-w-0 rounded-xl border bg-card p-200 text-left transition-colors focus-visible:outline-2 focus-visible:outline-ring sm:p-400 ${filter === outcome ? 'border-primary ring-1 ring-primary' : 'border-border hover:border-primary/60'}`}>
        <span className={`block font-numeric text-600 font-semibold ${outcome === 'pass' ? 'text-success' : outcome === 'fail' ? 'text-warning' : 'text-muted-foreground'}`}>{counts[outcome].toLocaleString()}</span>
        <span className="mt-100 block text-200 font-medium [overflow-wrap:anywhere]">{labels[outcome]}</span>
      </button>)}
    </div></>}
    <div className="flex flex-wrap items-center justify-between gap-300">
      <h4 className="font-semibold">{onlyBlockers ? 'Blocking tables' : 'Tables'}</h4>
      <div className="flex w-full flex-wrap gap-200 sm:w-auto">
        {!onlyBlockers && <button className={`${action} border ${filter === 'all' ? 'border-primary bg-accent' : 'border-border'}`} aria-pressed={filter === 'all'} onClick={() => changeFilter('all')}>All results ({rows.length.toLocaleString()})</button>}
        <input aria-label="Search table results" placeholder="Search tables or findings" value={query} onChange={event => { setQuery(event.target.value); setPage(0); }}
          className="min-h-control min-w-0 flex-1 rounded-lg border border-input bg-card px-300 py-200 text-200 sm:w-64" />
        {rows.length > 25 && <label className="flex items-center gap-200 text-200 text-muted-foreground">
          Rows
          <select aria-label="Table results per page" value={pageSize} onChange={event => {
            const size = Number(event.target.value);
            if (![25, 50, 100].includes(size)) throw new Error('Unsupported table result page size.');
            setPageSize(size); setPage(0);
          }} className="min-h-control rounded-lg border border-input bg-card px-200 text-foreground">
            {[25, 50, 100].map(size => <option key={size} value={size}>{size}</option>)}
          </select>
        </label>}
      </div>
    </div>
    <p role="status" className="text-200 text-muted-foreground">Showing {firstRow.toLocaleString()}-{lastRow.toLocaleString()} of {matching.length.toLocaleString()} matching tables ({rows.length.toLocaleString()} returned) - {filter === 'all' ? 'All outcomes' : labels[filter]}{search ? ' - Search applied' : ''}</p>
    <div className="overflow-x-auto rounded-xl border border-border">
      <table className="w-full table-fixed text-left text-200">
        <caption className="sr-only">{kind === 'preflight' ? 'Preflight readiness by table' : 'Upgrade outcomes by table'}</caption>
        <thead className="border-b border-border bg-background [overflow-wrap:anywhere]"><tr>
          <th scope="col" className="w-[32%] p-200 font-medium sm:p-300">Table</th>
          {!onlyBlockers && <th scope="col" className="w-[24%] p-200 font-medium sm:p-300">{kind === 'preflight' ? 'Readiness' : 'Upgrade outcome'}</th>}
          <th scope="col" className="p-200 font-medium sm:p-300">{onlyBlockers ? 'Finding / corrective action' : 'Finding / details'}</th>
        </tr></thead>
        <tbody className="divide-y divide-border">{pageRows.map(row => {
          const target = kind === 'preflight' && row.outcome === 'fail' ? preflightRemediationTarget(`${row.finding}\n${row.details || ''}`) : 'guide-blockers';
          return <tr key={row.name} className="align-top">
            <th scope="row" className="p-200 font-monospace font-medium [overflow-wrap:anywhere] sm:p-300">{row.name}</th>
            {!onlyBlockers && <td className="p-200 [overflow-wrap:anywhere] sm:p-300"><StatePill tone={row.outcome === 'pass' ? 'success' : row.outcome === 'fail' ? 'warning' : 'neutral'}>{labels[row.outcome]}</StatePill></td>}
            <td className="p-200 [overflow-wrap:anywhere] sm:p-300">
              <details>
                <summary aria-label={`Details for ${row.name}`} className="min-h-control cursor-pointer rounded-lg focus-visible:outline-2 focus-visible:outline-ring">
                  <span className="line-clamp-2 text-muted-foreground">{row.finding || (kind === 'upgrade' && row.outcome === 'pass' ? 'No migration error.' : 'No additional finding.')}</span>
                  <span className="mt-100 block font-medium text-primary">View details</span>
                </summary>
                <div className="mt-300 space-y-300 rounded-lg bg-muted/30 p-300">
                  <dl className="space-y-300">
                    <div><dt className="font-semibold">Finding</dt><dd className="mt-100 whitespace-pre-wrap">{row.finding || 'No finding returned.'}</dd></div>
                    {row.details && <div><dt className="font-semibold">Recorded evidence</dt><dd className="mt-100 whitespace-pre-wrap text-muted-foreground">{row.details}</dd></div>}
                  </dl>
                  {onRemediation && target !== 'guide-blockers' && <button className={action} aria-label={`Review remediation guidance for ${row.name}`} onClick={() => onRemediation(target)}>Review remediation guidance</button>}
                </div>
              </details>
            </td>
          </tr>;
        })}</tbody>
      </table>
      {!matching.length && <p className="p-500 text-center text-200 text-muted-foreground">{rows.length ? 'No tables match these filters.' : 'No returned table results.'}</p>}
    </div>
    {matching.length > pageSize && <nav aria-label="Table result pages" className="flex flex-wrap items-center justify-between gap-200 text-200">
      <button className={action} disabled={currentPage === 0} onClick={() => setPage(0)}>First results</button>
      <button className={action} disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous results</button>
      <span>Page {currentPage + 1} of {pages} - Rows {firstRow.toLocaleString()}-{lastRow.toLocaleString()}</span>
      <button className={action} disabled={currentPage === pages - 1} onClick={() => setPage(currentPage + 1)}>Next results</button>
      <button className={action} disabled={currentPage === pages - 1} onClick={() => setPage(pages - 1)}>Last results</button>
    </nav>}
    {kind === 'preflight' && counts.fail > 0 && onRemediation && <button className={action} onClick={() => onRemediation('guide-blockers')}>Review common preflight blockers</button>}
    {kind === 'upgrade' && <p className="text-200 text-muted-foreground">Every expected table needs a successful outcome. A V2 endpoint label alone is not migration completion.</p>}
  </section>;
}
