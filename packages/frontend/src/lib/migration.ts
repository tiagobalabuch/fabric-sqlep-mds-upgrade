export type Outcome = 'unknown' | 'pass' | 'fail';
export type SyncVersion = 'Unknown' | 'V1' | 'V2';
export type OperationState = 'Not submitted' | 'Running' | 'Unknown' | 'Failed' | 'Succeeded';

export const operatorCheckIds = ['tables', 'synchronization', 'freshness', 'consumers', 'acceptance', 'pipelines'] as const;
export type OperatorCheckId = typeof operatorCheckIds[number];
export interface OperatorCheck {
  id: OperatorCheckId;
  confirmed: boolean;
  evidence: string;
  notes: string;
  recordedAt: string;
  recordedBy: string;
}
export interface ValidationEvidence {
  workspaceId: string;
  endpointId: string;
  requestedAt: string;
  observedAt: string;
  operationId: string | null;
  tableNames: string[];
  checks: OperatorCheck[];
}

export interface TableEvidence {
  name: string;
  readiness: Outcome;
  version: SyncVersion;
  synchronization: Outcome;
  freshness: Outcome;
  schema: Outcome;
  consumers: Outcome;
  finding: string;
  evidence: string;
}

export interface MigrationPlan {
  kind?: 'endpoint' | 'workspace';
  mode?: 'manual' | 'auto';
  workspaceName?: string;
  workspaceId: string;
  endpointId: string;
  name: string;
  owner: string;
  maintenanceWindow: string;
  observationEnd: string;
  recovery: string;
  writers: string;
  consumers: string;
  freshnessTarget: string;
  workspaceSetting: boolean;
  permissionsConfirmed: boolean;
  preparationConfirmed?: boolean;
  readinessRequestedAt?: string;
  versionAttempt?: AssessmentAttempt;
  preflightAttempt?: AssessmentAttempt;
  upgradeAttempt?: AssessmentAttempt;
  migrationStatusResult?: MetadataSyncStatus;
  preflightResult?: MetadataSyncPreflight;
  upgradeResult?: MetadataSyncUpgrade;
  version: SyncVersion;
  versionCheckedAt: string;
  versionEvidence: string;
  tables: TableEvidence[];
  preflightAt: string;
  preflightEvidence: string;
  inventoryReconciled: boolean;
  operation: OperationState;
  operationMode: 'Asynchronous' | 'Synchronous';
  operationId: string;
  submittedAt: string;
  operationEvidence: string;
  pipelinesReviewed: boolean;
  pipelinesTested: boolean;
  acceptanceEvidence: string;
  validationEvidence?: ValidationEvidence[];
  preflightRecoveries?: PreflightRecovery[];
}

export interface PreflightRecovery {
  id: string;
  action: 'track' | 'close';
  attempt: AssessmentAttempt;
  operationId: string | null;
  recordedAt: string;
  recordedBy: string;
  note: string;
  confirmed: true;
}

export interface PreflightRecoveryInput {
  action: 'track' | 'close';
  operationId: string;
  note: string;
  confirmed: boolean;
}

export interface MigrationEvent {
  at: string;
  action: string;
  detail: string;
  assessment?: AssessmentEventEvidence;
  preflightRecovery?: PreflightRecovery;
}

export interface AssessmentEventEvidence {
  correlationId: string;
  phase: 'request' | 'result';
  attempt: AssessmentAttempt;
  version?: 'V1' | 'V2';
}

export interface DiscoveredEndpoint {
  workspaceId: string;
  endpointId: string;
}

export function parseNotebookDiscovery(text: string): DiscoveredEndpoint[] {
  const notebook: unknown = JSON.parse(text);
  if (!notebook || typeof notebook !== 'object' || !('cells' in notebook) || !Array.isArray(notebook.cells)) {
    throw new Error('Expected a Jupyter notebook with saved discovery output.');
  }
  const targets = new Map<string, DiscoveredEndpoint>();
  const guid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
  const pattern = new RegExp(`/workspaces/(${guid})/sqlEndpoints/(${guid})(?![0-9a-f-])`, 'gi');
  for (const cell of notebook.cells) {
    if (!cell || typeof cell !== 'object' || !('outputs' in cell) || !Array.isArray(cell.outputs)) continue;
    for (const output of cell.outputs) {
      if (!output || typeof output !== 'object') continue;
      const values: unknown[] = [];
      if ('text' in output) values.push(output.text);
      if ('data' in output && output.data && typeof output.data === 'object' && 'text/plain' in output.data) {
        values.push(output.data['text/plain']);
      }
      for (const value of values) {
        const content = typeof value === 'string' ? value : Array.isArray(value) && value.every(item => typeof item === 'string') ? value.join('') : '';
        for (const match of content.matchAll(pattern)) {
          const target = { workspaceId: match[1].toLowerCase(), endpointId: match[2].toLowerCase() };
          targets.set(`${target.workspaceId}/${target.endpointId}`, target);
        }
      }
    }
  }
  if (!targets.size) throw new Error('No SQL endpoint paths found in saved notebook output. Run discovery in Fabric, save the notebook with output, and import again.');
  if (targets.size > 500) throw new Error('Notebook discovery exceeds 500 endpoints. Narrow the discovery scope.');
  return [...targets.values()];
}

