import type { AssessmentAttempt } from '@rayfin-app/shared';
import type { MigrationPlan } from '@/lib/migration';

export function MigrationApiTrace({ plan, kind, attempt, id, detailsRef }: {
  plan: MigrationPlan; kind: 'version' | 'preflight' | 'upgrade'; attempt?: AssessmentAttempt;
  id?: string; detailsRef?: Ref<HTMLDetailsElement>;
}) {
  const method = kind === 'version' ? 'GET' : 'POST';
  const route = kind === 'version' ? 'metadataSyncMigrationStatus' : kind === 'preflight' ? 'preflightMetadataSyncUpgrade' : 'upgradeMetadataSync';
  const workspaceId = attempt?.workspaceId || plan.workspaceId || '{workspaceId}';
  const endpointId = attempt?.endpointId || plan.endpointId || '{sqlEndpointId}';
  const url = `https://api.fabric.microsoft.com/v1/workspaces/${workspaceId}/sqlEndpoints/${endpointId}/${route}`;
  const fields = attempt ? [
    ['Requested', formatUtc(attempt.requestedAt)], ['Last observed', formatUtc(attempt.observedAt)],
    ['HTTP status (last observation)', attempt.httpStatus ?? 'No response'],
    ['Result state', attempt.state], ['Request ID (last observation)', attempt.requestId ?? 'Not returned'],
    ['Operation ID', attempt.operationId ?? 'Not returned'], ['Retry-After (seconds)', attempt.retryAfterSeconds ?? 'Not returned'],
    ['Result details', attempt.message],
  ] : [['Request status', kind === 'upgrade' ? 'Not submitted by the app. Execution awaits API integration.' : 'No API attempt recorded.'],
    ['Response details', 'No HTTP status, request ID, operation ID, or timestamps recorded.']];
  return <details id={id} ref={detailsRef} className="rounded-xl border border-border p-400 text-200">
    <summary className="min-h-control cursor-pointer font-medium">API trace details</summary>
    <dl className="mt-400 grid gap-300 md:grid-cols-2">
      <div className="min-w-0 md:col-span-2"><dt className="text-muted-foreground">{attempt ? 'Endpoint API' : 'Planned endpoint API'}</dt><dd className="mt-100 break-all"><code>{method} {url}</code></dd></div>
      {(attempt?.operationId || kind === 'upgrade') && <div className="min-w-0 md:col-span-2"><dt className="text-muted-foreground">{attempt?.operationId ? 'Operation status API' : 'Operation status API (when returned)'}</dt><dd className="mt-100 break-all"><code>GET https://api.fabric.microsoft.com/v1/operations/{attempt?.operationId || '{operationId}'}</code></dd></div>}
      {[...fields, ['Workspace ID', workspaceId], ['Endpoint ID', endpointId]].map(([label, value]) =>
        <div key={label} className="min-w-0"><dt className="text-muted-foreground">{label}</dt><dd className="mt-100 break-all">{value}</dd></div>)}
    </dl>
    <p className="mt-300 text-muted-foreground">{attempt ? 'HTTP status and request ID describe the last observation, not every request in the operation history.' : 'Planned URLs are references, not evidence that a request ran.'} Credentials and authorization headers are not displayed.</p>
    {kind === 'upgrade' && <p className="mt-200 text-muted-foreground">The result URL must come from the confirmed Fabric operation response. Request/response payload capture and per-request history await API integration.</p>}
  </details>;
}

function formatUtc(value: string) {
  return new Date(value).toLocaleString(undefined, { timeZone: 'UTC' }) + ' UTC';
}
import type { Ref } from 'react';
