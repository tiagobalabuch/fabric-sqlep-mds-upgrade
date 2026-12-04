import type { RayfinContext } from '@microsoft/fabric-user-data-functions';
import type { UniversalAppSchema, DiscoveryAuditData, DiscoveryEvent, DiscoveryStage } from '@rayfin-app/shared';
import { stableId, parseDiscoveryAuditData } from '@rayfin-app/shared';
import type { AuditedDiscoveryPage } from '../../shared/src/discovery.js';
import { createDiscovery } from './discovery.js';
import { FabricAuditFailure, fabricGuid, type FabricRequestTrace } from './fabric-request.js';

type DataClient = ReturnType<RayfinContext<UniversalAppSchema>['getDataClient']>;
export interface AuditedDiscoveryInput {
  runId: string;
  callId: string;
  operation: 'workspaces' | 'endpoints' | 'capacities' | 'domains';
  workspaceId: string;
  continuationToken: string;
  pageNumber: number;
}

export async function discoverAuditedPage(
  data: DataClient,
  getToken: () => string,
  input: AuditedDiscoveryInput,
  fetcher: typeof fetch = fetch,
  wait?: (ms: number) => Promise<void>,
): Promise<AuditedDiscoveryPage> {
  if (!fabricGuid.test(input.runId) || !fabricGuid.test(input.callId)
    || !['workspaces', 'endpoints', 'capacities', 'domains'].includes(input.operation)
    || !Number.isInteger(input.pageNumber) || input.pageNumber < 1 || input.pageNumber > 100
    || input.operation === 'endpoints' && !fabricGuid.test(input.workspaceId)) {
    throw new Error('Invalid discovery audit request. Reload the run before retrying.');
  }
  const found = await data.DiscoveryRun.select(['id', 'status', 'owner_id']).where({ id: { eq: input.runId } }).first(1).executePaginated();
  const run = found.items[0];
  if (!run || !['Running', 'Queued'].includes(run.status)) throw new Error('This discovery run is not active. No Fabric request was made.');
  const stage: DiscoveryStage = input.operation;
  async function trace(event: FabricRequestTrace) {
    const id = await stableId(`discovery-api/${input.runId}/${input.callId}/${event.attempt}`);
    const payload: DiscoveryAuditData = {
      ...event, page: input.pageNumber,
      message: event.phase === 'request' ? 'Attempt started; no response recorded yet. Dispatch and outcome are unconfirmed.'
        : event.willRetry ? 'Fabric throttled this attempt. A bounded retry was scheduled.'
          : event.errorCode ? 'The request failed or its response could not be read. Review the recorded status and error code.'
            : 'HTTP response received. Resource filtering and inventory persistence are separate steps.',
    };
    const row: DiscoveryEvent = {
      id, runId: input.runId, correlationId: input.callId, kind: 'api', stage,
      action: event.phase === 'request' ? 'request-started' : 'response-recorded', at: event.requestedAt,
      severity: event.phase === 'request' || event.willRetry ? 'warning' : event.errorCode ? 'error' : 'success',
      title: `${event.method} ${event.path}`.slice(0, 200),
      workspaceId: stage === 'endpoints' ? input.workspaceId : null,
      data: JSON.stringify(payload), owner_id: run.owner_id,
    };
    parseDiscoveryAuditData(row.data);
    if (row.data.length > 4000) throw new FabricAuditFailure('Discovery audit details exceed the supported size. No additional requests were made.');
    try {
      if (event.phase === 'request') await data.DiscoveryEvent.create(row);
      else await data.DiscoveryEvent.update({ id }, row);
    } catch {
      console.error('Discovery API audit persistence failed.');
      throw new FabricAuditFailure(event.phase === 'request'
        ? 'Could not save the discovery request audit. No additional Fabric request was made.'
        : 'A Fabric response was received, but its audit could not be saved. Its recorded outcome is unconfirmed; reload before retrying.');
    }
  }
  const service = createDiscovery(getToken, fetcher, wait, trace);
  const empty = { workspaces: [], endpoints: [], capacities: [], domains: [] };
  if (input.operation === 'workspaces') return { ...empty, ...await service.workspaces(input.continuationToken) };
  if (input.operation === 'endpoints') return { ...empty, ...await service.endpoints(input.workspaceId, input.continuationToken) };
  if (input.operation === 'capacities') return { ...empty, ...await service.capacities(input.continuationToken) };
  return { ...empty, ...await service.domains(input.continuationToken) };
}