export const initialPlan: MigrationPlan = {
  kind: 'endpoint', mode: 'manual', workspaceName: '', workspaceId: '',
  endpointId: '', name: '', owner: '', maintenanceWindow: '', observationEnd: '',
  recovery: '', writers: '', consumers: '', freshnessTarget: '',
  workspaceSetting: false, permissionsConfirmed: false,
  version: 'Unknown', versionCheckedAt: '', versionEvidence: '', tables: [],
  preflightAt: '', preflightEvidence: '', inventoryReconciled: false,
  operation: 'Not submitted', operationMode: 'Asynchronous', operationId: '', submittedAt: '', operationEvidence: '',
  pipelinesReviewed: false, pipelinesTested: false, acceptanceEvidence: '',
};

export const steps = [
  { title: 'Check version', subtitle: 'Check the current sync version', description: 'Identify the current metadata sync version.' },
  { title: 'Run preflight', subtitle: 'Assess the endpoint', description: 'Check readiness and blockers without changing data.' },
  { title: 'Run upgrade', subtitle: 'Upgrade this endpoint', description: 'Start the metadata sync upgrade.' },
  { title: 'Migration results', subtitle: 'Review the technical outcome', description: 'Review automatic endpoint verification and table outcomes. Operational follow-up is optional.' },
];

export const guideSteps = [
  { title: 'Prepare', subtitle: 'Prepare outside the app', description: 'Agree the migration plan through your change process before upgrading. These activities are guidance, not app workflow gates.',
    checklist: [
      'Record workspace and SQL endpoint IDs, concurrent writers and ingestion jobs, downstream consumers, and responsible owners. The upgrade targets the entire endpoint; no table selection is required.',
      'Agree the maintenance window, freshness target, observation period, and recovery approach before making changes.',
      'Confirm New metadata sync is ON in Workspace settings > Warehouse settings. Creation defaults do not migrate existing endpoints.',
      'Confirm upgrade availability, request requirements, active capacity, and required access. Synchronization monitoring requires workspace Contributor or higher and SQL endpoint access.',
    ] },
  steps[0], steps[1], steps[2],
  { title: 'Operational follow-up', subtitle: 'Check synchronization and consumers outside the app', description: 'Recommended before organizational cutover, separate from technical migration completion.' },
  { title: 'Update pipelines', subtitle: 'Review pipelines after validation', description: 'Pipeline changes and organizational acceptance remain outside the app. Endpoint workflow completion does not certify these activities.',
    checklist: [
      'Review dependencies, including other workspaces, only after the endpoint and all table results pass validation.',
      'Remove unnecessary routine blanket metadata refresh calls only for successfully upgraded tables. Preserve unrelated activities and resolve failures affecting legacy tables.',
      'If explicit refresh is still required, target the relevant tables using the supported tables request-body parameter and the current API schema.',
      'Rerun each affected pipeline end to end, repeat freshness and consumer checks, and observe the agreed period. If no pipelines exist, record that in your change process.',
      'Investigate failed checks and repeat validation before organizational acceptance; retain evidence, recovery procedures, and the acceptance owner.',
    ] },
];

export function isGuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export function sameAssessmentAttempt(a?: AssessmentAttempt, b?: AssessmentAttempt): boolean {
  return Boolean(a && b && ([
    'kind', 'workspaceId', 'endpointId', 'requestedAt', 'observedAt', 'state', 'httpStatus',
    'requestId', 'operationId', 'retryAfterSeconds', 'message',
  ] as const).every(key => a[key] === b[key]));
}

export function closedPreflightRecovery(plan: MigrationPlan): PreflightRecovery | undefined {
  if (plan.kind === 'workspace' || plan.preflightAttempt?.workspaceId.toLowerCase() !== plan.workspaceId.toLowerCase()
    || plan.preflightAttempt?.endpointId.toLowerCase() !== plan.endpointId.toLowerCase()) return;
  return plan.preflightRecoveries?.find(entry => entry.action === 'close' && sameAssessmentAttempt(entry.attempt, plan.preflightAttempt));
}

export function hasUnresolvedUpgrade(plan: MigrationPlan): boolean {
  return ['Running', 'Unknown'].includes(upgradeOperationState(plan))
    || ['Pending', 'Unknown', 'Unmapped'].includes(plan.upgradeAttempt?.state ?? '')
    || Boolean(plan.migrationStatusResult?.itemMigrationDirection);
}

export function assessmentNeedsTracking(plan: MigrationPlan, kind: AssessmentKind): boolean {
  const attempt = kind === 'version' ? plan.versionAttempt : kind === 'preflight' ? plan.preflightAttempt : plan.upgradeAttempt;
  if (kind === 'preflight') return Boolean(attempt?.operationId && ['Pending', 'Unknown', 'Unmapped'].includes(attempt.state));
  return attempt?.state === 'Pending' || kind !== 'version' && (
    attempt?.state === 'Unknown'
    || attempt?.state === 'Unmapped' && (kind === 'upgrade' || Boolean(attempt.operationId))
    || kind === 'upgrade' && attempt?.state === 'Succeeded' && Boolean(plan.upgradeResult
      && metadataSyncMigrationOutcome(plan.upgradeResult.itemMigrationStatus) === 'Unknown'));
}

