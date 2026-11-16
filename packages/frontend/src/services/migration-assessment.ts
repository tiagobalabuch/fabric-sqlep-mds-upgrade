import { assertAssessmentAttempt, type AssessmentKind, type AssessmentResult } from '@rayfin-app/shared';
import { getRayfinClient } from '@/lib/rayfin-client';
import { isGuid, newTable, type MigrationPlan } from '@/lib/migration';

export async function runMigrationAssessment(plan: MigrationPlan, kind: AssessmentKind, operationId = ''): Promise<AssessmentResult> {
  if (!isGuid(plan.workspaceId) || !isGuid(plan.endpointId) || (operationId && !isGuid(operationId))) {
    throw new Error('Verified workspace, endpoint and operation IDs are required.');
  }
  const client = await getRayfinClient();
  const input = { workspaceId: plan.workspaceId, endpointId: plan.endpointId, operationId };
  const result = kind === 'version'
    ? await client.functions.checkMetadataSyncVersion.invoke(input, { timeoutMs: 100000 })
    : await client.functions.runMetadataSyncPreflight.invoke(input, { timeoutMs: 100000 });
  assertAssessmentAttempt(result.attempt);
  if (result.attempt.kind !== kind || result.attempt.workspaceId !== plan.workspaceId.toLowerCase()
    || result.attempt.endpointId !== plan.endpointId.toLowerCase() || (operationId && result.attempt.operationId !== operationId)) {
    throw new Error('The API result does not match the requested endpoint or operation.');
  }
  if (result.attempt.state === 'Succeeded') {
    if (kind === 'version' && result.version !== 'V1' && result.version !== 'V2') throw new Error('The API returned no verified version.');
    if (kind === 'preflight' && (!Array.isArray(result.tables) || result.tables.length > 500
      || result.tables.some(table => typeof table.name !== 'string' || !table.name.trim() || table.name.length > 256
        || !['pass', 'fail', 'unknown'].includes(table.readiness) || typeof table.finding !== 'string' || table.finding.length > 1000)
      || new Set(result.tables.map(table => table.name)).size !== result.tables.length)) {
      throw new Error('The API returned invalid or duplicate table readiness results.');
    }
  }
  return result;
}

export function applyAssessment(plan: MigrationPlan, result: AssessmentResult): MigrationPlan {
  const attempt = { ...result.attempt };
  const previous = attempt.kind === 'version' ? plan.versionAttempt : plan.preflightAttempt;
  if (attempt.operationId && previous?.operationId === attempt.operationId) attempt.requestedAt = previous.requestedAt;
  const next = { ...plan, [attempt.kind === 'version' ? 'versionAttempt' : 'preflightAttempt']: attempt };
  if (attempt.state !== 'Succeeded') return next;
  const reference = `Fabric API check ${attempt.observedAt}; request ${attempt.requestId || 'ID not returned'}${attempt.operationId ? `; operation ${attempt.operationId}` : ''}.`;
  if (attempt.kind === 'version' && result.version) {
    return { ...next, version: result.version, versionCheckedAt: attempt.observedAt, versionEvidence: reference };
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
    if (tables.length > 500) throw new Error('Combined previous and assessed tables exceed the 500-table evidence limit. No complete assessment was recorded.');
    return { ...next, tables, preflightAt: attempt.observedAt, preflightEvidence: reference,
      inventoryReconciled: false };
  }
  throw new Error('No table results were returned for the completed assessment.');
}
