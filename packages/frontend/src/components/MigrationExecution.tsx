import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Database, ShieldAlert, Table2 } from 'lucide-react';
import { canUpgrade, migrationGates, postUpgradeVersionAttempt, upgradeBlockers, upgradeOperationState, upgradeResultsComplete, validationState, type MigrationPlan } from '@/lib/migration';
import { metadataSyncMigrationOutcome, metadataSyncTableName, type AssessmentKind } from '@rayfin-app/shared';
import { MigrationApiTrace } from '@/components/MigrationApiTrace';
import { MigrationActionPanel } from '@/components/MigrationActionPanel';
import { MigrationTableResults, type MigrationResultRow } from '@/components/MigrationTableResults';
import { AssessmentAction, AssessmentPollingStatus, MigrationStatusDetails } from '@/components/MigrationAssessment';
import type { AssessmentPolling } from '@/hooks/use-assessment-polling';
import { Identifier, StatePill } from '@/components/MetadataPresentation';
import { MigrationNextAction } from './MigrationNextAction';
import { MigrationValidation, type RecordValidation } from '@/components/MigrationValidation';

export function MigrationExecution({ plan, stage, onVersion, onPreflight, onUpgrade, onResults, onRecordValidation, upgradeResults, busy = false, blocked = false, saving = false, onRun, polling, versionPolling, automaticVersionCheck = false }: {
  plan: MigrationPlan; stage: 'upgrade' | 'results';
  onPreflight?(): void;
  onVersion?(): void;
  onUpgrade?(): void;
  onResults?(): void;
  onRecordValidation?: RecordValidation;
  upgradeResults?: { rows: MigrationResultRow[]; complete: boolean };
  busy?: boolean; blocked?: boolean; saving?: boolean;
  onRun?(kind: AssessmentKind, operationId?: string): void;
  polling?: AssessmentPolling;
  versionPolling?: AssessmentPolling;
  automaticVersionCheck?: boolean;
}) {
  const operation = upgradeOperationState(plan);
  const activeLegacyOperation = operation === 'Running' || operation === 'Unknown';
  const [confirming, setConfirming] = useState(false);
  const attempt = plan.upgradeAttempt;
  const response = attempt?.state === 'Succeeded' ? plan.upgradeResult : undefined;
  const outcome = response ? metadataSyncMigrationOutcome(response.itemMigrationStatus) : undefined;
  const progress = Boolean(attempt?.operationId && (['Pending', 'Unknown', 'Unmapped'].includes(attempt.state) || outcome === 'Unknown'));
  const returnedNames = new Set(response?.tableStatuses.map(metadataSyncTableName));
  const missing = response ? plan.tables.filter(table => !returnedNames.has(table.name)) : [];
  const results = upgradeResults || (response ? {
    rows: response.tableStatuses.map(table => ({
      name: metadataSyncTableName(table), outcome: table.error || table.syncArchitectureVersion === 'V1' ? 'fail' as const
        : table.syncArchitectureVersion === 'V2' ? 'pass' as const : 'unknown' as const,
      finding: table.error ? `${table.error.errorCode}: ${table.error.message}`
        : table.syncArchitectureVersion === 'V1' ? 'Still on legacy metadata sync (V1).'
          : table.syncArchitectureVersion === 'Unknown' ? 'Metadata Sync Version was not recognized.' : `Metadata Sync Version: ${table.syncArchitectureVersion}.`,
      details: table.lastSuccessfulSyncDateTime ? `Last successful sync: ${table.lastSuccessfulSyncDateTime}. This timestamp alone does not establish freshness.`
        : 'No successful synchronization timestamp returned.',
    })),
    complete: upgradeResultsComplete(plan),
  } : undefined);
  const complete = Boolean(outcome === 'Succeeded' && results?.complete
    && response?.tableStatuses.every(table => table.syncArchitectureVersion === 'V2' && !table.error));
  const attention = Boolean(response && !complete);
  const outcomeTitle = outcome === 'Succeeded' ? complete ? 'Upgrade complete' : 'Upgrade coverage needs review'
    : outcome === 'PartiallySucceeded' ? 'Upgrade partially completed'
      : outcome === 'Failed' ? 'Upgrade failed' : 'Upgrade outcome needs review';
  const needsVersion = !migrationGates(plan)[0] || plan.versionAttempt?.state !== 'Succeeded';
  const showUpgradeRequirements = !response && !progress && !canUpgrade(plan) && !activeLegacyOperation && !plan.migrationStatusResult?.itemMigrationDirection;
  const resultsNext = {
    description: complete ? undefined
      : outcome === 'PartiallySucceeded' || outcome === 'Failed' ? 'Resolve table failures, reconcile coverage, and rerun preflight before a controlled retry. V2 alone does not establish success.'
        : 'Upgrade results are missing, incomplete, or uncertain. Verify the saved upgrade result before validation or another submission.',
    label: complete ? 'Review operational checks'
      : outcome === 'PartiallySucceeded' || outcome === 'Failed' ? 'Review preflight' : 'Review upgrade status',
    onContinue: complete ? () => {
      const checklist = document.getElementById('required-validation-checks');
      checklist?.focus(); checklist?.scrollIntoView?.({ block: 'start' });
    }
      : outcome === 'PartiallySucceeded' || outcome === 'Failed' ? onPreflight : onUpgrade,
  };
  return <div className="space-y-400">
    {activeLegacyOperation && <p role="alert" className="rounded-xl bg-warning-background p-400 text-warning">
      {operation === 'Running' ? polling?.active ? 'The upgrade is still running. Progress is checked automatically.'
        : 'The upgrade is still running. Use Check upgrade progress to retrieve its saved result.'
        : progress ? 'The last upgrade result has not been verified. Use Check upgrade progress; this does not submit another upgrade.'
          : 'No verified upgrade result is available. Investigate the last submission in Fabric.'} Do not resubmit an active or uncertain upgrade.
    </p>}
    {stage === 'upgrade' ? <>
      <MigrationActionPanel label="Upgrade action panel" title={response ? outcomeTitle : progress ? 'Track the submitted upgrade' : canUpgrade(plan) ? 'Ready to upgrade' : 'Upgrade requirements'}
        compact={Boolean(response)}
        success={complete} alert={attention}
        description={attempt && attempt.state !== 'Succeeded' ? attempt.message
          : response ? outcome === 'Succeeded' ? complete
            ? undefined
            : 'Fabric reports success, but required table coverage is incomplete or unresolved. Review results before validation or another submission.'
            : outcome !== 'Unknown' ? 'Review table failures, remediate, and rerun preflight before retrying the remaining tables.'
              : `Fabric returned outcome "${response.itemMigrationStatus}". Check the saved operation or investigate its result before any new submission.`
          : canUpgrade(plan) ? undefined
          : upgradeBlockers(plan).join(' ')}
        icon={complete ? <CheckCircle2 className="icon-size-400" /> : attention ? <ShieldAlert className="icon-size-400" /> : <Database className="icon-size-400" />}>
        {response && <StatePill tone={complete ? 'success' : 'warning'}>Endpoint: {response.syncArchitectureVersion}</StatePill>}
        <MigrationNextAction
          label={showUpgradeRequirements ? needsVersion ? 'Continue to version check' : 'Review preflight requirements'
            : response && !progress && !canUpgrade(plan) ? 'Review results' : undefined}
          onContinue={showUpgradeRequirements ? needsVersion ? onVersion : onPreflight : onResults}
          disabled={busy || blocked || saving} secondaryAction={<>
          {response && (progress || canUpgrade(plan)) && onResults && <button className="min-h-control rounded-lg px-300 text-200 font-medium text-primary hover:bg-accent" onClick={onResults}>Review results</button>}
          {(!response || progress || canUpgrade(plan)) && <AssessmentAction kind="upgrade" plan={plan} busy={busy} saving={saving}
            label="Review and confirm upgrade"
            blocked={blocked || !onRun || (!progress && !canUpgrade(plan))} secondary={Boolean(polling?.active)}
            onRun={(kind, operationId) => { if (operationId) onRun?.(kind, operationId); else setConfirming(true); }} />}
          {onPreflight && outcome !== 'Succeeded' && (response || progress || canUpgrade(plan)) && <button className="min-h-control rounded-lg px-300 text-200 font-medium text-primary hover:bg-accent" onClick={onPreflight}>Review preflight</button>}
        </>} />
        {polling && <AssessmentPollingStatus key={polling.nextCheckAt ?? polling.paused} polling={polling} kind="upgrade" />}
        {plan.preflightResult && plan.preflightResult.evaluatedTableCount > 5000 && <p className="text-200 text-warning">This endpoint exceeds the app's 5,000-table evidence limit. Use the supported external workflow; no upgrade can be submitted here.</p>}
        {plan.preflightResult && plan.preflightResult.evaluatedTableCount < plan.tables.length && <p role="status" className="text-200 text-warning">Preflight evaluated fewer tables than the saved inventory. Reconcile the missing coverage before upgrading.</p>}
      </MigrationActionPanel>
      {confirming && <ConfirmUpgrade plan={plan} blocked={blocked || busy || !canUpgrade(plan)}
        onCancel={() => setConfirming(false)} onConfirm={() => { setConfirming(false); onRun?.('upgrade'); }} />}
    </> : <>
      <MigrationActionPanel label="Upgrade results" title={response ? outcomeTitle : results ? 'Upgrade response received' : 'No upgrade results yet'} compact={Boolean(results)}
        success={complete} alert={attention}
        description={progress ? 'Results will appear after the operation finishes and its result is retrieved. An accepted request is not completion.' : resultsNext.description}
        icon={complete ? <CheckCircle2 className="icon-size-400" /> : attention ? <ShieldAlert className="icon-size-400" /> : <Table2 className="icon-size-400" />}>
        <section aria-label="Endpoint version result" className="flex flex-wrap items-center gap-200 text-200">
          <StatePill tone={postUpgradeVersionAttempt(plan) && plan.versionAttempt?.state === 'Succeeded' ? plan.version === 'V2' ? 'info' : 'warning' : 'neutral'}>
            {postUpgradeVersionAttempt(plan) && plan.versionAttempt?.state === 'Succeeded' && plan.version === 'V2' ? 'V2 confirmed'
              : `${postUpgradeVersionAttempt(plan) ? 'Current endpoint' : 'Last checked endpoint'}: ${plan.versionAttempt?.state === 'Succeeded' ? plan.version : 'Not confirmed'}`}
          </StatePill>
          {complete && <StatePill tone={validationState(plan).acceptanceRecorded ? 'info' : 'warning'}>{validationState(plan).acceptanceRecorded ? 'External acceptance recorded' : 'Operational checks pending'}</StatePill>}
        </section>
        {response && !postUpgradeVersionAttempt(plan) && <p role="status" className="text-200 text-metadata-foreground">Post-upgrade version check required.</p>}
        {automaticVersionCheck && <p role="status" className="text-200 text-metadata-foreground">The endpoint version will be checked automatically after Fabric's retry interval.</p>}
        {busy && plan.versionAttempt?.state === 'Unknown' && <p role="status" className="text-200 text-metadata-foreground">Checking the current endpoint version...</p>}
        {versionPolling && <AssessmentPollingStatus key={versionPolling.nextCheckAt ?? versionPolling.paused} polling={versionPolling} kind="version" />}
        {!busy && plan.versionAttempt && ['Failed', 'Unavailable', 'Unknown', 'Unmapped'].includes(plan.versionAttempt.state) && <p role={versionPolling?.active ? 'status' : 'alert'} className="rounded-lg bg-warning-background p-300 text-200 text-warning">
          Endpoint version not confirmed{plan.versionAttempt.httpStatus !== null ? ` (HTTP ${plan.versionAttempt.httpStatus})` : ''}. {plan.versionAttempt.message}
          {versionPolling?.active ? ' Automatic reads are honoring the retry interval.' : ' Review the endpoint-version trace and use Recheck endpoint for recovery.'}
        </p>}
        {progress && <AssessmentAction kind="upgrade" plan={plan} busy={busy} saving={saving} secondary={Boolean(polling?.active)} blocked={blocked || !onRun} onRun={(kind, operationId) => onRun?.(kind, operationId)} />}
        {polling && <AssessmentPollingStatus key={polling.nextCheckAt ?? polling.paused} polling={polling} kind="upgrade" />}
        {!progress && <MigrationNextAction label={resultsNext.label} onContinue={resultsNext.onContinue} disabled={busy || blocked || saving} />}
      </MigrationActionPanel>
      {results && <section id="upgrade-table-results" tabIndex={-1} aria-label="Upgrade table outcomes" className="rounded-xl focus-visible:outline-2 focus-visible:outline-ring">
        <MigrationTableResults key={`${attempt?.requestedAt}/${attempt?.observedAt}`} kind="upgrade" rows={results.rows} complete={results.complete} successSummarized={complete} />
      </section>}
      {missing.length > 0 && <details className="rounded-xl border border-warning/30 p-400 text-200">
        <summary className="min-h-control cursor-pointer font-medium">Saved tables missing from upgrade results ({missing.length})</summary>
        <p className="mt-200 text-muted-foreground">These are not returned table results. Coverage remains unresolved.</p>
        <ul className="mt-200 list-disc pl-400">{missing.map(table => <li key={table.name} className="break-all">{table.name}</li>)}</ul>
      </details>}
      <MigrationValidation plan={plan} busy={busy} blocked={blocked} saving={saving}
        automaticVersionCheck={automaticVersionCheck || Boolean(versionPolling?.active) || busy && plan.versionAttempt?.state === 'Unknown'}
        onResults={results ? () => {
          const tables = document.getElementById('upgrade-table-results');
          tables?.focus(); tables?.scrollIntoView?.({ block: 'start' });
        } : undefined}
        onRecheck={onRun ? () => onRun('version', plan.versionAttempt?.state === 'Pending' ? plan.versionAttempt.operationId ?? undefined : undefined) : undefined}
        onRecord={onRecordValidation} />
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
    </>}
    <MigrationStatusDetails status={postUpgradeVersionAttempt(plan) && plan.versionAttempt?.state === 'Succeeded' ? plan.migrationStatusResult : undefined} />
    <MigrationApiTrace plan={plan} kind="upgrade" attempt={attempt} label="Upgrade API trace" contextVisible />
    {stage === 'results' && <MigrationApiTrace plan={plan} kind="version" attempt={plan.versionAttempt} label="Endpoint version API trace" contextVisible />}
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
    <h2 id="confirm-upgrade-title" className="break-words text-400 font-semibold">Upgrade {plan.name || plan.endpointId} to V2?</h2>
    <div id="confirm-upgrade-description" className="mt-300 space-y-200 text-200">
      <p>Switch this entire endpoint to V2 metadata sync. Individual tables cannot be selected.</p>
      {plan.workspaceName && <p className="break-words"><span className="text-metadata-foreground">Workspace:</span> {plan.workspaceName}</p>}
      <p>Preflight: {plan.preflightResult?.eligibleTableCount}/{plan.preflightResult?.evaluatedTableCount} evaluated tables eligible.</p>
      <p>Uses the app owner's Fabric permissions.</p>
    </div>
    <details className="mt-300 rounded-lg border border-border bg-background p-300 text-200">
      <summary className="min-h-control cursor-pointer font-medium">Target details</summary>
      <dl className="mt-200 space-y-200">
        <div><dt className="text-metadata-foreground">Workspace ID</dt><dd><Identifier label="Workspace ID" value={plan.workspaceId} full /></dd></div>
        <div><dt className="text-metadata-foreground">Endpoint ID</dt><dd><Identifier label="Endpoint ID" value={plan.endpointId} full /></dd></div>
      </dl>
    </details>
    <label className="mt-400 flex min-h-control items-start gap-200 text-200">
      <input type="checkbox" className="mt-100 accent-primary" checked={approved} onChange={event => setApproved(event.target.checked)} />
      I reviewed preflight and permissions, and confirmed the maintenance window and recovery plan.
    </label>
    <div className="mt-400 flex flex-wrap justify-end gap-200">
      <button ref={cancel} className="min-h-control rounded-lg border border-border px-300 py-200 text-200 hover:bg-accent" onClick={onCancel}>Cancel</button>
      <button className="min-h-control rounded-lg bg-primary px-300 py-200 text-200 font-semibold text-primary-foreground disabled:opacity-50"
        disabled={!approved || blocked} onClick={onConfirm}>Start upgrade</button>
    </div>
  </dialog>;
}
