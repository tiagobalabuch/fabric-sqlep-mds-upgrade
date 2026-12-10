import { assertAssessmentAttempt, mapPreflight, mapUpgrade, mapVersion, metadataSyncMigrationOutcome, metadataSyncTableLimit, metadataSyncTableName, metadataSyncTableNameLimit,
  type AssessmentKind, type AssessmentResult } from '@rayfin-app/shared';
import { getRayfinClient } from '@/lib/rayfin-client';
import { isGuid, newTable, type MigrationPlan } from '@/lib/migration';

export class AssessmentServiceError extends Error {
  constructor(cause: unknown) {
    const status = cause && typeof cause === 'object' && 'status' in cause && typeof cause.status === 'number'
      && Number.isInteger(cause.status) && cause.status >= 400 && cause.status <= 599 ? cause.status : undefined;
    const name = cause && typeof cause === 'object' && 'name' in cause && typeof cause.name === 'string' ? cause.name : '';
    const code = cause && typeof cause === 'object' && 'code' in cause
      && ['FUNCTION_EXECUTION_ERROR', 'UNKNOWN_FUNCTION_ERROR', 'NETWORK_ERROR', 'TIMEOUT_ERROR'].includes(String(cause.code))
      ? String(cause.code) : undefined;
    const workload = cause && typeof cause === 'object' && 'workload' in cause
      && cause.workload && typeof cause.workload === 'object' ? cause.workload : undefined;
    const invocationId = workload && 'invocationId' in workload && typeof workload.invocationId === 'string'
      && isGuid(workload.invocationId) && workload.invocationId !== '00000000-0000-0000-0000-000000000000' ? workload.invocationId : undefined;
    const timedOut = name === 'AbortError' || name === 'TimeoutError' || code === 'TIMEOUT_ERROR'
      || cause instanceof Error && /^Request timed out after \d+ms$/.test(cause.message);
    const guidance = status === 404 ? 'The Functions endpoint was not found. Start the Functions host and check its route.'
      : status === 502 || status === 503 ? 'The Functions host is unavailable. Check that the host is running and the proxy points to it.'
      : status === 401 || status === 403 ? 'The Functions service rejected authentication or permission. Check sign-in and service access.'
      : timedOut ? 'The Functions request timed out.'
      : name === 'MissingRayfinConfigError' ? 'The app is missing its backend configuration.'
      : code === 'FUNCTION_EXECUTION_ERROR' ? 'The function reported an execution failure. Check Functions telemetry.'
      : 'The Functions request failed or its response could not be read. Check the connection and Functions telemetry.';
    super(`Functions invocation failed${status ? ` (HTTP ${status})` : ''}${code ? ` [${code}]` : ''}. ${guidance}${invocationId ? ` Invocation ID: ${invocationId}.` : ''} This is not a Fabric operation-state response; the Fabric outcome is unconfirmed.`);
    this.name = 'AssessmentServiceError';
  }
}

export async function runMigrationAssessment(plan: MigrationPlan, kind: AssessmentKind, operationId = ''): Promise<AssessmentResult> {
  if (!isGuid(plan.workspaceId) || !isGuid(plan.endpointId) || (operationId && !isGuid(operationId))) {
    throw new Error('Verified workspace, endpoint and operation IDs are required.');
  }
  const input = { workspaceId: plan.workspaceId, endpointId: plan.endpointId, operationId };
  let result: AssessmentResult;
  try {
    const client = await getRayfinClient();
    result = kind === 'version'
      ? await client.functions.checkMetadataSyncVersion.invoke(input, { timeoutMs: 100000 })
      : kind === 'preflight' ? await client.functions.runMetadataSyncPreflight.invoke(input, { timeoutMs: 100000 })
        : await client.functions.upgradeMetadataSync.invoke(input, { timeoutMs: 100000 });
  } catch (cause) {
    throw new AssessmentServiceError(cause);
  }
  assertAssessmentAttempt(result.attempt);
  if (result.attempt.kind !== kind || result.attempt.workspaceId !== plan.workspaceId.toLowerCase()
    || result.attempt.endpointId !== plan.endpointId.toLowerCase()
    || (operationId && result.attempt.operationId?.toLowerCase() !== operationId.toLowerCase())) {
    throw new Error('The API result does not match the requested endpoint or operation.');
  }
  if (result.attempt.state === 'Succeeded') {
    if (kind === 'version' && result.version !== 'V1' && result.version !== 'V2') throw new Error('The API returned no verified version.');
    if (result.migrationStatus) mapVersion(result.migrationStatus);
    if (result.preflight) mapPreflight(result.preflight);
    if (kind === 'upgrade') {
      if (!result.upgrade) throw new Error('The API returned no upgrade results.');
      mapUpgrade(result.upgrade);
    }
    if (kind === 'preflight' && (!Array.isArray(result.tables) || result.tables.length > metadataSyncTableLimit
      || result.tables.some(table => typeof table.name !== 'string' || !table.name.trim() || table.name.length > metadataSyncTableNameLimit
        || !['pass', 'fail', 'unknown'].includes(table.readiness) || typeof table.finding !== 'string' || table.finding.length > 1000)
      || new Set(result.tables.map(table => table.name)).size !== result.tables.length)) {
      throw new Error('The API returned invalid or duplicate table readiness results.');
    }
  }
  return result;
}

