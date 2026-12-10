import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MigrationRecord } from '@rayfin-app/shared';
import type { WorkspaceInventory } from '@/services/fabric-discovery';
import { EndpointInventory } from './EndpointInventory';
import { ResourceInspectorProvider, ResourceLink } from './ResourceInspector';

const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const domain = { id: id(3), displayName: 'Finance', parentDomainId: null, description: 'Finance inventory' };
const workspace: WorkspaceInventory = {
  workspace: { id: id(1), displayName: 'Operations', description: 'Saved workspace description', type: 'Workspace',
    capacityId: id(2), capacityRegion: 'West US 3', domainId: domain.id, tags: [] },
  capacity: { id: id(2), displayName: 'Analytics capacity', sku: 'F64', region: 'West US 3', state: 'Active' },
  capacityError: null, domain, domainPath: [domain], domainError: null,
  endpoints: [{ id: id(4), workspaceId: id(1), displayName: 'Orders', description: '', tags: [] }],
  endpointState: 'error', endpointError: { code: 'HTTP403', message: 'Endpoint inventory access denied', requestId: null, retryAfterSeconds: null },
  observation: { runId: 'source-run', firstSeenAt: '2026-11-16T12:00:00Z', lastSeenAt: '2026-11-16T12:00:00Z', changedAt: '2026-11-16T12:00:00Z', notSeenInLatestFullScan: true },
};
const record: MigrationRecord = { id: 'workspace-record', name: 'Operations', kind: 'workspace', mode: 'manual', workspaceId: id(1),
  endpointId: null, snapshotId: 'revision', chunkCount: 1, updatedAt: '2026-11-16T12:00:00Z', owner_id: 'owner' };
const reference = { kind: 'workspace' as const, id: id(1), label: 'Operations' };
const descriptors = new Map(['show', 'showModal', 'close'].map(name => [name, Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, name)]));
const show = vi.fn(function(this: HTMLDialogElement) { this.open = true; });
const showModal = vi.fn(function(this: HTMLDialogElement) { this.open = true; });

beforeAll(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'show', { configurable: true, value: show });
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value: showModal });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value: function(this: HTMLDialogElement) { this.open = false; } });
});
beforeEach(() => {
  show.mockClear(); showModal.mockClear();
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
});
afterEach(() => vi.unstubAllGlobals());
afterAll(() => {
  for (const [name, descriptor] of descriptors) {
    if (descriptor) Object.defineProperty(HTMLDialogElement.prototype, name, descriptor);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, name);
  }
});

