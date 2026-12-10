import type { DiscoveryError, DiscoveryIssue, DiscoveryRun } from '@rayfin-app/shared';
import type { DiscoverySnapshot } from '@/services/fabric-discovery';
import { discoveryError } from '@/services/fabric-discovery';

export function discoveryRunTitle(scope: string) {
  return scope === 'environment' ? 'Environment discovery' : scope === 'workspace' ? 'Workspace lookup'
    : scope === 'endpoint' ? 'SQL endpoint lookup' : `Discovery (${scope})`;
}

export function discoveryRunReason(run: DiscoveryRun): string {
  // Only shorten the app's complete saved format; keep unfamiliar messages intact.
  const summary = run.status === 'Partial' && /^(\d+) workspace failures; (\d+) capacity issues; (domain metadata unavailable|no domain lookup errors)\. Some observations are incomplete\. Previous inventory was retained\.$/.exec(run.message);
  if (summary && Number(summary[1]) === run.workspaceFailures) {
    const reasons: string[] = [];
    if (run.workspaceFailures) reasons.push(`${run.workspaceFailures} workspace scan${run.workspaceFailures === 1 ? '' : 's'} failed`);
    const capacities = Number(summary[2]);
    if (capacities) reasons.push(`${capacities} capacity metadata issue${capacities === 1 ? '' : 's'}`);
    if (summary[3] === 'domain metadata unavailable') reasons.push('Domain metadata unavailable');
    if (run.scannedWorkspaces < run.totalWorkspaces) reasons.push(`${run.scannedWorkspaces} of ${run.totalWorkspaces} workspaces checked`);
    return reasons.join(' · ') || 'Collection incomplete';
  }
  return run.message || (run.workspaceFailures ? `${run.workspaceFailures} workspace scan${run.workspaceFailures === 1 ? '' : 's'} failed` : 'Detailed reason unavailable');
}

export interface DiscoveryFinding {
  key: string; kind: string; resourceId: string; area: string; code: string; message: string;
  affected: { id: string; name: string }[]; observedAt: string; runId: string | null;
}

export function observationTime(value: string): number {
  const time = Date.parse(value);
  if (!Number.isFinite(time)) throw new Error('Discovery issue has an invalid observation timestamp.');
  return time;
}

export function discoveryOverview(snapshot: DiscoverySnapshot | undefined, runs: DiscoveryRun[]) {
  const findings = discoveryFindings(snapshot, runs);
  const incomplete = Boolean(snapshot && (snapshot.workspaceErrors.length || snapshot.workspaces.some(item =>
    item.endpointState !== 'complete' || item.observation?.notSeenInLatestFullScan)));
  const descriptions: string[] = [];
  if (incomplete) descriptions.push('Endpoint list incomplete: some workspace inventories could not be confirmed.');
  for (const [kind, label] of [['capacity', 'Capacity metadata unavailable'], ['domain', 'Domain metadata unavailable']] as const) {
    const count = new Set(findings.filter(finding => finding.kind === kind).flatMap(finding => finding.affected.map(item => item.id))).size;
    if (count) descriptions.push(`${label} for ${count} workspace${count === 1 ? '' : 's'}.`);
  }
  if (findings.some(finding => finding.kind === 'catalog')) descriptions.push('Domain catalog unavailable.');
  const lookups = findings.filter(finding => finding.kind === 'registration').length;
  if (lookups) descriptions.push(`${lookups} item lookup${lookups === 1 ? '' : 's'} need review.`);
  return { incomplete, description: descriptions.join(' ') };
}