export function applyAssessment(plan: MigrationPlan, result: AssessmentResult): MigrationPlan {
  const attempt = { ...result.attempt };
  const previous = attempt.kind === 'version' ? plan.versionAttempt : attempt.kind === 'preflight' ? plan.preflightAttempt : plan.upgradeAttempt;
  if (attempt.operationId && previous?.operationId?.toLowerCase() === attempt.operationId.toLowerCase()) attempt.requestedAt = previous.requestedAt;
  const next = { ...plan, [attempt.kind === 'version' ? 'versionAttempt' : attempt.kind === 'preflight' ? 'preflightAttempt' : 'upgradeAttempt']: attempt };
  if (attempt.kind === 'upgrade') {
    const outcome = result.upgrade ? metadataSyncMigrationOutcome(result.upgrade.itemMigrationStatus) : 'Unknown';
    const operation = attempt.state === 'Pending' ? 'Running' : attempt.state === 'Unknown' || attempt.state === 'Unmapped' ? 'Unknown'
      : attempt.state === 'Succeeded' ? outcome === 'Succeeded' ? 'Succeeded'
        : outcome === 'Failed' || outcome === 'PartiallySucceeded' ? 'Failed' : 'Unknown' : 'Failed';
    const reference = `Fabric upgrade ${attempt.observedAt}; request ${attempt.requestId || 'ID not returned'}; ${attempt.message}`;
    if (attempt.state === 'Succeeded' && result.upgrade) {
      const upgrade = mapUpgrade(result.upgrade);
      const names = new Set(upgrade.tableStatuses.map(metadataSyncTableName));
      const tables = upgrade.tableStatuses.map(table => ({ ...newTable(metadataSyncTableName(table)), version: table.syncArchitectureVersion,
        finding: table.error ? `${table.error.errorCode}: ${table.error.message}` : '',
        evidence: `${reference}${table.lastSuccessfulSyncDateTime ? ` Last successful sync: ${table.lastSuccessfulSyncDateTime}.` : ' No successful sync timestamp returned.'}` }));
      const missing = plan.tables.filter(table => !names.has(table.name)).map(table => ({ ...newTable(table.name),
        finding: 'Previously recorded table missing from upgrade results. Coverage is unresolved.', evidence: reference }));
      if (tables.length + missing.length > metadataSyncTableLimit) throw new Error('Combined table evidence exceeds 5,000 tables.');
      return { ...next, operation, operationMode: attempt.operationId ? 'Asynchronous' : 'Synchronous',
        operationId: attempt.operationId ?? '', submittedAt: attempt.requestedAt, operationEvidence: reference,
        upgradeResult: upgrade, tables: [...tables, ...missing] };
    }
    return { ...next, operation, operationId: attempt.operationId ?? '', submittedAt: attempt.requestedAt };
  }
  if (attempt.state !== 'Succeeded') return next;
  const reference = `Fabric API check ${attempt.observedAt}; request ${attempt.requestId || 'ID not returned'}${attempt.operationId ? `; operation ${attempt.operationId}` : ''}.`;
  if (attempt.kind === 'version' && result.version) {
    return { ...next, version: result.version, versionCheckedAt: attempt.observedAt, versionEvidence: reference,
      ...(result.migrationStatus ? { migrationStatusResult: mapVersion(result.migrationStatus) } : {}) };
  }
  if (result.preflight) {
    const preflight = mapPreflight(result.preflight);
    return { ...next, preflightResult: preflight, preflightAt: attempt.observedAt, preflightEvidence: reference,
      inventoryReconciled: false, tables: plan.tables.map(table => ({ ...table, readiness: 'unknown', finding: '', evidence: reference })) };
  }
  if (result.tables) {
    const reviewed = new Map(result.tables.map(table => [table.name, table]));
    const missing = plan.tables.filter(table => !reviewed.has(table.name));
    const tables = [
      ...result.tables.map(table => ({ ...(plan.tables.find(existing => existing.name === table.name) || newTable(table.name)),
        readiness: table.readiness, finding: table.finding, evidence: reference })),
      ...missing.map(table => ({ ...table, readiness: 'unknown' as const,
        finding: 'Previously recorded table not returned by the API assessment. Result completeness is unverified.',
        evidence: reference })),
    ];
    if (tables.length > metadataSyncTableLimit) throw new Error('Combined previous and assessed tables exceed the 5,000-table evidence limit. No complete assessment was recorded.');
    return { ...next, tables, preflightAt: attempt.observedAt, preflightEvidence: reference,
      inventoryReconciled: false };
  }
  throw new Error('No table results were returned for the completed assessment.');
}
