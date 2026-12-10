import { describe, expect, it } from 'vitest';
import { assessmentNeedsTracking, automaticAssessment, canRecoverPreflight, canRegister, closedPreflightRecovery, endpointStatus, initialPlan, migrationGates, migrationStatus, newTable, parseNotebookDiscovery, parsePlan, parsePreflightRecovery, reconcileTables, recordOperatorValidation, recordPreflightRecovery, technicalMigrationState, validationState, type MigrationPlan } from './migration';

const now = Date.parse('2026-11-13T20:00:00Z');

describe('legacy preflight recovery evidence', () => {
  const at = '2026-11-13T18:00:00Z', recoveredAt = '2026-11-13T19:00:00Z';
  const operationId = '00000000-0000-0000-0000-000000000005';
  function unresolved(): MigrationPlan {
    const workspaceId = '00000000-0000-0000-0000-000000000003', endpointId = '00000000-0000-0000-0000-000000000001';
    return { ...initialPlan, name: 'Recovery endpoint', workspaceId, endpointId, readinessRequestedAt: at,
      preflightAttempt: { kind: 'preflight', workspaceId, endpointId, requestedAt: at, observedAt: at, state: 'Unknown',
        httpStatus: null, requestId: null, operationId: null, retryAfterSeconds: null, message: 'Original outcome unknown.' } };
  }
  const input = { action: 'close' as const, operationId: '', note: 'Investigated the original request and addressed the owner token error.', confirmed: true };

  it('closes only the exact unknown preflight while preserving its outcome and disabling automatic follow-on submission', () => {
    const original = unresolved();
    const { plan, recovery } = recordPreflightRecovery(original, original.preflightAttempt!, input, 'operator', recoveredAt);
    expect(plan.preflightAttempt).toEqual(original.preflightAttempt);
    expect(recovery).toMatchObject({ action: 'close', attempt: original.preflightAttempt, recordedBy: 'operator', recordedAt: recoveredAt, confirmed: true });
    expect(assessmentNeedsTracking(original, 'preflight')).toBe(false);
    expect(assessmentNeedsTracking(plan, 'preflight')).toBe(false);
    expect(canRecoverPreflight(plan)).toBe(false);
    expect(migrationGates(plan, now)[1]).toBe(false);
    expect(automaticAssessment(plan)).toBeUndefined();
    expect(parsePlan(JSON.stringify(plan))).toEqual(plan);
    expect(closedPreflightRecovery({ ...plan, endpointId: operationId })).toBeUndefined();
    for (const change of [{ observedAt: recoveredAt }, { operationId }, { message: 'A different request trace.' }]) {
      expect(closedPreflightRecovery({ ...plan, preflightAttempt: { ...original.preflightAttempt!, ...change } })).toBeUndefined();
    }
  });

  it('attaches an operator-confirmed original reference without fabricating a pending or successful observation', () => {
    const original = unresolved();
    const { plan, recovery } = recordPreflightRecovery(original, original.preflightAttempt!,
      { ...input, action: 'track', operationId: operationId.toUpperCase() }, 'operator', recoveredAt);
    expect(plan.preflightAttempt).toEqual({ ...original.preflightAttempt, operationId });
    expect(recovery.attempt).toEqual(original.preflightAttempt);
    expect(recovery.operationId).toBe(operationId);
    expect(plan.preflightAttempt?.state).toBe('Unknown');
    expect(assessmentNeedsTracking(plan, 'preflight')).toBe(true);
    expect(automaticAssessment(plan)).toBeUndefined();
    expect(closedPreflightRecovery(plan)).toBeUndefined();
  });

  it('rejects stale attempts and never bypasses pending, uncertain or active upgrade protection', () => {
    const original = unresolved();
    expect(() => recordPreflightRecovery(original, { ...original.preflightAttempt!, observedAt: recoveredAt }, input, 'operator', recoveredAt)).toThrow('changed');
    for (const state of ['Pending', 'Unknown', 'Unmapped'] as const) {
      const plan = { ...original, upgradeAttempt: { ...original.preflightAttempt!, kind: 'upgrade' as const, state,
        operationId: state === 'Pending' ? operationId : null } };
      expect(canRecoverPreflight(plan)).toBe(false);
      expect(() => recordPreflightRecovery(plan, original.preflightAttempt!, input, 'operator', recoveredAt)).toThrow('cannot be recovered');
      expect(assessmentNeedsTracking(plan, 'upgrade')).toBe(true);
    }
    for (const operation of ['Running', 'Unknown'] as const) expect(canRecoverPreflight({ ...original, operation })).toBe(false);
    expect(canRecoverPreflight({ ...original, migrationStatusResult: { syncArchitectureVersion: 'V1',
      itemMigrationDirection: 'MigratingToV2', tableFailures: [], lastMigrationAttempt: null } })).toBe(false);
    expect(canRecoverPreflight({ ...original, preflightAttempt: { ...original.preflightAttempt!, operationId } })).toBe(false);
    const closed = recordPreflightRecovery(original, original.preflightAttempt!, input, 'operator', recoveredAt).plan;
    expect(assessmentNeedsTracking({ ...closed, upgradeAttempt: { ...original.preflightAttempt!, kind: 'upgrade' } }, 'upgrade')).toBe(true);
  });

  it('requires bounded notes, an authenticated operator, an acknowledgement and a valid original operation reference', () => {
    const original = unresolved();
    for (const change of [
      { note: ' ' }, { note: 'x'.repeat(1001) }, { confirmed: false }, { operationId },
      { action: 'track' as const, operationId: 'not-an-id' },
    ]) expect(() => recordPreflightRecovery(original, original.preflightAttempt!, { ...input, ...change }, 'operator', recoveredAt)).toThrow();
    expect(() => recordPreflightRecovery(original, original.preflightAttempt!, input, '', recoveredAt)).toThrow();
    const { plan, recovery } = recordPreflightRecovery(original, original.preflightAttempt!, input, 'operator', recoveredAt);
    expect(() => parsePreflightRecovery({ ...recovery, attempt: { ...recovery.attempt, kind: 'upgrade' } })).toThrow();
    expect(() => parsePlan(JSON.stringify({ ...plan, preflightRecoveries: [recovery, recovery] }))).toThrow('Duplicate');
    expect(() => parsePlan(JSON.stringify({ ...plan, preflightRecoveries: [{ ...recovery,
      attempt: { ...recovery.attempt, endpointId: operationId } }] }))).toThrow('mismatched');
  });
});

