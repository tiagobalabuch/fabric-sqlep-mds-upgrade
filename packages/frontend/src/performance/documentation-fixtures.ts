import type { AssessmentAttempt, DiscoveryRun } from '@rayfin-app/shared';
import type { MigrationDocument } from '../services/migration-store';
import type { ParsedDiscoveryEvent } from '../services/discovery-audit';
import { initialPlan, newTable, type MigrationPlan } from '@/lib/migration';
import { createPerformanceFixture } from './fixtures';

const generated = createPerformanceFixture('typical');
export const snapshot = { ...generated.snapshot, scannedWorkspaces: 2, totalWorkspaces: 2,
  workspaces: generated.snapshot.workspaces.slice(0, 2).map(item => ({ ...item, endpoints: item.endpoints.slice(0, 2) })) };
const names = ['Synthetic unchecked endpoint', 'Synthetic ready endpoint', 'Synthetic blocked endpoint', 'Synthetic completed endpoint'];
snapshot.workspaces.forEach((item, index) => {
  item.workspace = { ...item.workspace, displayName: index ? 'Synthetic Operations' : 'Synthetic Finance',
    description: 'Generated documentation example; no live resource exists.' };
  item.endpoints = item.endpoints.map((endpoint, offset) => ({ ...endpoint, displayName: names[index * 2 + offset] }));
});
export const records = generated.records.filter(record =>
  snapshot.workspaces.some(item => item.endpoints.some(endpoint => endpoint.id === record.endpointId)))
  .map(record => ({ ...record, name: snapshot.workspaces.flatMap(item => item.endpoints)
    .find(endpoint => endpoint.id === record.endpointId)!.displayName }));
const versionAt = '2026-12-01T10:00:00.000Z';
const preflightAt = '2026-12-01T10:01:00.000Z';
const upgradeAt = '2026-12-01T10:02:00.000Z';
const verifiedAt = '2026-12-01T10:03:00.000Z';
const message = 'Synthetic saved observation for documentation only; no Fabric request occurred.';

export const documents = new Map<string, MigrationDocument>(records.map((record, index) => {
  const plan: MigrationPlan = { ...initialPlan, mode: 'auto', name: record.name,
    workspaceName: snapshot.workspaces.find(item => item.workspace.id === record.workspaceId)!.workspace.displayName,
    workspaceId: record.workspaceId!, endpointId: record.endpointId!, tables: [] };
  const document: MigrationDocument = { plan, events: [] };
  if (!index) return [record.id, document];
  const attempt = (kind: AssessmentAttempt['kind'], at: string): AssessmentAttempt => ({
    kind, workspaceId: plan.workspaceId, endpointId: plan.endpointId, state: 'Succeeded',
    requestedAt: at, observedAt: at, httpStatus: 200, requestId: null,
    operationId: null, retryAfterSeconds: null, message,
  });
  const completed = index === 3;
  const blocked = index === 2;
  const evaluated = completed ? 36 : blocked ? 8 : 2;
  Object.assign(plan, {
    version: completed ? 'V2' : 'V1', versionCheckedAt: completed ? verifiedAt : versionAt,
    versionEvidence: message, versionAttempt: attempt('version', completed ? verifiedAt : versionAt),
    preflightAt, preflightEvidence: message, preflightAttempt: attempt('preflight', preflightAt),
    preflightResult: { evaluatedTableCount: evaluated, eligibleTableCount: blocked ? 7 : evaluated,
      blockers: blocked ? [{ schema: 'dbo', tableName: 'SyntheticBlockedTable',
        correctiveAction: 'Resolve the recorded table blocker in its managing runtime, then rerun preflight.',
        error: { errorCode: 'SyntheticBlocker', message: 'Synthetic example of a table that requires remediation.' } }] : [] },
    tables: blocked ? [{ ...newTable('dbo.SyntheticBlockedTable'), readiness: 'fail',
      finding: 'Synthetic example of a table that requires remediation.', evidence: message }] : [],
  } satisfies Partial<MigrationPlan>);
  if (completed) {
    const tableStatuses = Array.from({ length: 36 }, (_, index) => ({
      schema: 'dbo', tableName: `SyntheticTable${String(index + 1).padStart(2, '0')}`,
      syncArchitectureVersion: 'V2' as const, lastSuccessfulSyncDateTime: verifiedAt, error: null,
    }));
    Object.assign(plan, {
      operation: 'Succeeded', operationMode: 'Synchronous', submittedAt: upgradeAt, operationEvidence: message,
      upgradeAttempt: attempt('upgrade', upgradeAt),
      upgradeResult: { syncArchitectureVersion: 'V2', itemMigrationStatus: 'Succeeded', tableStatuses },
      tables: tableStatuses.map(table => ({ ...newTable(`dbo.${table.tableName}`), version: 'V2', evidence: message })),
    } satisfies Partial<MigrationPlan>);
  }
  document.events = [plan.preflightAttempt, ...(plan.upgradeAttempt ? [plan.upgradeAttempt] : []), plan.versionAttempt]
    .filter((value): value is AssessmentAttempt => Boolean(value))
    .sort((a, b) => a.observedAt.localeCompare(b.observedAt))
    .map((attempt, offset) => ({
      at: attempt.observedAt, action: `${attempt.kind === 'version' ? 'Version check' : attempt.kind === 'upgrade' ? 'Upgrade API result' : 'Preflight assessment'}: Succeeded`,
      detail: message, assessment: { correlationId: `00000000-0000-4000-8000-${String(500000 + index * 10 + offset).padStart(12, '0')}`,
        phase: 'result', attempt, ...(attempt.kind === 'version' ? { version: completed ? 'V2' as const : 'V1' as const } : {}) },
    }));
  return [record.id, document];
}));