export function untrackedPreflightAttempt(plan: MigrationPlan): AssessmentAttempt | undefined {
  const attempt = plan.preflightAttempt;
  return attempt && !attempt.operationId && ['Pending', 'Unknown', 'Unmapped'].includes(attempt.state) ? attempt : undefined;
}

export function canRecoverPreflight(plan: MigrationPlan): boolean {
  const attempt = plan.preflightAttempt;
  return Boolean(plan.kind !== 'workspace' && isGuid(plan.workspaceId) && isGuid(plan.endpointId)
    && attempt?.kind === 'preflight' && attempt.state === 'Unknown' && !attempt.operationId
    && attempt.workspaceId.toLowerCase() === plan.workspaceId.toLowerCase()
    && attempt.endpointId.toLowerCase() === plan.endpointId.toLowerCase()
    && !hasUnresolvedUpgrade(plan) && !closedPreflightRecovery(plan)
    && (plan.preflightRecoveries?.length ?? 0) < 50);
}

export function parsePreflightRecovery(value: unknown): PreflightRecovery {
  if (!value || typeof value !== 'object' || !('id' in value) || typeof value.id !== 'string' || !isGuid(value.id)
    || !('action' in value) || (value.action !== 'track' && value.action !== 'close')
    || !('attempt' in value) || !('operationId' in value)
    || !('recordedAt' in value) || typeof value.recordedAt !== 'string' || !validDate(value.recordedAt)
    || !('recordedBy' in value) || typeof value.recordedBy !== 'string' || !value.recordedBy.trim() || value.recordedBy.length > 200
    || !('note' in value) || typeof value.note !== 'string' || !value.note.trim() || value.note.length > 1000
    || !('confirmed' in value) || value.confirmed !== true) throw new Error('Invalid preflight recovery evidence.');
  assertAssessmentAttempt(value.attempt);
  const a = value.attempt;
  if (a.kind !== 'preflight' || a.state !== 'Unknown' || a.operationId !== null
    || Date.parse(value.recordedAt) < Date.parse(a.observedAt)
    || (value.action === 'close' ? value.operationId !== null : typeof value.operationId !== 'string' || !isGuid(value.operationId))) {
    throw new Error('Invalid preflight recovery scope or operation reference.');
  }
  return {
    id: value.id, action: value.action,
    attempt: { kind: a.kind, workspaceId: a.workspaceId, endpointId: a.endpointId,
      requestedAt: a.requestedAt, observedAt: a.observedAt, state: a.state, httpStatus: a.httpStatus,
      requestId: a.requestId, operationId: a.operationId, retryAfterSeconds: a.retryAfterSeconds, message: a.message },
    operationId: typeof value.operationId === 'string' ? value.operationId.toLowerCase() : null,
    recordedAt: value.recordedAt, recordedBy: value.recordedBy, note: value.note, confirmed: true,
  };
}

export function recordPreflightRecovery(plan: MigrationPlan, expected: AssessmentAttempt, input: PreflightRecoveryInput,
  recordedBy: string, recordedAt: string): { plan: MigrationPlan; recovery: PreflightRecovery } {
  if (!sameAssessmentAttempt(plan.preflightAttempt, expected) || !canRecoverPreflight(plan)) {
    throw new Error('This preflight changed or cannot be recovered here. Reload the item and review its current operation.');
  }
  if (!input.confirmed || (input.action === 'close' && input.operationId.trim())) {
    throw new Error('Confirm the recovery acknowledgement. Closing an attempt cannot attach an operation ID.');
  }
  const recovery = parsePreflightRecovery({ id: crypto.randomUUID(), action: input.action, attempt: expected,
    operationId: input.action === 'track' ? input.operationId.trim() : null,
    recordedAt, recordedBy, note: input.note.trim(), confirmed: input.confirmed });
  return { recovery, plan: { ...plan, readinessRequestedAt: undefined,
    preflightAttempt: recovery.action === 'track' ? { ...expected, operationId: recovery.operationId } : plan.preflightAttempt,
    preflightRecoveries: [...(plan.preflightRecoveries ?? []), recovery] } };
}

export function canRegister(plan: MigrationPlan) {
  const identifier = plan.kind === 'workspace' ? plan.workspaceId : plan.endpointId;
  return Boolean((plan.name.trim() || identifier) && plan.name.length <= 200
    && (!plan.workspaceId || isGuid(plan.workspaceId)) && (!plan.endpointId || isGuid(plan.endpointId))
    && (plan.workspaceName?.length ?? 0) <= 200
    && (plan.kind !== 'workspace' || !plan.endpointId));
}

function validDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value) && Number.isFinite(Date.parse(value));
}

export function migrationGates(plan: MigrationPlan, now = Date.now()): boolean[] {
  const baseline = Boolean(plan.kind !== 'workspace' && isGuid(plan.workspaceId) && isGuid(plan.endpointId) && plan.version !== 'Unknown'
    && (!plan.versionAttempt || plan.versionAttempt.state === 'Succeeded')
    && validDate(plan.versionCheckedAt) && Date.parse(plan.versionCheckedAt) <= now && plan.versionEvidence.trim());
  const preflight = baseline && validDate(plan.preflightAt)
    && (!plan.preflightAttempt || plan.preflightAttempt.state === 'Succeeded')
    && Date.parse(plan.preflightAt) <= now && Boolean(plan.preflightEvidence.trim())
    && (plan.preflightResult ? plan.preflightResult.evaluatedTableCount > 0
      && plan.preflightResult.eligibleTableCount === plan.preflightResult.evaluatedTableCount && !plan.preflightResult.blockers.length
      : plan.inventoryReconciled && plan.tables.length > 0 && plan.tables.every(t => t.readiness === 'pass' && t.evidence.trim()));
  const upgraded = preflight && plan.operation === 'Succeeded'
    && (plan.operationMode === 'Synchronous' || isGuid(plan.operationId)) && validDate(plan.submittedAt)
    && Date.parse(plan.submittedAt) <= now
    && Boolean(plan.operationEvidence.trim())
    && Date.parse(plan.submittedAt) >= Date.parse(plan.preflightAt);
  return [baseline, preflight, upgraded, technicalMigrationState(plan, now) === 'complete'];
}

