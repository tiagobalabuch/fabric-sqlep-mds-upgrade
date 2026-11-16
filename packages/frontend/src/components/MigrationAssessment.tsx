import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Clock3, Database, LoaderCircle, Play, ShieldAlert } from 'lucide-react';
import type { AssessmentKind } from '@rayfin-app/shared';
import { isGuid, type MigrationPlan, type TableEvidence } from '@/lib/migration';
import { MigrationApiTrace } from '@/components/MigrationApiTrace';
import { MigrationActionPanel } from '@/components/MigrationActionPanel';
import { MigrationTableResults } from '@/components/MigrationTableResults';
import { StatePill } from '@/components/MetadataPresentation';

const button = 'inline-flex min-h-control items-center justify-center gap-200 rounded-xl bg-primary px-400 py-200 text-300 font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50';

export function AssessmentAction({ plan, kind, busy, onRun, secondary = false, inventory = false, blocked = false, saving = false, label }: {
  plan: MigrationPlan; kind: AssessmentKind; busy: boolean;
  onRun(kind: AssessmentKind, operationId?: string): void;
  secondary?: boolean; inventory?: boolean; blocked?: boolean; saving?: boolean; label?: string;
}) {
  const attempt = kind === 'version' ? plan.versionAttempt : plan.preflightAttempt;
  const validIds = isGuid(plan.workspaceId) && isGuid(plan.endpointId);
  const pending = attempt?.state === 'Pending' || (kind === 'preflight' && attempt?.state === 'Unknown');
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
  return <div className="space-y-200">
    <button className={inventory ? 'inline-flex min-h-control items-center gap-200 rounded-lg px-200 py-200 text-200 font-medium text-primary transition-colors enabled:hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50' : secondary ? 'inline-flex min-h-control items-center gap-200 rounded-lg border border-primary/80 bg-accent px-300 py-200 text-200 font-medium text-accent-foreground transition-colors enabled:hover:bg-primary/10 focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50' : button}
      disabled={blocked || busy || !validIds || (pending && !progress) || cooling}
      title={blocked ? 'Resolve the failed save before continuing.' : !validIds ? 'Collect workspace and endpoint IDs in inventory first.' : undefined}
      onClick={() => onRun(kind, progress ? attempt?.operationId ?? undefined : undefined)}>
      {busy && !saving ? <LoaderCircle className="icon-size-200 animate-spin motion-reduce:animate-none" /> : progress ? <Clock3 className="icon-size-200" /> : <Play className="icon-size-200" />}
      {busy && !saving ? kind === 'version' ? 'Checking version...' : 'Running preflight...' : progress ? 'Check assessment progress' : label || (kind === 'version' ? 'Check Version' : attempt?.state === 'Succeeded' || secondary ? 'Rerun preflight' : 'Run preflight')}
    </button>
    {cooling && <p role="status" className="text-200 text-muted-foreground">Honoring Fabric's retry interval until {new Date(retryAt).toLocaleTimeString()}.</p>}
  </div>;
}

export function MigrationAssessment({ plan, kind, busy, onRun, onRemediation, showAction = true, blocked = false, saving = false, actionLabel, secondaryAction }: {
  plan: MigrationPlan; kind: AssessmentKind; busy: boolean;
  onRun(kind: AssessmentKind, operationId?: string): void;
  showAction?: boolean; blocked?: boolean; saving?: boolean; actionLabel?: string; secondaryAction?: ReactNode;
  onRemediation?(id: string): void;
}) {
  const attempt = kind === 'version' ? plan.versionAttempt : plan.preflightAttempt;
  const trace = useRef<HTMLDetailsElement>(null);
  const traceId = useId();
  const validIds = isGuid(plan.workspaceId) && isGuid(plan.endpointId);
  const currentResults = attempt?.state === 'Succeeded';
  const checking = busy && !saving;
  const missing = currentResults ? plan.tables.filter(previousTableMissing) : [];
  const returnedTables = currentResults ? plan.tables.filter(table => !previousTableMissing(table)) : [];
  const issue = !checking && attempt && ['Unknown', 'Failed', 'Unavailable', 'Unmapped'].includes(attempt.state);
  const title = checking ? kind === 'version' ? 'Checking sync version...' : 'Running preflight...'
    : attempt?.state === 'Pending' ? kind === 'version' ? 'Version check in progress' : 'Preflight in progress'
    : attempt?.state === 'Unavailable' ? kind === 'version' ? 'Version check unavailable' : 'Preflight API unavailable'
    : attempt?.state === 'Unknown' ? 'Assessment outcome unknown'
    : attempt?.state === 'Unmapped' ? 'Response not yet supported'
    : attempt?.state === 'Failed' ? attempt.httpStatus === 403 ? 'Access denied'
      : attempt.httpStatus === 401 ? 'Authentication rejected'
      : attempt.httpStatus === 429 ? 'Request throttled'
      : attempt.httpStatus === null ? 'No API response'
      : attempt.httpStatus >= 500 ? 'Fabric service error' : 'API check failed'
    : currentResults ? kind === 'version' ? plan.version === 'V2' ? 'V2 detected' : 'Legacy V1 detected' : 'Preflight assessment finished'
    : kind === 'version' ? 'Check the current sync version' : 'Check table readiness';
  const description = checking ? 'Waiting for the API response.'
    : attempt?.state === 'Unavailable' ? 'This migration API may not be available yet. Verify endpoint IDs and access before retrying.'
    : attempt?.state === 'Unknown' ? 'The operation outcome is uncertain. Check progress or investigate before submitting another assessment.'
    : attempt?.state === 'Pending' ? 'Check progress after the retry interval.'
    : attempt?.state === 'Unmapped' ? 'Response mapping is not configured or did not match. No passing evidence was recorded.'
    : attempt?.state === 'Failed' ? attempt.httpStatus === 403 ? 'Fabric denied access. Verify app owner access and configured permissions.'
      : attempt.httpStatus === 401 ? 'Fabric rejected the app identity. Reauthenticate the app connection.'
      : attempt.httpStatus === 429 ? 'Fabric throttled this request. Honor the retry interval before trying again.'
      : attempt.httpStatus === null ? 'Review connection and app identity details before retrying; the cause is not confirmed.'
      : attempt.httpStatus >= 500 ? 'Fabric returned a server error. Review the trace and retry when the service is available.'
      : 'Review API trace details and resolve the error before retrying.'
    : currentResults ? kind === 'version' ? plan.version === 'V2'
      ? 'Review table outcomes. V2 alone does not establish table-level migration or synchronization.'
      : 'Continue with preflight to assess table readiness.' : 'Review table outcomes and resolve findings before upgrading.'
    : kind === 'version' ? 'Identify legacy V1 or new V2 metadata sync.' : 'Identify readiness findings before upgrading.';
  return <div className="space-y-400">
    {!validIds && <p role="status" className="rounded-lg bg-warning-background p-300 text-warning">Workspace or endpoint IDs are missing. Collect item information in inventory before running this check.</p>}
    <MigrationActionPanel label={kind === 'version' ? 'Version action panel' : 'Preflight action panel'} title={title} description={description}
      compact={currentResults && !checking} alert={Boolean(issue)} info={currentResults && kind === 'version' && !checking}
      metadata={<div className="flex flex-wrap justify-center gap-x-300 gap-y-100">
        {!checking && attempt?.httpStatus != null && <span>HTTP {attempt.httpStatus}</span>}
        <span>Last attempt: {attempt ? <time dateTime={attempt.requestedAt} title={attempt.requestedAt}>{formatUtc(attempt.requestedAt)}</time> : 'Never'}</span>
      </div>}
      icon={checking || attempt?.state === 'Pending' ? <LoaderCircle className="icon-size-500 animate-spin motion-reduce:animate-none" /> : issue ? <ShieldAlert className="icon-size-500" /> : <Database className="icon-size-500" />}>
      <div className="flex min-w-0 flex-wrap items-center justify-center gap-200">
      {kind === 'version' && <section aria-label="Endpoint version result">
      <StatePill tone={currentResults && !checking ? 'info' : 'neutral'}>Version: {currentResults && !checking ? plan.version : 'Unknown'}</StatePill>
      </section>}
      <button className="min-h-control rounded-lg px-200 text-200 font-medium text-primary hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring" aria-controls={traceId}
        onClick={() => {
          if (trace.current) {
            trace.current.open = true;
            trace.current.querySelector('summary')?.focus();
          }
        }}>View API trace</button>
      </div>
      {kind === 'version' && !currentResults && plan.version !== 'Unknown' && <p className="text-200 text-muted-foreground">Previous recorded version: {plan.version} ({formatUtc(plan.versionCheckedAt)}). It is not the result of this attempt.</p>}
      {showAction && <div role="group" aria-label="Step actions" className="flex flex-wrap justify-center gap-300">
        <AssessmentAction plan={plan} kind={kind} busy={busy} onRun={onRun} blocked={blocked} saving={saving} label={actionLabel} />
        {secondaryAction}
      </div>}
    </MigrationActionPanel>
    {kind === 'preflight' && currentResults && !checking && <MigrationTableResults key={`${attempt?.requestedAt}/${attempt?.observedAt}`} kind="preflight" complete={false}
      rows={returnedTables.map(table => ({ name: table.name, outcome: table.readiness, finding: table.finding, details: table.evidence }))}
      onRemediation={onRemediation} />}
    {kind === 'preflight' && missing.length > 0 && <details className="rounded-xl border border-warning/30 p-400 text-200">
      <summary className="min-h-control cursor-pointer font-medium">Previously recorded tables not returned ({missing.length})</summary>
      <p className="mt-200 text-muted-foreground">These retained records are not counted as returned results or blockers. Endpoint completeness remains unresolved.</p>
      <ul className="mt-200 list-disc pl-400">{missing.map(table => <li key={table.name} className="break-all">{table.name}</li>)}</ul>
    </details>}
    {kind === 'preflight' && !attempt && plan.preflightEvidence && <p className="text-200 text-muted-foreground">Previous readiness evidence is retained in the migration record. It is not a completed API assessment.</p>}
    <MigrationApiTrace id={traceId} detailsRef={trace} plan={plan} kind={kind} attempt={attempt} />
  </div>;
}

function formatUtc(value: string) { return value ? new Date(value).toLocaleString(undefined, { timeZone: 'UTC', dateStyle: 'medium', timeStyle: 'short' }) + ' UTC' : 'Not recorded'; }

function previousTableMissing(table: TableEvidence) {
  return table.finding.startsWith('Required table missing from the API assessment.')
    || table.finding.startsWith('Previously recorded table not returned by the API assessment.');
}
