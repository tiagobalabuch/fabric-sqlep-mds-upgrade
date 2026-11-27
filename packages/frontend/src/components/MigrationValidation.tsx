import { useState, type ReactNode } from 'react';
import { ArrowUpRight, CheckCircle2, ClipboardCheck } from 'lucide-react';
import { validationState, type MigrationPlan, type OperatorCheck, type OperatorCheckId } from '@/lib/migration';
import { Identifier, StatePill } from '@/components/MetadataPresentation';
import { AssessmentAction } from '@/components/MigrationAssessment';
import { metadataSyncMonitoringDocumentation } from '@/lib/migration-guide';

const secondary = 'inline-flex min-h-control items-center justify-center gap-200 rounded-lg border border-border px-300 py-200 text-200 font-medium text-primary hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50';
const input = 'w-full min-h-control rounded-lg border border-input bg-card px-300 py-200 text-200 text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50';
const manualChecks = [
  { id: 'tables', title: 'Required table upgrade coverage', instruction: 'Review every required table and reconcile the returned names, versions, errors, and expected inventory.' },
  { id: 'synchronization', title: 'Synchronization and schema visibility', instruction: 'Verify synchronization and schema visibility for every required table on the endpoint. Investigate blocked or missing tables.' },
  { id: 'freshness', title: 'Freshness and observation period', instruction: 'Verify the agreed freshness target throughout the observation period; investigate and repeat failed checks.' },
  { id: 'consumers', title: 'Reports, queries, and downstream consumers', instruction: 'Test every required report, query, and application against agreed acceptance criteria.' },
] as const;
export type RecordValidation = (id: OperatorCheckId, confirmed: boolean, evidence: string, notes: string) => Promise<boolean>;