export function migrationStatus(plan: MigrationPlan) {
  if (plan.kind === 'workspace') return 'Workspace entry';
  const state = technicalMigrationState(plan);
  if (state === 'running') return 'Migration in progress';
  if (state === 'complete') return 'Migration complete';
  if (state === 'partial') return 'Migration partial';
  if (state === 'failed') return 'Migration failed';
  if (state === 'unconfirmed') return 'Outcome not confirmed';
  if (plan.version === 'V2') return 'Table outcomes not confirmed';
  if (plan.tables.some(t => t.readiness === 'fail')) return 'Needs attention';
  if (migrationGates(plan)[1]) return 'Ready for upgrade';
  if (!isGuid(plan.workspaceId) || !isGuid(plan.endpointId)) return 'Identifiers needed for migration';
  return 'Assessment needed';
}

export type V1Assessment = 'ready' | 'blocked' | 'unassessed' | 'inconclusive';
export const v1AssessmentLabels: Record<V1Assessment, string> = {
  ready: 'Preflight ready', blocked: 'Blocked', unassessed: 'Preflight not run', inconclusive: 'Inconclusive',
};
export function v1Assessment(plan: MigrationPlan): V1Assessment {
  if (!plan.preflightAttempt && !plan.preflightEvidence) return 'unassessed';
  if (plan.preflightAttempt?.state !== 'Succeeded' || (!plan.preflightResult && (!plan.inventoryReconciled || !plan.tables.length))
    || !validDate(plan.preflightAt) || Date.parse(plan.preflightAt) > Date.now() || !plan.preflightEvidence.trim()
    || plan.preflightAttempt.workspaceId.toLowerCase() !== plan.workspaceId.toLowerCase()
    || plan.preflightAttempt.endpointId.toLowerCase() !== plan.endpointId.toLowerCase()) return 'inconclusive';
  if (plan.preflightResult?.blockers.length || plan.tables.some(table => table.readiness === 'fail')) return 'blocked';
  return plan.operation === 'Not submitted' && migrationGates(plan)[1] ? 'ready' : 'inconclusive';
}

export function endpointStatus(plan: MigrationPlan, preflight = false, unsaved = false) {
  const gates = migrationGates(plan);
  const currentVersion = gates[0] && plan.versionAttempt?.state === 'Succeeded';
  const workflowStatus = migrationStatus(plan);
  const attention = ['Migration in progress', 'Outcome not confirmed', 'Migration failed', 'Needs attention', 'Migration partial'].includes(workflowStatus);
  let label = 'Not assessed';
  if (attention) {
    label = `${currentVersion ? `${plan.version} - ` : ''}${workflowStatus}`;
  } else if (preflight) {
    const attempt = plan.preflightAttempt;
    const assessment = attempt?.state === 'Pending' ? 'Assessment in progress'
      : attempt?.state === 'Unknown' ? 'Assessment outcome unknown'
      : attempt?.state === 'Unavailable' ? 'Preflight API unavailable'
      : attempt?.state === 'Failed' ? 'Preflight check failed'
      : attempt?.state === 'Unmapped' ? 'Assessment not verified'
      : plan.preflightEvidence ? gates[1] && !unsaved ? 'Preflight reviewed' : 'Review assessment' : 'Assessment needed';
    label = `${currentVersion ? `${plan.version} - ` : ''}${assessment}`;
  } else if (currentVersion) {
    label = plan.version === 'V1' ? 'V1 - Upgrade required' : gates[3] ? unsaved ? 'V2 - Results not saved' : 'V2 - Migration complete' : 'V2 - Table outcomes not confirmed';
  } else if (plan.versionAttempt) {
    label = plan.versionAttempt.state === 'Pending' ? 'Checking version'
      : plan.versionAttempt.state === 'Unavailable' ? 'Version API unavailable'
      : plan.versionAttempt.state === 'Failed' ? 'Version check failed' : 'Version not verified';
  } else if (plan.version !== 'Unknown') {
    label = `${plan.version} - Recorded, not verified`;
  }
  return {
    label, version: currentVersion ? plan.version : null, verified: Boolean(currentVersion && gates[3] && !unsaved),
    attention: attention || Boolean(plan.versionAttempt && ['Failed', 'Unavailable', 'Unknown', 'Unmapped'].includes(plan.versionAttempt.state)),
  };
}

export function newTable(name: string): TableEvidence {
  return { name, readiness: 'unknown', version: 'Unknown', synchronization: 'unknown',
    freshness: 'unknown', schema: 'unknown', consumers: 'unknown', finding: '', evidence: '' };
}

