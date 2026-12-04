import type { DiscoveryAuditData } from '@rayfin-app/shared';
import type { WorkspaceInventory } from '@/services/fabric-discovery';

interface InventoryChange extends DiscoveryAuditData { change: NonNullable<DiscoveryAuditData['change']> }
export function discoveryInventoryChanges(previous: WorkspaceInventory | undefined, source: WorkspaceInventory): InventoryChange[] {
  const changes: InventoryChange[] = [];
  const workspaceId = source.workspace.id;
  function change(resourceKind: 'workspace' | 'endpoint', resourceId: string, resourceName: string,
    action: NonNullable<DiscoveryAuditData['change']>, fields: string[] = []) {
    changes.push({ resourceKind, resourceId, resourceName: resourceName.slice(0, 200), change: action, fields,
      message: action === 'not-observed' ? 'Not returned by this completed scan. This does not prove that the Fabric resource was deleted.'
        : action === 'retained' ? 'Previous endpoint observation retained because this workspace scan was incomplete.'
          : action === 'added' ? 'First saved observation of this resource in the app, not proof it was newly created in Fabric.'
            : `Changed observation fields: ${fields.join(', ')}.` });
  }
  const workspaceFields = ['displayName', 'description', 'capacityId', 'domainId', 'tags'] as const;
  const endpointFields = ['displayName', 'description', 'tags'] as const;
  if (!previous) change('workspace', workspaceId, source.workspace.displayName, 'added');
  else {
    const fields = workspaceFields.filter(field => source.workspace[field] !== undefined
      && (field !== 'tags' || source.workspace.tags !== null)
      && JSON.stringify(source.workspace[field]) !== JSON.stringify(previous.workspace[field]));
    if (fields.length) change('workspace', workspaceId, source.workspace.displayName, 'changed', fields);
  }
  const old = new Map(previous?.endpoints.map(endpoint => [endpoint.id, endpoint]) ?? []);
  const seen = new Set(source.endpoints.map(endpoint => endpoint.id));
  for (const endpoint of source.endpoints) {
    const prior = old.get(endpoint.id);
    if (!prior) change('endpoint', endpoint.id, endpoint.displayName, 'added');
    else {
      const fields = endpointFields.filter(field => (field !== 'tags' || endpoint.tags !== null)
        && JSON.stringify(endpoint[field]) !== JSON.stringify(prior[field]));
      if (fields.length) change('endpoint', endpoint.id, endpoint.displayName, 'changed', fields);
    }
  }
  for (const endpoint of old.values()) if (!seen.has(endpoint.id)) {
    change('endpoint', endpoint.id, endpoint.displayName, source.endpointState === 'complete' ? 'not-observed' : 'retained');
  }
  return changes;
}
