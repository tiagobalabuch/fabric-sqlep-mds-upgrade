import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { CheckCircle2, Clock3, Database, LoaderCircle, Play, ShieldAlert } from 'lucide-react';
import type { AssessmentKind, MetadataSyncStatus } from '@rayfin-app/shared';
import { assessmentNeedsTracking, canUpgrade, hasUnresolvedUpgrade, isGuid, untrackedPreflightAttempt, upgradeBlockers, upgradeOperationState, validationState, type MigrationPlan, type TableEvidence } from '@/lib/migration';
import { metadataSyncBlockerFinding, metadataSyncMigrationOutcome, metadataSyncTableName } from '@rayfin-app/shared';
import { MigrationApiTrace } from '@/components/MigrationApiTrace';
import { MigrationActionPanel } from '@/components/MigrationActionPanel';
import { MigrationTableResults } from '@/components/MigrationTableResults';
import { StatePill } from '@/components/MetadataPresentation';
import type { AssessmentPolling } from '@/hooks/use-assessment-polling';
import { MigrationNextAction } from './MigrationNextAction';

const button = 'inline-flex min-h-control items-center justify-center gap-200 rounded-xl bg-foreground px-400 py-200 text-300 font-semibold text-background enabled:hover:bg-foreground/90 focus-visible:outline-2 focus-visible:outline-ring disabled:bg-muted disabled:text-muted-foreground';

export function AssessmentAction({ plan, kind, busy, onRun, secondary = false, inventory = false, blocked = false, blockedReason, saving = false, label }: {
  plan: MigrationPlan; kind: AssessmentKind; busy: boolean;
  onRun(kind: AssessmentKind, operationId?: string): void;
  secondary?: boolean; inventory?: boolean; blocked?: boolean; blockedReason?: string; saving?: boolean; label?: string;
}) {
  const reasonId = useId();
  const attempt = kind === 'version' ? plan.versionAttempt : kind === 'preflight' ? plan.preflightAttempt : plan.upgradeAttempt;
  const validIds = isGuid(plan.workspaceId) && isGuid(plan.endpointId);
  const pending = assessmentNeedsTracking(plan, kind);
  const progress = Boolean(pending && attempt?.operationId);
  const retryAt = attempt?.retryAfterSeconds
    ? Date.parse(attempt.observedAt) + attempt.retryAfterSeconds * 1000 : 0;
  const [expiredRetryAt, setExpiredRetryAt] = useState(0);
  useEffect(() => {
    if (!retryAt) return;
    const timer = setTimeout(() => setExpiredRetryAt(retryAt), Math.max(0, retryAt - Date.now()));
    return () => clearTimeout(timer);
  }, [retryAt]);
  const cooling = retryAt > 0 && expiredRetryAt !== retryAt;
  const disabledReason = blocked ? blockedReason || 'Resolve the failed save before continuing.'
    : busy ? saving ? 'Saving evidence before continuing.' : 'Wait for the current action to finish.'
    : !validIds ? 'Collect workspace and endpoint IDs in inventory first.'
    : pending && !progress ? 'No operation ID is available for this unresolved outcome. Investigate before another submission.'
    : cooling ? `Honoring Fabric's retry interval until ${new Date(retryAt).toLocaleTimeString()}.` : undefined;
  return <div className="space-y-200">
    <button className={inventory ? 'inline-flex min-h-control items-center gap-200 rounded-lg px-200 py-200 text-200 font-medium text-primary transition-colors enabled:hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50' : secondary ? 'inline-flex min-h-control items-center gap-200 rounded-lg border border-primary/80 bg-accent px-300 py-200 text-200 font-medium text-accent-foreground transition-colors enabled:hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50' : button}
      disabled={blocked || busy || !validIds || (pending && !progress) || cooling}
      title={disabledReason} aria-describedby={disabledReason ? reasonId : undefined}
      onClick={() => onRun(kind, progress ? attempt?.operationId ?? undefined : undefined)}>
      {busy && !saving ? <LoaderCircle className="icon-size-200 animate-spin motion-reduce:animate-none" /> : progress ? <Clock3 className="icon-size-200" /> : <Play className="icon-size-200" />}
      {busy && !saving ? kind === 'version' ? 'Checking version...' : kind === 'upgrade' ? 'Checking upgrade...' : 'Running preflight...' : progress ? kind === 'upgrade' ? 'Check upgrade progress' : 'Check assessment progress' : label || (kind === 'version' ? 'Check version' : kind === 'upgrade' ? 'Upgrade endpoint' : attempt?.state === 'Succeeded' || secondary ? 'Rerun preflight' : 'Run preflight')}
    </button>
    {disabledReason && <p id={reasonId} role={cooling ? 'status' : undefined} className={inventory ? 'sr-only' : 'text-200 text-muted-foreground'}>{disabledReason}</p>}
  </div>;
}