export function reconcileTables(text: string, previous: TableEvidence[]): TableEvidence[] {
  const names = [...new Set(text.split(/\r?\n/).map(v => v.trim()).filter(Boolean))];
  if (!names.length) throw new Error('Enter at least one required table, one schema-qualified name per line.');
  if (names.length > metadataSyncTableLimit) throw new Error('Use at most 5,000 required tables per migration record.');
  if (names.some(name => name.length > metadataSyncTableNameLimit)) throw new Error(`Table names must not exceed ${metadataSyncTableNameLimit} characters.`);
  return names.map(name => previous.find(t => t.name === name) ?? newTable(name));
}

export function updateTableInventory(plan: MigrationPlan, text: string): MigrationPlan {
  const names = text.split(/\r?\n/).map(value => value.trim()).filter(Boolean).join('\n');
  if (names === plan.tables.map(table => table.name).join('\n')) return plan;
  return { ...plan, tables: names ? reconcileTables(text, plan.tables) : [], inventoryReconciled: false,
    preflightAt: '', preflightEvidence: '',
    preflightAttempt: plan.preflightAttempt && ['Pending', 'Unknown'].includes(plan.preflightAttempt.state) ? plan.preflightAttempt : undefined };
}

export function parsePlan(value: string): MigrationPlan {
  const parsed: unknown = JSON.parse(value);
  assertPlan(parsed);
  return { ...parsed, operation: upgradeOperationState(parsed) };
}

export function upgradeOperationState(plan: MigrationPlan): OperationState {
  if (plan.upgradeAttempt?.state !== 'Succeeded' || !plan.upgradeResult) return plan.operation;
  const outcome = metadataSyncMigrationOutcome(plan.upgradeResult.itemMigrationStatus);
  return outcome === 'Succeeded' ? 'Succeeded' : outcome === 'Unknown' ? 'Unknown' : 'Failed';
}

export function upgradeResultsComplete(plan: MigrationPlan): boolean {
  if (plan.upgradeAttempt?.state !== 'Succeeded' || !plan.upgradeResult) return false;
  const { tableStatuses, itemMigrationStatus } = plan.upgradeResult;
  const names = new Set(tableStatuses.map(metadataSyncTableName));
  return metadataSyncMigrationOutcome(itemMigrationStatus) !== 'Unknown'
    && tableStatuses.length > 0 && tableStatuses.every(table => table.syncArchitectureVersion !== 'Unknown')
    && names.size === tableStatuses.length && new Set(plan.tables.map(table => table.name)).size === plan.tables.length
    && tableStatuses.length >= (plan.preflightResult?.evaluatedTableCount ?? 0)
    && plan.tables.length === tableStatuses.length && plan.tables.every(table => names.has(table.name));
}

export function technicalMigrationState(plan: MigrationPlan, now = Date.now()): 'not-started' | 'running' | 'unconfirmed' | 'complete' | 'partial' | 'failed' {
  if (plan.kind === 'workspace') return 'not-started';
  const attempt = plan.upgradeAttempt;
  if (attempt?.state === 'Pending' || upgradeOperationState(plan) === 'Running'
    || plan.versionAttempt?.state === 'Succeeded' && plan.migrationStatusResult?.itemMigrationDirection) return 'running';
  if (!attempt && !plan.upgradeResult && plan.operation === 'Not submitted') return 'not-started';
  const response = plan.upgradeResult;
  const version = plan.versionAttempt;
  const belongs = (value: AssessmentAttempt) => isGuid(plan.workspaceId) && isGuid(plan.endpointId)
    && value.workspaceId.toLowerCase() === plan.workspaceId.toLowerCase() && value.endpointId.toLowerCase() === plan.endpointId.toLowerCase();
  if (!attempt || attempt.state !== 'Succeeded' || !response || !belongs(attempt) || attempt.kind !== 'upgrade'
    || !validDate(attempt.requestedAt) || !validDate(attempt.observedAt)
    || Date.parse(attempt.requestedAt) > Date.parse(attempt.observedAt) || Date.parse(attempt.observedAt) > now
    || !version || version.state !== 'Succeeded' || version.kind !== 'version' || !belongs(version)
    || !validDate(version.requestedAt) || !validDate(version.observedAt) || !validDate(plan.versionCheckedAt)
    || Date.parse(version.requestedAt) < Date.parse(attempt.observedAt)
    || Date.parse(version.requestedAt) > Date.parse(version.observedAt) || Date.parse(version.observedAt) > now
    || Date.parse(plan.versionCheckedAt) !== Date.parse(version.observedAt) || !plan.versionEvidence.trim() || plan.version === 'Unknown') return 'unconfirmed';
  const outcome = metadataSyncMigrationOutcome(response.itemMigrationStatus);
  if (outcome === 'Unknown' || plan.migrationStatusResult && plan.migrationStatusResult.syncArchitectureVersion !== plan.version) return 'unconfirmed';
  const rows = response.tableStatuses;
  const passing = rows.filter(table => table.syncArchitectureVersion === 'V2' && !table.error);
  if (plan.version === 'V1') {
    if (passing.length) return 'unconfirmed';
    return outcome === 'Failed' || rows.some(table => table.error || table.syncArchitectureVersion === 'V1') ? 'failed' : 'unconfirmed';
  }
  if (!rows.length) return 'unconfirmed';
  if (!upgradeResultsComplete(plan) || passing.length !== rows.length || plan.migrationStatusResult?.tableFailures.length) return 'partial';
  return outcome === 'Succeeded' ? 'complete' : 'unconfirmed';
}

