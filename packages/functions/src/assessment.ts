import { mapPreflight, mapUpgrade, mapVersion, metadataSyncBlockerFinding, metadataSyncTableName, type AssessmentKind, type AssessmentResult } from '@rayfin-app/shared';
import { createFabricRequest, FabricFailure, fabricBaseUrl, fabricFailure, fabricId, type FabricResponse } from './fabric-request.js';

function operationReference(response: FabricResponse): string {
  if (response.operationId) return fabricId(response.operationId);
  if (!response.location) throw fabricFailure('MissingOperation', 'Fabric accepted the assessment without an operation reference.');
  const url = new URL(response.location, `${fabricBaseUrl}/`);
  const match = /^\/(?:v1\/)?operations\/([^/]+)\/?$/.exec(url.pathname);
  if (url.origin !== 'https://api.fabric.microsoft.com' || url.search || url.hash || !match) {
    throw fabricFailure('InvalidOperation', 'Fabric returned an unexpected operation location. Investigate before resubmitting.');
  }
  return fabricId(match[1]);
}

export function createAssessment(
  getToken: () => string,
  fetcher: typeof fetch = fetch,
  wait?: (ms: number) => Promise<void>,
) {
  const request = createFabricRequest(getToken, fetcher, wait);
  return async (workspaceId: string, endpointId: string, kind: AssessmentKind, operationId = ''): Promise<AssessmentResult> => {
    const startedAt = new Date().toISOString();
    const deadline = Date.now() + 90000;
    const result: AssessmentResult = { attempt: { kind, workspaceId: '', endpointId: '', requestedAt: startedAt, observedAt: startedAt,
      state: 'Failed', httpStatus: null, requestId: null, operationId: null, retryAfterSeconds: null, message: '' }, version: null, tables: null };
    let sent = false;
    let accepted = false;
    const action = kind === 'upgrade' ? 'upgrade' : 'assessment';
    try {
      result.attempt.workspaceId = fabricId(workspaceId);
      result.attempt.endpointId = fabricId(endpointId);
      if (!['version', 'preflight', 'upgrade'].includes(kind)) throw fabricFailure('InvalidAction', 'Choose version, preflight or upgrade.');
      const tracked = operationId ? fabricId(operationId) : '';
      result.attempt.operationId = tracked || null;
      if (kind === 'version' && tracked) throw fabricFailure('InvalidAction', 'Version status is a synchronous GET and has no assessment operation.');
      if (kind === 'upgrade' && !tracked) {
        const status = await request(`/workspaces/${result.attempt.workspaceId}/sqlEndpoints/${result.attempt.endpointId}/metadataSyncMigrationStatus`, 'GET', deadline);
        Object.assign(result.attempt, { httpStatus: status.status, requestId: status.requestId, retryAfterSeconds: status.retryAfterSeconds });
        let current: ReturnType<typeof mapVersion>;
        try { current = mapVersion(status.body); }
        catch { throw fabricFailure('InvalidResponse', 'The current migration status could not be verified. No upgrade was submitted.'); }
        if (current.itemMigrationDirection) throw fabricFailure('MigrationInProgress', 'Fabric reports an active migration. No upgrade was submitted; wait for it to finish.');
        Object.assign(result.attempt, { httpStatus: null, requestId: null, retryAfterSeconds: null });
      }
      if (Date.now() >= deadline) throw fabricFailure('TimeBudgetExceeded', 'The migration check exhausted its time budget before submission. No upgrade was submitted.');
      sent = true;
      let response = await request(tracked ? `/operations/${tracked}`
        : `/workspaces/${result.attempt.workspaceId}/sqlEndpoints/${result.attempt.endpointId}/${kind === 'version' ? 'metadataSyncMigrationStatus' : kind === 'preflight' ? 'preflightMetadataSyncUpgrade' : 'upgradeMetadataSync'}`,
      !tracked && kind !== 'version' ? 'POST' : 'GET', deadline);
      Object.assign(result.attempt, { httpStatus: response.status, requestId: response.requestId, retryAfterSeconds: response.retryAfterSeconds });
      if (response.status === 202) {
        accepted = true;
        const reference = tracked && !response.operationId && !response.location ? tracked : operationReference(response);
        if (tracked && reference !== tracked) throw fabricFailure('InvalidOperation', 'Fabric returned a different operation reference. Retain the saved reference and investigate.');
        result.attempt.operationId = reference;
        result.attempt.retryAfterSeconds ??= 10;
        result.attempt.state = 'Pending';
        result.attempt.message = `Fabric accepted the ${action}. Check progress with GET; do not submit another request.`;
        return result;
      }
      if (tracked && response.body && typeof response.body === 'object' && 'status' in response.body) {
        const state = response.body.status;
        if (state === 'NotStarted' || state === 'Running') {
          result.attempt.state = 'Pending';
          result.attempt.retryAfterSeconds ??= 10;
          result.attempt.message = `The ${action} is still running. Check progress after the retry interval.`;
          return result;
        }
        if (state === 'Failed') {
          const error = 'error' in response.body ? response.body.error : undefined;
          const details = error && typeof error === 'object' ? error : undefined;
          const code = details && 'errorCode' in details && typeof details.errorCode === 'string'
            ? details.errorCode.trim().slice(0, 100) : '';
          const message = details && 'message' in details && typeof details.message === 'string'
            ? details.message.trim().slice(0, 1600) : '';
          result.attempt.message = [
            `The ${action} operation failed.`,
            code && message ? `${code}: ${message}` : code || message
              || 'Fabric did not return usable error details. Review the operation in Fabric before retrying.',
            details && 'isRetriable' in details && details.isRetriable === false
              ? 'Fabric marked this error as non-retriable. Resolve the cause before submitting another request.' : '',
          ].filter(Boolean).join(' ');
          return result;
        }
        if (state !== 'Succeeded') throw fabricFailure('InvalidOperation', 'The assessment operation state is unknown. Investigate before resubmitting.');
        // Location can advertise a regional host; never follow it or forward the token there.
        response = await request(`/operations/${tracked}/result`, 'GET', deadline);
        Object.assign(result.attempt, { httpStatus: response.status, requestId: response.requestId, retryAfterSeconds: response.retryAfterSeconds });
        if (response.status === 202) {
          result.attempt.state = 'Pending';
          result.attempt.retryAfterSeconds ??= 10;
          result.attempt.message = 'The operation finished but its result is not available yet. Check progress again; do not resubmit.';
          return result;
        }
      }
      try {
        if (response.status !== 200) throw new Error('Unexpected successful HTTP response.');
        if (kind === 'version') {
          result.migrationStatus = mapVersion(response.body);
          result.version = result.migrationStatus.syncArchitectureVersion;
        } else if (kind === 'preflight') {
          result.preflight = mapPreflight(response.body);
          result.tables = result.preflight.blockers.map(blocker => ({
            name: metadataSyncTableName(blocker), readiness: 'fail', finding: metadataSyncBlockerFinding(blocker),
          }));
        } else {
          result.upgrade = mapUpgrade(response.body);
          result.version = result.upgrade.syncArchitectureVersion;
        }
      } catch {
        result.attempt.state = 'Unmapped';
        result.attempt.message = 'Fabric results do not match the confirmed response mapping. Review the API contract; no passing evidence was recorded.';
        return result;
      }
      result.attempt.state = 'Succeeded';
      result.attempt.message = kind === 'version' ? 'Migration status returned by Fabric. Endpoint version alone does not establish table-level completion.'
        : kind === 'preflight' ? 'Preflight counts and blockers returned by Fabric. Eligible table identities are not supplied by this API.'
          : `Fabric migration outcome: ${result.upgrade?.itemMigrationStatus}. Review every table; synchronization and consumer validation remain separate.`;
      return result;
    } catch (error) {
      if (!(error instanceof FabricFailure)) {
        console.error('Unexpected Fabric assessment failure.');
        throw new Error('Unexpected Fabric assessment failure. Check function telemetry and investigate before resubmitting.');
      }
      Object.assign(result.attempt, { httpStatus: error.httpStatus ?? result.attempt.httpStatus, requestId: error.details.requestId ?? result.attempt.requestId,
        retryAfterSeconds: error.details.retryAfterSeconds ?? result.attempt.retryAfterSeconds, message: error.details.message });
      const status = result.attempt.httpStatus;
      result.attempt.state = status === 404 && !operationId ? 'Unavailable'
        : accepted || status === 202 || Boolean(operationId) || (sent && kind !== 'version' && (status === null || status >= 500 || (status >= 200 && status < 300))) ? 'Unknown' : 'Failed';
      if (result.attempt.state === 'Unavailable') result.attempt.message = 'Fabric returned HTTP 404. Verify the workspace and endpoint IDs, app owner access, and API availability for this target. No assessment result was recorded.';
      if (result.attempt.state === 'Unknown') result.attempt.message += kind === 'preflight' && !result.attempt.operationId
        ? ' No operation ID was saved. You can run preflight again; the earlier assessment may still be running.'
        : ' The operation outcome is uncertain; do not submit another request until it is resolved.';
      return result;
    } finally {
      result.attempt.observedAt = new Date().toISOString();
    }
  };
}
