import type { AssessmentKind, AssessmentResult } from '../../shared/src/assessment.js';
import { mapTables, mapVersion, metadataSyncContract, type AssessmentContract } from './assessment-contract.js';
import { createFabricRequest, FabricFailure, fabricBaseUrl, fabricFailure, fabricId, type FabricResponse } from './fabric-request.js';

function operationReference(response: FabricResponse): string {
  if (response.operationId) return fabricId(response.operationId);
  if (!response.location) throw fabricFailure('MissingOperation', 'Fabric accepted the assessment without an operation reference. Investigate before submitting another request.');
  const url = new URL(response.location, `${fabricBaseUrl}/`);
  const match = /^\/v1\/operations\/([^/]+)\/?$/.exec(url.pathname);
  if (url.origin !== 'https://api.fabric.microsoft.com' || url.search || url.hash || !match) {
    throw fabricFailure('InvalidOperation', 'Fabric returned an unexpected operation location. Investigate before resubmitting.');
  }
  return fabricId(match[1]);
}

export function createAssessment(
  getToken: () => string,
  fetcher: typeof fetch = fetch,
  wait?: (ms: number) => Promise<void>,
  contract: AssessmentContract | null = metadataSyncContract,
) {
  const request = createFabricRequest(getToken, fetcher, wait);
  return async (workspaceId: string, endpointId: string, kind: AssessmentKind, operationId = ''): Promise<AssessmentResult> => {
    const startedAt = new Date().toISOString();
    const result: AssessmentResult = { attempt: { kind, workspaceId: '', endpointId: '', requestedAt: startedAt, observedAt: startedAt,
      state: 'Failed', httpStatus: null, requestId: null, operationId: null, retryAfterSeconds: null, message: '' }, version: null, tables: null };
    let sent = false;
    let accepted = false;
    try {
      result.attempt.workspaceId = fabricId(workspaceId);
      result.attempt.endpointId = fabricId(endpointId);
      if (kind !== 'version' && kind !== 'preflight') throw fabricFailure('InvalidAction', 'Choose version or preflight.');
      const tracked = operationId ? fabricId(operationId) : '';
      result.attempt.operationId = tracked || null;
      sent = true;
      let response = await request(tracked ? `/operations/${tracked}`
        : `/workspaces/${result.attempt.workspaceId}/sqlEndpoints/${result.attempt.endpointId}/${kind === 'version' ? 'metadataSyncMigrationStatus' : 'preflightMetadataSyncUpgrade'}`,
      !tracked && kind === 'preflight' ? 'POST' : 'GET');
      Object.assign(result.attempt, { httpStatus: response.status, requestId: response.requestId, retryAfterSeconds: response.retryAfterSeconds });
      if (response.status === 202) {
        accepted = true;
        result.attempt.operationId = operationReference(response);
        result.attempt.retryAfterSeconds ??= 10;
        result.attempt.state = 'Pending';
        result.attempt.retryAfterSeconds ??= 10;
        result.attempt.message = 'Assessment accepted and still running. Check progress with GET; do not submit another assessment.';
        return result;
      }
      if (tracked) {
        const state = response.body && typeof response.body === 'object' && 'status' in response.body ? response.body.status : undefined;
        if (state === 'NotStarted' || state === 'Running') {
          result.attempt.state = 'Pending';
          result.attempt.message = 'The assessment is still running. Check progress after the retry interval.';
          return result;
        }
        if (state === 'Failed') {
          result.attempt.message = 'The assessment operation failed. Review the operation in Fabric before retrying.';
          return result;
        }
        if (state !== 'Succeeded') throw fabricFailure('InvalidOperation', 'The assessment operation state is unknown. Investigate before resubmitting.');
        const expected = `${fabricBaseUrl}/operations/${tracked}/result`;
        if (!response.location || new URL(response.location, `${fabricBaseUrl}/`).href !== expected) {
          result.attempt.state = 'Unmapped';
          result.attempt.message = 'The assessment operation finished, but no confirmed result link was returned. Obtain the per-table results through the API owner contract; terminal state alone is not readiness evidence.';
          return result;
        }
        response = await request(`/operations/${tracked}/result`);
        Object.assign(result.attempt, { httpStatus: response.status, requestId: response.requestId, retryAfterSeconds: response.retryAfterSeconds });
        if (response.status === 202) throw fabricFailure('InvalidOperation', 'Assessment results are not available yet. Retain this operation reference and investigate.');
      }
      if (!contract) {
        result.attempt.state = 'Unmapped';
        result.attempt.message = 'Fabric responded, but its version and table-readiness response contract is not published or configured yet. No version or successful tables have been inferred.';
        return result;
      }
      try {
        if (kind === 'version') result.version = mapVersion(response.body, contract);
        else result.tables = mapTables(response.body, contract);
      } catch {
        result.attempt.state = 'Unmapped';
        result.attempt.message = 'Fabric results do not match the confirmed response mapping. Review the API contract; no passing evidence was recorded.';
        return result;
      }
      result.attempt.state = 'Succeeded';
      result.attempt.message = kind === 'version' ? 'Endpoint version returned by Fabric.' : 'Table readiness returned by Fabric. Review required-table coverage before upgrading.';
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
        : accepted || status === 202 || Boolean(operationId) || (sent && kind === 'preflight' && (status === null || status >= 500)) ? 'Unknown' : 'Failed';
      if (result.attempt.state === 'Unavailable') result.attempt.message = 'Fabric returned HTTP 404. This migration API may not be available yet. Verify the endpoint IDs and app owner access, then retry after the API rollout. No assessment result was recorded.';
      if (result.attempt.state === 'Unknown') result.attempt.message += ' The operation outcome is uncertain; do not submit another assessment until it is resolved.';
      return result;
    } finally {
      result.attempt.observedAt = new Date().toISOString();
    }
  };
}
