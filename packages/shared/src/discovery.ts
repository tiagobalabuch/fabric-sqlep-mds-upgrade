export interface FabricTag {
  id: string;
  displayName: string;
}

export interface FabricWorkspace {
  id: string;
  displayName: string;
  description: string;
  type: string;
  capacityId: string | null;
  capacityRegion: string | null;
  tags: FabricTag[] | null;
  domainId?: string | null;
}

export interface FabricEndpoint {
  id: string;
  displayName: string;
  description: string;
  workspaceId: string;
  tags: FabricTag[] | null;
}

export interface FabricCapacity {
  id: string;
  displayName: string;
  sku: string;
  region: string;
  state: string;
}

export interface FabricDomain {
  id: string;
  displayName: string;
  description: string;
  parentDomainId: string | null;
}

export interface DomainPage {
  domains: FabricDomain[];
  continuationToken: string | null;
  error: DiscoveryError | null;
}

export interface DiscoveryError {
  code: string;
  message: string;
  requestId: string | null;
  retryAfterSeconds: number | null;
}

export interface WorkspacePage {
  workspaces: FabricWorkspace[];
  continuationToken: string | null;
  error: DiscoveryError | null;
}

export interface EndpointPage {
  endpoints: FabricEndpoint[];
  continuationToken: string | null;
  error: DiscoveryError | null;
}

export interface CapacityPage {
  capacities: FabricCapacity[];
  continuationToken: string | null;
  error: DiscoveryError | null;
}

export interface AuditedDiscoveryPage extends WorkspacePage, EndpointPage, CapacityPage, DomainPage {}
