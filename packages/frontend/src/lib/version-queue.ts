import type { AssessmentAttempt } from '@rayfin-app/shared';
import type { InventoryEndpoint } from './inventory';
import { isGuid } from './migration';

export type VersionCheckOutcome = { ok: true; attempt: AssessmentAttempt } | { ok: false; message: string; stop: boolean; submitted?: boolean };
export interface VersionQueueItem {
  key: string; name: string; state: 'Queued' | 'Checking' | 'Recorded' | 'Not submitted' | 'Outcome uncertain'; message: string; attempt?: AssessmentAttempt;
}

export async function runVersionQueue(rows: InventoryEndpoint[], check: (row: InventoryEndpoint) => Promise<VersionCheckOutcome>,
  update: (items: VersionQueueItem[]) => void, signal: AbortSignal) {
  const targets = [...new Map(rows.map(row => [`${row.workspaceId.toLowerCase()}:${row.endpointId.toLowerCase()}`, row])).values()];
  const items: VersionQueueItem[] = targets.map(row => ({ key: row.key, name: row.name, state: 'Queued', message: '' }));
  const publish = () => update(items.map(item => ({ ...item })));
  publish();
  let stopReason = '';
  for (let index = 0; index < targets.length; index++) {
    if (signal.aborted) { stopReason = 'Cancelled before submission.'; break; }
    const row = targets[index];
    if (!isGuid(row.workspaceId) || !isGuid(row.endpointId)) {
      items[index] = { ...items[index], state: 'Not submitted', message: 'Valid workspace and endpoint IDs are required.' }; publish(); continue;
    }
    items[index] = { ...items[index], state: 'Checking' }; publish();
    let outcome: VersionCheckOutcome;
    try { outcome = await check(row); }
    catch (cause) { outcome = { ok: false, stop: true, submitted: true, message: `Version check outcome is uncertain. ${cause instanceof Error ? cause.message : 'Investigate before retrying.'}` }; }
    items[index] = outcome.ok ? { ...items[index], state: 'Recorded', attempt: outcome.attempt, message: outcome.attempt.message }
      : { ...items[index], state: outcome.submitted ? 'Outcome uncertain' : 'Not submitted', message: outcome.message };
    publish();
    if (!outcome.ok && outcome.stop) { stopReason = 'Batch stopped because an attempt could not be safely recorded. Review its trace before retrying.'; break; }
    if (outcome.ok && outcome.attempt.retryAfterSeconds && index < targets.length - 1) {
      const delay = Date.parse(outcome.attempt.observedAt) + outcome.attempt.retryAfterSeconds * 1000 - Date.now();
      if (!Number.isFinite(delay) || delay > 2_147_483_647) { stopReason = 'Fabric retry interval could not be safely scheduled. Remaining checks were not submitted.'; break; }
      if (delay > 0) await new Promise<void>(resolve => {
        const finish = () => { clearTimeout(timer); signal.removeEventListener('abort', finish); resolve(); };
        const timer = setTimeout(finish, delay);
        signal.addEventListener('abort', finish, { once: true });
        if (signal.aborted) finish();
      });
    }
  }
  for (let index = 0; index < items.length; index++) if (items[index].state === 'Queued') {
    items[index] = { ...items[index], state: 'Not submitted', message: stopReason || 'Cancelled before submission.' };
  }
  publish();
}
