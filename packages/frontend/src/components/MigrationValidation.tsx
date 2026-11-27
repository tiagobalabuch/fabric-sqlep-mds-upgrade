import { useState } from 'react';
import { ArrowUpRight, ClipboardCheck } from 'lucide-react';
import { validationState, type MigrationPlan, type OperatorCheck, type OperatorCheckId } from '@/lib/migration';
import { Identifier, StatePill } from '@/components/MetadataPresentation';
import { metadataSyncMonitoringDocumentation } from '@/lib/migration-guide';

const secondary = 'inline-flex min-h-control items-center justify-center gap-200 rounded-lg border border-border px-300 py-200 text-200 font-medium text-primary hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50';
const input = 'w-full min-h-control rounded-lg border border-input bg-card px-300 py-200 text-200 text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50';
const manualChecks = [
  { id: 'tables', title: 'Table results review', instruction: 'Optionally retain a review of the returned table outcomes and expected inventory.' },
  { id: 'synchronization', title: 'Synchronization and schema visibility', instruction: 'Verify synchronization and schema visibility for every required table on the endpoint. Investigate blocked or missing tables.' },
  { id: 'freshness', title: 'Freshness and observation period', instruction: 'Verify the agreed freshness target throughout the observation period; investigate and repeat failed checks.' },
  { id: 'consumers', title: 'Reports, queries, and downstream consumers', instruction: 'Test every required report, query, and application against agreed acceptance criteria.' },
] as const;
export type RecordValidation = (id: OperatorCheckId, confirmed: boolean, evidence: string, notes: string) => Promise<boolean>;

export function MigrationValidation({ plan, busy = false, blocked = false, saving = false, onRecord }: {
  plan: MigrationPlan; busy?: boolean; blocked?: boolean; saving?: boolean;
  onRecord?: RecordValidation;
}) {
  const state = validationState(plan);
  const record = (id: OperatorCheckId) => state.checks.find(check => check.id === id);
  return <>
    <section aria-labelledby="external-validation-heading"
      className="overflow-hidden rounded-xl border border-border bg-card text-200">
      <header className="flex flex-wrap items-start justify-between gap-300 border-b border-border p-400">
        <div className="flex items-start gap-200">
          <ClipboardCheck aria-hidden="true" className="icon-size-400 shrink-0 text-primary" />
          <div><h4 id="external-validation-heading" className="text-400 font-semibold">Operational follow-up</h4>
            <p className="mt-100 text-metadata-foreground">Optional records for checks performed outside the app. These do not affect technical migration completion. Completion confirms the upgrade, not ongoing freshness or downstream behavior.</p></div>
        </div>
        <div role="status" aria-label="Follow-up records" className="flex flex-wrap gap-200">
          <StatePill>{state.manualCount ? `${state.manualCount} of 4 optional checks recorded` : 'No follow-up recorded'}</StatePill>
        </div>
      </header>
      {!state.complete && <p role="status" className="border-b border-border p-400 text-metadata-foreground">Optional confirmations are available after successful complete table outcomes are recorded. This does not add a migration-completion requirement.</p>}
      {plan.validationEvidence?.length && !state.scope ? <p role="status" className="border-b border-border p-400 text-warning">Earlier follow-up evidence is retained for its original operation and table inventory.</p> : null}
      <div className="divide-y divide-border px-400">
        {manualChecks.map(check => <ManualCheckRow key={`${check.id}/${record(check.id)?.recordedAt}`} {...check} record={record(check.id)}
          eligible={state.complete && (check.id === 'tables' || state.versionConfirmed)} disabled={busy || blocked || !onRecord}
          onRecord={onRecord} />)}
      </div>
      {(saving || blocked) && <p role="status" className="border-t border-border p-400 text-warning">{saving ? 'Saving follow-up evidence...' : 'Saving is paused. Review the error above before continuing.'}</p>}
    </section>
    <section aria-labelledby="after-acceptance-heading" className="rounded-xl border border-border bg-background p-400 text-200">
      <h4 id="after-acceptance-heading" className="font-semibold">Acceptance and pipeline notes</h4>
      <p className="mt-100 text-metadata-foreground">Optional organizational endorsements, separate from technical migration completion. Recording them does not execute acceptance, cutover, or pipeline changes.</p>
      <div className="mt-200 divide-y divide-border">
        <ManualCheckRow key={`acceptance/${record('acceptance')?.recordedAt}`} id="acceptance" title="External acceptance"
          instruction="Reference the acceptance owner and approved change record. Recording this optional endorsement requires the four supporting confirmations and a post-upgrade V2 check."
          record={record('acceptance')} eligible={state.versionConfirmed && state.manualCount === 4} disabled={busy || blocked || !onRecord} onRecord={onRecord} />
        <ManualCheckRow key={`pipelines/${record('pipelines')?.recordedAt}`} id="pipelines" title="Pipeline changes after acceptance"
          instruction="Review targeted refresh dependencies, test changed pipelines end to end, and repeat freshness and consumer checks. If no pipelines apply, retain evidence explaining why."
          record={record('pipelines')} eligible={state.acceptanceRecorded} disabled={busy || blocked || !onRecord} onRecord={onRecord} />
      </div>
    </section>
  </>;
}

