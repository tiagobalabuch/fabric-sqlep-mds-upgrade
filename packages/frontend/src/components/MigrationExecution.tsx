import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Database, Table2 } from 'lucide-react';
import { canUpgrade, type MigrationPlan } from '@/lib/migration';
import { metadataSyncTableName, type AssessmentKind } from '@rayfin-app/shared';
import { MigrationApiTrace } from '@/components/MigrationApiTrace';
import { MigrationActionPanel } from '@/components/MigrationActionPanel';
import { MigrationTableResults, type MigrationResultRow } from '@/components/MigrationTableResults';
import { AssessmentAction } from '@/components/MigrationAssessment';

export function MigrationExecution({ plan, stage, versionResult, onPreflight, upgradeResults, busy = false, blocked = false, saving = false, onRun }: {
  plan: MigrationPlan; stage: 'upgrade' | 'results' | 'validation'; versionResult?: ReactNode;
  onPreflight?(): void;
  upgradeResults?: { rows: MigrationResultRow[]; complete: boolean };
  busy?: boolean; blocked?: boolean; saving?: boolean;
  onRun?(kind: AssessmentKind, operationId?: string): void;
}) {
  const activeLegacyOperation = plan.operation === 'Running' || plan.operation === 'Unknown';
  const [confirming, setConfirming] = useState(false);
  const attempt = plan.upgradeAttempt;
  const progress = Boolean(attempt?.operationId && ['Pending', 'Unknown', 'Unmapped'].includes(attempt.state));
  const response = attempt?.state === 'Succeeded' ? plan.upgradeResult : undefined;
  const returnedNames = new Set(response?.tableStatuses.map(metadataSyncTableName));
  const missing = response ? plan.tables.filter(table => !returnedNames.has(table.name)) : [];
  const results = upgradeResults || (response ? {
    rows: response.tableStatuses.map(table => ({
      name: metadataSyncTableName(table), outcome: table.error || table.syncArchitectureVersion === 'V1' ? 'fail' as const
        : table.syncArchitectureVersion === 'V2' ? 'pass' as const : 'unknown' as const,
      finding: table.error ? `${table.error.errorCode}: ${table.error.message}` : `Table architecture: ${table.syncArchitectureVersion}.`,
      details: table.lastSuccessfulSyncDateTime ? `Last successful sync: ${table.lastSuccessfulSyncDateTime}. This timestamp alone does not establish freshness.`
        : 'No successful synchronization timestamp returned.',
    })),
    complete: ['Succeeded', 'PartiallySucceeded', 'Failed'].includes(response.itemMigrationStatus)
      && response.tableStatuses.length >= (plan.preflightResult?.evaluatedTableCount ?? 0)
      && plan.tables.length === response.tableStatuses.length,
  } : undefined);
  return <div className="space-y-400">
    {activeLegacyOperation && <p role="alert" className="rounded-xl bg-warning-background p-400 text-warning">A previously recorded operation is {plan.operation.toLowerCase()}. Investigate it before any future submission. Do not resubmit an active or uncertain upgrade.</p>}
    {stage === 'upgrade' ? <>
      <MigrationActionPanel label="Upgrade action panel" title={response ? `Upgrade result: ${response.itemMigrationStatus}` : 'Upgrade metadata sync'}
        description={attempt && attempt.state !== 'Succeeded' ? attempt.message
          : canUpgrade(plan) ? 'Preflight is ready. Confirm the change window and recovery plan before upgrading this entire endpoint.'
          : response ? response.itemMigrationStatus === 'Succeeded' ? 'Review all table outcomes, then validate synchronization, freshness, and consumers.'
            : ['PartiallySucceeded', 'Failed'].includes(response.itemMigrationStatus) ? 'Resolve table failures and rerun preflight before retrying the upgrade.'
            : 'This migration outcome is not recognized. Investigate it before any further submission.'
          : 'Run a successful version check and preflight first. Resolve active or uncertain operations before submitting an upgrade.'}
        icon={<Database className="icon-size-500" />}>
        <div role="group" aria-label="Step actions" className="flex flex-wrap justify-center gap-300">
          <AssessmentAction kind="upgrade" plan={plan} busy={busy} saving={saving}
            blocked={blocked || !onRun || (!progress && !canUpgrade(plan))}
            onRun={(kind, operationId) => { if (operationId) onRun?.(kind, operationId); else setConfirming(true); }} />
          {onPreflight && <button className="min-h-control rounded-lg px-300 text-200 font-medium text-primary hover:bg-accent" onClick={onPreflight}>Review preflight</button>}
        </div>
        {plan.preflightResult && plan.preflightResult.evaluatedTableCount > 5000 && <p className="text-200 text-warning">This endpoint exceeds the app's 5,000-table evidence limit. Use the supported external workflow; no upgrade can be submitted here.</p>}
        {plan.preflightResult && plan.preflightResult.evaluatedTableCount < plan.tables.length && <p role="status" className="text-200 text-warning">Preflight evaluated fewer tables than the saved inventory. Reconcile the missing coverage before upgrading.</p>}
      </MigrationActionPanel>
      {confirming && <ConfirmUpgrade plan={plan} blocked={blocked || busy || !canUpgrade(plan)}
        onCancel={() => setConfirming(false)} onConfirm={() => { setConfirming(false); onRun?.('upgrade'); }} />}
    </> : stage === 'results' ? <>
      <MigrationActionPanel label="Upgrade results" title={response ? `Fabric outcome: ${response.itemMigrationStatus}` : results ? 'Upgrade response received' : 'No upgrade results yet'} compact={Boolean(results)}
        description={results ? undefined : 'Results will appear after the operation finishes and its result is retrieved. An accepted request is not completion.'} icon={<Table2 className="icon-size-500" />}>
        {response && <p className="text-200">Endpoint architecture returned by upgrade: {response.syncArchitectureVersion}. Recheck current status in Validate.</p>}
        {progress && <AssessmentAction kind="upgrade" plan={plan} busy={busy} saving={saving} blocked={blocked || !onRun} onRun={(kind, operationId) => onRun?.(kind, operationId)} />}
        {onPreflight && <div role="group" aria-label="Step actions" className="flex justify-center">
          <button className="min-h-control rounded-lg px-300 text-200 font-medium text-primary hover:bg-accent" onClick={onPreflight}>Review preflight</button>
        </div>}
      </MigrationActionPanel>
      {results && <MigrationTableResults kind="upgrade" rows={results.rows} complete={results.complete} />}
      {response && <p className="text-200 text-muted-foreground">Returned {response.tableStatuses.length} table statuses; preflight evaluated {plan.preflightResult?.evaluatedTableCount ?? 'an unrecorded number of'} tables.</p>}
      {missing.length > 0 && <details className="rounded-xl border border-warning/30 p-400 text-200">
        <summary className="min-h-control cursor-pointer font-medium">Saved tables missing from upgrade results ({missing.length})</summary>
        <p className="mt-200 text-muted-foreground">These are not returned table results. Coverage remains unresolved.</p>
        <ul className="mt-200 list-disc pl-400">{missing.map(table => <li key={table.name} className="break-all">{table.name}</li>)}</ul>
      </details>}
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
      <p role="status" className="rounded-xl bg-accent p-400 text-200 text-accent-foreground">{response?.itemMigrationStatus === 'Succeeded' && results?.complete
        ? 'Upgrade results are recorded. Recheck the version and complete synchronization, freshness, schema, and consumer checks outside the app.'
        : 'Upgrade results are required before validation can complete.'}</p>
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
    {(stage !== 'validation' || !versionResult) && <MigrationApiTrace plan={plan} kind={stage === 'validation' ? 'version' : 'upgrade'} attempt={stage === 'validation' ? plan.versionAttempt : attempt} />}
    {!attempt && (plan.operation !== 'Not submitted' || plan.operationEvidence || plan.operationId || plan.submittedAt) && <details className="rounded-xl border border-border p-400 text-200">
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

function ConfirmUpgrade({ plan, blocked, onCancel, onConfirm }: {
  plan: MigrationPlan; blocked: boolean; onCancel(): void; onConfirm(): void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const [approved, setApproved] = useState(false);
  useEffect(() => {
    const previous = document.activeElement;
    const element = dialog.current;
    element?.showModal();
    cancel.current?.focus();
    return () => { element?.close(); if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); };
  }, []);
  return <dialog ref={dialog} aria-labelledby="confirm-upgrade-title" aria-describedby="confirm-upgrade-description"
    onCancel={event => { event.preventDefault(); onCancel(); }}
    onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onCancel(); } }}
    className="inventory-removal-dialog m-auto rounded-2xl border border-border bg-card p-500 text-foreground shadow-lg backdrop:bg-rail/60">
    <h2 id="confirm-upgrade-title" className="text-400 font-semibold">Upgrade SQL endpoint</h2>
    <div id="confirm-upgrade-description" className="mt-300 space-y-200 text-200">
      <p className="break-words font-semibold">{plan.name || plan.endpointId}</p>
      <p>This changes metadata sync for the entire endpoint using the app owner's Fabric permissions. No table selection is applied.</p>
      <p className="break-all font-monospace">Workspace: {plan.workspaceId}<br />Endpoint: {plan.endpointId}</p>
      <p>Preflight: {plan.preflightResult?.eligibleTableCount} of {plan.preflightResult?.evaluatedTableCount} tables eligible. Partial upgrades require remediation and a new preflight before retrying.</p>
    </div>
    <label className="mt-400 flex min-h-control items-start gap-200 text-200">
      <input type="checkbox" className="mt-100 accent-primary" checked={approved} onChange={event => setApproved(event.target.checked)} />
      I confirm the maintenance window, reviewed preflight, permissions, and recovery plan.
    </label>
    <div className="mt-400 flex flex-wrap justify-end gap-200">
      <button ref={cancel} className="min-h-control rounded-lg border border-border px-300 py-200 text-200 hover:bg-accent" onClick={onCancel}>Cancel</button>
      <button className="min-h-control rounded-lg bg-primary px-300 py-200 text-200 font-semibold text-primary-foreground disabled:opacity-50"
        disabled={!approved || blocked} onClick={onConfirm}>Confirm upgrade</button>
    </div>
  </dialog>;
}
