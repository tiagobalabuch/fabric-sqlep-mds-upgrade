import type { ReactNode } from 'react';
import { Database, Table2 } from 'lucide-react';
import type { MigrationPlan } from '@/lib/migration';
import { MigrationApiTrace } from '@/components/MigrationApiTrace';
import { MigrationActionPanel } from '@/components/MigrationActionPanel';
import { MigrationTableResults, type MigrationResultRow } from '@/components/MigrationTableResults';

export function MigrationExecution({ plan, stage, versionResult, onPreflight, upgradeResults }: {
  plan: MigrationPlan; stage: 'upgrade' | 'results' | 'validation'; versionResult?: ReactNode;
  onPreflight?(): void;
  upgradeResults?: { rows: MigrationResultRow[]; complete: boolean };
}) {
  const activeLegacyOperation = plan.operation === 'Running' || plan.operation === 'Unknown';
  return <div className="space-y-400">
    {activeLegacyOperation && <p role="alert" className="rounded-xl bg-warning-background p-400 text-warning">A previously recorded operation is {plan.operation.toLowerCase()}. Investigate it before any future submission. Do not resubmit an active or uncertain upgrade.</p>}
    {stage === 'upgrade' ? <>
      <MigrationActionPanel label="Upgrade action panel" title="Upgrade metadata sync" description="Awaiting API integration. No upgrade can be submitted yet." icon={<Database className="icon-size-500" />}>
        <div role="group" aria-label="Step actions" className="flex flex-wrap justify-center gap-300">
          <button className="inline-flex min-h-control items-center justify-center rounded-xl bg-primary px-400 py-200 text-300 font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50" disabled>Upgrade endpoint</button>
          {onPreflight && <button className="min-h-control rounded-lg px-300 text-200 font-medium text-primary hover:bg-accent" onClick={onPreflight}>Review preflight</button>}
        </div>
      </MigrationActionPanel>
    </> : stage === 'results' ? <>
      <MigrationActionPanel label="Upgrade results" title={upgradeResults ? 'Upgrade response received' : 'No upgrade results yet'} compact={Boolean(upgradeResults)}
        description={upgradeResults ? undefined : 'Results will appear after an app-executed upgrade. Older manual records are kept separately.'} icon={<Table2 className="icon-size-500" />}>
        {onPreflight && <div role="group" aria-label="Step actions" className="flex justify-center">
          <button className="min-h-control rounded-lg px-300 text-200 font-medium text-primary hover:bg-accent" onClick={onPreflight}>Review preflight</button>
        </div>}
      </MigrationActionPanel>
      {upgradeResults && <MigrationTableResults kind="upgrade" rows={upgradeResults.rows} complete={upgradeResults.complete} />}
      <details className="rounded-xl border border-border p-400 text-200">
        <summary className="min-h-control cursor-pointer font-medium">How to interpret results</summary>
        <section aria-label="How to interpret upgrade results" className="mt-200 space-y-300">
        <dl className="space-y-300">
          {[['All tables upgrade', 'The endpoint reports V2. Continue to synchronization and consumer validation.'],
            ['Some tables upgrade', "If at least one table upgrades, the endpoint reports V2. Failed tables remain on V1 and don't sync automatically. Resolve findings, rerun preflight, and plan a controlled retry."],
            ['No tables upgrade', 'An endpoint starting on V1 remains on V1. Review failures, rerun preflight after remediation, and recheck the actual endpoint version.']].map(([title, detail]) =>
            <div key={title}><dt className="font-semibold">{title}</dt><dd className="mt-100 text-muted-foreground">{detail}</dd></div>)}
        </dl>
        <p className="text-200 text-muted-foreground">Missing, incomplete, or unknown table outcomes are unresolved—not successful. A terminal operation status or a V2 endpoint label alone is insufficient.</p>
        </section>
      </details>
    </> : <>
      <p role="status" className="rounded-xl bg-accent p-400 text-200 text-accent-foreground">Upgrade results are required before validation can complete.</p>
      {versionResult}
      <details className="rounded-xl border border-border p-400 text-200">
        <summary className="min-h-control cursor-pointer font-medium">Synchronization and consumer checks</summary>
      <section className="mt-200">
        <h4 className="font-semibold">Inspect synchronization on the V2 endpoint</h4>
        <pre className="mt-300 overflow-auto font-monospace text-200 leading-300">{'SELECT *\nFROM sys.dm_db_external_tables_log_status;'}</pre>
        <p className="mt-300 text-200 text-muted-foreground">Review last_update_time_utc, latest_log_version, latest_checkpoint_version and is_blocked. A zero blocked flag does not establish freshness or a table's sync version.</p>
      </section>
      <ul className="list-disc space-y-200 pl-500 text-200 text-muted-foreground">
        <li>Recheck the endpoint version after the operation completes.</li>
        <li>Verify synchronization and schema visibility for all endpoint tables against the API results.</li>
        <li>Check agreed freshness, reports, queries, and downstream consumers during the observation period.</li>
        <li>Investigate failures and repeat checks before reviewing pipeline changes.</li>
      </ul>
      <p className="mt-200 text-muted-foreground">The DMV is a SQL query, not a REST upgrade result. SQL monitoring and consumer checks are not executed automatically in this release.</p>
      </details>
    </>}
    {(stage !== 'validation' || !versionResult) && <MigrationApiTrace plan={plan} kind={stage === 'validation' ? 'version' : 'upgrade'} />}
    {(plan.operation !== 'Not submitted' || plan.operationEvidence || plan.operationId || plan.submittedAt) && <details className="rounded-xl border border-border p-400 text-200">
      <summary className="min-h-control cursor-pointer font-medium">Previously recorded upgrade evidence (read-only)</summary>
      <p className="mt-200 text-muted-foreground">Legacy user-recorded evidence is retained for reference. It is not a response from this workflow and does not complete these steps.</p>
      <dl className="mt-300 grid gap-300 md:grid-cols-2">
        {[['Recorded state', plan.operation], ['Recorded response mode', plan.operationMode], ['Recorded operation ID', plan.operationId || 'Not recorded'],
          ['Recorded submission time', plan.submittedAt || 'Not recorded'], ['Recorded evidence', plan.operationEvidence || 'Not recorded']].map(([title, value]) =>
          <div key={title} className="min-w-0"><dt className="text-muted-foreground">{title}</dt><dd className="mt-100 whitespace-pre-wrap break-words">{value}</dd></div>)}
      </dl>
      {plan.tables.length > 0 && <ul className="mt-300 space-y-200">{plan.tables.map(table => <li key={table.name} className="break-words">{table.name}: recorded version {table.version}; {table.evidence || 'no table evidence recorded'}</li>)}</ul>}
    </details>}
  </div>;
}