export function postUpgradeVersionAttempt(plan: MigrationPlan): boolean {
  return Boolean(plan.upgradeAttempt?.state === 'Succeeded' && plan.upgradeResult
    && metadataSyncMigrationOutcome(plan.upgradeResult.itemMigrationStatus) !== 'Unknown'
    && plan.versionAttempt && Date.parse(plan.versionAttempt.requestedAt) >= Date.parse(plan.upgradeAttempt.observedAt));
}

export function automaticAssessment(plan: MigrationPlan): { kind: 'version' | 'preflight'; retryAt: number; key: string } | undefined {
  if (plan.kind === 'workspace' || !isGuid(plan.workspaceId) || !isGuid(plan.endpointId)
    || ['Running', 'Unknown'].includes(upgradeOperationState(plan)) || plan.upgradeAttempt?.state === 'Pending') return;
  const retryAt = (attempt?: AssessmentAttempt) => attempt ? Date.parse(attempt.observedAt) + (attempt.retryAfterSeconds ?? 0) * 1000 : 0;
  if (plan.upgradeAttempt?.state === 'Succeeded' && plan.upgradeResult
    && metadataSyncMigrationOutcome(plan.upgradeResult.itemMigrationStatus) !== 'Unknown' && !postUpgradeVersionAttempt(plan)
    && plan.versionAttempt?.state !== 'Pending') {
    return { kind: 'version', retryAt: Math.max(retryAt(plan.upgradeAttempt), retryAt(plan.versionAttempt)),
      key: `upgrade/${plan.workspaceId}/${plan.endpointId}/${plan.upgradeAttempt.requestedAt}/${plan.upgradeAttempt.observedAt}` };
  }
  if (plan.readinessRequestedAt && plan.versionAttempt?.state === 'Succeeded'
    && Date.parse(plan.versionAttempt.requestedAt) >= Date.parse(plan.readinessRequestedAt)
    && !plan.migrationStatusResult?.itemMigrationDirection
    && !['Pending', 'Unknown'].includes(plan.preflightAttempt?.state ?? '')
    && !(plan.preflightAttempt?.state === 'Unmapped' && plan.preflightAttempt.operationId)
    && (!plan.preflightAttempt || Date.parse(plan.preflightAttempt.requestedAt) < Date.parse(plan.readinessRequestedAt))) {
    return { kind: 'preflight', retryAt: Math.max(retryAt(plan.versionAttempt), retryAt(plan.preflightAttempt)),
      key: `readiness/${plan.workspaceId}/${plan.endpointId}/${plan.readinessRequestedAt}` };
  }
  return undefined;
}

function assertPlan(parsed: unknown): asserts parsed is MigrationPlan {
  if (!parsed || typeof parsed !== 'object') throw new Error('Migration record is not an object.');
  const object = parsed as Record<string, unknown>;
  for (const [key, expected] of Object.entries(initialPlan)) {
    if ((key === 'kind' || key === 'mode' || key === 'workspaceName') && object[key] === undefined) continue;
    if (key !== 'tables' && typeof object[key] !== typeof expected) throw new Error(`Invalid migration field: ${key}.`);
  }
  if (object.kind !== undefined && object.kind !== 'workspace' && object.kind !== 'endpoint') throw new Error('Invalid registration type.');
  if (object.mode !== undefined && object.mode !== 'manual' && object.mode !== 'auto') throw new Error('Invalid inventory mode.');
  if (object.preparationConfirmed !== undefined && typeof object.preparationConfirmed !== 'boolean') throw new Error('Invalid preparation confirmation.');
  if (object.readinessRequestedAt !== undefined && (typeof object.readinessRequestedAt !== 'string' || !validDate(object.readinessRequestedAt))) {
    throw new Error('Invalid readiness request timestamp.');
  }
  for (const [key, kind] of [['versionAttempt', 'version'], ['preflightAttempt', 'preflight'], ['upgradeAttempt', 'upgrade']] as const) {
    if (object[key] !== undefined) {
      assertAssessmentAttempt(object[key]);
      if (object[key].kind !== kind || object[key].workspaceId.toLowerCase() !== String(object.workspaceId).toLowerCase()
        || object[key].endpointId.toLowerCase() !== String(object.endpointId).toLowerCase()) {
        throw new Error('Assessment attempt does not belong to this endpoint.');
      }
    }
  }
  if (object.migrationStatusResult !== undefined) mapVersion(object.migrationStatusResult);
  if (object.preflightResult !== undefined) mapPreflight(object.preflightResult);
  if (object.upgradeResult !== undefined) mapUpgrade(object.upgradeResult);
  if (object.validationEvidence !== undefined) assertValidationEvidence(object.validationEvidence);
  if (object.preflightRecoveries !== undefined) {
    if (!Array.isArray(object.preflightRecoveries) || object.preflightRecoveries.length > 50) throw new Error('Invalid preflight recovery history.');
    const recoveries = object.preflightRecoveries.map(parsePreflightRecovery);
    if (new Set(recoveries.map(entry => entry.id)).size !== recoveries.length
      || recoveries.some((entry, index) => entry.attempt.workspaceId.toLowerCase() !== String(object.workspaceId).toLowerCase()
        || entry.attempt.endpointId.toLowerCase() !== String(object.endpointId).toLowerCase()
        || recoveries.slice(0, index).some(previous => sameAssessmentAttempt(previous.attempt, entry.attempt)))) {
      throw new Error('Duplicate or mismatched preflight recovery evidence.');
    }
    object.preflightRecoveries = recoveries;
  }
  if (!Array.isArray(object.tables) || object.tables.length > metadataSyncTableLimit) throw new Error('Invalid table inventory.');
  const outcomes = ['unknown', 'pass', 'fail'];
  const versions = ['Unknown', 'V1', 'V2'];
  if (!versions.includes(String(object.version))
    || !['Asynchronous', 'Synchronous'].includes(String(object.operationMode))
    || !['Not submitted', 'Running', 'Unknown', 'Failed', 'Succeeded'].includes(String(object.operation))) {
    throw new Error('Invalid endpoint version or operation state.');
  }
  const names = new Set<string>();
  for (const item of object.tables) {
    if (!item || typeof item !== 'object') throw new Error('Invalid table evidence.');
    const table = item as Record<string, unknown>;
    if (typeof table.name !== 'string' || !table.name.trim() || names.has(table.name)
      || typeof table.finding !== 'string' || typeof table.evidence !== 'string'
      || !versions.includes(String(table.version))
      || !['readiness', 'synchronization', 'freshness', 'schema', 'consumers'].every(k => outcomes.includes(String(table[k])))) {
      throw new Error('Invalid or duplicate table evidence.');
    }
    names.add(table.name);
  }
}
import { assertAssessmentAttempt, mapPreflight, mapUpgrade, mapVersion, metadataSyncMigrationOutcome, metadataSyncTableLimit, metadataSyncTableName, metadataSyncTableNameLimit,
  type AssessmentAttempt, type AssessmentKind, type MetadataSyncStatus, type MetadataSyncPreflight, type MetadataSyncUpgrade } from '@rayfin-app/shared';