export function MigrationValidation({ plan, busy = false, blocked = false, saving = false, onRecheck, onResults, onRecord, automaticVersionCheck = false }: {
  plan: MigrationPlan; busy?: boolean; blocked?: boolean; saving?: boolean;
  onRecheck?(): void; onResults?(): void; onRecord?: RecordValidation;
  automaticVersionCheck?: boolean;
}) {
  const state = validationState(plan);
  const record = (id: OperatorCheckId) => state.checks.find(check => check.id === id);
  return <>
    <section id="required-validation-checks" tabIndex={-1} aria-labelledby="external-validation-heading"
      className="overflow-hidden rounded-xl border border-border border-l-[length:var(--spacing-100)] border-l-primary bg-card text-200 focus-visible:outline-2 focus-visible:outline-ring">
      <header className="flex flex-wrap items-start justify-between gap-300 border-b border-border bg-accent p-400">
        <div className="flex items-start gap-200">
          <ClipboardCheck aria-hidden="true" className="icon-size-400 shrink-0 text-primary" />
          <div><h4 id="external-validation-heading" className="text-400 font-semibold">Operational checks before acceptance</h4>
            <p className="mt-100 text-metadata-foreground">Technical checks run automatically. Complete synchronization, freshness, and consumer checks outside the app; record evidence here when available. Operator confirmation is not API verification.</p></div>
        </div>
        <div role="status" aria-label="Validation progress" className="flex flex-wrap gap-200">
          <StatePill tone={state.versionConfirmed ? 'success' : 'warning'}>{state.versionConfirmed ? '1 API check confirmed' : automaticVersionCheck ? 'Automatic version check pending' : 'Version recheck required'}</StatePill>
          <StatePill tone={state.manualCount === 4 ? 'info' : 'warning'}>{state.manualCount} of 4 operator checks recorded · {4 - state.manualCount} pending</StatePill>
        </div>
      </header>
      {!state.complete && <p role="status" className="border-b border-border bg-warning-background p-400 text-warning">Upgrade results are required before validation can complete. Resolve missing, failed, or uncertain table coverage; V2 alone is not acceptance.</p>}
      {plan.validationEvidence?.length && !state.scope ? <p role="status" className="border-b border-border p-400 text-warning">Earlier validation evidence is retained, but does not count for this upgrade result or table inventory. Record fresh evidence.</p> : null}
      <div className="divide-y divide-border px-400">
        <div className="flex flex-col items-start justify-between gap-300 py-300 sm:flex-row">
          <div className="min-w-0 flex-1"><h5 className="font-semibold">Endpoint version after upgrade</h5>
            <p className="mt-100 text-metadata-foreground">{state.versionConfirmed ? 'V2 confirmed after upgrade. Review required table outcomes and complete synchronization, freshness, and consumer checks.' : automaticVersionCheck ? 'The app is checking the endpoint automatically. No additional click is required.' : 'A current post-upgrade V2 check is not confirmed. Use the secondary recheck to recover, or resolve incomplete upgrade results.'}</p></div>
          <div className="flex flex-wrap items-center gap-200">
            <StatePill tone={state.versionConfirmed ? 'success' : 'warning'}>{state.versionConfirmed && <CheckCircle2 aria-hidden="true" className="icon-size-200" />}{state.versionConfirmed ? 'V2 confirmed' : automaticVersionCheck ? 'Checking automatically' : 'Recheck required'}</StatePill>
            <AssessmentAction plan={plan} kind="version" busy={busy} saving={saving} secondary
              blocked={blocked || !onRecheck || automaticVersionCheck} label="Recheck endpoint" onRun={() => onRecheck?.()} />
          </div>
        </div>
        {manualChecks.map(check => <ManualCheckRow key={`${check.id}/${record(check.id)?.recordedAt}`} {...check} record={record(check.id)}
          eligible={state.complete && (check.id === 'tables' || state.versionConfirmed)} disabled={busy || blocked || !onRecord}
          onRecord={onRecord} action={check.id === 'tables' && onResults ? <button className={secondary} onClick={onResults}>Review results</button> : undefined} />)}
      </div>
      {(saving || blocked) && <p role="status" className="border-t border-border p-400 text-warning">{saving ? 'Saving validation evidence...' : 'Saving is paused. Review the error above before continuing.'}</p>}
    </section>
    <details className="rounded-xl border border-border p-400 text-200">
      <summary className="min-h-control cursor-pointer font-semibold focus-visible:outline-2 focus-visible:outline-ring">SQL monitoring tools</summary>
      <p className="mt-200 text-metadata-foreground">Run this query on the V2 SQL endpoint. SQL monitoring and consumer checks are not executed by the app.</p>
      <div className="mt-300 rounded-lg border border-border bg-muted p-300">
        <p className="mb-200 font-semibold">T-SQL · Synchronization status</p>
        <code className="block"><Identifier label="query" value="SELECT * FROM sys.dm_db_external_tables_log_status;" full /></code>
      </div>
      <p className="mt-300 text-metadata-foreground">Review <code>last_update_time_utc</code>, <code>latest_log_version</code>, <code>latest_checkpoint_version</code>, and <code>is_blocked</code>. A zero blocked flag does not establish freshness or a table's sync version.</p>
      <a href={metadataSyncMonitoringDocumentation} target="_blank" rel="noreferrer" className={`${secondary} mt-300`}>Open synchronization guidance<ArrowUpRight aria-hidden="true" className="icon-size-200" /></a>
    </details>
    <section aria-labelledby="after-acceptance-heading" className="rounded-xl border border-border bg-background p-400 text-200">
      <h4 id="after-acceptance-heading" className="font-semibold">After acceptance</h4>
      <p className="mt-100 text-metadata-foreground">Acceptance and pipeline changes happen outside the app. Record your organization's acceptance only after all required checks; this does not execute a cutover or change a pipeline.</p>
      <div className="mt-200 divide-y divide-border">
        <ManualCheckRow key={`acceptance/${record('acceptance')?.recordedAt}`} id="acceptance" title="External acceptance"
          instruction="Reference the acceptance owner and approved change record. All four operator checks and a current post-upgrade V2 check are required."
          record={record('acceptance')} eligible={state.versionConfirmed && state.manualCount === 4} disabled={busy || blocked || !onRecord} onRecord={onRecord} />
        <ManualCheckRow key={`pipelines/${record('pipelines')?.recordedAt}`} id="pipelines" title="Pipeline changes after acceptance"
          instruction="Review targeted refresh dependencies, test changed pipelines end to end, and repeat freshness and consumer checks. If no pipelines apply, retain evidence explaining why."
          record={record('pipelines')} eligible={state.acceptanceRecorded} disabled={busy || blocked || !onRecord} onRecord={onRecord} />
      </div>
    </section>
  </>;
}