export function AssessmentPollingStatus({ polling, kind }: { polling: AssessmentPolling; kind: AssessmentKind }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!polling.active || polling.nextCheckAt === undefined) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [polling.active, polling.nextCheckAt]);
  if (polling.paused) return <p role="status" className="rounded-lg bg-warning-background p-300 text-200 text-warning">
    {polling.paused === 'limit' ? `Automatic checks paused after 10 minutes or 60 checks.${kind === 'version' ? '' : ` The ${kind} operation may still be running.`}`
      : 'Automatic checks paused because progress could not be checked.'} {kind === 'version' ? 'Recheck the endpoint manually after the retry interval.' : `Check ${kind === 'upgrade' ? 'upgrade' : 'assessment'} progress manually; do not submit another ${kind}.`}
  </p>;
  if (!polling.active) return null;
  return <p role="status" className="text-200 text-muted-foreground">Checking automatically
    {polling.nextCheckAt !== undefined && ` · Next check in ${Math.max(1, Math.ceil((polling.nextCheckAt - now) / 1000))}s`}.
  </p>;
}

export function MigrationStatusDetails({ status }: { status?: MetadataSyncStatus }) {
  const lastAttempt = status?.lastMigrationAttempt;
  if (!status || !(status.itemMigrationDirection || status.tableFailures.length
    || lastAttempt && metadataSyncMigrationOutcome(lastAttempt.itemMigrationStatus) !== 'Succeeded')) return null;
  return <section role="status" aria-label="Migration status details" className="space-y-200 rounded-xl bg-warning-background p-400 text-200 text-warning">
    {status.itemMigrationDirection && <p>Active migration: {status.itemMigrationDirection}. Do not submit another upgrade while it is in progress.</p>}
    {lastAttempt && <p>Last completed attempt: {lastAttempt.itemMigrationStatus} at {formatUtc(lastAttempt.completedDateTime)}.</p>}
    {status.tableFailures.length > 0 && <ul className="list-disc space-y-100 pl-400">{status.tableFailures.map(table =>
      <li key={metadataSyncTableName(table)} className="break-words">{metadataSyncTableName(table)}: {table.error.errorCode} - {table.error.message}</li>)}</ul>}
  </section>;
}

