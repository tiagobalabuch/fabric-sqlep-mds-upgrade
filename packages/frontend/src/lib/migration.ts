export type Outcome = 'unknown' | 'pass' | 'fail';
export type SyncVersion = 'Unknown' | 'V1' | 'V2';
export type OperationState = 'Not submitted' | 'Running' | 'Unknown' | 'Failed' | 'Succeeded';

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
}

export interface MigrationEvent {
  at: string;
  action: string;
  detail: string;
  assessment?: AssessmentEventEvidence;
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
  { title: 'Review results', subtitle: 'Review the upgrade results', description: 'Inspect the outcome for each table.' },
  { title: 'Validate', subtitle: 'Validate synchronization and consumers', description: 'Recheck the version, then verify synchronization and consumers.' },
];

export const guideSteps = [
  { title: 'Prepare', subtitle: 'Prepare outside the app', description: 'Agree the migration plan through your change process before upgrading. These activities are guidance, not app workflow gates.',
    checklist: [
      'Record workspace and SQL endpoint IDs, concurrent writers and ingestion jobs, downstream consumers, and responsible owners. The upgrade targets the entire endpoint; no table selection is required.',
      'Agree the maintenance window, freshness target, observation period, and recovery approach before making changes.',
      'Confirm New metadata sync is ON in Workspace settings > Warehouse settings. Creation defaults do not migrate existing endpoints.',
      'Confirm upgrade availability, request requirements, active capacity, and required access. Synchronization monitoring requires workspace Contributor or higher and SQL endpoint access.',
    ] },
  steps[0], steps[1], steps[2], steps[4],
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
  const validated = upgraded && plan.version === 'V2' && plan.tables.length > 0
    && Date.parse(plan.versionCheckedAt) >= Date.parse(plan.submittedAt)
    && plan.tables.every(t => t.version === 'V2'
      && [t.synchronization, t.freshness, t.schema, t.consumers].every(v => v === 'pass'));
  return [baseline, preflight, upgraded, validated];
}

export function migrationStatus(plan: MigrationPlan) {
  if (plan.kind === 'workspace') return 'Workspace entry';
  if (plan.operation === 'Running') return 'Upgrade running';
  if (plan.operation === 'Unknown') return 'Investigate operation';
  if (migrationGates(plan)[3]) return 'Complete';
  if (plan.operation === 'Failed') return 'Remediation needed';
  if (plan.tables.some(t => t.readiness === 'fail' || t.synchronization === 'fail')) return 'Needs attention';
  if (plan.operation === 'Succeeded' && plan.tables.some(t => t.version !== 'V2')) return 'Partial / unresolved';
  if (migrationGates(plan)[2]) return 'Validation needed';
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
  const attention = ['Upgrade running', 'Investigate operation', 'Remediation needed', 'Needs attention', 'Partial / unresolved'].includes(workflowStatus);
  let label = 'Not assessed';
  if (attention) {
    label = `${currentVersion ? `${plan.version} - ` : ''}${plan.operation === 'Failed' ? 'Upgrade failed - remediation needed' : workflowStatus}`;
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
    label = plan.version === 'V1' ? 'V1 - Upgrade required' : gates[3] ? unsaved ? 'V2 - Validation not saved' : 'V2 - Verified' : 'V2 - Validation required';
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
    && tableStatuses.length >= (plan.preflightResult?.evaluatedTableCount ?? 0)
    && plan.tables.length === tableStatuses.length && plan.tables.every(table => names.has(table.name));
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
  type AssessmentAttempt, type MetadataSyncStatus, type MetadataSyncPreflight, type MetadataSyncUpgrade } from '@rayfin-app/shared';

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