export const runs: DiscoveryRun[] = [{
  id: '00000000-0000-4000-8000-000000600001', scope: 'endpoint', target: records[0].endpointId!,
  registrationId: records[0].id, workspaceId: records[0].workspaceId, resolvedEndpointId: records[0].endpointId,
  status: 'Completed', queuedAt: '2026-12-01T09:05:00.000Z', startedAt: '2026-12-01T09:05:01.000Z',
  finishedAt: '2026-12-01T09:05:03.000Z', message: '', scannedWorkspaces: 1, totalWorkspaces: 1,
  workspaceCount: 1, endpointCount: 1, workspaceFailures: 0, added: 0, changed: 0, unchanged: 1,
  snapshotId: null, chunkCount: 0, owner_id: 'synthetic-operator',
}, {
  id: '00000000-0000-4000-8000-000000600002', scope: 'environment', target: '',
  registrationId: null, workspaceId: null, resolvedEndpointId: null, status: 'Partial',
  queuedAt: '2026-12-01T09:00:00.000Z', startedAt: '2026-12-01T09:00:01.000Z',
  finishedAt: '2026-12-01T09:00:10.000Z',
  message: 'Synthetic earlier scan with one inaccessible workspace; a later lookup does not repair this coverage.',
  scannedWorkspaces: 2, totalWorkspaces: 2, workspaceCount: 1, endpointCount: 2, workspaceFailures: 1,
  added: 1, changed: 0, unchanged: 0, snapshotId: null, chunkCount: 0, owner_id: 'synthetic-operator',
}];

export function auditEvents(runId: string): ParsedDiscoveryEvent[] {
  const run = runs.find(run => run.id === runId);
  if (!run) throw new Error('Documentation preview: unknown synthetic discovery run.');
  return [{ id: `${run.id}-start`, runId, correlationId: runId, kind: 'lifecycle', stage: 'run', action: 'started',
    at: run.startedAt, severity: 'info', title: 'Synthetic discovery started', workspaceId: run.workspaceId,
    owner_id: 'synthetic-operator', details: { message } },
  { id: `${run.id}-save`, runId, correlationId: runId, kind: 'lifecycle', stage: 'inventory', action: 'inventory-saved',
    at: run.finishedAt, severity: 'success', title: 'Synthetic inventory saved', workspaceId: run.workspaceId,
    owner_id: 'synthetic-operator', details: { message } }];
}