export function upgradeBlockers(plan: MigrationPlan): string[] {
  const reasons: string[] = [];
  const gates = migrationGates(plan);
  if (!gates[0] || plan.versionAttempt?.state !== 'Succeeded') reasons.push('Run a successful current version check.');
  if (!gates[1] || plan.preflightAttempt?.state !== 'Succeeded' || !plan.preflightResult) {
    reasons.push(plan.preflightResult?.blockers.length ? 'Resolve preflight blockers and rerun preflight.'
      : plan.preflightResult?.evaluatedTableCount === 0 ? 'Preflight evaluated no tables; readiness is not established.'
        : 'Run a successful preflight with all evaluated tables eligible.');
  }
  if (plan.preflightResult && plan.preflightResult.evaluatedTableCount > metadataSyncTableLimit) reasons.push("This endpoint exceeds the app's 5,000-table evidence limit. Use the supported external workflow.");
  if (plan.preflightResult && plan.preflightResult.evaluatedTableCount < plan.tables.length) reasons.push('Preflight evaluated fewer tables than the saved inventory. Reconcile missing coverage.');
  if (plan.migrationStatusResult?.itemMigrationDirection) reasons.push('Fabric reports an active migration. Track it before another submission.');
  const operation = upgradeOperationState(plan);
  if (operation === 'Running' || plan.upgradeAttempt?.state === 'Pending') reasons.push('The saved upgrade is still in progress. Check its progress; do not resubmit.');
  if (operation === 'Unknown' || ['Unknown', 'Unmapped'].includes(plan.upgradeAttempt?.state ?? '')) reasons.push('The saved upgrade outcome is uncertain. Verify its result before another submission.');
  if (plan.upgradeAttempt && !(Date.parse(plan.preflightAt) >= Date.parse(plan.upgradeAttempt.observedAt))) reasons.push('A new successful preflight is required after the last upgrade attempt.');
  if (plan.upgradeResult && metadataSyncMigrationOutcome(plan.upgradeResult.itemMigrationStatus) === 'Succeeded') reasons.push('A successful upgrade result is already recorded. Review table results and validate instead of resubmitting.');
  if (plan.upgradeResult?.tableStatuses.some(table => table.syncArchitectureVersion === 'Unknown')) reasons.push('Some table migration outcomes are unresolved. Verify them before another submission.');
  return reasons;
}

export function canUpgrade(plan: MigrationPlan) {
  return upgradeBlockers(plan).length === 0;
}

