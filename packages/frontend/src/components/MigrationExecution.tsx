import { useEffect, useId, useRef, useState } from 'react';
import { CheckCircle2, Database, ShieldAlert, Table2 } from 'lucide-react';
import { canUpgrade, migrationGates, migrationStatus, postUpgradeVersionAttempt, technicalMigrationState, upgradeBlockers, upgradeOperationState, upgradeResultsComplete, type MigrationPlan } from '@/lib/migration';
import { metadataSyncMigrationOutcome, metadataSyncTableName, type AssessmentKind } from '@rayfin-app/shared';
import { MigrationApiTrace } from '@/components/MigrationApiTrace';
import { MigrationActionPanel } from '@/components/MigrationActionPanel';
import { MigrationTableResults, type MigrationResultRow } from '@/components/MigrationTableResults';
import { AssessmentAction, AssessmentPollingStatus, MigrationStatusDetails } from '@/components/MigrationAssessment';
import type { AssessmentPolling } from '@/hooks/use-assessment-polling';
import { Identifier, StatePill } from '@/components/MetadataPresentation';
import { MigrationNextAction } from './MigrationNextAction';
import { MigrationMonitoring, MigrationValidation, type RecordValidation } from '@/components/MigrationValidation';

const resultTabs = [
  { id: 'results', label: 'Results' },
  { id: 'follow-up', label: 'Operational follow-up' },
  { id: 'sql', label: 'SQL monitoring' },
  { id: 'api', label: 'API details' },
] as const;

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
  const [tab, setTab] = useState<typeof resultTabs[number]['id']>('results');
  const tabsId = useId();
  const tablist = useRef<HTMLDivElement>(null);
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
  const tablesComplete = Boolean(outcome === 'Succeeded' && results?.complete
    && response?.tableStatuses.every(table => table.syncArchitectureVersion === 'V2' && !table.error));
  const state = technicalMigrationState(plan);
  const complete = state === 'complete';
  const attention = Boolean(response && !tablesComplete);
  const outcomeTitle = outcome === 'Succeeded' ? tablesComplete ? 'Table upgrade succeeded' : 'Upgrade coverage needs review'
    : outcome === 'PartiallySucceeded' ? 'Upgrade partially completed'
      : outcome === 'Failed' ? 'Upgrade failed' : 'Upgrade outcome needs review';
  const needsVersion = !migrationGates(plan)[0] || plan.versionAttempt?.state !== 'Succeeded';
  const showUpgradeRequirements = !response && !progress && !canUpgrade(plan) && !activeLegacyOperation && !plan.migrationStatusResult?.itemMigrationDirection;
  const resultsNext = {
    description: complete ? undefined
      : state === 'partial' || state === 'failed' ? 'Review unsuccessful or unresolved tables. Remediate and rerun preflight before a controlled retry.'
        : response && outcome !== 'Unknown' ? 'Confirm the post-upgrade endpoint version and reconcile every expected table outcome.'
          : 'Retrieve the saved upgrade result before another submission.',
    label: state === 'partial' || state === 'failed' ? 'Review preflight'
      : !response || outcome === 'Unknown' ? 'Review upgrade status' : undefined,
    onContinue: state === 'partial' || state === 'failed' ? onPreflight : onUpgrade,
  };
  const apiDetails = <>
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
  </>;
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
        success={tablesComplete} alert={attention}
        description={attempt && attempt.state !== 'Succeeded' ? attempt.message
          : response ? outcome === 'Succeeded' ? tablesComplete
            ? undefined
            : 'Fabric reports success, but required table coverage is incomplete or unresolved. Review results before another submission.'
            : outcome !== 'Unknown' ? 'Review table failures, remediate, and rerun preflight before retrying the remaining tables.'
              : `Fabric returned outcome "${response.itemMigrationStatus}". Check the saved operation or investigate its result before any new submission.`
          : canUpgrade(plan) ? undefined
          : upgradeBlockers(plan).join(' ')}
        icon={tablesComplete ? <CheckCircle2 className="icon-size-400" /> : attention ? <ShieldAlert className="icon-size-400" /> : <Database className="icon-size-400" />}>
        {response && <StatePill tone={tablesComplete ? 'success' : 'warning'}>Endpoint: {response.syncArchitectureVersion}</StatePill>}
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
      <MigrationActionPanel label="Upgrade results" title={state === 'not-started' ? 'No upgrade results yet' : migrationStatus(plan)} compact={Boolean(results)}
        success={complete} alert={['partial', 'failed', 'unconfirmed'].includes(state)}
        description={progress ? 'Results will appear after the operation finishes and its result is retrieved. An accepted request is not completion.' : resultsNext.description}
        icon={complete ? <CheckCircle2 className="icon-size-400" /> : attention ? <ShieldAlert className="icon-size-400" /> : <Table2 className="icon-size-400" />}>
        <section aria-label="Endpoint version result" className="flex flex-wrap items-center gap-200 text-200">
          <StatePill tone={complete || state === 'partial' ? 'success' : 'neutral'}>
            {complete || state === 'partial' ? 'V2 confirmed'
              : `${postUpgradeVersionAttempt(plan) ? 'Current endpoint' : 'Last checked endpoint'}: ${plan.versionAttempt?.state === 'Succeeded' ? plan.version : 'Not confirmed'}`}
          </StatePill>
        </section>
        {response && !postUpgradeVersionAttempt(plan) && <p role="status" className="text-200 text-metadata-foreground">Post-upgrade verification is not confirmed yet.</p>}
        {automaticVersionCheck && <p role="status" className="text-200 text-metadata-foreground">The endpoint version will be checked automatically after Fabric's retry interval.</p>}
        {busy && plan.versionAttempt?.state === 'Unknown' && <p role="status" className="text-200 text-metadata-foreground">Checking the current endpoint version...</p>}
        {versionPolling && <AssessmentPollingStatus key={versionPolling.nextCheckAt ?? versionPolling.paused} polling={versionPolling} kind="version" />}
        {!busy && plan.versionAttempt && ['Failed', 'Unavailable', 'Unknown', 'Unmapped'].includes(plan.versionAttempt.state) && <p role={versionPolling?.active ? 'status' : 'alert'} className="rounded-lg bg-warning-background p-300 text-200 text-warning">
          Endpoint version not confirmed{plan.versionAttempt.httpStatus !== null ? ` (HTTP ${plan.versionAttempt.httpStatus})` : ''}. {plan.versionAttempt.message}
          {versionPolling?.active ? ' Automatic reads are honoring the retry interval.' : ' Use Retry verification for recovery.'}
        </p>}
        {response && outcome !== 'Unknown' && state === 'unconfirmed' && <AssessmentAction kind="version" plan={plan} busy={busy} saving={saving}
          label="Retry verification" secondary={automaticVersionCheck || Boolean(versionPolling?.active)}
          blocked={blocked || !onRun || automaticVersionCheck}
          onRun={(kind, operationId) => onRun?.(kind, operationId)} />}
        {progress && <AssessmentAction kind="upgrade" plan={plan} busy={busy} saving={saving} secondary={Boolean(polling?.active)} blocked={blocked || !onRun} onRun={(kind, operationId) => onRun?.(kind, operationId)} />}
        {polling && <AssessmentPollingStatus key={polling.nextCheckAt ?? polling.paused} polling={polling} kind="upgrade" />}
        {!progress && resultsNext.label && <MigrationNextAction label={resultsNext.label} onContinue={resultsNext.onContinue} disabled={busy || blocked || saving} />}
      </MigrationActionPanel>
      <div ref={tablist} role="tablist" aria-label="Migration result sections" className="flex max-w-full gap-100 overflow-x-auto border-b border-border [scrollbar-width:thin] [scrollbar-color:var(--color-border)_transparent]">
        {resultTabs.map((item, index) => <button key={item.id} id={`${tabsId}-${item.id}-tab`} role="tab"
          aria-selected={tab === item.id} aria-controls={`${tabsId}-${item.id}-panel`} tabIndex={tab === item.id ? 0 : -1}
          className={`min-h-control shrink-0 border-b-2 px-300 py-200 text-200 font-medium focus-visible:outline-2 focus-visible:outline-ring ${tab === item.id ? 'border-primary text-primary' : 'border-transparent text-metadata-foreground hover:text-foreground'}`}
          onClick={() => setTab(item.id)} onKeyDown={event => {
            const next = event.key === 'ArrowRight' ? (index + 1) % resultTabs.length
              : event.key === 'ArrowLeft' ? (index + resultTabs.length - 1) % resultTabs.length
                : event.key === 'Home' ? 0 : event.key === 'End' ? resultTabs.length - 1 : undefined;
            if (next === undefined) return;
            event.preventDefault(); setTab(resultTabs[next].id);
            tablist.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
          }}>{item.label}</button>)}
      </div>
      <section id={`${tabsId}-results-panel`} role="tabpanel" aria-labelledby={`${tabsId}-results-tab`} hidden={tab !== 'results'} tabIndex={0} className="space-y-400 rounded-lg focus-visible:outline-2 focus-visible:outline-ring">
      {results && <section id="upgrade-table-results" tabIndex={-1} aria-label="Upgrade table outcomes" className="rounded-xl focus-visible:outline-2 focus-visible:outline-ring">
        <MigrationTableResults key={`${attempt?.requestedAt}/${attempt?.observedAt}`} kind="upgrade" rows={results.rows} complete={results.complete} successSummarized={complete} />
      </section>}
      {missing.length > 0 && <details className="rounded-xl border border-warning/30 p-400 text-200">
        <summary className="min-h-control cursor-pointer font-medium">Saved tables missing from upgrade results ({missing.length})</summary>
        <p className="mt-200 text-muted-foreground">These are not returned table results. Coverage remains unresolved.</p>
        <ul className="mt-200 list-disc pl-400">{missing.map(table => <li key={table.name} className="break-all">{table.name}</li>)}</ul>
      </details>}
      <details className="rounded-xl border border-border p-400 text-200">
        <summary className="min-h-control cursor-pointer font-medium">How to interpret results</summary>
        <section aria-label="How to interpret upgrade results" className="mt-200 space-y-300">
        <dl className="space-y-300">
          {[['All tables upgrade', 'V2 confirmed after the upgrade and every expected table succeeded: migration complete. Operational follow-up is separate.'],
            ['Some tables upgrade', "If at least one table upgrades, the endpoint reports V2. Failed tables remain on V1 and don't sync automatically. Resolve findings, rerun preflight, and plan a controlled retry."],
            ['No tables upgrade', 'An endpoint starting on V1 remains on V1. Review failures, rerun preflight after remediation, and recheck the actual endpoint version.']].map(([title, detail]) =>
            <div key={title}><dt className="font-semibold">{title}</dt><dd className="mt-100 text-muted-foreground">{detail}</dd></div>)}
        </dl>
        <p className="text-200 text-muted-foreground">Missing, incomplete, or unknown table outcomes are unresolved—not successful. A terminal operation status or a V2 endpoint label alone is insufficient.</p>
        </section>
      </details>
      </section>
      <section id={`${tabsId}-follow-up-panel`} role="tabpanel" aria-labelledby={`${tabsId}-follow-up-tab`} hidden={tab !== 'follow-up'} tabIndex={0} className="space-y-400 rounded-lg focus-visible:outline-2 focus-visible:outline-ring">
        <MigrationValidation plan={plan} busy={busy} blocked={blocked} saving={saving} onRecord={onRecordValidation} />
      </section>
      <section id={`${tabsId}-sql-panel`} role="tabpanel" aria-labelledby={`${tabsId}-sql-tab`} hidden={tab !== 'sql'} tabIndex={0} className="rounded-lg focus-visible:outline-2 focus-visible:outline-ring">
        <MigrationMonitoring />
      </section>
      <section id={`${tabsId}-api-panel`} role="tabpanel" aria-labelledby={`${tabsId}-api-tab`} hidden={tab !== 'api'} tabIndex={0} className="space-y-400 rounded-lg focus-visible:outline-2 focus-visible:outline-ring">
        {apiDetails}
        <AssessmentAction kind="version" plan={plan} busy={busy} saving={saving} secondary label="Recheck endpoint"
          blocked={blocked || !onRun || automaticVersionCheck}
          onRun={(kind, operationId) => onRun?.(kind, operationId)} />
      </section>
    </>}
    {stage === 'upgrade' && apiDetails}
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
      <button className="min-h-control rounded-lg bg-foreground px-300 py-200 text-200 font-semibold text-background enabled:hover:bg-foreground/90 focus-visible:outline-2 focus-visible:outline-ring disabled:bg-muted disabled:text-muted-foreground"
        disabled={!approved || blocked} onClick={onConfirm}>Start upgrade</button>
    </div>
  </dialog>;
}