function ManualCheckRow({ id, title, instruction, record, eligible, disabled, onRecord, action }: {
  id: OperatorCheckId; title: string; instruction: string; record?: OperatorCheck; eligible: boolean; disabled: boolean;
  onRecord?: RecordValidation; action?: ReactNode;
}) {
  const [evidence, setEvidence] = useState(record?.evidence ?? '');
  const [notes, setNotes] = useState(record?.notes ?? '');
  const [confirmed, setConfirmed] = useState(record?.confirmed ?? false);
  const current = eligible && record?.confirmed;
  return <section aria-label={title} className="min-w-0 py-300">
    <div className="flex flex-col items-start justify-between gap-300 sm:flex-row">
      <div className="min-w-0 flex-1"><h5 className="font-semibold">{title}</h5><p className="mt-100 text-metadata-foreground">{instruction}</p></div>
      <div className="flex flex-wrap items-center gap-200">{action}<StatePill tone={current ? 'info' : 'warning'}>{current ? 'Operator-confirmed' : record?.confirmed ? 'Revalidation required' : id === 'tables' ? 'Human review required' : id === 'acceptance' || id === 'pipelines' ? 'Not recorded' : 'External check required'}</StatePill></div>
    </div>
    {record && <p className="mt-200 break-words text-metadata-foreground">{record.confirmed ? 'Confirmation recorded' : 'Check reopened'} <time dateTime={record.recordedAt}>{new Date(record.recordedAt).toLocaleString(undefined, { timeZone: 'UTC' })} UTC</time> · Operator: {record.recordedBy}</p>}
    <details className="mt-100">
      <summary className="min-h-control cursor-pointer rounded-lg font-medium text-primary focus-visible:outline-2 focus-visible:outline-ring">{record ? 'Edit evidence' : 'Record evidence'}<span className="sr-only"> for {title}</span></summary>
      <form className="space-y-300 rounded-lg border border-border bg-background p-300" onSubmit={async event => {
        event.preventDefault();
        await onRecord?.(id, confirmed, evidence, notes);
      }}>
        {!eligible && <p className="text-warning">Complete the preceding API and validation requirements before confirming this check.</p>}
        <label className="block space-y-100 font-medium">Evidence or reference for {title}<input className={input} value={evidence} maxLength={2000} required={confirmed}
          disabled={disabled} onChange={event => setEvidence(event.target.value)} placeholder="Change record, table evidence, test results, or monitoring reference" /></label>
        <label className="block space-y-100 font-medium">Notes for {title} (optional)<textarea className={input} value={notes} maxLength={1000}
          disabled={disabled} onChange={event => setNotes(event.target.value)} rows={2} /></label>
        <label className="flex min-h-control items-center gap-200">
          <input type="checkbox" className="accent-primary focus-visible:outline-2 focus-visible:outline-ring" checked={confirmed}
            disabled={disabled || !eligible && !record?.confirmed} onChange={event => setConfirmed(event.target.checked)} />
          I confirm {title.toLowerCase()} with the evidence above. This is operator-reported, not API verification.
        </label>
        <button className={secondary} disabled={disabled || confirmed && (!eligible || !evidence.trim()) || !eligible && !record} type="submit">Save evidence for {title}</button>
      </form>
    </details>
  </section>;
}
