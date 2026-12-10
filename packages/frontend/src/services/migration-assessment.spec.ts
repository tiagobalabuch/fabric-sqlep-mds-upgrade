import { describe, expect, it, vi } from 'vitest';
import { applyAssessment, AssessmentServiceError, runMigrationAssessment } from './migration-assessment';
import { canUpgrade, initialPlan, migrationGates, newTable, parsePlan, updateTableInventory, upgradeBlockers } from '@/lib/migration';
import { metadataSyncBlockerFinding, type AssessmentResult } from '@rayfin-app/shared';

const api = vi.hoisted(() => ({ version: vi.fn(), preflight: vi.fn(), upgrade: vi.fn() }));
vi.mock('@/lib/rayfin-client', () => ({ getRayfinClient: async () => ({ functions: {
  checkMetadataSyncVersion: { invoke: api.version }, runMetadataSyncPreflight: { invoke: api.preflight },
  upgradeMetadataSync: { invoke: api.upgrade },
} }) }));
const plan = { ...initialPlan, workspaceId: '00000000-0000-0000-0000-000000000001', endpointId: '00000000-0000-0000-0000-000000000002' };
function result(kind: 'version' | 'preflight' | 'upgrade'): AssessmentResult {
  const at = new Date().toISOString();
  return { attempt: { kind, workspaceId: plan.workspaceId, endpointId: plan.endpointId, state: 'Succeeded', requestedAt: at, observedAt: at,
    httpStatus: 200, requestId: 'trace', operationId: null, retryAfterSeconds: null, message: 'Test adapter result' }, version: kind === 'version' ? 'V2' : null,
    tables: kind === 'preflight' ? [{ name: 'dbo.Ready', readiness: 'pass', finding: '' }] : null };
}