function complete(): MigrationPlan {
  return {
    ...initialPlan,
    workspaceId: '00000000-0000-0000-0000-000000000003',
    endpointId: '00000000-0000-0000-0000-000000000001', name: 'Verified endpoint',
    owner: 'Upgrade owner', maintenanceWindow: 'Approved change window', observationEnd: '2026-11-13T19:00:00Z',
    recovery: 'Reviewed recovery reference', writers: 'Job inventory reference', consumers: 'Consumer test reference',
    freshnessTarget: 'Under 60 seconds', workspaceSetting: true, permissionsConfirmed: true,
    version: 'V2', versionCheckedAt: '2026-11-13T18:00:00Z', versionEvidence: 'Recorded status response',
    tables: [{ ...newTable('dbo.required'), readiness: 'pass', version: 'V2', synchronization: 'pass',
      freshness: 'pass', schema: 'pass', consumers: 'pass', evidence: 'Reviewed per-table results and validation' }],
    preflightAt: '2026-11-13T16:00:00Z', preflightEvidence: 'Assessment result reference', inventoryReconciled: true,
    operation: 'Succeeded', operationId: '00000000-0000-0000-0000-000000000002',
    submittedAt: '2026-11-13T17:00:00Z', operationEvidence: 'Terminal response and per-table results',
    pipelinesReviewed: true, pipelinesTested: true, acceptanceEvidence: 'E2E and consumer rerun evidence',
  };
}

