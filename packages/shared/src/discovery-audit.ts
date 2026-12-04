export type DiscoveryStage = 'run' | 'workspaces' | 'endpoints' | 'capacities' | 'domains' | 'inventory';
export type DiscoveryEventKind = 'lifecycle' | 'api' | 'coverage' | 'change' | 'finding';
export type DiscoverySeverity = 'info' | 'success' | 'warning' | 'error';

export interface DiscoveryCoverage {
  workspacesReturned: number;
  personalExcluded: number;
  outsideScope: number;
  eligibleWorkspaces: number;
  checkedWorkspaces: number;
  workspacesWithEndpoints: number;
  emptyWorkspaces: number;
  filteredOnlyWorkspaces: number;
  failedWorkspaces: number;
  endpointsReturned: number;
  endpointsExcluded: number;
}

export interface DiscoveryAuditData {
  message: string;
  phase?: 'request' | 'result';
  method?: 'GET' | 'POST';
  path?: string;
  attempt?: number;
  page?: number;
  requestedAt?: string;
  observedAt?: string | null;
  httpStatus?: number | null;
  requestId?: string | null;
  retryAfterSeconds?: number | null;
  retryDelaySeconds?: number | null;
  willRetry?: boolean;
  durationMs?: number;
  returnedCount?: number | null;
  retainedCount?: number;
  excludedCount?: number;
  errorCode?: string | null;
  resourceKind?: 'workspace' | 'endpoint';
  resourceId?: string;
  resourceName?: string;
  change?: 'added' | 'changed' | 'not-observed' | 'retained';
  fields?: string[];
  coverage?: DiscoveryCoverage;
}

export interface DiscoveryEvent {
  id: string;
  runId: string;
  correlationId: string;
  kind: DiscoveryEventKind;
  stage: DiscoveryStage;
  action: string;
  at: string;
  severity: DiscoverySeverity;
  title: string;
  workspaceId: string | null;
  data: string;
  owner_id: string;
}

const coverageKeys: (keyof DiscoveryCoverage)[] = [
  'workspacesReturned', 'personalExcluded', 'outsideScope', 'eligibleWorkspaces', 'checkedWorkspaces',
  'workspacesWithEndpoints', 'emptyWorkspaces', 'filteredOnlyWorkspaces', 'failedWorkspaces', 'endpointsReturned', 'endpointsExcluded',
];

export function parseDiscoveryAuditData(text: string): DiscoveryAuditData {
  if (text.length > 4000) throw new Error('Saved discovery audit details exceed 4,000 characters.');
  const value: unknown = JSON.parse(text);
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Saved discovery audit details are invalid.');
  const stringKeys = ['message', 'path', 'requestedAt', 'resourceId', 'resourceName'];
  const nullableStrings = ['observedAt', 'requestId', 'errorCode'];
  const numberKeys = ['attempt', 'page', 'durationMs', 'retainedCount', 'excludedCount'];
  const nullableNumbers = ['httpStatus', 'retryAfterSeconds', 'retryDelaySeconds', 'returnedCount'];
  const enums: Record<string, readonly string[]> = {
    phase: ['request', 'result'], method: ['GET', 'POST'], resourceKind: ['workspace', 'endpoint'],
    change: ['added', 'changed', 'not-observed', 'retained'],
  };
  for (const [key, item] of Object.entries(value)) {
    const valid = stringKeys.includes(key) ? typeof item === 'string' && item.length <= 2000
      : nullableStrings.includes(key) ? item === null || typeof item === 'string' && item.length <= 200
      : numberKeys.includes(key) ? typeof item === 'number' && Number.isSafeInteger(item) && item >= 0
      : nullableNumbers.includes(key) ? item === null || typeof item === 'number' && Number.isSafeInteger(item) && item >= 0
      : enums[key] ? typeof item === 'string' && enums[key].includes(item)
      : key === 'willRetry' ? typeof item === 'boolean'
      : key === 'fields' ? Array.isArray(item) && item.length <= 20 && item.every(field => typeof field === 'string' && field.length <= 100)
      : key === 'coverage' ? Boolean(item && typeof item === 'object' && coverageKeys.every(field =>
        field in item && typeof Reflect.get(item, field) === 'number' && Number.isSafeInteger(Reflect.get(item, field)) && Reflect.get(item, field) >= 0)
        && Object.keys(item).length === coverageKeys.length)
      : false;
    if (!valid) throw new Error(`Saved discovery audit field "${key}" is invalid.`);
  }
  if (!('message' in value) || typeof value.message !== 'string') throw new Error('Saved discovery audit message is missing.');
  if ('httpStatus' in value && value.httpStatus !== null && (Number(value.httpStatus) < 100 || Number(value.httpStatus) > 599)) {
    throw new Error('Saved discovery audit HTTP status is invalid.');
  }
  if (['attempt', 'page'].some(key => key in value && Number(Reflect.get(value, key)) < 1)) {
    throw new Error('Saved discovery audit attempt and page numbers must start at one.');
  }
  if (['requestedAt', 'observedAt'].some(key => key in value && Reflect.get(value, key) !== null
    && !Number.isFinite(Date.parse(Reflect.get(value, key))))) throw new Error('Saved discovery audit request timestamp is invalid.');
  if ('path' in value && typeof value.path === 'string'
    && !/^\/(?:workspaces(?:\/[0-9a-f-]{36}\/sqlEndpoints\?recursive=true)?|capacities|domains)$/i.test(value.path)) {
    throw new Error('Saved discovery audit route is invalid or contains unsupported query parameters.');
  }
  return value as DiscoveryAuditData;
}