describe('migration assessment boundary', () => {
  it.each([404, 502, 401, 403])('preserves Functions HTTP %s separately from Fabric and excludes raw provider content', async status => {
    api.preflight.mockRejectedValueOnce(Object.assign(new Error('Bearer private-token; raw provider body'), { name: 'NetworkError', status }));
    let failure: unknown;
    try { await runMigrationAssessment(plan, 'preflight'); } catch (cause) { failure = cause; }
    expect(failure).toBeInstanceOf(AssessmentServiceError);
    expect((failure as Error).message).toContain(`Functions invocation failed (HTTP ${status})`);
    expect((failure as Error).message).toContain('not a Fabric operation-state response');
    expect((failure as Error).message).not.toMatch(/private-token|provider body/);
  });

  it('retains a safe function execution code and timeout diagnosis without copying arbitrary exception text', () => {
    expect(new AssessmentServiceError({ code: 'FUNCTION_EXECUTION_ERROR', message: 'private' }).message)
      .toContain('[FUNCTION_EXECUTION_ERROR]');
    expect(new AssessmentServiceError(new DOMException('private', 'TimeoutError')).message).toContain('timed out');
    expect(new AssessmentServiceError(new Error('Request timed out after 100000ms')).message).toContain('timed out');
    expect(new AssessmentServiceError(new Error('private')).message).not.toContain('private');
  });

  it('retains a usable invocation ID for telemetry without exposing workload bodies or treating a zero ID as evidence', () => {
    const invocationId = '00000000-0000-0000-0000-000000000003';
    const cause = { status: 500, workload: { invocationId, message: 'private raw error' } };
    const failure = new AssessmentServiceError(cause);
    expect(failure.message).toContain(`Invocation ID: ${invocationId}`);
    expect(failure.message).not.toContain('private raw error');
    expect(new AssessmentServiceError({ workload: { invocationId: '00000000-0000-0000-0000-000000000000' } }).message)
      .not.toContain('Invocation ID:');
  });

  it('uses the generated functions and rejects results for another endpoint', async () => {
    api.version.mockResolvedValueOnce(result('version'));
    expect((await runMigrationAssessment(plan, 'version')).version).toBe('V2');
    expect(api.version).toHaveBeenCalledWith({ workspaceId: plan.workspaceId, endpointId: plan.endpointId, operationId: '' }, { timeoutMs: 100000 });
    const wrong = result('preflight');
    wrong.attempt.endpointId = '00000000-0000-0000-0000-000000000003';
    api.preflight.mockResolvedValueOnce(wrong);
    await expect(runMigrationAssessment(plan, 'preflight')).rejects.toThrow(/does not match/);
  });

  it('retains the automatically returned operation ID through client validation, application and reload', async () => {
    const operationId = '00000000-0000-0000-0000-000000000003';
    const accepted: AssessmentResult = { ...result('preflight'), attempt: { ...result('preflight').attempt,
      state: 'Pending', httpStatus: 202, operationId, retryAfterSeconds: 10 }, tables: null };
    api.preflight.mockResolvedValueOnce(accepted);
    const saved = parsePlan(JSON.stringify(applyAssessment(plan, await runMigrationAssessment(plan, 'preflight'))));
    expect(saved.preflightAttempt).toMatchObject({ state: 'Pending', operationId, httpStatus: 202, retryAfterSeconds: 10 });
    expect(api.preflight).toHaveBeenLastCalledWith({ workspaceId: plan.workspaceId, endpointId: plan.endpointId, operationId: '' }, { timeoutMs: 100000 });
    api.preflight.mockResolvedValueOnce(accepted);
    await runMigrationAssessment(saved, 'preflight', saved.preflightAttempt!.operationId!);
    expect(api.preflight).toHaveBeenLastCalledWith({ workspaceId: plan.workspaceId, endpointId: plan.endpointId, operationId }, { timeoutMs: 100000 });
  });

  it('keeps missing expected tables unresolved and does not automatically approve an unknown inventory', () => {
    const next = applyAssessment({ ...plan, tables: [newTable('dbo.Missing')] }, result('preflight'));
    expect(next.tables).toHaveLength(2);
    expect(next.tables[1]).toMatchObject({ name: 'dbo.Missing', readiness: 'unknown' });
    expect(next.inventoryReconciled).toBe(false);
    expect(applyAssessment(plan, result('preflight')).inventoryReconciled).toBe(false);
    expect(applyAssessment({ ...plan, tables: [newTable('dbo.Ready')] }, result('preflight')).inventoryReconciled).toBe(false);
  });

  it('preserves prior evidence but invalidates its gate after a failed API attempt, including after reload', () => {
    const at = new Date().toISOString();
    const baseline = { ...plan, preparationConfirmed: true, workspaceSetting: true, permissionsConfirmed: true, tables: [newTable('dbo.Ready')],
      version: 'V2' as const, versionCheckedAt: at, versionEvidence: 'Previously recorded version' };
    expect(migrationGates(baseline)[0]).toBe(true);
    const failed = result('version');
    failed.attempt.state = 'Unavailable';
    failed.attempt.httpStatus = 404;
    failed.version = null;
    const next = parsePlan(JSON.stringify(applyAssessment(baseline, failed)));
    expect(next.version).toBe('V2');
    expect(next.versionAttempt?.httpStatus).toBe(404);
    expect(migrationGates(next)[0]).toBe(false);
  });

  it('accepts equivalent GUID casing but rejects imported attempts belonging to another endpoint', () => {
    const receipt = result('version');
    const next = applyAssessment(plan, receipt);
    const mixed = { ...next, workspaceId: 'ABCDEFAB-0000-0000-0000-000000000001',
      versionAttempt: { ...receipt.attempt, workspaceId: 'abcdefab-0000-0000-0000-000000000001' } };
    expect(parsePlan(JSON.stringify(mixed)).versionAttempt?.state).toBe('Succeeded');
    expect(() => parsePlan(JSON.stringify({ ...next, endpointId: '00000000-0000-0000-0000-000000000003' }))).toThrow(/does not belong/);
  });

  it('does not forget an unresolved operation when the expected table scope is edited', () => {
    const pending = result('preflight');
    pending.attempt.state = 'Unknown';
    pending.tables = null;
    const changed = updateTableInventory(applyAssessment(plan, pending), 'dbo.Other');
    expect(changed.preflightAttempt?.state).toBe('Unknown');
    expect(changed.preflightEvidence).toBe('');
    expect(changed.inventoryReconciled).toBe(false);
  });

  function ready() {
    const preflight = result('preflight');
    preflight.preflight = { evaluatedTableCount: 1250, eligibleTableCount: 1250, blockers: [] };
    preflight.tables = [];
    return applyAssessment(applyAssessment(plan, result('version')), preflight);
  }

  it('uses aggregate preflight counts without inventing table identities and blocks zero or excessive scope', () => {
    const next = parsePlan(JSON.stringify(ready()));
    expect(next.tables).toEqual([]);
    expect(next.inventoryReconciled).toBe(false);
    expect(migrationGates(next)[1]).toBe(true);
    expect(canUpgrade(next)).toBe(true);
    expect(upgradeBlockers(next)).toEqual([]);
    for (const count of [0, 5001]) expect(canUpgrade({ ...next,
      preflightResult: { evaluatedTableCount: count, eligibleTableCount: count, blockers: [] } })).toBe(false);
    expect(canUpgrade({ ...next, tables: [newTable('dbo.First'), newTable('dbo.Second')],
      preflightResult: { evaluatedTableCount: 1, eligibleTableCount: 1, blockers: [] } })).toBe(false);
    expect(upgradeBlockers({ ...next, preflightResult: { evaluatedTableCount: 0, eligibleTableCount: 0, blockers: [] } })).toContain('Preflight evaluated no tables; readiness is not established.');
    expect(upgradeBlockers({ ...next, operation: 'Running' })).toContain('The saved upgrade is still in progress. Check its progress; do not resubmit.');
  });

  it('retains error-only blockers after client validation and reload without losing correctiveAction when supplied', async () => {
    const error = { errorCode: 'InternalError',
      message: "The SQL query failed while running. Message=<ccon>Can't access the table as the latest checkpoint is a multi-part checkpoint that isn't supported.</ccon>, Code=24795, State=3" };
    const blocker = { schema: 'dbo', tableName: 'repro_multipart_9825124c', error };
    const receipt = result('preflight');
    receipt.preflight = { evaluatedTableCount: 8, eligibleTableCount: 7, blockers: [blocker] };
    receipt.tables = [{ name: 'dbo.repro_multipart_9825124c', readiness: 'fail', finding: error.message }];
    api.preflight.mockResolvedValueOnce(receipt);
    const loaded = parsePlan(JSON.stringify(applyAssessment(plan, await runMigrationAssessment(plan, 'preflight'))));
    expect(loaded.preflightResult).toEqual(receipt.preflight);
    expect(loaded.preflightResult?.blockers[0]).not.toHaveProperty('correctiveAction');
    expect(canUpgrade(loaded)).toBe(false);
    const withAction = { ...blocker, correctiveAction: 'Create a supported checkpoint, then rerun preflight.' };
    const both = parsePlan(JSON.stringify(applyAssessment(plan, { ...receipt, preflight: { ...receipt.preflight, blockers: [withAction] } })));
    expect(both.preflightResult?.blockers[0]).toEqual(withAction);
    expect(metadataSyncBlockerFinding(withAction)).toBe(withAction.correctiveAction);
    expect(metadataSyncBlockerFinding({ ...blocker, error: { ...error, message: 'x'.repeat(1000) } })).toHaveLength(1000);
  });

  it('dispatches upgrades and resumes only the saved operation, retaining its initial submission time', async () => {
    const receipt = result('upgrade');
    receipt.attempt.state = 'Pending';
    receipt.attempt.operationId = 'ABCDEFAB-0000-0000-0000-000000000003';
    api.upgrade.mockResolvedValueOnce(receipt);
    const accepted = await runMigrationAssessment(ready(), 'upgrade');
    const pending = parsePlan(JSON.stringify(applyAssessment(ready(), accepted)));
    expect(pending.operation).toBe('Running');
    expect(canUpgrade(pending)).toBe(false);
    const completed = upgradeResult();
    completed.attempt.operationId = receipt.attempt.operationId.toLowerCase();
    completed.attempt.requestedAt = '2026-11-18T00:00:00Z';
    api.upgrade.mockResolvedValueOnce(completed);
    const finished = applyAssessment(pending, await runMigrationAssessment(pending, 'upgrade', receipt.attempt.operationId));
    expect(api.upgrade).toHaveBeenLastCalledWith({ workspaceId: plan.workspaceId, endpointId: plan.endpointId,
      operationId: receipt.attempt.operationId }, { timeoutMs: 100000 });
    expect(finished.submittedAt).toBe(receipt.attempt.requestedAt);
    expect(finished.upgradeAttempt?.requestedAt).toBe(receipt.attempt.requestedAt);
  });

  function upgradeResult(): AssessmentResult {
    return { ...result('upgrade'), upgrade: { syncArchitectureVersion: 'V2', itemMigrationStatus: 'PartiallySucceeded',
      tableStatuses: [
        { schema: 'dbo', tableName: 'Ready', syncArchitectureVersion: 'V2', lastSuccessfulSyncDateTime: '2026-06-09T14:31:25Z', error: null },
        { schema: 'sales', tableName: 'Failed', syncArchitectureVersion: 'V1', lastSuccessfulSyncDateTime: null,
          error: { errorCode: 'DeltaTableNotFound', message: 'Missing source.' } },
      ] } };
  }

  it('keeps partial and missing tables unresolved, invalidates previous consumer checks, and requires a newer preflight before retry', () => {
    const baseline = { ...ready(), preflightAt: new Date(Date.now() - 60000).toISOString() };
    const receipt = upgradeResult();
    receipt.attempt.observedAt = new Date(Date.now() - 30000).toISOString();
    const next = parsePlan(JSON.stringify(applyAssessment({ ...baseline, tables: [
      { ...newTable('dbo.Ready'), synchronization: 'pass', freshness: 'pass', schema: 'pass', consumers: 'pass' },
      newTable('dbo.Missing'),
    ] }, receipt)));
    expect(next.operation).toBe('Failed');
    expect(next.tables).toHaveLength(3);
    expect(next.tables[0]).toMatchObject({ version: 'V2', synchronization: 'unknown', freshness: 'unknown', schema: 'unknown', consumers: 'unknown' });
    expect(next.tables[2]).toMatchObject({ name: 'dbo.Missing', version: 'Unknown' });
    expect(next.versionCheckedAt).toBe(baseline.versionCheckedAt);
    expect(migrationGates(next)[3]).toBe(false);
    expect(canUpgrade(next)).toBe(false);
    const later = { ...result('preflight'), preflight: baseline.preflightResult };
    later.attempt.observedAt = new Date(Date.now() - 10000).toISOString();
    expect(canUpgrade(applyAssessment(next, later))).toBe(true);
  });

  it('never retries uncertain, unsupported, or future upgrade outcomes as a fresh upgrade', () => {
    for (const state of ['Unknown', 'Unmapped', 'Pending'] as const) {
      const receipt = { ...result('upgrade'), attempt: { ...result('upgrade').attempt, state } };
      expect(canUpgrade(applyAssessment(ready(), receipt))).toBe(false);
    }
    const future = upgradeResult();
    future.upgrade!.itemMigrationStatus = 'FutureOutcome';
    const next = applyAssessment(ready(), future);
    expect(next.operation).toBe('Unknown');
    expect(canUpgrade(next)).toBe(false);
  });

  it.each(['succeeded', 'SUCCEEDED', 'Succeeded'])('recognizes %s without rewriting Fabric evidence and repairs the prior derived state on reload', itemMigrationStatus => {
    const receipt = upgradeResult();
    receipt.upgrade = { syncArchitectureVersion: 'V2', itemMigrationStatus, tableStatuses: [receipt.upgrade!.tableStatuses[0]] };
    const next = applyAssessment(ready(), receipt);
    expect(next.operation).toBe('Succeeded');
    expect(next.upgradeResult?.itemMigrationStatus).toBe(itemMigrationStatus);
    expect(canUpgrade(next)).toBe(false);
    const loaded = parsePlan(JSON.stringify({ ...next, operation: 'Unknown' }));
    expect(loaded.operation).toBe('Succeeded');
    expect(loaded.upgradeResult?.itemMigrationStatus).toBe(itemMigrationStatus);
    const pending = parsePlan(JSON.stringify({ ...next, operation: 'Unknown',
      upgradeAttempt: { ...receipt.attempt, state: 'Unknown' } }));
    expect(pending.operation).toBe('Unknown');
  });

  it.each(['partiallySucceeded', 'failed'])('recognizes terminal %s without treating it as an active operation', itemMigrationStatus => {
    const receipt = upgradeResult();
    receipt.upgrade!.itemMigrationStatus = itemMigrationStatus;
    const next = applyAssessment(ready(), receipt);
    expect(next.operation).toBe('Failed');
    expect(parsePlan(JSON.stringify({ ...next, operation: 'Unknown' })).operation).toBe('Failed');
  });

  it('retains the documented 1,250-table scale within the save limit without inferring freshness', () => {
    const receipt = upgradeResult();
    const table = receipt.upgrade!.tableStatuses[0];
    receipt.upgrade = { syncArchitectureVersion: 'V2', itemMigrationStatus: 'Succeeded',
      tableStatuses: Array.from({ length: 1250 }, (_, index) => ({ ...table, tableName: `Orders_${index}` })) };
    const next = applyAssessment(ready(), receipt);
    const saved = JSON.stringify({ plan: next, events: [] });
    expect(saved.length).toBeLessThanOrEqual(1_000_000);
    expect(parsePlan(JSON.stringify(next)).tables).toHaveLength(1250);
    expect(next.tables.every(table => table.freshness === 'unknown')).toBe(true);
    expect(migrationGates(next)[3]).toBe(true);
  });

  it('keeps schema-qualified identities distinct and accepts escaped SQL identifiers longer than 256 characters', () => {
    const receipt = upgradeResult();
    receipt.upgrade!.tableStatuses[0].schema = ']'.repeat(128);
    receipt.upgrade!.tableStatuses[0].tableName = ']'.repeat(128);
    const next = parsePlan(JSON.stringify(applyAssessment(plan, receipt)));
    expect(next.tables[0].name).toHaveLength(517);
    expect(next.tables[1].name).toBe('sales.Failed');
  });
});
