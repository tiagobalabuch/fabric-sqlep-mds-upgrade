import { StrictMode } from 'react';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AssessmentAttempt } from '@rayfin-app/shared';
import { useAssessmentPolling } from './use-assessment-polling';

const attempt: AssessmentAttempt = {
  kind: 'preflight', workspaceId: '00000000-0000-0000-0000-000000000001',
  endpointId: '00000000-0000-0000-0000-000000000002', operationId: '00000000-0000-0000-0000-000000000003',
  requestedAt: '2026-11-21T14:00:00Z', observedAt: '2026-11-21T14:00:00Z',
  state: 'Pending', httpStatus: 202, requestId: null, retryAfterSeconds: 5, message: 'Accepted.',
};

describe('automatic assessment tracking', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(attempt.observedAt); });
  afterEach(() => { vi.useRealTimers(); });

  it.each(['preflight', 'upgrade'] as const)('honors each %s retry interval, reuses the operation, and stops at completion even in Strict Mode', async kind => {
    const onPoll = vi.fn(async () => true);
    const { result, rerender } = renderHook(({ current }) => useAssessmentPolling({
      attempt: current, enabled: true, blocked: false, onPoll,
    }), { initialProps: { current: { ...attempt, kind } }, wrapper: StrictMode });
    expect(result.current.active).toBe(true);
    expect(result.current.nextCheckAt).toBe(Date.parse(attempt.observedAt) + 5000);
    await act(async () => { await vi.advanceTimersByTimeAsync(4999); });
    expect(onPoll).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(onPoll).toHaveBeenCalledExactlyOnceWith(attempt.operationId);
    rerender({ current: { ...attempt, kind, observedAt: new Date().toISOString(), retryAfterSeconds: 7 } });
    await act(async () => { await vi.advanceTimersByTimeAsync(6999); });
    expect(onPoll).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(onPoll).toHaveBeenCalledTimes(2);
    rerender({ current: { ...attempt, kind, state: 'Succeeded' } });
    await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
    expect(result.current.active).toBe(false);
    expect(onPoll).toHaveBeenCalledTimes(2);
  });

  it('cancels scheduled work when leaving or switching endpoints and cleans up on unmount', async () => {
    const onPoll = vi.fn(async () => true);
    const { rerender, unmount } = renderHook(({ current, enabled }) => useAssessmentPolling({
      attempt: current, enabled, blocked: false, onPoll,
    }), { initialProps: { current: attempt, enabled: true } });
    rerender({ current: attempt, enabled: false });
    await act(async () => { await vi.advanceTimersByTimeAsync(6000); });
    expect(onPoll).not.toHaveBeenCalled();
    const other = { ...attempt, operationId: '00000000-0000-0000-0000-000000000004', observedAt: new Date().toISOString() };
    rerender({ current: other, enabled: true });
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(onPoll).toHaveBeenCalledExactlyOnceWith(other.operationId);
    rerender({ current: { ...other, observedAt: new Date().toISOString() }, enabled: true });
    unmount();
    await act(async () => { await vi.advanceTimersByTimeAsync(6000); });
    expect(onPoll).toHaveBeenCalledTimes(1);
  });

  it('waits during writes and never overlaps progress requests', async () => {
    let finish!: (ok: boolean) => void;
    const onPoll = vi.fn(() => new Promise<boolean>(resolve => { finish = resolve; }));
    const { rerender } = renderHook(({ blocked }) => useAssessmentPolling({
      attempt, enabled: true, blocked, onPoll,
    }), { initialProps: { blocked: true } });
    await act(async () => { await vi.advanceTimersByTimeAsync(6000); });
    expect(onPoll).not.toHaveBeenCalled();
    rerender({ blocked: false });
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(onPoll).toHaveBeenCalledTimes(1);
    rerender({ blocked: true });
    rerender({ blocked: false });
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(onPoll).toHaveBeenCalledTimes(1);
    await act(async () => finish(true));
  });

  it.each(['Unknown', 'Failed', 'Unavailable', 'Unmapped', 'Succeeded'] as const)('does not automatically retry %s outcomes', async state => {
    const onPoll = vi.fn(async () => true);
    const { result } = renderHook(() => useAssessmentPolling({ attempt: { ...attempt, state }, enabled: true, blocked: false, onPoll }));
    await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
    expect(result.current.active).toBe(false);
    expect(onPoll).not.toHaveBeenCalled();
  });

  it('surfaces a paused state rather than silently retrying a failed progress check', async () => {
    const onPoll = vi.fn(async () => false);
    const { result } = renderHook(() => useAssessmentPolling({ attempt, enabled: true, blocked: false, onPoll }));
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(result.current).toEqual({ active: false, paused: 'error' });
    await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
    expect(onPoll).toHaveBeenCalledTimes(1);
  });

  it('pauses at the time limit without polling early when Retry-After exceeds the tracking budget', async () => {
    const onPoll = vi.fn(async () => true);
    const { result } = renderHook(() => useAssessmentPolling({
      attempt: { ...attempt, retryAfterSeconds: 3600 }, enabled: true, blocked: false, onPoll,
    }));
    await act(async () => { await vi.advanceTimersByTimeAsync(10 * 60 * 1000); });
    expect(result.current).toEqual({ active: false, paused: 'limit' });
    expect(onPoll).not.toHaveBeenCalled();
  });

  it('bounds fast polling to 60 checks and retains the operation for manual recovery', async () => {
    const onPoll = vi.fn(async () => true);
    const fast = { ...attempt, retryAfterSeconds: 1 };
    const { result, rerender } = renderHook(({ current }) => useAssessmentPolling({
      attempt: current, enabled: true, blocked: false, onPoll,
    }), { initialProps: { current: fast } });
    for (let index = 0; index < 60; index++) {
      await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
      rerender({ current: { ...fast, observedAt: new Date().toISOString() } });
    }
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(onPoll).toHaveBeenCalledTimes(60);
    expect(result.current).toEqual({ active: false, paused: 'limit' });
    expect(onPoll).toHaveBeenLastCalledWith(attempt.operationId);
  });

  it('retries only opted-in throttled version reads, honors Retry-After, and keeps a stable budget across fresh requests', async () => {
    const onPoll = vi.fn(async () => true);
    const throttled = { ...attempt, kind: 'version' as const, state: 'Failed' as const, httpStatus: 429, operationId: null, retryAfterSeconds: 1 };
    const { result, rerender } = renderHook(({ current }) => useAssessmentPolling({
      attempt: current, enabled: true, blocked: false, readRetryKey: 'saved-upgrade-result', onPoll,
    }), { initialProps: { current: throttled } });
    for (let index = 0; index < 60; index++) {
      await act(async () => { await vi.advanceTimersByTimeAsync(999); });
      expect(onPoll).toHaveBeenCalledTimes(index);
      await act(async () => { await vi.advanceTimersByTimeAsync(1); });
      rerender({ current: { ...throttled, requestedAt: new Date().toISOString(), observedAt: new Date().toISOString() } });
    }
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(onPoll).toHaveBeenCalledTimes(60);
    expect(onPoll).toHaveBeenLastCalledWith('');
    expect(result.current).toEqual({ active: false, paused: 'limit' });
  });

  it.each([401, 403, 500])('does not automatically retry a permanent or unclassified version failure (HTTP %s)', async httpStatus => {
    const onPoll = vi.fn(async () => true);
    renderHook(() => useAssessmentPolling({
      attempt: { ...attempt, kind: 'version', state: 'Failed', httpStatus, operationId: null },
      enabled: true, blocked: false, readRetryKey: 'saved-upgrade-result', onPoll,
    }));
    await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
    expect(onPoll).not.toHaveBeenCalled();
  });
});
