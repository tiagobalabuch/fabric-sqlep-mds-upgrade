import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AssessmentAttempt } from '@rayfin-app/shared';
import type { InventoryEndpoint } from './inventory';
import { runVersionQueue, type VersionQueueItem } from './version-queue';

const row = (value: number): InventoryEndpoint => ({ key: `row-${value}`, name: `Endpoint ${value}`, workspaceName: 'Workspace',
  workspaceId: '00000000-0000-0000-0000-000000000001', endpointId: `00000000-0000-0000-0000-${String(value + 10).padStart(12, '0')}`, observedAt: '' });
const attempt = (target: InventoryEndpoint, retryAfterSeconds: number | null = null): AssessmentAttempt => ({
  kind: 'version', workspaceId: target.workspaceId, endpointId: target.endpointId, requestedAt: new Date().toISOString(), observedAt: new Date().toISOString(),
  state: 'Unavailable', httpStatus: 404, message: 'API unavailable', operationId: null, requestId: null, retryAfterSeconds,
});
afterEach(() => vi.useRealTimers());
describe('scoped serial version queue', () => {
  it('deduplicates identities and records unavailable results without automatically retrying them', async () => {
    let concurrent = 0, maximum = 0;
    let final: VersionQueueItem[] = [];
    const check = vi.fn(async target => {
      maximum = Math.max(maximum, ++concurrent);
      await Promise.resolve(); concurrent--;
      return { ok: true as const, attempt: attempt(target) };
    });
    await runVersionQueue([row(1), { ...row(1), key: 'duplicate' }, row(2)], check, items => { final = items; }, new AbortController().signal);
    expect(check).toHaveBeenCalledTimes(2); expect(maximum).toBe(1);
    expect(final.map(item => item.attempt?.state)).toEqual(['Unavailable', 'Unavailable']);
  });
  it('honors retry intervals between endpoints and cancels pending work without retrying the current endpoint', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-15T20:00:00Z'));
    const controller = new AbortController();
    let final: VersionQueueItem[] = [];
    const check = vi.fn(async target => ({ ok: true as const, attempt: attempt(target, 10) }));
    const running = runVersionQueue([row(1), row(2)], check, items => { final = items; }, controller.signal);
    await vi.advanceTimersByTimeAsync(9000);
    expect(check).toHaveBeenCalledOnce();
    controller.abort(); await running;
    expect(final.map(item => item.state)).toEqual(['Recorded', 'Not submitted']);
    expect(final[1].message).toContain('Cancelled');
  });
  it('distinguishes an uncertain submitted attempt from unsubmitted work and stops after a persistence failure', async () => {
    let final: VersionQueueItem[] = [];
    const check = vi.fn(async () => ({ ok: false as const, stop: true, submitted: true, message: 'Result save failed' }));
    await runVersionQueue([row(1), row(2)], check, items => { final = items; }, new AbortController().signal);
    expect(check).toHaveBeenCalledOnce();
    expect(final.map(item => item.state)).toEqual(['Outcome uncertain', 'Not submitted']);
    expect(final[1].message).toContain('safely recorded');
  });
});
