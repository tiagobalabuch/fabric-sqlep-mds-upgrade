import { Identifier } from '@/components/MetadataPresentation';
import { ResourceLink } from './ResourceInspector';

export function MigrationContext({ workspaceName, workspaceId, endpointName, endpointId }: {
  workspaceName?: string; workspaceId: string; endpointName?: string; endpointId: string;
}) {
  return <section aria-label="Migration context" className="rounded-t-2xl border-b border-border bg-card px-400 py-300 md:px-600">
    <dl className="grid gap-300 text-200 sm:grid-cols-2 sm:gap-500">
      {[['Workspace', workspaceName, workspaceId], ['SQL endpoint', endpointName, endpointId]].map(([label, name, id]) =>
        <div key={label} className="min-w-0">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="mt-100 text-300 font-semibold [overflow-wrap:anywhere]">{label === 'Workspace'
            ? <ResourceLink resource={{ kind: 'workspace', id: id || '', label: name?.trim() || 'Name unavailable' }} compact>{name?.trim() || 'Name unavailable'}</ResourceLink>
            : name?.trim() || 'Name unavailable'}</dd>
          <dt className="sr-only">{label} ID</dt>
          <dd>{id ? <Identifier label={`${label} ID`} value={id} full /> : <span className="text-muted-foreground">ID unavailable</span>}</dd>
        </div>)}
    </dl>
  </section>;
}
