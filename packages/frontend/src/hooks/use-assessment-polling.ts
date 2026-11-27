import { useEffect, useRef, useState } from 'react';
import type { AssessmentAttempt } from '@rayfin-app/shared';
import { isGuid } from '@/lib/migration';

export interface AssessmentPolling {
  active: boolean;
  paused?: 'limit' | 'error';
  nextCheckAt?: number;
}

export function useAssessmentPolling({ attempt, enabled, blocked, onPoll, readRetryKey }: {
  attempt?: AssessmentAttempt;
  enabled: boolean;
  blocked: boolean;
  onPoll(operationId: string): Promise<boolean>;
  readRetryKey?: string;
}): AssessmentPolling {
  const operationId = attempt?.operationId ?? '';
  const key = attempt && (readRetryKey || operationId) ? `${attempt.kind}/${attempt.workspaceId}/${attempt.endpointId}/${readRetryKey || operationId}` : '';
  const pending = attempt?.state === 'Pending' && Boolean(operationId && isGuid(operationId))
    || Boolean(readRetryKey && attempt?.kind === 'version' && attempt.state === 'Failed' && attempt.httpStatus === 429);
  const [pause, setPause] = useState<{ key: string; reason: 'limit' | 'error' }>();
  const budget = useRef({ key: '', startedAt: 0, checks: 0 });
  const inFlight = useRef(false);
  const poll = useRef(onPoll);
  useEffect(() => { poll.current = onPoll; }, [onPoll]);
  const paused = pause?.key === key ? pause.reason : undefined;
  const observedAt = attempt?.observedAt;
  const retryAfterSeconds = attempt?.retryAfterSeconds;

  useEffect(() => {
    if (!enabled || blocked || !pending || !observedAt || paused) return;
    if (budget.current.key !== key) budget.current = { key, startedAt: Date.now(), checks: 0 };
    const remaining = budget.current.startedAt + 10 * 60 * 1000 - Date.now();
    const retryAt = Date.parse(observedAt) + (retryAfterSeconds ?? 10) * 1000;
    let cancelled = false;
    const timer = setTimeout(async () => {
      if (inFlight.current) return;
      if (budget.current.checks >= 60 || Date.now() >= budget.current.startedAt + 10 * 60 * 1000) {
        setPause({ key, reason: 'limit' });
        return;
      }
      inFlight.current = true;
      budget.current.checks++;
      try {
        if (!await poll.current(operationId) && !cancelled) setPause({ key, reason: 'error' });
      } catch {
        console.error('Automatic assessment progress check failed.');
        if (!cancelled) setPause({ key, reason: 'error' });
      } finally { inFlight.current = false; }
    }, Math.max(0, Math.min(remaining, Math.max(1000, retryAt - Date.now()))));
    return () => { cancelled = true; clearTimeout(timer); };
  }, [enabled, blocked, pending, operationId, observedAt, retryAfterSeconds, key, paused]);

  const active = enabled && pending && !paused && !blocked;
  return { active, paused: enabled && pending ? paused : undefined,
    ...(active && observedAt ? { nextCheckAt: Date.parse(observedAt) + (retryAfterSeconds ?? 10) * 1000 } : {}) };
}