function assertValidationEvidence(value: unknown): asserts value is ValidationEvidence[] {
  if (!Array.isArray(value) || value.length > 50) throw new Error('Invalid validation evidence history.');
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') throw new Error('Invalid validation evidence scope.');
    const scope = entry as Record<string, unknown>;
    if (typeof scope.workspaceId !== 'string' || !isGuid(scope.workspaceId)
      || typeof scope.endpointId !== 'string' || !isGuid(scope.endpointId)
      || typeof scope.requestedAt !== 'string' || !validDate(scope.requestedAt)
      || typeof scope.observedAt !== 'string' || !validDate(scope.observedAt)
      || Date.parse(scope.observedAt) < Date.parse(scope.requestedAt)
      || scope.operationId !== null && (typeof scope.operationId !== 'string' || !isGuid(scope.operationId))
      || !Array.isArray(scope.tableNames) || !scope.tableNames.length || scope.tableNames.length > metadataSyncTableLimit
      || scope.tableNames.some(name => typeof name !== 'string' || !name.trim() || name.length > metadataSyncTableNameLimit)
      || new Set(scope.tableNames).size !== scope.tableNames.length
      || !Array.isArray(scope.checks) || scope.checks.length > operatorCheckIds.length) throw new Error('Invalid validation evidence scope.');
    const ids = new Set<string>();
    for (const value of scope.checks) {
      if (!value || typeof value !== 'object') throw new Error('Invalid operator confirmation.');
      const check = value as Record<string, unknown>;
      if (!operatorCheckIds.some(id => id === check.id) || typeof check.id !== 'string' || ids.has(check.id)
        || typeof check.confirmed !== 'boolean' || typeof check.evidence !== 'string' || check.evidence.length > 2000
        || check.confirmed && !check.evidence.trim()
        || typeof check.notes !== 'string' || check.notes.length > 1000
        || typeof check.recordedAt !== 'string' || !validDate(check.recordedAt)
        || Date.parse(check.recordedAt) < Date.parse(scope.observedAt)
        || Date.parse(check.recordedAt) > Date.now()
        || typeof check.recordedBy !== 'string' || !check.recordedBy.trim() || check.recordedBy.length > 200) {
        throw new Error('Invalid operator confirmation.');
      }
      ids.add(check.id);
    }
  }
}

export function validationState(plan: MigrationPlan, now = Date.now()) {
  const attempt = plan.upgradeAttempt;
  const names = new Set(plan.tables.map(table => table.name));
  const scope = plan.validationEvidence?.slice().reverse().find(entry => Boolean(attempt
    && entry.workspaceId.toLowerCase() === plan.workspaceId.toLowerCase()
    && entry.endpointId.toLowerCase() === plan.endpointId.toLowerCase()
    && entry.requestedAt === attempt.requestedAt && entry.observedAt === attempt.observedAt
    && entry.operationId?.toLowerCase() === attempt.operationId?.toLowerCase()
    && entry.tableNames.length === names.size && entry.tableNames.every(name => names.has(name))));
  const complete = Boolean(upgradeResultsComplete(plan) && plan.upgradeResult
    && metadataSyncMigrationOutcome(plan.upgradeResult.itemMigrationStatus) === 'Succeeded'
    && plan.upgradeResult.tableStatuses.every(table => table.syncArchitectureVersion === 'V2' && !table.error));
  const versionConfirmed = Boolean(complete && attempt && plan.versionAttempt?.state === 'Succeeded' && plan.version === 'V2'
    && validDate(plan.versionCheckedAt) && Date.parse(plan.versionCheckedAt) >= Date.parse(attempt.observedAt)
    && Date.parse(plan.versionCheckedAt) <= now && !plan.migrationStatusResult?.itemMigrationDirection
    && !plan.migrationStatusResult?.tableFailures.length);
  const checks = scope?.checks ?? [];
  const confirmed = (id: OperatorCheckId) => Boolean(complete && (id === 'tables' || versionConfirmed)
    && checks.some(check => check.id === id && check.confirmed && Date.parse(check.recordedAt) <= now));
  const manualCount = operatorCheckIds.slice(0, 4).filter(confirmed).length;
  const acceptanceRecorded = versionConfirmed && manualCount === 4 && confirmed('acceptance');
  return { complete, versionConfirmed, scope, checks, manualCount, acceptanceRecorded,
    pipelineRecorded: acceptanceRecorded && confirmed('pipelines') };
}

export function recordOperatorValidation(plan: MigrationPlan, id: OperatorCheckId, confirmed: boolean,
  evidence: string, notes: string, recordedBy: string, at = new Date().toISOString()): MigrationPlan {
  const state = validationState(plan);
  const attempt = plan.upgradeAttempt;
  if (!attempt || !state.complete) throw new Error('Successful complete V2 table results are required before recording validation.');
  if (confirmed && id !== 'tables' && !state.versionConfirmed) throw new Error('Recheck V2 after the upgrade before confirming this check.');
  if (confirmed && id === 'acceptance' && state.manualCount !== 4) throw new Error('Complete all four operator checks before recording external acceptance.');
  if (confirmed && id === 'pipelines' && !state.acceptanceRecorded) throw new Error('Record external acceptance before confirming pipeline work.');
  const check: OperatorCheck = { id, confirmed, evidence: evidence.trim(), notes: notes.trim(), recordedBy, recordedAt: at };
  // Changing prerequisites invalidates dependent endorsements, not the API evidence.
  const checks = state.checks.filter(existing => existing.id !== id
    && (id === 'pipelines' || existing.id !== 'pipelines')
    && (id === 'acceptance' || id === 'pipelines' || existing.id !== 'acceptance'));
  const scope: ValidationEvidence = { workspaceId: plan.workspaceId, endpointId: plan.endpointId,
    requestedAt: attempt.requestedAt, observedAt: attempt.observedAt, operationId: attempt.operationId,
    tableNames: plan.tables.map(table => table.name), checks: [...checks, check] };
  const history = [...(plan.validationEvidence ?? []).filter(entry => entry !== state.scope), scope];
  assertValidationEvidence(history);
  return { ...plan, validationEvidence: history };
}