export function MigrationAssessment({ plan, kind, busy, onRun, onRemediation, onUpgrade, onPreflight, onResults, onValidate, showAction = true, primaryAction = false, blocked = false, saving = false, actionLabel, secondaryAction, polling, validation = false }: {
  plan: MigrationPlan; kind: Exclude<AssessmentKind, 'upgrade'>; busy: boolean;
  onRun(kind: AssessmentKind, operationId?: string): void;
  showAction?: boolean; primaryAction?: boolean; blocked?: boolean; saving?: boolean; actionLabel?: string; secondaryAction?: ReactNode;
  onRemediation?(id: string): void;
  onUpgrade?(): void;
  onPreflight?(): void; onResults?(): void; onValidate?(): void;
  polling?: AssessmentPolling;
  validation?: boolean;
}) {
  const attempt = kind === 'version' ? plan.versionAttempt : plan.preflightAttempt;
  const blockers = useRef<HTMLDivElement>(null);
  const validIds = isGuid(plan.workspaceId) && isGuid(plan.endpointId);
  const currentResults = attempt?.state === 'Succeeded';
  const checking = busy && !saving;
  const completedPreflight = kind === 'preflight' && currentResults && !checking ? plan.preflightResult : undefined;
  const allEligible = Boolean(completedPreflight && completedPreflight.evaluatedTableCount > 0
    && completedPreflight.eligibleTableCount === completedPreflight.evaluatedTableCount && !completedPreflight.blockers.length);
  const operation = upgradeOperationState(plan);
  const upgradeUnresolved = hasUnresolvedUpgrade(plan);
  const untracked = kind === 'preflight' && Boolean(untrackedPreflightAttempt(plan));
  const missing = currentResults ? plan.tables.filter(previousTableMissing) : [];
  const returnedTables = currentResults ? plan.tables.filter(table => !previousTableMissing(table)) : [];
  const issue = !checking && attempt && ['Unknown', 'Failed', 'Unavailable', 'Unmapped'].includes(attempt.state);
  const operationFailed = attempt?.state === 'Failed' && Boolean(attempt.operationId) && attempt.httpStatus === 200;
  const serviceFailure = attempt?.httpStatus === null && (attempt.message.startsWith('Functions invocation failed')
    || attempt.message.startsWith('Assessment response validation failed'));
  const freshV2 = validationState(plan).versionConfirmed;
  const versionNext = kind === 'version' && currentResults && !checking && (plan.version === 'V1' || plan.version === 'V2') ? {
    label: upgradeUnresolved || plan.migrationStatusResult?.itemMigrationDirection ? 'Review upgrade status'
      : plan.upgradeResult ? 'Review results' : plan.version === 'V1' ? plan.preflightAttempt ? 'Review preflight' : 'Continue to preflight' : 'Review results',
    onContinue: upgradeUnresolved || plan.migrationStatusResult?.itemMigrationDirection ? onUpgrade
      : plan.upgradeResult ? onResults : plan.version === 'V1' ? onPreflight : onValidate,
  } : undefined;
  const migrationStatus = kind === 'version' && currentResults && !checking ? plan.migrationStatusResult : undefined;
  const lastAttempt = migrationStatus?.lastMigrationAttempt;
  const migrationNeedsAttention = Boolean(migrationStatus?.itemMigrationDirection || migrationStatus?.tableFailures.length
    || lastAttempt && metadataSyncMigrationOutcome(lastAttempt.itemMigrationStatus) !== 'Succeeded');
  const title = checking ? kind === 'version' ? 'Checking sync version...' : attempt?.operationId ? 'Checking assessment progress...' : 'Running preflight...'
    : serviceFailure ? 'Assessment service error'
    : untracked ? "Preflight couldn't be tracked"
    : attempt?.state === 'Pending' ? kind === 'version' ? 'Version check in progress' : 'Preflight in progress'
    : attempt?.state === 'Unavailable' ? kind === 'version' ? 'Version check unavailable' : 'Preflight API unavailable'
    : attempt?.state === 'Unknown' ? 'Assessment outcome unknown'
    : attempt?.state === 'Unmapped' ? 'Response not yet supported'
    : attempt?.state === 'Failed' ? operationFailed ? 'Assessment operation failed'
      : attempt.httpStatus === 403 ? 'Access denied'
      : attempt.httpStatus === 401 ? 'Authentication rejected'
      : attempt.httpStatus === 429 ? 'Request throttled'
      : attempt.httpStatus === null ? 'No API response'
      : attempt.httpStatus >= 500 ? 'Fabric service error' : 'API check failed'
    : currentResults ? kind === 'version' ? plan.version === 'V2' ? 'V2 detected' : plan.version === 'V1' ? 'Legacy V1 detected' : 'Version not confirmed' : 'Preflight assessment finished'
    : kind === 'version' ? 'Check migration readiness' : 'Check table readiness';
  const description = checking ? undefined
    : serviceFailure ? attempt.message
    : untracked ? 'You can run it again.'
    : attempt?.state === 'Unavailable' ? 'Verify workspace and endpoint IDs, app owner access, and API availability for this target.'
    : attempt?.state === 'Unknown' ? 'The operation outcome is uncertain. Check progress or investigate before submitting another assessment.'
    : attempt?.state === 'Pending' ? polling?.active ? 'Progress is checked automatically. Results will appear here when finished.' : 'Check progress after the retry interval.'
    : attempt?.state === 'Unmapped' ? kind === 'preflight' && attempt.operationId
      ? 'Update the app, then check the saved operation again. No new preflight is needed. No passing evidence was recorded.'
      : 'The response did not match a supported response shape. No passing evidence was recorded.'
    : attempt?.state === 'Failed' ? operationFailed ? attempt.message
      : attempt.httpStatus === 403 ? 'Fabric denied access. Verify app owner access and configured permissions.'
      : attempt.httpStatus === 401 ? 'Fabric rejected the app identity. Reauthenticate the app connection.'
      : attempt.httpStatus === 429 ? 'Fabric throttled this request. Honor the retry interval before trying again.'
      : attempt.httpStatus === null ? 'Review connection and app identity details before retrying; the cause is not confirmed.'
      : attempt.httpStatus >= 500 ? 'Fabric returned a server error. Review the trace and retry when the service is available.'
      : 'Review API trace details and resolve the error before retrying.'
    : currentResults ? kind === 'version' ? plan.migrationStatusResult?.itemMigrationDirection
      ? `Migration in progress: ${plan.migrationStatusResult.itemMigrationDirection}. The version remains the source version until completion. Do not submit another upgrade.`
      : upgradeUnresolved ? 'Review saved upgrade progress before another preflight or upgrade.'
      : plan.version === 'Unknown' ? 'Fabric returned an unrecognized sync version. Review the API trace before continuing.'
      : undefined : 'Review table outcomes and resolve findings before upgrading.'
    : undefined;
  return <div className="space-y-400">
    {!validIds && <p role="status" className="rounded-lg bg-warning-background p-300 text-warning">Workspace or endpoint IDs are missing. Collect item information in inventory before running this check.</p>}
    {!completedPreflight && <MigrationActionPanel label={kind === 'version' ? 'Version action panel' : 'Preflight action panel'} title={title} description={description}
      compact={currentResults && !checking} alert={Boolean(issue || untracked && !checking || kind === 'version' && currentResults && !checking && plan.version === 'Unknown')}
      success={kind === 'version' && currentResults && !checking && plan.version === 'V2' && !upgradeUnresolved && !migrationNeedsAttention}
      icon={checking || attempt?.state === 'Pending' && !untracked ? <LoaderCircle className="icon-size-400 animate-spin motion-reduce:animate-none" /> : issue || untracked ? <ShieldAlert className="icon-size-400" /> : <Database className="icon-size-400" />}>
      <div className="flex min-w-0 flex-wrap items-center gap-200">
      {kind === 'version' && <section aria-label="Endpoint version result">
      <StatePill tone={currentResults && !checking && plan.version !== 'Unknown' ? plan.version === 'V1' ? 'warning' : 'success' : 'neutral'}>
        {currentResults && !checking && plan.version !== 'Unknown' ? `Version: ${plan.version}` : !attempt ? 'Not checked' : 'Version not confirmed'}
      </StatePill>
      </section>}
      </div>
      {kind === 'version' && !currentResults && plan.version !== 'Unknown' && <p className="text-200 text-muted-foreground">Previous recorded version: {plan.version}. Not confirmed by this check.</p>}
      {validation && freshV2 && <MigrationNextAction label="Review results" onContinue={onValidate} disabled={busy || blocked || saving} />}
      {!validation && showAction && <MigrationNextAction label={versionNext?.label} onContinue={versionNext?.onContinue} disabled={busy || blocked || saving} secondaryAction={<>
        <AssessmentAction plan={plan} kind={kind} busy={busy} onRun={onRun}
          blocked={blocked || kind === 'preflight' && upgradeUnresolved} saving={saving} label={actionLabel || (currentResults && kind === 'version' ? 'Recheck version' : undefined)}
          blockedReason={kind === 'preflight' && upgradeUnresolved ? 'Wait for the upgrade to finish or verify its saved result before a new preflight.' : undefined}
          secondary={!primaryAction && currentResults || kind === 'preflight' && Boolean(polling?.active)} />
        {secondaryAction}
      </>} />}
      {polling && <AssessmentPollingStatus key={polling.nextCheckAt ?? polling.paused} polling={polling} kind={kind} />}
    </MigrationActionPanel>}
    {kind === 'preflight' && upgradeUnresolved && <div role="status" className="rounded-xl bg-warning-background p-300 text-200 text-warning">
      <p>{operation === 'Running' ? 'An upgrade is in progress.' : 'The last upgrade outcome has not been verified.'} New preflight is paused to avoid overlapping migration requests.</p>
      {onUpgrade && <button className="mt-200 min-h-control rounded-lg px-200 font-medium text-primary hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring" onClick={onUpgrade}>
        {plan.upgradeAttempt?.operationId ? 'View upgrade progress' : 'Review upgrade status'}
      </button>}
      {!plan.upgradeAttempt?.operationId && <p className="mt-100">No saved operation ID is available. Investigate the last submission in Fabric before starting another request.</p>}
    </div>}
    <MigrationStatusDetails status={migrationStatus} />
    {completedPreflight && <section aria-label="Preflight summary" className="overflow-hidden rounded-xl border border-border bg-card">
      <header className={`flex flex-wrap items-center justify-between gap-300 border-b border-border p-400 ${allEligible ? 'bg-success-background/50' : completedPreflight.evaluatedTableCount ? 'bg-warning-background/50' : 'bg-background'}`}>
        <div role="status" className="flex min-w-0 items-start gap-300">
          {allEligible ? <CheckCircle2 aria-hidden="true" className="icon-size-400 shrink-0 text-success" />
            : <ShieldAlert aria-hidden="true" className="icon-size-400 shrink-0 text-warning" />}
          <div>
            <h4 className="text-400 font-semibold">{allEligible ? 'Preflight complete'
              : !completedPreflight.evaluatedTableCount ? 'No tables evaluated'
                : completedPreflight.blockers.length ? 'Blockers need attention' : 'Readiness needs review'}</h4>
          </div>
        </div>
      </header>
      <dl className="grid grid-cols-3 divide-x divide-border py-400 text-200">
        {[['Evaluated', completedPreflight.evaluatedTableCount], ['Eligible', completedPreflight.eligibleTableCount],
          ['Blockers', completedPreflight.blockers.length]].map(([label, count]) => <div key={label} className="min-w-0 px-400">
            <dt className="text-metadata-foreground">{label}</dt>
            <dd className={`mt-100 font-numeric text-600 font-semibold ${label === 'Eligible' && allEligible ? 'text-success' : label === 'Blockers' && count ? 'text-warning' : 'text-foreground'}`}>{count}</dd>
          </div>)}
      </dl>
      <div className="border-t border-border p-400"><MigrationNextAction
      description={upgradeUnresolved ? 'Review the active or uncertain upgrade before running another preflight.'
        : operation === 'Succeeded' ? 'Preflight predates the upgrade. Review upgrade results.'
        : canUpgrade(plan) ? undefined
          : upgradeBlockers(plan).join(' ')}
      label={upgradeUnresolved ? undefined : operation === 'Succeeded' ? 'Review results' : canUpgrade(plan) ? 'Review upgrade'
        : completedPreflight.blockers.length ? 'Review blockers' : 'Review upgrade requirements'}
      onContinue={operation === 'Succeeded' ? onResults : canUpgrade(plan) ? onUpgrade : completedPreflight.blockers.length
        ? () => { blockers.current?.scrollIntoView({ block: 'start' }); blockers.current?.focus(); } : onUpgrade}
      disabled={busy || blocked || saving}
      secondaryAction={showAction && <><AssessmentAction plan={plan} kind="preflight" busy={busy} onRun={onRun} secondary
        blocked={blocked || upgradeUnresolved} saving={saving} label={actionLabel}
        blockedReason={upgradeUnresolved ? 'Wait for the upgrade to finish or verify its saved result before a new preflight.' : undefined} />{secondaryAction}</>} />
      </div>
    </section>}
    {completedPreflight && completedPreflight.blockers.length > 0 && <div ref={blockers} tabIndex={-1} aria-label="Preflight blockers" className="rounded-lg focus-visible:outline-2 focus-visible:outline-ring"><MigrationTableResults kind="preflight" complete={false} blockersOnly
      rows={completedPreflight.blockers.map(table => ({ name: metadataSyncTableName(table), outcome: 'fail', finding: metadataSyncBlockerFinding(table),
        details: table.error ? `Fabric error: ${table.error.errorCode}. ${table.correctiveAction ? table.error.message : 'No corrective action was returned by Fabric. Review supported remediation guidance.'}` : undefined }))}
      onRemediation={onRemediation} /></div>}
    {kind === 'preflight' && currentResults && !checking && !plan.preflightResult && <MigrationTableResults key={`${attempt?.requestedAt}/${attempt?.observedAt}`} kind="preflight" complete={false}
      rows={returnedTables.map(table => ({ name: table.name, outcome: table.readiness, finding: table.finding, details: table.evidence }))}
      onRemediation={onRemediation} />}
    {kind === 'preflight' && missing.length > 0 && <details className="rounded-xl border border-warning/30 p-400 text-200">
      <summary className="min-h-control cursor-pointer font-medium">Previously recorded tables not returned ({missing.length})</summary>
      <p className="mt-200 text-muted-foreground">These retained records are not counted as returned results or blockers. Endpoint completeness remains unresolved.</p>
      <ul className="mt-200 list-disc pl-400">{missing.map(table => <li key={table.name} className="break-all">{table.name}</li>)}</ul>
    </details>}
    {kind === 'preflight' && !attempt && plan.preflightEvidence && <p className="text-200 text-muted-foreground">Previous readiness evidence is retained in the migration record. It is not a completed API assessment.</p>}
    {!validation && <MigrationApiTrace plan={plan} kind={kind} attempt={attempt} contextVisible />}
  </div>;
}

function formatUtc(value: string) { return value ? new Date(value).toLocaleString(undefined, { timeZone: 'UTC', dateStyle: 'medium', timeStyle: 'short' }) + ' UTC' : 'Not recorded'; }

function previousTableMissing(table: TableEvidence) {
  return table.finding.startsWith('Required table missing from the API assessment.')
    || table.finding.startsWith('Previously recorded table not returned by the API assessment.');
}