export function discoveryFindings(snapshot: DiscoverySnapshot | undefined, runs: DiscoveryRun[]): DiscoveryFinding[] {
  const findings = new Map<string, DiscoveryFinding>();
  const latest = runs.find(run => run.snapshotId && run.finishedAt);
  function add(kind: string, resourceId: string, area: string, error: DiscoveryError, affected: { id: string; name: string },
    observedAt = snapshot?.completedAt || snapshot?.startedAt || '', runId = latest?.id ?? null) {
    const key = `${kind}:${resourceId}:${error.code}`;
    const previous = findings.get(key);
    if (previous) {
      if (!previous.affected.some(item => item.id === affected.id)) previous.affected.push(affected);
      if (observationTime(observedAt) > observationTime(previous.observedAt)) { previous.observedAt = observedAt; previous.runId = runId; }
    } else findings.set(key, { key, kind, resourceId, area, code: error.code, message: discoveryError(error),
      affected: [affected], observedAt, runId });
  }
  if (snapshot?.domainError) add('catalog', 'domains', 'Domain catalog unavailable', snapshot.domainError, { id: '', name: 'Domain catalog' });
  for (const item of snapshot?.workspaces ?? []) {
    const affected = { id: item.workspace.id, name: item.workspace.displayName };
    const observedAt = item.observation?.lastSeenAt || snapshot?.completedAt || snapshot?.startedAt || '';
    const runId = item.observation?.runId ?? latest?.id ?? null;
    if (item.capacityError) add('capacity', item.workspace.capacityId || item.workspace.id, 'Capacity metadata unavailable', item.capacityError, affected, observedAt, runId);
    if (item.endpointError) add('endpoints', item.workspace.id, 'Endpoint inventory incomplete', item.endpointError, affected, observedAt, runId);
    if (item.domainError && !snapshot?.domainError) add('domain', item.workspace.id, 'Domain metadata unavailable', item.domainError, affected, observedAt, runId);
  }
  for (const { workspace, error } of snapshot?.workspaceErrors ?? []) {
    if (!snapshot?.workspaces.some(item => item.workspace.id === workspace.id && item.endpointError)) {
      add('endpoints', workspace.id, 'Endpoint inventory incomplete', error, { id: workspace.id, name: workspace.displayName });
    }
  }
  const registrations = new Set<string>();
  for (const run of runs) {
    if (!run.registrationId || registrations.has(run.registrationId)) continue;
    registrations.add(run.registrationId);
    if (['Failed', 'Not found', 'Needs selection', 'Incomplete lookup'].includes(run.status)) {
      add('registration', run.registrationId, 'Item lookup needs review', { code: run.status, message: run.message, requestId: null, retryAfterSeconds: null },
        { id: run.registrationId, name: run.target }, run.finishedAt || run.queuedAt, run.id);
    }
  }
  return [...findings.values()];
}

export function confirmedIssueResolution(issue: DiscoveryIssue, snapshot: DiscoverySnapshot | undefined, runs: DiscoveryRun[]) {
  if (issue.kind === 'registration') {
    const latest = runs.find(run => run.registrationId === issue.resourceId);
    return latest && latest.id !== issue.lastRunId && latest.status === 'Completed'
      && observationTime(latest.finishedAt) > observationTime(issue.lastSeenAt) ? latest.finishedAt : undefined;
  }
  if (issue.kind === 'catalog') return snapshot?.domains && !snapshot.domainError && snapshot.completedAt
    && observationTime(snapshot.completedAt) > observationTime(issue.lastSeenAt) ? snapshot.completedAt : undefined;
  const items = snapshot?.workspaces.filter(item => issue.kind === 'capacity'
    ? item.workspace.capacityId === issue.resourceId : item.workspace.id === issue.resourceId) ?? [];
  const recovered = items.length > 0 && items.every(item => {
    if (!item.observation || observationTime(item.observation.lastSeenAt) <= observationTime(issue.lastSeenAt) || item.observation.runId === issue.lastRunId) return false;
    if (issue.kind === 'capacity') return Boolean(item.capacity && !item.capacityError);
    if (issue.kind === 'endpoints') return item.endpointState === 'complete' && !item.endpointError;
    if (issue.kind === 'domain') return !item.domainError && Boolean(item.domain || item.workspace.domainId === null);
    return false;
  });
  return recovered ? items.flatMap(item => item.observation ? [item.observation.lastSeenAt] : [])
    .sort((a, b) => observationTime(a) - observationTime(b))[0] : undefined;
}

export function issueAffectedItems(issue: DiscoveryIssue): { id: string; name: string }[] {
  const value: unknown = JSON.parse(issue.affectedItems);
  if (!Array.isArray(value) || !value.every(item => item && typeof item === 'object' && typeof item.id === 'string' && typeof item.name === 'string')) {
    throw new Error('Saved issue contains invalid affected-item information.');
  }
  return value;
}