describe('migration acceptance', () => {
  function apiCompleted(): MigrationPlan {
    const plan = complete();
    const attempt = { workspaceId: plan.workspaceId, endpointId: plan.endpointId, requestedAt: '2026-11-13T17:00:00Z',
      observedAt: '2026-11-13T17:30:00Z', state: 'Succeeded' as const, httpStatus: 200, operationId: plan.operationId,
      requestId: null, retryAfterSeconds: null, message: 'Verified API result' };
    return { ...plan, preflightResult: { evaluatedTableCount: 1, eligibleTableCount: 1, blockers: [] }, upgradeAttempt: { ...attempt, kind: 'upgrade' },
      versionAttempt: { ...attempt, kind: 'version', operationId: null, requestedAt: plan.versionCheckedAt, observedAt: plan.versionCheckedAt },
      upgradeResult: { syncArchitectureVersion: 'V2', itemMigrationStatus: 'succeeded',
        tableStatuses: [{ schema: 'dbo', tableName: 'required', syncArchitectureVersion: 'V2', error: null, lastSuccessfulSyncDateTime: null }] },
      tables: [{ ...newTable('dbo.required'), version: 'V2' }] };
  }

  it('completes from scoped V2 and all expected API table outcomes, independently of operational evidence', () => {
    const plan = apiCompleted();
    expect(technicalMigrationState(plan, now)).toBe('complete');
    expect(endpointStatus(plan)).toMatchObject({ label: 'V2 - Migration complete', verified: true });
    expect(validationState(plan, now)).toMatchObject({ manualCount: 0, acceptanceRecorded: false });
    plan.tables[0].freshness = 'fail';
    plan.tables[0].consumers = 'unknown';
    expect(migrationGates(plan, now)[3]).toBe(true);
    expect(migrationStatus(plan)).toBe('Migration complete');
  });

  it.each(['failed', 'unknown', 'missing'] as const)('classifies confirmed V2 with %s table coverage as partial', finding => {
    const plan = apiCompleted();
    if (finding === 'missing') plan.preflightResult!.evaluatedTableCount = 2;
    else plan.upgradeResult!.tableStatuses[0].syncArchitectureVersion = finding === 'failed' ? 'V1' : 'Unknown';
    expect(technicalMigrationState(plan, now)).toBe('partial');
    expect(endpointStatus(plan)).toMatchObject({ label: 'V2 - Migration partial', verified: false });
  });

  it('calls a confirmed V1 endpoint with unsuccessful table migration failed, not partial', () => {
    const plan = apiCompleted();
    plan.version = 'V1';
    plan.upgradeResult!.itemMigrationStatus = 'Failed';
    plan.upgradeResult!.syncArchitectureVersion = 'V1';
    plan.upgradeResult!.tableStatuses[0].syncArchitectureVersion = 'V1';
    expect(technicalMigrationState(plan, now)).toBe('failed');
    expect(endpointStatus(plan).label).toBe('V1 - Migration failed');
  });

  it('keeps failed, stale, future, mismatched, and contradictory verification inconclusive', () => {
    for (const issue of ['failed', 'stale', 'future', 'scope', 'contradictory'] as const) {
      const plan = apiCompleted();
      if (issue === 'failed') plan.versionAttempt!.state = 'Failed';
      if (issue === 'stale') plan.versionAttempt!.requestedAt = '2026-11-13T16:00:00Z';
      if (issue === 'future') {
        plan.versionAttempt!.observedAt = '2026-11-13T21:00:00Z';
        plan.versionCheckedAt = plan.versionAttempt!.observedAt;
      }
      if (issue === 'scope') plan.versionAttempt!.endpointId = '00000000-0000-0000-0000-000000000099';
      if (issue === 'contradictory') plan.version = 'V1';
      expect(technicalMigrationState(plan, now), issue).toBe('unconfirmed');
      expect(migrationGates(plan, now)[3], issue).toBe(false);
    }
  });

  it('waits for the automatic version observation without accepting pending operations or manual table claims', () => {
    const plan = apiCompleted();
    plan.upgradeAttempt!.state = 'Pending';
    expect(technicalMigrationState(plan, now)).toBe('running');
    plan.upgradeAttempt!.state = 'Succeeded';
    plan.versionAttempt!.requestedAt = '2026-11-13T16:00:00Z';
    expect(technicalMigrationState(plan, now)).toBe('unconfirmed');
    plan.versionAttempt!.requestedAt = plan.versionCheckedAt;
    expect(technicalMigrationState(plan, now)).toBe('complete');
    expect(technicalMigrationState(complete(), now)).toBe('unconfirmed');
  });

  it('automatically checks terminal upgrade status once, including partial results, without accepting external checks', () => {
    const plan = apiCompleted();
    plan.versionAttempt!.requestedAt = '2026-11-13T16:00:00Z';
    plan.versionAttempt!.observedAt = '2026-11-13T16:00:00Z';
    plan.upgradeAttempt!.retryAfterSeconds = 7;
    expect(automaticAssessment(plan)).toMatchObject({ kind: 'version', retryAt: Date.parse('2026-11-13T17:30:07Z') });
    plan.upgradeResult!.itemMigrationStatus = 'PartiallySucceeded';
    expect(automaticAssessment(plan)?.kind).toBe('version');
    plan.upgradeResult!.itemMigrationStatus = 'FutureOutcome';
    expect(automaticAssessment(plan)).toBeUndefined();
    plan.upgradeResult!.itemMigrationStatus = 'Succeeded';
    plan.versionAttempt = { ...plan.versionAttempt!, requestedAt: '2026-11-13T17:30:08Z', state: 'Failed', httpStatus: 403 };
    expect(automaticAssessment(plan)).toBeUndefined();
    expect(validationState(plan, now)).toMatchObject({ versionConfirmed: false, manualCount: 0, acceptanceRecorded: false });
  });

  it('chains saved readiness intent only after a successful version check and never resubmits an unresolved preflight', () => {
    const plan = apiCompleted();
    delete plan.upgradeAttempt; delete plan.upgradeResult;
    plan.operation = 'Not submitted'; plan.readinessRequestedAt = plan.versionAttempt!.requestedAt;
    expect(automaticAssessment(plan)?.kind).toBe('preflight');
    plan.versionAttempt!.state = 'Failed';
    expect(automaticAssessment(plan)).toBeUndefined();
    plan.versionAttempt!.state = 'Succeeded';
    plan.preflightAttempt = { ...plan.versionAttempt!, kind: 'preflight', requestedAt: '2026-11-13T16:00:00Z', state: 'Pending' };
    expect(automaticAssessment(plan)).toBeUndefined();
    plan.preflightAttempt.state = 'Unknown';
    expect(automaticAssessment(plan)).toBeUndefined();
    plan.preflightAttempt = { ...plan.preflightAttempt, state: 'Succeeded', requestedAt: plan.readinessRequestedAt };
    expect(automaticAssessment(plan)).toBeUndefined();
    expect(parsePlan(JSON.stringify(plan)).readinessRequestedAt).toBe(plan.readinessRequestedAt);
    expect(() => parsePlan(JSON.stringify({ ...plan, readinessRequestedAt: 'invalid' }))).toThrow('Invalid readiness request timestamp');
  });

  it('round-trips operator evidence without promoting it to API-verified table validation', () => {
    let plan = apiCompleted();
    for (const id of ['tables', 'synchronization', 'freshness', 'consumers'] as const) {
      plan = recordOperatorValidation(plan, id, true, ' Change record / required scope ', 'Reviewed', 'operator', '2026-11-13T18:30:00Z');
    }
    const reloaded = parsePlan(JSON.stringify(plan));
    expect(validationState(reloaded, now)).toMatchObject({ versionConfirmed: true, manualCount: 4, acceptanceRecorded: false });
    expect(reloaded.validationEvidence?.[0].checks[0].evidence).toBe('Change record / required scope');
    expect(migrationGates(reloaded, now)[3]).toBe(true);
    expect(reloaded.tables[0].synchronization).toBe('unknown');
  });

  it('retains but excludes evidence belonging to an earlier operation result or table inventory', () => {
    const plan = recordOperatorValidation(apiCompleted(), 'tables', true, 'Reviewed names', '', 'operator', '2026-11-13T18:30:00Z');
    const changedResult = { ...plan, upgradeAttempt: { ...plan.upgradeAttempt!, observedAt: '2026-11-13T18:00:01Z' } };
    expect(validationState(changedResult, now).manualCount).toBe(0);
    expect(changedResult.validationEvidence).toHaveLength(1);
    const changedInventory = { ...plan, tables: [newTable('dbo.other')] };
    expect(validationState(changedInventory, now).scope).toBeUndefined();
    const rechecked = { ...plan, versionCheckedAt: '2026-11-13T19:00:00Z' };
    expect(validationState(rechecked, now).manualCount).toBe(1);
  });

  it('requires explicit acceptance before pipeline confirmation and resets endorsements when a prerequisite changes', () => {
    let plan = apiCompleted();
    expect(() => recordOperatorValidation(plan, 'acceptance', true, 'Approval', '', 'operator', '2026-11-13T18:30:00Z')).toThrow('all four operator checks');
    expect(() => recordOperatorValidation(plan, 'pipelines', true, 'Pipeline tests', '', 'operator', '2026-11-13T18:30:00Z')).toThrow('external acceptance');
    for (const id of ['tables', 'synchronization', 'freshness', 'consumers', 'acceptance', 'pipelines'] as const) {
      plan = recordOperatorValidation(plan, id, true, 'Scope-specific evidence', '', 'operator', '2026-11-13T18:30:00Z');
    }
    expect(validationState(plan, now)).toMatchObject({ acceptanceRecorded: true, pipelineRecorded: true });
    plan = recordOperatorValidation(plan, 'freshness', false, 'Repeat freshness checks', 'Failure investigated', 'operator', '2026-11-13T19:00:00Z');
    expect(validationState(plan, now)).toMatchObject({ manualCount: 3, acceptanceRecorded: false, pipelineRecorded: false });
  });

  it('rejects empty evidence, invalid imported confirmations, and confirmation without a post-upgrade V2 check', () => {
    const plan = apiCompleted();
    expect(() => recordOperatorValidation(plan, 'tables', true, ' ', '', 'operator', '2026-11-13T18:30:00Z')).toThrow('operator confirmation');
    expect(() => recordOperatorValidation({ ...plan, versionCheckedAt: '2026-11-13T17:00:00Z' }, 'freshness', true, 'Results', '', 'operator')).toThrow('Recheck V2');
    const saved = recordOperatorValidation(plan, 'tables', true, 'Review', '', 'operator', '2026-11-13T18:30:00Z');
    saved.validationEvidence![0].checks[0].recordedBy = '';
    expect(() => parsePlan(JSON.stringify(saved))).toThrow('operator confirmation');
  });

  it('allows minimal registrations without weakening endpoint migration acceptance', () => {
    expect(canRegister({ ...initialPlan, name: 'Named endpoint' })).toBe(true);
    expect(canRegister({ ...initialPlan, endpointId: complete().endpointId })).toBe(true);
    expect(canRegister({ ...initialPlan, kind: 'workspace', name: 'Named workspace' })).toBe(true);
    expect(canRegister({ ...initialPlan, kind: 'workspace', workspaceId: complete().workspaceId })).toBe(true);
    expect(canRegister(initialPlan)).toBe(false);
    expect(canRegister({ ...initialPlan, name: 'Endpoint', endpointId: 'invalid' })).toBe(false);
    expect(migrationGates({ ...initialPlan, name: 'Named endpoint' }, now)).toEqual([false, false, false, false]);
    expect(migrationGates({ ...complete(), kind: 'workspace' }, now)).toEqual([false, false, false, false]);
    expect(migrationStatus({ ...initialPlan, name: 'Named endpoint', operation: 'Unknown' })).toBe('Outcome not confirmed');
  });
  it('requires table-level proof even when the endpoint reports V2', () => {
    const plan = apiCompleted();
    plan.tables.push(newTable('dbo.missing'));
    expect(migrationGates(plan, now)[3]).toBe(false);
    expect(migrationStatus(plan)).toBe('Migration partial');
    plan.tables = [];
    expect(migrationGates(plan, now)[3]).toBe(false);
  });

  it('keeps partial upgrades and unknown operation outcomes open', () => {
    const plan = complete();
    plan.tables[0].version = 'V1';
    expect(migrationGates(plan, now)[3]).toBe(false);
    plan.tables[0].version = 'V2';
    plan.operation = 'Unknown';
    expect(migrationGates(plan, now)[2]).toBe(false);
    expect(migrationStatus(plan)).toBe('Outcome not confirmed');
  });

  it('finishes at API table outcomes without operational, preparation, or pipeline gates', () => {
    const plan = { ...apiCompleted(), owner: '', maintenanceWindow: '', recovery: '', writers: '', consumers: '', freshnessTarget: '',
      observationEnd: '', workspaceSetting: false, permissionsConfirmed: false, preparationConfirmed: false,
      pipelinesReviewed: false, pipelinesTested: false, acceptanceEvidence: '' };
    expect(migrationGates(plan, now)).toEqual([true, true, true, true]);
    expect(migrationStatus(parsePlan(JSON.stringify(plan)))).toBe('Migration complete');
    plan.observationEnd = '2026-11-14T20:00:00Z';
    expect(migrationGates(plan, now)[3]).toBe(true);
    plan.tables[0].freshness = 'unknown';
    expect(migrationGates(plan, now)[3]).toBe(true);
  });

  it('rejects stale preflight, future checks, and pre-upgrade status evidence', () => {
    const plan = complete();
    plan.preflightAt = '2026-11-13T17:30:00Z';
    expect(migrationGates(plan, now)[2]).toBe(false);
    plan.preflightAt = '2026-11-13T16:00:00Z';
    plan.versionCheckedAt = '2026-11-13T16:30:00Z';
    expect(migrationGates(plan, now)[3]).toBe(false);
    plan.versionCheckedAt = '2026-11-14T16:00:00Z';
    expect(migrationGates(plan, now)[0]).toBe(false);
  });

  it('supports synchronous completion without inventing an operation ID', () => {
    const plan = complete();
    plan.operationId = '';
    expect(migrationGates(plan, now)[2]).toBe(false);
    plan.operationMode = 'Synchronous';
    expect(migrationGates(plan, now)[2]).toBe(true);
  });
});

