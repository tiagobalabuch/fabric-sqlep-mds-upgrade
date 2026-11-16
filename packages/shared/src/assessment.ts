export type AssessmentKind = 'version' | 'preflight';
export type AssessmentState = 'Succeeded' | 'Unavailable' | 'Failed' | 'Pending' | 'Unknown' | 'Unmapped';

export interface AssessmentAttempt {
  kind: AssessmentKind;
  workspaceId: string;
  endpointId: string;
  requestedAt: string;
  observedAt: string;
  state: AssessmentState;
  httpStatus: number | null;
  requestId: string | null;
  operationId: string | null;
  retryAfterSeconds: number | null;
  message: string;
}

export interface AssessedTable {
  name: string;
  readiness: 'pass' | 'fail' | 'unknown';
  finding: string;
}

export interface AssessmentResult {
  attempt: AssessmentAttempt;
  version: 'V1' | 'V2' | null;
  tables: AssessedTable[] | null;
}

export function assertAssessmentAttempt(value: unknown): asserts value is AssessmentAttempt {
  if (!value || typeof value !== 'object') throw new Error('Invalid assessment attempt.');
  const item = value as Record<string, unknown>;
  const guid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!['version', 'preflight'].includes(String(item.kind))
    || !['Succeeded', 'Unavailable', 'Failed', 'Pending', 'Unknown', 'Unmapped'].includes(String(item.state))
    || !['workspaceId', 'endpointId'].every(key => typeof item[key] === 'string' && guid.test(item[key]))
    || !['requestedAt', 'observedAt'].every(key => typeof item[key] === 'string'
      && /^\d{4}-\d{2}-\d{2}T.*Z$/.test(item[key]) && Number.isFinite(Date.parse(item[key])))
    || typeof item.message !== 'string' || item.message.length > 2000
    || !(item.httpStatus === null || (Number.isInteger(item.httpStatus) && Number(item.httpStatus) >= 100 && Number(item.httpStatus) <= 599))
    || !(item.requestId === null || (typeof item.requestId === 'string' && item.requestId.length <= 200))
    || !(item.operationId === null || (typeof item.operationId === 'string' && guid.test(item.operationId)))
    || !(item.retryAfterSeconds === null || (Number.isInteger(item.retryAfterSeconds) && Number(item.retryAfterSeconds) >= 0 && Number(item.retryAfterSeconds) <= 86400))
    || (item.state === 'Pending' && !item.operationId)) {
    throw new Error('Invalid assessment attempt metadata.');
  }
}
