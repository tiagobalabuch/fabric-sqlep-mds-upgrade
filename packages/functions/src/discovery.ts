import type {
  CapacityPage, DiscoveryError, EndpointPage, FabricCapacity, FabricEndpoint,
  FabricTag, FabricWorkspace, WorkspacePage, FabricDomain, DomainPage,
} from '@rayfin-app/shared';
import { createFabricRequest, FabricAuditFailure, FabricFailure as DiscoveryFailure, fabricFailure as failure, fabricGuid as guid, type FabricRequestTrace } from './fabric-request.js';

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw failure('InvalidResponse', 'Fabric returned an unexpected response. Retry discovery; do not treat missing data as an empty inventory.');
  return value as Record<string, unknown>;
}

function text(value: unknown, required = true): string {
  if (value === undefined || value === null) {
    if (!required) return '';
    throw failure('InvalidResponse', 'A required Fabric response field is missing.');
  }
  if (typeof value !== 'string' || value.length > 20000 || (required && !value.trim())) throw failure('InvalidResponse', 'Fabric returned an invalid text field.');
  return value;
}

function id(value: unknown): string {
  const result = text(value);
  if (!guid.test(result)) throw failure('InvalidId', 'A valid Fabric GUID is required.');
  return result.toLowerCase();
}

function tags(value: unknown): FabricTag[] | null {
  if (value === undefined || value === null) return null;
  if (!Array.isArray(value) || value.length > 1000) throw failure('InvalidResponse', 'Fabric returned an invalid tag collection.');
  return value.map(value => { const tag = object(value); return { id: id(tag.id), displayName: text(tag.displayName) }; });
}

function token(value: unknown): string | null {
  if (value === undefined || value === null || value === '') return null;
  const result = text(value);
  if (result.length > 16000) throw failure('InvalidContinuation', 'The continuation token exceeds the supported size.');
  return result;
}

function page(value: unknown) {
  const result = object(value);
  if (!Array.isArray(result.value) || result.value.length > 10000) throw failure('InvalidResponse', 'Fabric returned an invalid inventory page.');
  const continuationToken = token(result.continuationToken);
  if (result.continuationUri && !continuationToken) throw failure('InvalidContinuation', 'Fabric returned a continuation URL without a token. Inventory may be incomplete.');
  return { values: result.value, continuationToken };
}

export function createDiscovery(
  getToken: () => string,
  fetcher: typeof fetch = fetch,
  wait: (ms: number) => Promise<void> = ms => new Promise(resolve => setTimeout(resolve, ms)),
  trace?: (event: FabricRequestTrace) => Promise<void>,
) {
  const request = createFabricRequest(getToken, fetcher, wait,
    'Access denied. Workspace discovery needs Workspace.Read.All and workspace access; capacity details need Capacity.Read.All and capacity administrator or contributor access; domain discovery needs Domain.Read.All for delegated calls.', trace);
  async function get(path: string): Promise<unknown> {
    const response = await request(path);
    if (response.status === 202) throw failure('InvalidResponse', 'Fabric inventory is not a completed result. Retry discovery; no empty inventory has been inferred.', response.requestId);
    return response.body;
  }

  async function safe<T>(action: () => Promise<T>, empty: T): Promise<T & { error: DiscoveryError | null }> {
    try { return { ...await action(), error: null }; }
    catch (error) {
      if (error instanceof FabricAuditFailure) throw error;
      if (error instanceof DiscoveryFailure) return { ...empty, error: error.details };
      console.error('Unexpected Fabric inventory failure.');
      throw new Error('Unexpected Fabric inventory failure. Check function telemetry.');
    }
  }

  return {
    workspaces: (continuation: string): Promise<WorkspacePage> => safe(async () => {
      const next = token(continuation);
      const result = page(await get(`/workspaces${next ? `?continuationToken=${encodeURIComponent(next)}` : ''}`));
      const workspaces: FabricWorkspace[] = result.values.map(value => {
        const item = object(value);
        return { id: id(item.id), displayName: text(item.displayName), description: text(item.description, false),
          type: text(item.type), capacityId: item.capacityId ? id(item.capacityId) : null,
          capacityRegion: item.capacityRegion ? text(item.capacityRegion) : null, tags: tags(item.tags),
          domainId: item.domainId === undefined ? undefined : item.domainId === null ? null : id(item.domainId) };
      });
      return { workspaces, continuationToken: result.continuationToken };
    }, { workspaces: [], continuationToken: null }),
    endpoints: (workspaceId: string, continuation: string): Promise<EndpointPage> => safe(async () => {
      const workspace = id(workspaceId);
      const next = token(continuation);
      const result = page(await get(`/workspaces/${workspace}/sqlEndpoints?recursive=true${next ? `&continuationToken=${encodeURIComponent(next)}` : ''}`));
      const endpoints: FabricEndpoint[] = result.values.map(value => {
        const item = object(value);
        if (id(item.workspaceId) !== workspace || item.type !== 'SQLEndpoint') throw failure('InvalidScope', 'Fabric returned an endpoint outside the requested workspace or item type.');
        return { id: id(item.id), displayName: text(item.displayName), description: text(item.description, false),
          workspaceId: workspace, tags: tags(item.tags) };
      });
      return { endpoints, continuationToken: result.continuationToken };
    }, { endpoints: [], continuationToken: null }),
    capacities: (continuation: string): Promise<CapacityPage> => safe(async () => {
      const next = token(continuation);
      const result = page(await get(`/capacities${next ? `?continuationToken=${encodeURIComponent(next)}` : ''}`));
      const capacities: FabricCapacity[] = result.values.map(value => {
        const item = object(value);
        return { id: id(item.id), displayName: text(item.displayName),
          sku: text(item.sku), region: text(item.region), state: text(item.state) };
      });
      return { capacities, continuationToken: result.continuationToken };
    }, { capacities: [], continuationToken: null }),
    domains: (continuation: string): Promise<DomainPage> => safe(async () => {
      const next = token(continuation);
      const result = page(await get(`/domains${next ? `?continuationToken=${encodeURIComponent(next)}` : ''}`));
      const domains: FabricDomain[] = result.values.map(value => {
        const item = object(value);
        return { id: id(item.id), displayName: text(item.displayName), description: text(item.description, false),
          parentDomainId: item.parentDomainId === undefined || item.parentDomainId === null ? null : id(item.parentDomainId) };
      });
      return { domains, continuationToken: result.continuationToken };
    }, { domains: [], continuationToken: null }),
  };
}