describe('evidence inventory', () => {
  it('imports saved discovery paths without executing source or guessing result schemas', () => {
    const path = '/workspaces/17e76960-6fa5-4347-8144-ba23bda1f79e/sqlEndpoints/df7ad3c9-412a-41a0-97a8-09fd591bc241';
    const notebook = { cells: [
      { source: [path], outputs: [] },
      { outputs: [{ text: [path, '\n', path] }] },
    ] };
    expect(parseNotebookDiscovery(JSON.stringify(notebook))).toEqual([{
      workspaceId: '17e76960-6fa5-4347-8144-ba23bda1f79e', endpointId: 'df7ad3c9-412a-41a0-97a8-09fd591bc241',
    }]);
    expect(() => parseNotebookDiscovery(JSON.stringify({ cells: [{ source: [path] }] }))).toThrow('No SQL endpoint paths');
  });

  it('preserves existing evidence and treats newly required tables as unchecked', () => {
    const existing = complete().tables;
    const result = reconcileTables('dbo.required\n dbo.added \ndbo.added\n', existing);
    expect(result).toHaveLength(2);
    expect(result[0]).toBe(existing[0]);
    expect(result[1].readiness).toBe('unknown');
    expect(() => reconcileTables(' \n', existing)).toThrow('at least one');
  });

  it('rejects malformed or duplicate evidence rather than treating it as success', () => {
    const plan = complete();
    expect(parsePlan(JSON.stringify(plan))).toEqual(plan);
    expect(() => parsePlan(JSON.stringify({ ...plan, version: 'latest' }))).toThrow('Invalid');
    expect(() => parsePlan(JSON.stringify({ ...plan, tables: [plan.tables[0], plan.tables[0]] }))).toThrow('duplicate');
    expect(() => parsePlan(JSON.stringify({ ...plan, pipelinesTested: 'yes' }))).toThrow('Invalid migration field');
    const legacy = { ...plan };
    delete legacy.kind;
    delete legacy.workspaceName;
    expect(parsePlan(JSON.stringify(legacy))).toEqual(legacy);
    expect(() => parsePlan(JSON.stringify({ ...plan, kind: 'other' }))).toThrow('Invalid registration type');
  });
});