describe('saved resource inspection', () => {
  it('navigates one panel, retains incomplete evidence and restores focus without opening, filtering or writing an item', () => {
    const filter = vi.fn(), open = vi.fn(), history = vi.fn(), source = vi.fn();
    render(<ResourceInspectorProvider workspaces={[workspace]} records={[record]} domains={[domain]}
      onOpenWorkspace={open} onOpenHistory={history} onSourceRun={source}>
      <ResourceLink resource={reference} onFilter={filter}>Operations</ResourceLink>
    </ResourceInspectorProvider>);
    const opener = screen.getByRole('button', { name: 'Inspect workspace Operations' });
    opener.focus(); fireEvent.click(opener);
    let panel = screen.getByRole('dialog', { name: 'Operations' });
    expect(within(panel).getByRole('heading', { name: 'Operations' })).toHaveFocus();
    expect(panel).toHaveTextContent('Inventory incomplete');
    expect(panel).toHaveTextContent('Endpoint inventory access denied');
    expect(panel).toHaveTextContent('Not seen in the latest full scan');
    expect(panel).toHaveTextContent('Added manually');
    expect(within(panel).getByRole('link', { name: 'Open in Fabric' })).toHaveAttribute('href', `https://app.fabric.microsoft.com/groups/${id(1)}/list`);
    fireEvent.click(within(panel).getByRole('button', { name: 'Analytics capacity' }));
    panel = screen.getByRole('dialog', { name: 'Analytics capacity' });
    expect(panel).toHaveTextContent('F64');
    expect(panel).toHaveTextContent('1 related workspaces in loaded inventory');
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    fireEvent.click(within(panel).getByRole('button', { name: 'Back' }));
    panel = screen.getByRole('dialog', { name: 'Operations' });
    expect(within(panel).getByRole('heading', { name: 'Operations' })).toHaveFocus();
    fireEvent.click(within(panel).getByRole('button', { name: 'Finance' }));
    expect(screen.getByRole('dialog', { name: 'Finance' })).toHaveTextContent('Finance inventory');
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
    expect(opener).toHaveAttribute('aria-expanded', 'false');
    expect(filter).not.toHaveBeenCalled(); expect(open).not.toHaveBeenCalled();
    expect(history).not.toHaveBeenCalled(); expect(source).not.toHaveBeenCalled();
    expect(show).toHaveBeenCalledOnce(); expect(showModal).not.toHaveBeenCalled();
  });

  it('keeps unresolved metadata honest and filters only after an explicit action', () => {
    const filter = vi.fn();
    render(<ResourceInspectorProvider workspaces={[{ ...workspace, capacity: null,
      capacityError: { code: 'HTTP403', message: 'Capacity metadata access denied', requestId: null, retryAfterSeconds: null } }]} records={[]}>
      <ResourceLink resource={{ kind: 'capacity', id: id(2), label: 'Assigned capacity' }} onFilter={filter}>Assigned capacity</ResourceLink>
    </ResourceInspectorProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Inspect capacity Assigned capacity' }));
    const panel = screen.getByRole('dialog', { name: 'Assigned capacity' });
    expect(panel).toHaveTextContent('Capacity metadata access denied');
    expect(panel).not.toHaveTextContent('Active');
    expect(filter).not.toHaveBeenCalled();
    fireEvent.click(within(panel).getByRole('button', { name: 'Filter inventory' }));
    expect(filter).toHaveBeenCalledWith({ kind: 'capacity', id: id(2), label: 'Assigned capacity' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('uses a modal sheet on mobile and dismisses native cancellation', () => {
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
    render(<ResourceInspectorProvider workspaces={[workspace]} records={[]}>
      <ResourceLink resource={reference}>Operations</ResourceLink>
    </ResourceInspectorProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Inspect workspace Operations' }));
    expect(showModal).toHaveBeenCalledOnce(); expect(show).not.toHaveBeenCalled();
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { bubbles: true, cancelable: true }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('keeps information readable while navigation actions are blocked by ongoing work', () => {
    const open = vi.fn(), history = vi.fn(), source = vi.fn();
    render(<ResourceInspectorProvider workspaces={[workspace]} records={[record]} busy
      onOpenWorkspace={open} onOpenHistory={history} onSourceRun={source}>
      <ResourceLink resource={reference}>Operations</ResourceLink>
    </ResourceInspectorProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Inspect workspace Operations' }));
    const panel = screen.getByRole('dialog', { name: 'Operations' });
    expect(panel).toHaveTextContent('Saved workspace description');
    for (const name of ['Open full details', 'View item history', 'View source run']) {
      expect(within(panel).getByRole('button', { name })).toBeDisabled();
    }
    expect(within(panel).getByRole('button', { name: 'Close resource information' })).toBeEnabled();
    expect(open).not.toHaveBeenCalled(); expect(history).not.toHaveBeenCalled(); expect(source).not.toHaveBeenCalled();
  });

  it('wires inventory names to inspection without changing filters or invoking discovery, checks or registration', () => {
    const open = vi.fn(), select = vi.fn(), enqueue = vi.fn(async () => {});
    render(<ResourceInspectorProvider workspaces={[workspace]} records={[]} domains={[domain]}>
      <EndpointInventory records={[]} busy={false} onOpen={open} onSelect={select} onWorkspace={open}
        discovery={{ snapshot: { workspaces: [workspace], domains: [domain], startedAt: '2026-11-16T12:00:00Z', completedAt: null,
          scannedWorkspaces: 1, totalWorkspaces: 1, workspaceErrors: [] }, runs: [], error: '', running: false, loading: false,
          stop: vi.fn(), reload: vi.fn(async () => {}), enqueue }} />
    </ResourceInspectorProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Inspect workspace Operations' }));
    expect(screen.getByRole('dialog', { name: 'Operations' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Workspace: All' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Close resource information' }));
    fireEvent.click(screen.getByRole('button', { name: 'Inspect domain Finance' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Filter inventory' }));
    expect(screen.getByRole('table', { name: 'Workspaces' })).toHaveTextContent('Operations');
    expect(screen.getByRole('button', { name: 'Domain: Finance' })).toBeVisible();
    expect(open).not.toHaveBeenCalled(); expect(select).not.toHaveBeenCalled(); expect(enqueue).not.toHaveBeenCalled();
  });
});