export function MigrationMonitoring() {
  return <section aria-label="SQL monitoring tools" className="rounded-xl border border-border p-400 text-200">
    <h4 className="font-semibold">SQL monitoring</h4>
    <p className="mt-200 text-metadata-foreground">Run this query on the V2 SQL endpoint. SQL monitoring and consumer checks are not executed by the app and do not gate technical migration completion.</p>
    <div className="mt-300 rounded-lg border border-border bg-muted p-300">
      <p className="mb-200 font-semibold">T-SQL · Synchronization status</p>
      <code className="block"><Identifier label="query" value="SELECT * FROM sys.dm_db_external_tables_log_status;" full /></code>
    </div>
    <p className="mt-300 text-metadata-foreground">Review <code>last_update_time_utc</code>, <code>latest_log_version</code>, <code>latest_checkpoint_version</code>, and <code>is_blocked</code>. A zero blocked flag does not establish freshness or a table's sync version.</p>
    <a href={metadataSyncMonitoringDocumentation} target="_blank" rel="noreferrer" className={`${secondary} mt-300`}>Open synchronization guidance<ArrowUpRight aria-hidden="true" className="icon-size-200" /></a>
  </section>;
}

function ManualCheckRow({ id, title, instruction, record, eligible, disabled, onRecord }: {
  id: OperatorCheckId; title: string; instruction: string; record?: OperatorCheck; eligible: boolean; disabled: boolean;
  onRecord?: RecordValidation;
}) {
  const [evidence, setEvidence] = useState(record?.evidence ?? '');
  const [notes, setNotes] = useState(record?.notes ?? '');
  const [confirmed, setConfirmed] = useState(record?.confirmed ?? false);
  const current = eligible && record?.confirmed;
  return <section aria-label={title} className="min-w-0 py-300">
    <div className="flex flex-col items-start justify-between gap-300 sm:flex-row">
      <div className="min-w-0 flex-1"><h5 className="font-semibold">{title}</h5><p className="mt-100 text-metadata-foreground">{instruction}</p></div>
      <div className="flex flex-wrap items-center gap-200"><StatePill tone={current ? 'info' : 'neutral'}>{current ? 'Operator-confirmed' : record?.confirmed ? 'Historical confirmation' : 'Optional follow-up'}</StatePill></div>
    </div>
    {record && <p className="mt-200 break-words text-metadata-foreground">{record.confirmed ? 'Confirmation recorded' : 'Check reopened'} <time dateTime={record.recordedAt}>{new Date(record.recordedAt).toLocaleString(undefined, { timeZone: 'UTC' })} UTC</time> · Operator: {record.recordedBy}</p>}
    <details className="mt-100">
      <summary className="min-h-control cursor-pointer rounded-lg font-medium text-primary focus-visible:outline-2 focus-visible:outline-ring">{record ? 'Edit evidence' : 'Record evidence'}<span className="sr-only"> for {title}</span></summary>
      <form className="space-y-300 rounded-lg border border-border bg-background p-300" onSubmit={async event => {
        event.preventDefault();
        await onRecord?.(id, confirmed, evidence, notes);
      }}>
        {!eligible && <p className="text-metadata-foreground">This optional confirmation is available after the relevant API results and supporting evidence are recorded. Migration status is independent of this record.</p>}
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
