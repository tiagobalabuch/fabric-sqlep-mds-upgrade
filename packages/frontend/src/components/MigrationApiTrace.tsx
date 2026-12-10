import type { AssessmentAttempt } from '@rayfin-app/shared';
import type { MigrationPlan } from '@/lib/migration';
import type { ReactNode, Ref } from 'react';
import { Identifier, StatePill } from '@/components/MetadataPresentation';

export function MigrationApiTrace({ plan, kind, attempt, id, detailsRef, contextVisible = false, label = 'API trace details' }: {
  plan: MigrationPlan; kind: 'version' | 'preflight' | 'upgrade'; attempt?: AssessmentAttempt;
  id?: string; detailsRef?: Ref<HTMLDetailsElement>; contextVisible?: boolean;
  label?: string;
}) {
  const method = kind === 'version' ? 'GET' : 'POST';
  const route = kind === 'version' ? 'metadataSyncMigrationStatus' : kind === 'preflight' ? 'preflightMetadataSyncUpgrade' : 'upgradeMetadataSync';
  const workspaceId = attempt?.workspaceId || plan.workspaceId || '{workspaceId}';
  const endpointId = attempt?.endpointId || plan.endpointId || '{sqlEndpointId}';
  const url = `https://api.fabric.microsoft.com/v1/workspaces/${workspaceId}/sqlEndpoints/${endpointId}/${route}`;
  const elapsed = attempt ? elapsedTime(attempt.requestedAt, attempt.observedAt) : undefined;
  const targetMismatch = Boolean(attempt && (workspaceId.toLowerCase() !== plan.workspaceId.toLowerCase()
    || endpointId.toLowerCase() !== plan.endpointId.toLowerCase()));
  const trackingWarning = attempt && !attempt.operationId && kind !== 'version' && ['Pending', 'Unknown', 'Unmapped'].includes(attempt.state)
    ? kind === 'preflight'
      ? 'No operation ID was saved. A new preflight may repeat an earlier assessment; it does not cancel the original operation.'
      : 'No operation ID returned. Automatic tracking is unavailable; investigate before another submission.'
    : undefined;
  const fields: [string, ReactNode][] = attempt ? [
    ['Requested', <time dateTime={attempt.requestedAt}>{formatUtc(attempt.requestedAt)}</time>],
    ['Last observed', <><time dateTime={attempt.observedAt}>{formatUtc(attempt.observedAt)}</time>
      {elapsed && <span className="mt-100 block text-muted-foreground">{attempt.state === 'Succeeded' ? 'Result received after' : 'Observed elapsed'}: {elapsed}</span>}</>],
    ['HTTP status (last observation)', attempt.httpStatus ?? 'No response'],
    ['Result state', attempt.state],
    ['Result details', attempt.message],
  ] : [['Request status', 'No API attempt recorded.'],
    ['Response details', 'No HTTP status, request ID, operation ID, or timestamps recorded.']];
  if (attempt?.requestId) fields.push(['Request ID (last observation)', <Identifier label="Request ID" value={attempt.requestId} full />]);
  if (attempt?.operationId) fields.push(['Operation ID', <Identifier label="Operation ID" value={attempt.operationId} full />]);
  if (attempt?.retryAfterSeconds != null) fields.push(['Retry-After (seconds)', attempt.retryAfterSeconds]);
  const lastMigration = kind === 'version' && attempt?.state === 'Succeeded' ? plan.migrationStatusResult?.lastMigrationAttempt : undefined;
  if (lastMigration) fields.push(['Last completed migration', <>{lastMigration.itemMigrationStatus} · <time dateTime={lastMigration.completedDateTime}>{formatUtc(lastMigration.completedDateTime)}</time></>]);
  if (kind === 'version' && attempt?.state !== 'Succeeded' && plan.version !== 'Unknown') fields.push(['Previous recorded version', <>{plan.version}
    {plan.versionCheckedAt && <> · <time dateTime={plan.versionCheckedAt}>{formatUtc(plan.versionCheckedAt)}</time></>}</>]);
  if (!contextVisible || workspaceId.toLowerCase() !== plan.workspaceId.toLowerCase()) fields.push(['Workspace ID', workspaceId]);
  if (!contextVisible || endpointId.toLowerCase() !== plan.endpointId.toLowerCase()) fields.push(['Endpoint ID', endpointId]);
  return <div className="space-y-200">
    {targetMismatch && <p role="alert" className="text-200 text-warning">The recorded request target differs from the current item. Review its identifiers before using this evidence.</p>}
    {trackingWarning && kind === 'upgrade' && <p role="status" aria-label="Operation tracking" className="text-200 text-warning">{trackingWarning}</p>}
    <details id={id} ref={detailsRef} className="rounded-xl border border-border p-400 text-200">
    <summary className="min-h-control cursor-pointer font-medium">{label}{' '}<span className="ml-200 text-200 font-normal text-muted-foreground">
      {route} · {attempt ? `${attempt.state} · Last HTTP: ${attempt.httpStatus ?? 'no response'}` : 'No attempt recorded'}{elapsed && ` · Observed: ${elapsed}`}
    </span></summary>
    {trackingWarning && kind === 'preflight' && <p className="mt-300 text-warning">{trackingWarning}</p>}
    <dl className="mt-400 grid gap-300 md:grid-cols-2">
      <ApiRoute label={attempt ? 'Endpoint API' : 'Planned endpoint API'} method={method} url={url} />
      {(attempt?.operationId || kind === 'upgrade') && <ApiRoute label={attempt?.operationId ? 'Operation status API' : 'Operation status API (when returned)'}
        method="GET" url={`https://api.fabric.microsoft.com/v1/operations/${attempt?.operationId || '{operationId}'}`} />}
      {attempt?.operationId && <ApiRoute label="Operation result API" method="GET" url={`https://api.fabric.microsoft.com/v1/operations/${attempt.operationId}/result`} />}
      {fields.map(([label, value]) =>
        <div key={label} className="min-w-0"><dt className="text-muted-foreground">{label}</dt><dd className="mt-100 whitespace-pre-wrap break-words">{value}</dd></div>)}
    </dl>
    <details className="mt-300 text-muted-foreground">
      <summary className="min-h-control cursor-pointer font-medium">About this trace</summary>
    <p className="mt-300 text-muted-foreground">{attempt ? 'HTTP status and request ID describe the last observation, not every request in the operation history.' : 'Planned URLs are references, not evidence that a request ran.'} Credentials and authorization headers are not displayed.</p>
    {kind === 'preflight' && <p className="mt-200 text-muted-foreground">Fabric returns eligibility counts and blockers, not individual eligible table names. No passing table rows have been inferred. Eligibility is not upgrade or synchronization completion.</p>}
    {kind === 'upgrade' && <p className="mt-200 text-muted-foreground">For a tracked operation, results are read with GET /operations/{'{operationId}'}/result after it succeeds. An accepted request is not upgrade completion.</p>}
    <p className="mt-200">Elapsed time measures submission to the last observation, including polling and response delays; it is not server execution duration.</p>
    </details>
  </details></div>;
}

function ApiRoute({ label, method, url }: { label: string; method: 'GET' | 'POST'; url: string }) {
  return <div className="min-w-0 md:col-span-2"><dt className="text-muted-foreground">{label}</dt>
    <dd className="mt-100 flex items-start gap-200 rounded-lg bg-muted/50 p-200">
      <span className="mt-100 shrink-0 font-monospace"><StatePill tone={method === 'GET' ? 'info' : 'neutral'}>{method}</StatePill></span>
      <code aria-label={`${method} ${url}`} className="min-w-0 flex-1"><Identifier label={`${label} URL`} value={url} full /></code>
    </dd>
  </div>;
}

function elapsedTime(requestedAt: string, observedAt: string) {
  const seconds = Math.floor((Date.parse(observedAt) - Date.parse(requestedAt)) / 1000);
  if (!Number.isFinite(seconds) || seconds < 0) return undefined;
  return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

function formatUtc(value: string) {
  return new Date(value).toLocaleString(undefined, { timeZone: 'UTC' }) + ' UTC';
}
