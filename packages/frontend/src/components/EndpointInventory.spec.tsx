import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EndpointInventory } from './EndpointInventory';
import { MigrationCountsHelp } from './MigrationSummary';
import type { DiscoverySnapshot } from '@/services/fabric-discovery';
import type { DiscoveryRun, MigrationRecord } from '@rayfin-app/shared';
import { initialPlan, newTable, v1Assessment, type MigrationPlan } from '@/lib/migration';
import { loadMigration } from '@/services/migration-store';

vi.mock('@/services/migration-store', () => ({ loadMigration: vi.fn() }));
const id = (value: number) => `00000000-0000-0000-0000-${String(value).padStart(12, '0')}`;
const stamp = '2026-11-13T18:00:00Z';
const snapshot: DiscoverySnapshot = {
  startedAt: stamp, completedAt: stamp, scannedWorkspaces: 3, totalWorkspaces: 3, workspaceErrors: [],
  workspaces: [
    { name: 'Advisor', names: ['AdventureWorks', 'TPCH'] },
    { name: 'advisor-app', names: ['Warehouse advisor'] },
    { name: 'Learning', names: ['Learning lakehouse'] },
  ].map((value, i) => ({
    workspace: { id: id(i + 1), displayName: value.name, type: 'Workspace', description: '',
      capacityId: id(9), capacityRegion: 'West US 3', tags: [{ id: 'tag', displayName: 'Production' }] },
    endpoints: value.names.map((name, j) => ({ id: id(100 + i * 10 + j), displayName: name,
      workspaceId: id(i + 1), description: '', tags: [] })),
    endpointState: 'complete', endpointError: null, capacityError: null,
    capacity: { id: id(9), displayName: 'Analytics capacity', sku: 'F64', region: 'West US 3', state: 'Active' },
  })),
};
const record = (value = 0): MigrationRecord => ({ id: `record-${value}`, name: snapshot.workspaces[0].endpoints[value]?.displayName || `Endpoint ${value}`,
  workspaceId: id(1), endpointId: id(100 + value), kind: 'endpoint', mode: 'manual', snapshotId: `snapshot-${value}`,
  chunkCount: 1, updatedAt: stamp, owner_id: 'owner' });
const plan = (row: MigrationRecord): MigrationPlan => ({ ...initialPlan, name: row.name, workspaceId: row.workspaceId || '', endpointId: row.endpointId || '' });
function checked(row: MigrationRecord, version: 'V1' | 'V2'): MigrationPlan {
  return { ...plan(row), version, versionCheckedAt: stamp, versionEvidence: 'API result reference',
    versionAttempt: { kind: 'version', state: 'Succeeded', workspaceId: row.workspaceId!, endpointId: row.endpointId!,
      requestedAt: stamp, observedAt: stamp, httpStatus: 200, requestId: null, operationId: null, retryAfterSeconds: null, message: 'Verified fixture result' } };
}
function validated(row: MigrationRecord): MigrationPlan {
  return { ...checked(row, 'V2'), preflightAt: '2026-11-13T16:00:00Z',
    preflightEvidence: 'Assessment reference', inventoryReconciled: true, operation: 'Succeeded', operationMode: 'Synchronous',
    submittedAt: '2026-11-13T17:00:00Z', operationEvidence: 'Complete upgrade result',
    upgradeAttempt: { ...checked(row, 'V2').versionAttempt!, kind: 'upgrade',
      requestedAt: '2026-11-13T17:00:00Z', observedAt: '2026-11-13T17:30:00Z' },
    upgradeResult: { syncArchitectureVersion: 'V2', itemMigrationStatus: 'Succeeded',
      tableStatuses: [{ schema: 'dbo', tableName: 'required', syncArchitectureVersion: 'V2', error: null, lastSuccessfulSyncDateTime: null }] },
    tables: [{ ...newTable('dbo.required'), readiness: 'pass', version: 'V2', evidence: 'API results' }] };
}
function setup(options: { snapshot?: DiscoverySnapshot | null; records?: MigrationRecord[]; runs?: DiscoveryRun[]; error?: string; workspaceView?: string; bulk?: boolean; removalBlocked?: boolean; busy?: boolean } = {}) {
  const onSelect = vi.fn(), onOpen = vi.fn(), onWorkspace = vi.fn(), onCheckVersion = vi.fn(), enqueue = vi.fn(async () => {});
  const onDiscovery = vi.fn();
  const onCheckVersions = vi.fn();
  const onRemove = vi.fn();
  const component = (records = options.records || []) => <><MigrationCountsHelp /><EndpointInventory records={records} busy={options.busy ?? false}
    onSelect={onSelect} onOpen={onOpen} onWorkspace={onWorkspace} onCheckVersion={onCheckVersion} onCheckVersions={options.bulk ? onCheckVersions : undefined} onDiscovery={onDiscovery} workspaceView={options.workspaceView}
    onRemove={onRemove} removalBlocked={options.removalBlocked}
    discovery={{ snapshot: options.snapshot === null ? undefined : options.snapshot || snapshot,
      runs: options.runs || [], error: options.error || '', loading: false, running: false,
      stop: vi.fn(), reload: vi.fn(async () => {}), enqueue }} /></>;
  const view = render(component());
  return { ...view, onSelect, onOpen, onWorkspace, onCheckVersion, onCheckVersions, onDiscovery, enqueue, onRemove,
    refresh: (records: MigrationRecord[]) => view.rerender(component(records)) };
}
const endpointRows = () => screen.getAllByRole('row', { name: /^SQL endpoint / });
const chooseTab = (name: string) => fireEvent.click(screen.getByRole('tab', { name: new RegExp(`^${name} \\(`) }));
const workspaceDisclosure = (name: string) => screen.getByRole('button', { name: label => label === `Expand workspace ${name}` || label === `Collapse workspace ${name}` });
const workspaceCount = (name: string) => within(screen.getByRole('article', { name: `Workspace group ${name}` })).getByTitle(/^Matching endpoints across all pages(?:; \+ means inventory is incomplete)?$/);
function openInventoryFilter(label: string) {
  fireEvent.click(within(screen.getByRole('group', { name: 'Inventory filters' })).getByRole('button', { name: new RegExp(`^${label}:`) }));
  return screen.getByRole('dialog', { name: `${label} filter options` });
}
function chooseStatus(name: string) {
  fireEvent.click(within(openInventoryFilter('Status')).getByRole('button', { name }));
}

describe('compact endpoint-first inventory', () => {
  beforeEach(() => {
    vi.mocked(loadMigration).mockReset();
    vi.mocked(loadMigration).mockImplementation(async row => ({ plan: plan(row), events: [] }));
  });

  it('keeps only one filter open and restores focus after Escape', async () => {
    setup();
    openInventoryFilter('Workspace');
    expect(screen.getByRole('textbox', { name: 'Search workspace options' })).toHaveFocus();
    const status = screen.getByRole('button', { name: 'Status: All' });
    openInventoryFilter('Status');
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(screen.queryByRole('textbox', { name: 'Search workspace options' })).not.toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(status).toHaveFocus());
  });

  it('balances workspace colors even for clustered IDs and after filtering or paging', () => {
    const data = { ...snapshot, workspaces: Array.from({ length: 31 }, (_, i) => ({
      ...snapshot.workspaces[0],
      workspace: { ...snapshot.workspaces[0].workspace, id: id(3 * i + 1), displayName: `${i < 5 ? 'Match' : 'Other'} workspace ${i}` },
      endpoints: [{ ...snapshot.workspaces[0].endpoints[0], workspaceId: id(3 * i + 1), id: id(1000 + i) }],
    })) };
    setup({ snapshot: data });
    const balanced = (expected: number) => {
      const groups = screen.getAllByRole('article', { name: /^Workspace group / });
      expect(groups).toHaveLength(expected);
      const counts = new Map<string, number>();
      for (const group of groups) {
        const tone = [...group.classList].find(name => name.startsWith('category-'));
        if (!tone) throw new Error('Missing workspace color');
        counts.set(tone, (counts.get(tone) ?? 0) + 1);
      }
      expect(Math.max(...counts.values())).toBeLessThanOrEqual(Math.ceil(groups.length / 3));
      expect(Math.max(...counts.values()) - Math.min(...counts.values())).toBeLessThanOrEqual(1);
    };
    balanced(25);
    fireEvent.click(screen.getByRole('button', { name: 'Next sql endpoints page' }));
    balanced(6);
    fireEvent.change(screen.getByRole('textbox', { name: 'Search discovered inventory' }), { target: { value: 'Match' } });
    balanced(5);
    fireEvent.change(screen.getByRole('textbox', { name: 'Search discovered inventory' }), { target: { value: '' } });
    balanced(25);
    chooseTab('Workspaces');
    const rows = within(screen.getByRole('table', { name: 'Workspaces' })).getAllByRole('row', { name: /^Workspace / });
    const counts = new Map<string, number>();
    for (const row of rows) {
      const tone = [...row.classList].find(name => name.startsWith('category-'));
      if (!tone) throw new Error('Missing workspace color in Workspaces tab');
      counts.set(tone, (counts.get(tone) ?? 0) + 1);
      expect(within(row).queryByRole('button', { name: /^(Expand|Collapse) workspace / })).not.toBeInTheDocument();
    }
    expect(Math.max(...counts.values())).toBeLessThanOrEqual(Math.ceil(rows.length / 3));
    expect(Math.max(...counts.values()) - Math.min(...counts.values())).toBeLessThanOrEqual(1);
  });

  it('removes individual scope chips without clearing the other filters', () => {
    setup();
    fireEvent.click(within(openInventoryFilter('Workspace')).getByRole('button', { name: `Advisor ${id(1)}` }));
    fireEvent.click(within(openInventoryFilter('Tag')).getByRole('button', { name: 'Production tag' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Search discovered inventory' }), { target: { value: 'TPCH' } });
    expect(endpointRows()).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Clear search filter' }));
    expect(endpointRows()).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Clear workspace filter' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Clear tag filter' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Clear workspace filter' }));
    expect(endpointRows()).toHaveLength(4);
    expect(screen.getByRole('button', { name: 'Clear tag filter' })).toBeVisible();
  });

  it('expands endpoint details independently without changing selection or starting operations', () => {
    const view = setup({ bulk: true });
    const first = screen.getByRole('button', { name: 'Expand endpoint AdventureWorks' });
    const second = screen.getByRole('button', { name: 'Expand endpoint TPCH' });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select endpoint AdventureWorks for version check' }));
    fireEvent.click(first); fireEvent.click(second);
    expect(screen.getByRole('region', { name: 'Endpoint details for AdventureWorks' })).toBeVisible();
    expect(screen.getByRole('region', { name: 'Endpoint details for TPCH' })).toBeVisible();
    fireEvent.click(first);
    expect(first).toHaveAttribute('aria-expanded', 'false');
    expect(second).toHaveAttribute('aria-expanded', 'true');
    expect(screen.queryByRole('region', { name: 'Endpoint details for AdventureWorks' })).not.toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Select endpoint AdventureWorks for version check' })).toBeChecked();
    expect(endpointRows()[0]).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(workspaceDisclosure('Advisor'));
    expect(screen.getByRole('button', { name: 'Expand workspace Advisor' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('checkbox', { name: 'Select matching endpoints in workspace Advisor for version checks' })).toBePartiallyChecked();
    fireEvent.click(workspaceDisclosure('Advisor'));
    expect(screen.getByRole('region', { name: 'Endpoint details for TPCH' })).toBeVisible();
    expect(screen.queryByRole('region', { name: 'Endpoint details for AdventureWorks' })).not.toBeInTheDocument();
    expect(view.onSelect).not.toHaveBeenCalled();
    expect(view.onOpen).not.toHaveBeenCalled();
    expect(view.onCheckVersion).not.toHaveBeenCalled();
    expect(view.onCheckVersions).not.toHaveBeenCalled();
    expect(view.enqueue).not.toHaveBeenCalled();
  });

  it('deduplicates workspace filter targets before discovery loads without removing registrations', () => {
    const first = { ...record(), kind: 'workspace' as const, endpointId: null, name: 'Advisor' };
    const duplicate = { ...first, id: 'duplicate-registration', name: 'Advisor alias' };
    const distinct = { ...first, id: 'distinct-registration', workspaceId: id(2) };
    const errors = vi.spyOn(console, 'error');
    try {
      const view = setup({ snapshot: null, records: [first, duplicate, distinct] });
      const disclosure = openInventoryFilter('Workspace');
      const options = within(disclosure).getByRole('list', { name: 'Workspace options' });
      expect(within(options).getAllByRole('button')).toHaveLength(2);
      expect(within(options).queryByRole('button', { name: `Advisor alias ${id(1)}` })).not.toBeInTheDocument();
      fireEvent.click(within(options).getByRole('button', { name: `Advisor ${id(1)}` }));
      chooseTab('Workspaces');
      const table = screen.getByRole('table', { name: 'Workspaces' });
      expect(within(table).getByRole('row', { name: 'Workspace Advisor' })).toBeVisible();
      expect(within(table).getByRole('row', { name: 'Workspace Advisor alias' })).toBeVisible();
      expect(within(table).getAllByRole('row')).toHaveLength(3);
      expect(view.onRemove).not.toHaveBeenCalled();
      expect(errors.mock.calls.some(([message]) => String(message).includes('same key'))).toBe(false);
    } finally { errors.mockRestore(); }
  });

  it('offers exact app-only removal targets for discovered endpoints and workspaces without creating registrations', () => {
    const view = setup();
    fireEvent.click(screen.getByLabelText('Actions for endpoint AdventureWorks'));
    fireEvent.click(screen.getByRole('button', { name: 'Remove AdventureWorks from MD SyncLens' }));
    expect(view.onRemove).toHaveBeenLastCalledWith({ kind: 'endpoint', name: 'AdventureWorks', workspaceId: id(1), endpointId: id(100), recordId: undefined });
    chooseTab('Workspaces');
    fireEvent.click(screen.getByRole('button', { name: 'Remove Advisor from MD SyncLens' }));
    expect(view.onRemove).toHaveBeenLastCalledWith({ kind: 'workspace', name: 'Advisor', workspaceId: id(1), recordId: undefined });
    expect(view.onSelect).not.toHaveBeenCalled();
    expect(view.enqueue).not.toHaveBeenCalled();
  });

  it.each([
    { removalBlocked: true, reason: 'Wait for discovery and active operations to finish.' },
    { busy: true, reason: 'Wait for the current action to finish.' },
  ])('explains disabled removal while work is active: $reason', ({ reason, ...options }) => {
    const view = setup(options);
    fireEvent.click(screen.getByLabelText('Actions for endpoint AdventureWorks'));
    const remove = screen.getByRole('button', { name: 'Remove AdventureWorks from MD SyncLens' });
    expect(remove).toBeDisabled();
    fireEvent.click(remove);
    expect(view.onRemove).not.toHaveBeenCalled();
    expect(remove).toHaveAttribute('title', reason);
    const actions = screen.getByLabelText('Actions for workspace Advisor');
    fireEvent.click(actions);
    const workspaceRemove = screen.getByRole('button', { name: 'Remove Advisor from MD SyncLens' });
    expect(workspaceRemove).toBeDisabled();
    expect(workspaceRemove).toHaveTextContent(reason);
    fireEvent.click(within(workspaceRemove).getByText(reason));
    expect(actions.closest('details')!.open).toBe(true);
    expect(view.onRemove).not.toHaveBeenCalled();
  });

  it('keeps workspace removal behind a dismissible overflow without changing endpoint removal targets', () => {
    const view = setup();
    const actions = screen.getByLabelText('Actions for workspace Advisor');
    const disclosure = actions.closest('details')!;
    expect(screen.getByRole('button', { name: 'View workspace Advisor' })).not.toBeVisible();
    expect(screen.getByRole('button', { name: 'Remove Advisor from MD SyncLens' })).not.toBeVisible();
    fireEvent.click(actions);
    expect([...disclosure.querySelectorAll('button, a')].map(item => item.textContent)).toEqual([
      'View workspace details', 'Open in Fabric', 'Remove workspace from app',
    ]);
    expect(within(disclosure).getByRole('separator')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Remove Advisor from MD SyncLens' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Remove Advisor from MD SyncLens' })).not.toHaveAttribute('title');
    fireEvent.keyDown(disclosure, { key: 'Escape' });
    expect(disclosure.open).toBe(false);
    expect(actions).toHaveFocus();
    fireEvent.click(actions);
    fireEvent.click(screen.getByRole('button', { name: 'Remove Advisor from MD SyncLens' }));
    expect(view.onRemove).toHaveBeenCalledExactlyOnceWith({ kind: 'workspace', name: 'Advisor', workspaceId: id(1), recordId: undefined });
    expect(disclosure.open).toBe(false);
    expect(screen.getByRole('button', { name: 'Remove TPCH from MD SyncLens' })).not.toBeVisible();
    const endpointActions = screen.getByLabelText('Actions for endpoint TPCH');
    fireEvent.click(endpointActions);
    expect(screen.getByRole('button', { name: 'Remove TPCH from MD SyncLens' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Remove TPCH from MD SyncLens' })).not.toHaveAttribute('title');
    fireEvent.keyDown(endpointActions, { key: 'Escape' });
    expect(endpointActions.closest('details')!.open).toBe(false);
    expect(endpointActions).toHaveFocus();
    expect(view.onSelect).not.toHaveBeenCalled();
  });

  it('keeps one footer page-size control recoverable when a larger page fits and hides it for small filtered lists', () => {
    const data = { ...snapshot, workspaces: [{ ...snapshot.workspaces[0], endpoints: Array.from({ length: 30 }, (_, i) => ({
      ...snapshot.workspaces[0].endpoints[0], id: id(100 + i), displayName: `Endpoint ${String(i).padStart(3, '0')}`,
    })) }] };
    setup({ snapshot: data });
    expect(endpointRows()).toHaveLength(25);
    const pager = screen.getByRole('navigation', { name: 'SQL endpoints pagination' });
    expect(screen.getAllByRole('combobox', { name: 'Rows per page' })).toHaveLength(1);
    fireEvent.change(within(pager).getByRole('combobox', { name: 'Rows per page' }), { target: { value: '50' } });
    expect(endpointRows()).toHaveLength(30);
    expect(within(pager).queryByRole('button', { name: 'Next sql endpoints page' })).not.toBeInTheDocument();
    fireEvent.change(within(pager).getByRole('combobox', { name: 'Rows per page' }), { target: { value: '25' } });
    expect(endpointRows()).toHaveLength(25);
    fireEvent.change(screen.getByRole('textbox', { name: 'Search discovered inventory' }), { target: { value: 'Endpoint 029' } });
    expect(endpointRows()).toHaveLength(1);
    expect(screen.queryByRole('navigation', { name: 'SQL endpoints pagination' })).not.toBeInTheDocument();
  });

  it('collapses the visible workspace groups and restores them without changing filters', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Collapse all' }));
    expect(screen.queryAllByRole('row', { name: /^SQL endpoint / })).toHaveLength(0);
    expect(screen.getAllByRole('button', { name: /^Expand workspace / })).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: 'Expand all' }));
    expect(endpointRows()).toHaveLength(4);
    expect(screen.queryByRole('button', { name: 'Reset filters' })).not.toBeInTheDocument();
  });

  it('captures all scoped unchecked endpoints across pages for explicit bulk confirmation and excludes recorded attempts', async () => {
    const many: DiscoverySnapshot = { ...snapshot, workspaces: [{ ...snapshot.workspaces[0], endpoints: Array.from({ length: 101 }, (_, index) => ({
      id: id(100 + index), workspaceId: id(1), displayName: `Endpoint ${index}`, description: '', tags: [],
    })) }] };
    const attempted = record(0);
    vi.mocked(loadMigration).mockResolvedValue({ plan: { ...plan(attempted), versionAttempt: {
      kind: 'version', workspaceId: id(1), endpointId: id(100), requestedAt: stamp, observedAt: stamp,
      state: 'Unavailable', httpStatus: 404, requestId: null, operationId: null, retryAfterSeconds: null, message: 'API unavailable',
    } }, events: [] });
    const view = setup({ snapshot: many, records: [attempted], bulk: true });
    const button = await screen.findByRole('button', { name: 'Check unchecked versions (100)' });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    expect(view.onCheckVersions).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole('textbox', { name: 'Search discovered inventory' }), { target: { value: 'Endpoint 9' } });
    expect(screen.queryByRole('button', { name: 'Start version checks' })).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole('textbox', { name: 'Search discovered inventory' }), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Check unchecked versions (100)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start version checks' }));
    expect(view.onCheckVersions.mock.calls[0][0]).toHaveLength(100);
    expect(view.onCheckVersions.mock.calls[0][0].some((row: { endpointId: string }) => row.endpointId === id(100))).toBe(false);
    expect(screen.queryByRole('button', { name: 'Reset filters' })).not.toBeInTheDocument();
  });

  it('distinguishes page selection from the whole filtered workspace across pages and submits only after confirmation', () => {
    const data = { ...snapshot, workspaces: [{ ...snapshot.workspaces[0], endpoints: Array.from({ length: 101 }, (_, i) => ({
      ...snapshot.workspaces[0].endpoints[0], id: id(100 + i), displayName: `Endpoint ${String(i).padStart(3, '0')}`,
    })) }] };
    const view = setup({ snapshot: data, bulk: true });
    const pageSelect = screen.getByRole('checkbox', { name: 'Select eligible endpoints on this page' });
    const workspaceSelect = screen.getByRole('checkbox', { name: 'Select matching endpoints in workspace Advisor for version checks' });
    fireEvent.click(pageSelect);
    expect(screen.getByText('25 selected across this filter scope')).toBeVisible();
    expect(within(screen.getByRole('group', { name: 'Endpoint selection' })).getByRole('button', { name: 'Check selected versions (25)' })).toBeVisible();
    expect(screen.queryByRole('button', { name: /Check unchecked versions/ })).not.toBeInTheDocument();
    expect(workspaceSelect).toBePartiallyChecked();
    expect(workspaceSelect).toHaveAttribute('aria-checked', 'mixed');
    fireEvent.click(screen.getByRole('button', { name: 'Next sql endpoints page' }));
    expect(pageSelect).not.toBeChecked();
    expect(screen.getByText('This page (25)')).toBeVisible();
    expect(screen.getByRole('checkbox', { name: 'Select matching endpoints in workspace Advisor for version checks' })).toBePartiallyChecked();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select matching endpoints in workspace Advisor for version checks' }));
    expect(screen.getByText('101 selected across this filter scope')).toBeVisible();
    expect(endpointRows()).toHaveLength(25);
    expect(view.onCheckVersions).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Check selected versions (101)' }));
    expect(screen.getByRole('region', { name: 'Confirm scoped version checks' })).toHaveTextContent('Check 101 selected endpoints, across all pages?');
    expect(view.onCheckVersions).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Start version checks' }));
    const [targets, uncheckedOnly] = view.onCheckVersions.mock.calls[0];
    expect(targets.map((row: { endpointId: string }) => row.endpointId)).toEqual(data.workspaces[0].endpoints.map(row => row.id));
    expect(uncheckedOnly).toBe(false);
    expect(screen.getByText('0 selected across this filter scope')).toBeVisible();
  });

  it('invalidates selection and confirmation when filters change, without restoring them on return', () => {
    const view = setup({ bulk: true });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select endpoint AdventureWorks for version check' }));
    fireEvent.click(screen.getByRole('button', { name: 'Check selected versions (1)' }));
    const search = screen.getByRole('textbox', { name: 'Search discovered inventory' });
    fireEvent.change(search, { target: { value: 'TPCH' } });
    expect(screen.queryByRole('button', { name: 'Start version checks' })).not.toBeInTheDocument();
    expect(screen.getByText('0 selected across this filter scope')).toBeVisible();
    fireEvent.change(search, { target: { value: '' } });
    expect(screen.getByRole('checkbox', { name: 'Select endpoint AdventureWorks for version check' })).not.toBeChecked();
    expect(screen.queryByRole('button', { name: 'Start version checks' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Select all matching (4)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Clear selection' }));
    expect(screen.getByText('0 selected across this filter scope')).toBeVisible();
    expect(view.onCheckVersions).not.toHaveBeenCalled();
  });

  it('allows explicit rechecks of prior results but excludes pending checks and invalid identities', async () => {
    const pending = record(0), unavailable = record(1);
    vi.mocked(loadMigration).mockImplementation(async row => ({
      plan: { ...checked(row, 'V1'), versionAttempt: { ...checked(row, 'V1').versionAttempt!,
        state: row.id === pending.id ? 'Pending' : 'Unavailable' } }, events: [],
    }));
    const data = { ...snapshot, workspaces: [{ ...snapshot.workspaces[0], endpoints: [
      ...snapshot.workspaces[0].endpoints, { ...snapshot.workspaces[0].endpoints[0], id: 'invalid', displayName: 'Invalid endpoint' },
    ] }] };
    const view = setup({ snapshot: data, bulk: true, records: [pending, unavailable] });
    const selectAll = await screen.findByRole('button', { name: 'Select all matching (1)' });
    await waitFor(() => expect(selectAll).toBeEnabled());
    expect(screen.getByRole('checkbox', { name: 'Select endpoint AdventureWorks for version check' })).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: 'Select endpoint Invalid endpoint for version check' })).toBeDisabled();
    fireEvent.click(selectAll);
    expect(screen.getByRole('checkbox', { name: 'Select endpoint TPCH for version check' })).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Check selected versions (1)' }));
    expect(screen.getByRole('region', { name: 'Confirm scoped version checks' })).toHaveTextContent('prior results will be checked again');
    fireEvent.click(screen.getByRole('button', { name: 'Start version checks' }));
    expect(view.onCheckVersions.mock.calls[0][0].map((row: { endpointId: string }) => row.endpointId)).toEqual([id(101)]);
    expect(view.onCheckVersions.mock.calls[0][1]).toBe(false);
  });

  it('disables selected-target submission while another action is busy and drops removed targets', () => {
    const options = { bulk: true, busy: false, snapshot };
    const view = setup(options);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select endpoint AdventureWorks for version check' }));
    fireEvent.click(screen.getByRole('button', { name: 'Check selected versions (1)' }));
    options.busy = true;
    view.refresh([]);
    expect(screen.getByRole('button', { name: 'Start version checks' })).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: 'Select endpoint TPCH for version check' })).toBeDisabled();
    options.busy = false;
    options.snapshot = { ...snapshot, workspaces: [{ ...snapshot.workspaces[0], endpoints: [snapshot.workspaces[0].endpoints[1]] }] };
    view.refresh([]);
    expect(screen.getByText('0 selected across this filter scope')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Start version checks' })).not.toBeInTheDocument();
    options.snapshot = snapshot;
    view.refresh([]);
    expect(screen.getByRole('checkbox', { name: 'Select endpoint AdventureWorks for version check' })).not.toBeChecked();
    expect(view.onCheckVersions).not.toHaveBeenCalled();
  });

  it('shows four estate tabs without operational counts or placeholder KPI cards', async () => {
    const view = setup({ snapshot: null });
    expect(screen.getAllByRole('tab').map(tab => tab.getAttribute('aria-label'))).toEqual([
      'SQL endpoints (0)', 'Workspaces (0)', 'Domains (0)', 'Capacities (0)',
    ]);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByText('Assigned capacities')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Export|Import/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Unconfirmed version breakdown' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'V1 preflight assessment' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'No SQL endpoints yet' })).toBeVisible();
    expect(screen.queryByText('Less searching. More clarity.')).not.toBeInTheDocument();
    expect(screen.queryByText(/Discover existing workspaces, SQL endpoints, domains/)).not.toBeInTheDocument();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Go to discovery' })));
    expect(view.onDiscovery).toHaveBeenCalledOnce();
    expect(view.enqueue).not.toHaveBeenCalled();
  });

  it('shows endpoints immediately with workspace, status, and direct version/open actions', () => {
    const view = setup();
    fireEvent.click(screen.getByRole('radio', { name: 'Flat list' }));
    expect(endpointRows()).toHaveLength(4);
    const row = screen.getByRole('row', { name: 'SQL endpoint TPCH' });
    expect(within(row).getByText('Advisor')).toBeVisible();
    expect(within(row).getByText('Version not checked')).toBeVisible();
    expect(within(row).getByText('Not checked')).toBeVisible();
    expect(within(row).getByRole('button', { name: 'Check version' })).toBeEnabled();
    fireEvent.click(within(row).getByRole('button', { name: 'Check version' }));
    expect(view.onCheckVersion).toHaveBeenCalledWith(expect.objectContaining({ workspaceId: id(1), endpointId: id(101) }), undefined);
    fireEvent.click(within(row).getByRole('button', { name: 'Review TPCH' }));
    expect(view.onSelect).toHaveBeenCalledWith(snapshot.workspaces[0].endpoints[1], snapshot.workspaces[0].workspace, stamp);
    expect(screen.queryByText('Endpoint details')).not.toBeInTheDocument();
  });

  it('counts confirmed versions and strict V1 readiness beyond page 100 and filters through summary tiles', async () => {
    const data = { ...snapshot, workspaces: [{ ...snapshot.workspaces[0], endpoints: Array.from({ length: 101 }, (_, i) => ({
      ...snapshot.workspaces[0].endpoints[0], id: id(100 + i), displayName: `Endpoint ${String(i).padStart(3, '0')}`,
    })) }] };
    const rows = [0, 26, 50, 75, 99].map(i => record(i));
    const assessment = (row: MigrationRecord): MigrationPlan => ({ ...checked(row, 'V1'), inventoryReconciled: true,
      preflightAt: stamp, preflightEvidence: 'Expected tables reconciled',
      preflightAttempt: { ...checked(row, 'V1').versionAttempt!, kind: 'preflight', state: 'Succeeded' },
      tables: [{ ...newTable('dbo.required'), readiness: 'pass', evidence: 'Supported preflight result' }] });
    vi.mocked(loadMigration).mockImplementation(async row => ({ events: [], plan:
      row.endpointId === id(100) ? assessment(row)
        : row.endpointId === id(126) ? { ...assessment(row), tables: [{ ...newTable('dbo.required'), readiness: 'fail' }] }
        : row.endpointId === id(150) ? checked(row, 'V2')
        : row.endpointId === id(175) ? { ...assessment(row), inventoryReconciled: false }
        : { ...plan(row), versionAttempt: { ...checked(row, 'V1').versionAttempt!, state: 'Unavailable' } },
    }));
    const view = setup({ snapshot: data, records: rows });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Legacy · V1' })).toHaveTextContent('3'));
    expect(screen.getByRole('button', { name: 'SQL endpoints' })).toHaveTextContent('101');
    expect(screen.getByRole('button', { name: 'New · V2' })).toHaveTextContent('1');
    expect(within(screen.getByRole('region', { name: 'Migration summary' })).getByRole('button', { name: 'Version not confirmed' })).toHaveTextContent('97');
    expect(screen.getByRole('button', { name: 'Preflight ready' })).toBeVisible();
    expect(within(screen.getByRole('group', { name: 'Unconfirmed version breakdown' })).getByRole('button', { name: 'Not checked' })).toHaveTextContent('96');
    for (const name of ['New · V2', 'Version not confirmed']) {
      fireEvent.click(within(screen.getByRole('region', { name: 'Migration summary' })).getByRole('button', { name }));
      expect(screen.getByRole('button', { name: 'Preflight ready' })).toBeVisible();
      expect(within(screen.getByRole('group', { name: 'Unconfirmed version breakdown' })).getByRole('button', { name: 'Not checked' })).toHaveTextContent('96');
    }
    fireEvent.click(screen.getByRole('button', { name: 'Legacy · V1' }));
    expect(endpointRows()).toHaveLength(3);
    expect(screen.getByRole('button', { name: 'Preflight ready' })).toHaveTextContent('1');
    expect(screen.getByRole('button', { name: 'Blocked' })).toHaveTextContent('1');
    expect(screen.getByRole('button', { name: 'Inconclusive' })).toHaveTextContent('1');
    fireEvent.click(screen.getByRole('button', { name: 'Blocked' }));
    expect(endpointRows()).toHaveLength(1);
    expect(endpointRows()[0]).toHaveTextContent('Endpoint 026');
    expect(screen.getByRole('button', { name: 'Clear endpoint status filter' })).toHaveTextContent('Status: V1');
    expect(screen.getByRole('button', { name: 'Clear V1 preflight filter' })).toHaveTextContent('Preflight: Blocked');
    fireEvent.click(screen.getByRole('button', { name: 'Clear V1 preflight filter' }));
    expect(endpointRows()).toHaveLength(3);
    expect(screen.getByRole('button', { name: 'Clear endpoint status filter' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Clear V1 preflight filter' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Blocked' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Search discovered inventory' }), { target: { value: 'Endpoint 026' } });
    expect(screen.getByRole('button', { name: 'SQL endpoints' })).toHaveTextContent('1');
    fireEvent.click(screen.getByRole('button', { name: 'Clear endpoint status filter' }));
    expect(screen.getByRole('textbox', { name: 'Search discovered inventory' })).toHaveValue('Endpoint 026');
    expect(screen.getByRole('button', { name: 'Clear search filter' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Clear endpoint status filter' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Clear V1 preflight filter' })).not.toBeInTheDocument();
    expect(endpointRows()).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Blocked' }));
    fireEvent.click(screen.getByRole('button', { name: 'SQL endpoints' }));
    expect(endpointRows()).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
    fireEvent.click(within(screen.getByRole('region', { name: 'Migration summary' })).getByRole('button', { name: 'Version not confirmed' }));
    const breakdown = within(screen.getByRole('group', { name: 'Unconfirmed version breakdown' }));
    expect(breakdown.getByRole('button', { name: 'Not checked' })).toHaveTextContent('96');
    expect(breakdown.getByRole('button', { name: 'Unavailable / unverified' })).toHaveTextContent('1');
    fireEvent.click(breakdown.getByRole('button', { name: 'Unavailable / unverified' }));
    expect(endpointRows()).toHaveLength(1);
    expect(endpointRows()[0]).toHaveTextContent('Endpoint 099');
    expect(screen.queryByText('V2 - Migration complete')).not.toBeInTheDocument();
    expect(view.onCheckVersion).not.toHaveBeenCalled();
    expect(view.onCheckVersions).not.toHaveBeenCalled();
    expect(view.enqueue).not.toHaveBeenCalled();
  });

  it('explains unconfirmed versions before filtering and never shows empty V1 readiness cards', async () => {
    const rows = [record(0), record(1)];
    vi.mocked(loadMigration).mockImplementation(async row => ({ events: [], plan: { ...plan(row), versionAttempt: {
      ...checked(row, 'V1').versionAttempt!, state: row.id === rows[0].id ? 'Unavailable' : 'Pending',
      httpStatus: row.id === rows[0].id ? 404 : 202,
    } } }));
    setup({ records: rows });
    const breakdown = await screen.findByRole('group', { name: 'Unconfirmed version breakdown' });
    expect(breakdown).toBeVisible();
    expect(within(breakdown).getByRole('button', { name: 'Not checked' })).toHaveTextContent('2');
    expect(within(breakdown).getByRole('button', { name: 'Unavailable / unverified' })).toHaveTextContent('1');
    expect(within(breakdown).getByRole('button', { name: 'Check in progress' })).toHaveTextContent('1');
    expect(screen.queryByRole('button', { name: 'Preflight ready' })).not.toBeInTheDocument();
    expect(screen.getByText('No confirmed V1 endpoints')).toBeVisible();
    for (const [label, expectedNames] of [
      ['Not checked', ['Warehouse advisor', 'Learning lakehouse']],
      ['Unavailable / unverified', ['AdventureWorks']],
      ['Check in progress', ['TPCH']],
    ] as const) {
      fireEvent.click(within(breakdown).getByRole('button', { name: label }));
      expect(endpointRows().map(row => row.getAttribute('aria-label'))).toEqual(expectedNames.map(name => `SQL endpoint ${name}`));
      expect(within(breakdown).getByRole('button', { name: label })).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByRole('button', { name: 'Clear endpoint status filter' })).toBeVisible();
    }
    fireEvent.click(screen.getByRole('button', { name: 'New · V2' }));
    expect(breakdown).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'SQL endpoints' }));
    expect(breakdown).toBeVisible();
  });

  it('does not equate an all-V2 scope with verified table-level completion', async () => {
    const row = record();
    vi.mocked(loadMigration).mockResolvedValue({ plan: checked(row, 'V2'), events: [] });
    setup({ records: [row], snapshot: { ...snapshot, workspaces: [{ ...snapshot.workspaces[0], endpoints: [snapshot.workspaces[0].endpoints[0]] }] } });
    expect(await screen.findByText('No confirmed V1 endpoints')).toBeVisible();
    expect(screen.queryByRole('group', { name: 'Unconfirmed version breakdown' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Preflight ready' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Complete' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'V1 preflight assessment' })).not.toBeInTheDocument();
    expect(screen.getByText(/A V2 endpoint label does not establish/)).not.toBeVisible();
    fireEvent.click(screen.getByText('About these counts'));
    expect(screen.getByText(/A V2 endpoint label does not establish/)).toBeVisible();
    fireEvent.keyDown(screen.getByText('About these counts'), { key: 'Escape' });
    expect(screen.getByText(/A V2 endpoint label does not establish/)).not.toBeVisible();
    expect(screen.getByLabelText('About these counts')).toHaveFocus();
    fireEvent.click(screen.getByText('About these counts'));
    fireEvent.pointerDown(screen.getByRole('button', { name: 'SQL endpoints' }));
    expect(screen.getByText(/A V2 endpoint label does not establish/)).not.toBeVisible();
  });

  it('keeps V2 distribution and scope context stable when selecting version filters and distinguishes selection from semantic styling', async () => {
    const row = record();
    vi.mocked(loadMigration).mockResolvedValue({ plan: checked(row, 'V2'), events: [] });
    setup({ records: [row] });
    expect(await screen.findByText('1 of 4 confirmed V2 · 25%')).toBeVisible();
    expect(screen.getByText('3 workspaces · 1 known capacity')).toBeVisible();
    expect(screen.getByRole('progressbar', { name: 'Confirmed V2 share of identified endpoints' })).toHaveAttribute('aria-valuenow', '25');
    expect(within(screen.getByRole('group', { name: 'SQL endpoints summary' })).queryByText('Filtered')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'New · V2' }));
    expect(endpointRows()).toHaveLength(1);
    const selected = screen.getByRole('group', { name: 'New · V2 summary' });
    expect(selected).toHaveClass('ring-primary', 'border-t-success');
    expect(within(selected).getByText('Filtered')).toBeVisible();
    expect(screen.getByText('1 of 4 confirmed V2 · 25%')).toBeVisible();
    expect(screen.getByRole('button', { name: 'New · V2' })).not.toHaveClass('bg-accent');
    expect(screen.queryByText(/of 4 migrated/)).not.toBeInTheDocument();
    fireEvent.click(within(screen.getByRole('group', { name: 'Unconfirmed version breakdown' })).getByRole('button', { name: 'Not checked' }));
    expect(within(screen.getByRole('group', { name: 'Version not confirmed summary' })).getByText('Filtered')).toBeVisible();
  });

  it('clears only version filters from the no-V1 empty state and preserves the searched scope', () => {
    const view = setup();
    fireEvent.change(screen.getByRole('textbox', { name: 'Search discovered inventory' }), { target: { value: 'Advisor' } });
    fireEvent.click(screen.getByRole('button', { name: 'Legacy · V1' }));
    expect(screen.getByRole('button', { name: 'Show all endpoints' })).toBeVisible();
    expect(screen.queryByRole('row', { name: /^SQL endpoint / })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show all endpoints' }));
    expect(screen.getByRole('textbox', { name: 'Search discovered inventory' })).toHaveValue('Advisor');
    expect(endpointRows()).toHaveLength(3);
    expect(screen.getByRole('button', { name: 'Clear search filter' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Clear endpoint status filter' })).not.toBeInTheDocument();
    expect(view.onCheckVersion).not.toHaveBeenCalled();
    expect(view.enqueue).not.toHaveBeenCalled();
  });

  it('filters unverified responses and unreadable saved evidence into the same scorecard bucket', async () => {
    const rows = [record(0), record(1)];
    vi.mocked(loadMigration).mockImplementation(async row => {
      if (row.id === rows[1].id) throw new Error('Saved document unavailable');
      return { events: [], plan: { ...plan(row), versionAttempt: { ...checked(row, 'V1').versionAttempt!, state: 'Unmapped' } } };
    });
    setup({ records: rows });
    const breakdown = within(await screen.findByRole('group', { name: 'Unconfirmed version breakdown' }));
    expect(breakdown.getByRole('button', { name: 'Unavailable / unverified' })).toHaveTextContent('2');
    fireEvent.click(breakdown.getByRole('button', { name: 'Unavailable / unverified' }));
    expect(endpointRows()).toHaveLength(2);
    expect(endpointRows().map(row => row.getAttribute('aria-label'))).toEqual(['SQL endpoint AdventureWorks', 'SQL endpoint TPCH']);
    expect(screen.getAllByRole('alert').some(alert => alert.textContent?.includes('Some saved checks could not be read'))).toBe(true);
  });

  it('does not turn unavailable inventory counts into zero-readiness or no-V1 claims', async () => {
    const row = record();
    vi.mocked(loadMigration).mockResolvedValue({ plan: checked(row, 'V1'), events: [] });
    setup({ snapshot: null, records: [row], error: 'Discovery unavailable' });
    await waitFor(() => expect(loadMigration).toHaveBeenCalled());
    expect(screen.getByRole('button', { name: 'Legacy · V1' })).toHaveTextContent('Unavailable');
    expect(screen.queryByRole('region', { name: 'V1 preflight assessment' })).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Unconfirmed version breakdown' })).not.toBeInTheDocument();
    expect(screen.queryByText(/No confirmed V1 endpoints/)).not.toBeInTheDocument();
  });

  it('does not call pending, failed, uncovered or active-upgrade assessments ready', () => {
    const row = record();
    const ready: MigrationPlan = { ...checked(row, 'V1'), inventoryReconciled: true, preflightAt: stamp,
      preflightEvidence: 'Supported assessment', preflightAttempt: { ...checked(row, 'V1').versionAttempt!, kind: 'preflight' },
      tables: [{ ...newTable('dbo.required'), readiness: 'pass', evidence: 'Required table assessed' }] };
    for (const state of ['Pending', 'Failed', 'Unavailable', 'Unmapped'] as const) {
      expect(v1Assessment({ ...ready, preflightAttempt: { ...ready.preflightAttempt!, state } })).toBe('inconclusive');
    }
    expect(v1Assessment({ ...ready, tables: [] })).toBe('inconclusive');
    expect(v1Assessment({ ...ready, preflightAttempt: { ...ready.preflightAttempt!, endpointId: id(999) } })).toBe('inconclusive');
    expect(v1Assessment({ ...ready, operation: 'Running' })).toBe('inconclusive');
    expect(v1Assessment(checked(row, 'V1'))).toBe('unassessed');
  });

  it('shows pending classification instead of zero versions while saved evidence is still loading', async () => {
    const row = record();
    let release: ((document: Awaited<ReturnType<typeof loadMigration>>) => void) | undefined;
    vi.mocked(loadMigration).mockImplementation(() => new Promise(resolve => { release = resolve; }));
    setup({ records: [row] });
    expect(screen.getByRole('button', { name: 'Legacy · V1' })).toHaveTextContent('—');
    expect(screen.getByRole('button', { name: 'SQL endpoints' })).toHaveTextContent('4');
    expect(screen.queryByRole('region', { name: 'V1 preflight assessment' })).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Unconfirmed version breakdown' })).not.toBeInTheDocument();
    await act(async () => release?.({ plan: checked(row, 'V1'), events: [] }));
    expect(screen.getByRole('button', { name: 'Legacy · V1' })).toHaveTextContent('1');
  });

  it('searches and sorts all 101 workspace endpoints with bounded pages and one conditional pagination bar', () => {
    const data = { ...snapshot, workspaces: [{ ...snapshot.workspaces[0], endpoints: Array.from({ length: 101 }, (_, i) => ({
      ...snapshot.workspaces[0].endpoints[0], id: id(100 + i), displayName: `Endpoint ${String(i).padStart(3, '0')}`,
    })) }] };
    const view = setup({ snapshot: data, workspaceView: id(1) });
    expect(screen.queryByRole('tablist', { name: 'Migration overview sections' })).not.toBeInTheDocument();
    expect(endpointRows()).toHaveLength(25);
    expect(screen.getAllByRole('navigation', { name: 'Workspace endpoints pagination' })).toHaveLength(1);
    expect(screen.getByRole('status', { name: 'Workspace endpoint count' })).toHaveTextContent(/^101$/);
    const toolbar = within(screen.getByRole('group', { name: 'Inventory filters' }));
    expect(toolbar.getByRole('textbox', { name: 'Search discovered inventory' })).toHaveAttribute('placeholder', 'Search endpoints or IDs...');
    expect(toolbar.getByRole('combobox', { name: 'Sort workspace endpoints' })).toBeVisible();
    const firstPager = screen.getByRole('navigation', { name: 'Workspace endpoints pagination' });
    fireEvent.click(within(firstPager).getByRole('button', { name: 'Last workspace endpoints page' }));
    expect(endpointRows()).toHaveLength(1);
    expect(endpointRows()[0]).toHaveTextContent('Endpoint 100');
    expect(within(firstPager).getByRole('combobox', { name: 'Rows per page' })).toBeVisible();
    fireEvent.change(screen.getByRole('combobox', { name: 'Rows per page' }), { target: { value: '50' } });
    expect(endpointRows()).toHaveLength(50);
    fireEvent.change(screen.getByRole('textbox', { name: 'Search discovered inventory' }), { target: { value: 'Endpoint 100' } });
    expect(endpointRows()).toHaveLength(1);
    expect(screen.getByRole('status', { name: 'Workspace endpoint count' })).toHaveTextContent(/^1 of 101$/);
    expect(screen.queryByRole('navigation', { name: 'Workspace endpoints pagination' })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Rows per page' })).not.toBeInTheDocument();
    fireEvent.click(within(endpointRows()[0]).getByRole('button', { name: 'Check version' }));
    expect(view.onCheckVersion).toHaveBeenCalledWith(expect.objectContaining({ endpointId: id(200), workspaceId: id(1) }), undefined);
    fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Sort workspace endpoints' }), { target: { value: 'desc' } });
    expect(endpointRows()[0]).toHaveTextContent('Endpoint 100');
    expect(screen.getByRole('table', { name: 'SQL endpoints' })).not.toHaveTextContent('Workspace groups');
    expect(screen.getAllByRole('columnheader').map(header => header.textContent)).toEqual(['SQL endpoint', 'Sync status', 'Last checked', 'Actions']);
  });

  it('keeps small scoped lists compact, retains controls, and does not present partial counts as complete', () => {
    setup({ workspaceView: id(1), snapshot: { ...snapshot, workspaces: [{
      ...snapshot.workspaces[0], endpoints: [snapshot.workspaces[0].endpoints[0]], endpointState: 'error',
      endpointError: { code: 'HTTP403', message: 'Access denied', requestId: null, retryAfterSeconds: null },
    }] } });
    expect(screen.getByRole('status', { name: 'Workspace endpoint count' })).toHaveTextContent(/^1$/);
    expect(screen.getByText('Incomplete inventory')).toBeVisible();
    expect(screen.queryByRole('navigation', { name: 'Workspace endpoints pagination' })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Rows per page' })).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Sort workspace endpoints' })).toBeVisible();
    expect(screen.getByPlaceholderText('Search endpoints or IDs...')).toBeVisible();
    const row = endpointRows()[0];
    expect(within(row).getByRole('button', { name: 'Review AdventureWorks' })).toHaveTextContent('AdventureWorks');
    expect(within(row).getByRole('button', { name: 'Remove AdventureWorks from MD SyncLens' })).not.toHaveAttribute('title');
    expect(within(row).getByRole('button', { name: 'Remove AdventureWorks from MD SyncLens' })).not.toBeVisible();
    expect(row.querySelector('.endpoint-actions .inventory-disclosure')).toBe(within(row).getByRole('button', { name: 'Expand endpoint AdventureWorks' }));
    expect(screen.queryByText(/Migration evidence is private/)).not.toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('Search endpoints or IDs...'), { target: { value: 'absent' } });
    expect(screen.getByRole('status', { name: 'Workspace endpoint count' })).toHaveTextContent(/^0 of 1$/);
    expect(screen.getByText('No SQL endpoints match this view.')).toBeVisible();
  });

  it('labels failed version requests as attempts using their request timestamp rather than a successful-check claim', async () => {
    const row = record();
    const requestedAt = '2026-11-13T17:59:00Z';
    vi.mocked(loadMigration).mockResolvedValue({ plan: { ...plan(row), versionAttempt: {
      ...checked(row, 'V1').versionAttempt!, requestedAt, state: 'Unavailable', httpStatus: 404,
    } }, events: [] });
    setup({ workspaceView: id(1), records: [row] });
    await screen.findByText('Version API unavailable');
    const time = within(screen.getByRole('row', { name: 'SQL endpoint AdventureWorks' })).getByText((_, el) => el?.tagName === 'TIME');
    expect(time).toHaveAttribute('datetime', requestedAt);
    expect(time).toHaveAttribute('title', new Date(requestedAt).toISOString());
    expect(screen.getByRole('columnheader', { name: 'Last checked' })).toHaveAttribute('title', expect.stringContaining('failed or unavailable requests'));
  });

  it('merges manual identities into canonical rows and keeps workspace registration in its own table', async () => {
    const endpoint = { ...record(), name: 'Manual endpoint label', workspaceId: null };
    const workspace = { ...record(), id: 'workspace-record', kind: 'workspace', endpointId: null, name: 'Manual workspace label' };
    const view = setup({ records: [endpoint, workspace] });
    expect(endpointRows()).toHaveLength(4);
    expect(screen.queryByText('Manual endpoint label')).not.toBeInTheDocument();
    const row = screen.getByRole('row', { name: 'SQL endpoint AdventureWorks' });
    expect(within(row).getByText('Added manually')).toBeVisible();
    fireEvent.click(within(row).getByRole('button', { name: 'Review AdventureWorks' }));
    expect(view.onOpen).toHaveBeenCalledWith(endpoint);
    chooseTab('Workspaces');
    expect(screen.getAllByRole('row', { name: /^Workspace (?:Advisor|advisor-app|Learning)$/ })).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: 'Review Advisor' }));
    expect(view.onOpen).toHaveBeenCalledWith(workspace);
    await waitFor(() => expect(loadMigration).toHaveBeenCalledTimes(2));
  });

  it('keeps unresolved registrations searchable and explicitly domain-unknown without assuming GUIDs', async () => {
    const rows = [{ ...record(), name: 'Manual entry', workspaceId: null, endpointId: null },
      { ...record(1), name: 'Auto entry', workspaceId: null, endpointId: null, mode: 'auto' }];
    setup({ snapshot: null, records: rows });
    expect(endpointRows()).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: 'Check version' }).every(button => button.hasAttribute('disabled'))).toBe(true);
    expect(screen.queryByText('More filters')).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Search domain options', hidden: true })).not.toBeInTheDocument();
    expect(endpointRows()).toHaveLength(2);
    fireEvent.change(screen.getByRole('textbox', { name: 'Search discovered inventory' }), { target: { value: 'Manual entry' } });
    expect(endpointRows()).toHaveLength(1);
    expect(endpointRows()[0]).toHaveTextContent('Manual entry');
    fireEvent.change(screen.getByRole('textbox', { name: 'Search discovered inventory' }), { target: { value: 'missing' } });
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText(/Reading saved status/)).not.toBeInTheDocument());
  });

  it('does not assign an ambiguous endpoint ID to either similarly named workspace', async () => {
    const ambiguous = { ...snapshot, workspaces: [snapshot.workspaces[0], { ...snapshot.workspaces[1],
      endpoints: [{ ...snapshot.workspaces[0].endpoints[0], workspaceId: id(2) }] }] };
    await act(async () => { setup({ snapshot: ambiguous, records: [{ ...record(), name: 'Unresolved endpoint', workspaceId: null }] }); });
    fireEvent.click(screen.getByRole('radio', { name: 'Flat list' }));
    expect(endpointRows()).toHaveLength(4);
    expect(screen.getByRole('row', { name: 'SQL endpoint Unresolved endpoint' })).toHaveTextContent('Not resolved');
  });

  it('keeps estate tabs keyboard accessible and restores endpoint search when returning', () => {
    setup();
    fireEvent.change(screen.getByRole('textbox', { name: 'Search discovered inventory' }), { target: { value: 'TPCH' } });
    expect(endpointRows()).toHaveLength(1);
    fireEvent.keyDown(screen.getByRole('tab', { name: /^SQL endpoints/ }), { key: 'End' });
    expect(screen.getByRole('tab', { name: /^Capacities/ })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole('tab', { name: /^Capacities/ }), { key: 'Home' });
    expect(screen.getByRole('textbox', { name: 'Search discovered inventory' })).toHaveValue('TPCH');
    expect(endpointRows()).toHaveLength(1);
  });

  it('deduplicates capacity assignments and retains workspace-reported region without inventing a state', () => {
    const unavailable = { ...snapshot, workspaces: snapshot.workspaces.map(item => ({ ...item, capacity: null,
      capacityError: { code: 'HTTP403', message: 'Capacity access denied', requestId: null, retryAfterSeconds: null } })) };
    setup({ snapshot: unavailable });
    chooseTab('Capacities');
    expect(within(screen.getByRole('table', { name: 'Capacities' })).getAllByRole('row')).toHaveLength(2);
    expect(screen.getByRole('table', { name: 'Capacities' })).toHaveTextContent('West US 3');
    expect(screen.getByRole('table', { name: 'Capacities' })).toHaveTextContent('Capacity details unavailable');
    expect(screen.queryByText('Active')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '3 workspaces' }));
    expect(screen.getByRole('table', { name: 'Workspaces' })).toBeVisible();
  });

  it('retains incomplete-inventory warnings and links to Discovery without operational tabs', () => {
    const view = setup({ snapshot: { ...snapshot, workspaceErrors: [{ workspace: snapshot.workspaces[0].workspace,
      error: { code: 'HTTP403', message: 'Workspace access denied', requestId: null, retryAfterSeconds: null } }] } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Search discovered inventory' }), { target: { value: 'TPCH' } });
    expect(screen.queryByRole('tab', { name: /Discovery Issues/ })).not.toBeInTheDocument();
    expect(screen.queryByText('Inventory has discovery findings or incomplete observations.')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Endpoint list incomplete' }));
    expect(view.onDiscovery).toHaveBeenCalledOnce();
    expect(endpointRows()).toHaveLength(1);
  });

  it('filters by saved API version beyond the current page, never by a registration timestamp', async () => {
    const row = record(30);
    const data = { ...snapshot, workspaces: [{ ...snapshot.workspaces[0],
      endpoints: Array.from({ length: 31 }, (_, i) => ({ ...snapshot.workspaces[0].endpoints[0], id: id(100 + i), displayName: `Endpoint ${String(i).padStart(2, '0')}` })) }] };
    vi.mocked(loadMigration).mockResolvedValue({ plan: checked(row, 'V1'), events: [] });
    setup({ snapshot: data, records: [row] });
    expect(endpointRows()).toHaveLength(25);
    expect(loadMigration).toHaveBeenCalledTimes(1);
    chooseStatus('V1');
    const found = await screen.findByRole('row', { name: 'SQL endpoint Endpoint 30' });
    expect(endpointRows()).toHaveLength(1);
    expect(found).toHaveTextContent('V1 - Upgrade required');
    expect(found.querySelector('time')).toHaveAttribute('dateTime', stamp);
    expect(loadMigration).toHaveBeenCalledTimes(1);
  });

  it('requires current successful API and complete table outcomes for migration completion', async () => {
    const row = record();
    const complete = validated(row);
    vi.mocked(loadMigration).mockResolvedValueOnce({ plan: complete, events: [] });
    setup({ records: [row] });
    expect(await screen.findByText('V2 - Migration complete')).toBeVisible();
    chooseStatus('Migration complete');
    expect(endpointRows()).toHaveLength(1);
  });

  it('keeps partial V2 upgrades unverified', async () => {
    const row = record();
    const partial = validated(row);
    partial.upgradeResult!.tableStatuses[0].syncArchitectureVersion = 'V1';
    vi.mocked(loadMigration).mockResolvedValueOnce({ plan: partial, events: [] });
    setup({ records: [row] });
    expect(await screen.findByText('V2 - Migration partial')).toBeVisible();
    expect(screen.queryByText('V2 - Migration complete')).not.toBeInTheDocument();
  });

  it('does not replace a failed evidence read with success or use updatedAt as Last checked', async () => {
    vi.mocked(loadMigration).mockRejectedValueOnce(new Error('Evidence service unavailable'));
    setup({ records: [record()] });
    const alert = await within(screen.getByRole('row', { name: 'SQL endpoint AdventureWorks' })).findByRole('alert');
    expect(alert).toHaveTextContent('Evidence service unavailable');
    expect(screen.getByRole('row', { name: 'SQL endpoint AdventureWorks' }).querySelector('time')).toBeNull();
    fireEvent.click(within(alert).getByRole('button', { name: 'Retry evidence' }));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    expect(within(screen.getByRole('row', { name: 'SQL endpoint AdventureWorks' })).getByText('Version not checked')).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('preserves GET operation tracking for a pending version check', async () => {
    const row = record();
    const pending = checked(row, 'V1');
    pending.versionAttempt = { ...pending.versionAttempt!, state: 'Pending', operationId: id(99) };
    vi.mocked(loadMigration).mockResolvedValue({ plan: pending, events: [] });
    const view = setup({ records: [row] });
    fireEvent.click(await screen.findByRole('button', { name: 'Check assessment progress' }));
    expect(view.onCheckVersion).toHaveBeenCalledWith(expect.objectContaining({ record: row }), id(99));
  });

  it('refreshes status when the durable snapshot pointer changes', async () => {
    const row = record();
    vi.mocked(loadMigration).mockResolvedValueOnce({ plan: checked(row, 'V1'), events: [] });
    const view = setup({ records: [row] });
    await screen.findByText('V1 - Upgrade required');
    vi.mocked(loadMigration).mockResolvedValueOnce({ plan: checked(row, 'V2'), events: [] });
    view.refresh([{ ...row, snapshotId: 'new-snapshot' }]);
    await screen.findByText('V2 - Table outcomes not confirmed');
    expect(screen.queryByText('V1 - Upgrade required')).not.toBeInTheDocument();
    expect(loadMigration).toHaveBeenCalledTimes(2);
  });

  it('rejects saved version evidence for a different endpoint instead of showing its status', async () => {
    const row = record();
    vi.mocked(loadMigration).mockResolvedValue({ plan: { ...checked(row, 'V2'), endpointId: id(999) }, events: [] });
    setup({ records: [row] });
    expect(await within(screen.getByRole('row', { name: 'SQL endpoint AdventureWorks' })).findByRole('alert')).toHaveTextContent('different inventory scope');
    expect(screen.queryByText('V2 - Table outcomes not confirmed')).not.toBeInTheDocument();
  });

  it('bounds a 61,001-endpoint estate to 25 rows, searches the full estate, and optionally groups without disclosures', () => {
    const large: DiscoverySnapshot = { ...snapshot, scannedWorkspaces: 3001, totalWorkspaces: 3001,
      workspaces: Array.from({ length: 3001 }, (_, i) => ({ ...snapshot.workspaces[0],
        workspace: { ...snapshot.workspaces[0].workspace, id: id(i + 1), displayName: `Workspace ${String(i).padStart(4, '0')}` },
        endpoints: Array.from({ length: i === 3000 ? 1001 : 20 }, (_, j) => ({ ...snapshot.workspaces[0].endpoints[0],
          id: id(j + 10000), workspaceId: id(i + 1), displayName: i === 3000 ? `SQL endpoint ${String(j).padStart(4, '0')}` : `Endpoint ${j}` })) })) };
    const view = setup({ snapshot: large });
    fireEvent.click(screen.getByRole('radio', { name: 'Flat list' }));
    expect(screen.getByRole('tab', { name: 'SQL endpoints (61001)' })).toHaveTextContent('61,001');
    expect(endpointRows()).toHaveLength(25);
    expect(screen.getAllByRole('button', { name: 'Check version' })).toHaveLength(25);
    expect(loadMigration).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Last sql endpoints page' }));
    expect(endpointRows()).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Review SQL endpoint 1000' }));
    expect(view.onSelect).toHaveBeenLastCalledWith(large.workspaces[3000].endpoints[1000], large.workspaces[3000].workspace, stamp);
    fireEvent.change(screen.getByRole('textbox', { name: 'Search discovered inventory' }), { target: { value: 'SQL endpoint 1000' } });
    expect(endpointRows()).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Collapse workspace Workspace 3000' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'By workspace' }));
    expect(workspaceDisclosure('Workspace 3000')).toBeVisible();
  });

  it('exposes every filter directly with consistent inline labels', () => {
    setup();
    const toolbar = screen.getByRole('group', { name: 'Inventory filters' });
    expect(within(toolbar).getByRole('textbox', { name: 'Search discovered inventory' })).toBeVisible();
    for (const label of ['Workspace', 'Status', 'Capacity', 'Tag']) {
      expect(within(toolbar).getByRole('button', { name: `${label}: All` })).toBeVisible();
    }
    expect(screen.queryByText('More filters')).not.toBeInTheDocument();
  });

  it('hides the duplicate workspace column, anchors groups with metadata, and collapses only the selected workspace', () => {
    const view = setup();
    expect(screen.getByRole('radio', { name: 'By workspace' })).toBeChecked();
    const group = screen.getByRole('article', { name: 'Workspace group Advisor' });
    const table = within(group).getByRole('table', { name: 'SQL endpoints in Advisor' });
    expect(within(table).getAllByRole('columnheader').map(header => header.textContent)).toEqual(['SQL endpoint', 'Sync status', 'Last checked', 'Actions']);
    expect(screen.getByText('Sync status', { selector: 'div' })).toBeVisible();
    expect(within(screen.getByRole('row', { name: 'SQL endpoint TPCH' })).getAllByRole('cell')).toHaveLength(4);
    const toggle = workspaceDisclosure('Advisor');
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(workspaceCount('Advisor')).toHaveTextContent('2 endpoints');
    expect(document.getElementById(toggle.getAttribute('aria-controls')!)).toBe(within(group).getByRole('region', { name: 'Advisor endpoints' }));
    expect(group).toHaveTextContent('Analytics capacity');
    expect(group).toHaveTextContent('F64');
    expect(within(group).getByTitle('Analytics capacity · F64 · West US 3')).toBeVisible();
    expect(within(group).queryByTitle('Capacity state: Active')).not.toBeInTheDocument();
    expect(within(group).getByLabelText('Migration summary for Advisor')).toHaveTextContent('2 not checked');
    expect(within(group).queryByText(/0 verified/)).not.toBeInTheDocument();
    expect(within(table).queryByText('Discovered')).not.toBeInTheDocument();
    const actions = within(group).getByLabelText('Actions for workspace Advisor');
    expect(within(group).getByRole('button', { name: 'Remove Advisor from MD SyncLens' })).not.toBeVisible();
    fireEvent.click(actions);
    const fabric = within(group).getByRole('link', { name: 'Open Advisor workspace in Fabric' });
    expect(fabric).toHaveAttribute('href', `https://app.fabric.microsoft.com/groups/${id(1)}/list`);
    expect(fabric).toHaveAttribute('target', '_blank');
    expect(within(table).getAllByRole('button', { name: /^Review / })).toHaveLength(2);
    expect(screen.getAllByRole('article', { name: /^Workspace group / })).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: 'View workspace Advisor' }));
    expect(view.onWorkspace).toHaveBeenCalledWith(snapshot.workspaces[0]);
    expect(actions.closest('details')!.open).toBe(false);
    fireEvent.click(toggle);
    expect(within(group).getByLabelText('Migration summary for Advisor')).toHaveTextContent('2 not checked');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('row', { name: 'SQL endpoint TPCH' })).not.toBeInTheDocument();
    expect(screen.queryByRole('row', { name: 'SQL endpoint AdventureWorks' })).not.toBeInTheDocument();
    expect(within(group).queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByRole('row', { name: 'SQL endpoint Warehouse advisor' })).toBeVisible();
    fireEvent.click(toggle);
    expect(endpointRows()).toHaveLength(4);
    fireEvent.click(screen.getByRole('radio', { name: 'Flat list' }));
    const flat = screen.getByRole('table', { name: 'SQL endpoints' });
    expect(within(flat).getAllByRole('columnheader')).toHaveLength(5);
    expect(within(flat).getByRole('columnheader', { name: 'Workspace' })).toBeVisible();
    expect(screen.queryByRole('article', { name: /^Workspace group / })).not.toBeInTheDocument();
  });

  it('preserves search and status filters while switching layouts and resets pagination', () => {
    const data: DiscoverySnapshot = { ...snapshot, workspaces: [{ ...snapshot.workspaces[0],
      endpoints: Array.from({ length: 31 }, (_, i) => ({ ...snapshot.workspaces[0].endpoints[0], id: id(100 + i), displayName: `Endpoint ${i}` })) }] };
    const view = setup({ snapshot: data, bulk: true });
    const search = screen.getByRole('textbox', { name: 'Search discovered inventory' });
    fireEvent.change(search, { target: { value: 'Endpoint' } });
    chooseStatus('Not checked');
    fireEvent.click(screen.getByRole('button', { name: 'Next sql endpoints page' }));
    expect(endpointRows()).toHaveLength(6);
    const layout = within(screen.getByRole('radiogroup', { name: 'Endpoint layout' }));
    fireEvent.click(layout.getByRole('radio', { name: 'Flat list' }));
    expect(layout.getByRole('radio', { name: 'Flat list' })).toBeChecked();
    expect(layout.getByRole('radio', { name: 'By workspace' })).not.toBeChecked();
    expect(endpointRows()).toHaveLength(25);
    expect(search).toHaveValue('Endpoint');
    expect(screen.getByRole('button', { name: 'Clear endpoint status filter' })).toHaveTextContent('Not checked');
    fireEvent.click(layout.getByRole('radio', { name: 'By workspace' }));
    expect(workspaceCount('Advisor')).toHaveTextContent('31 matching endpoints');
    expect(endpointRows()).toHaveLength(25);
    expect(view.onCheckVersions).not.toHaveBeenCalled();
  });

  it('counts a full filtered workspace across pages while retaining the 25-endpoint rendering bound', () => {
    const data = { ...snapshot, workspaces: [{ ...snapshot.workspaces[0],
      endpoints: Array.from({ length: 31 }, (_, i) => ({ ...snapshot.workspaces[0].endpoints[0], id: id(100 + i), displayName: `Endpoint ${i}` })) }] };
    setup({ snapshot: data });
    expect(workspaceCount('Advisor')).toHaveTextContent('31 endpoints');
    expect(endpointRows()).toHaveLength(25);
    fireEvent.click(screen.getByRole('button', { name: 'Next sql endpoints page' }));
    expect(endpointRows()).toHaveLength(6);
    expect(workspaceCount('Advisor')).toHaveTextContent('31 endpoints');
    fireEvent.change(screen.getByRole('textbox', { name: 'Search discovered inventory' }), { target: { value: 'Endpoint 30' } });
    expect(workspaceCount('Advisor')).toHaveTextContent('1 matching endpoint');
  });

  it('distinguishes unavailable capacity metadata from reported capacity health in group headers', () => {
    const data: DiscoverySnapshot = { ...snapshot, workspaces: [
      { ...snapshot.workspaces[0], capacity: null,
        capacityError: { code: 'HTTP403', message: 'Capacity access denied', requestId: null, retryAfterSeconds: null } },
      { ...snapshot.workspaces[1], capacity: { ...snapshot.workspaces[1].capacity!, state: 'Paused' } },
    ] };
    setup({ snapshot: data });
    const group = screen.getByRole('article', { name: 'Workspace group Advisor' });
    const capacity = within(group).getByText('Capacity details unavailable');
    expect(capacity).toHaveAttribute('title', expect.stringContaining('does not establish whether the capacity is active or paused'));
    expect(capacity).toHaveAttribute('title', expect.stringContaining('Capacity access denied'));
    capacity.focus();
    expect(capacity).toHaveFocus();
    expect(within(group).queryByTitle('Capacity state: Paused')).not.toBeInTheDocument();
    expect(within(screen.getByRole('article', { name: 'Workspace group advisor-app' })).getByTitle('Capacity state: Paused')).toBeVisible();
    fireEvent.click(workspaceDisclosure('Advisor'));
    expect(within(group).getByLabelText('Migration summary for Advisor')).toHaveTextContent('2 not checked');
    expect(within(group).getByLabelText('Migration summary for Advisor')).not.toHaveTextContent('check unavailable');
  });

  it('prioritizes failed endpoint checks in collapsed summaries without treating unread or unchecked evidence as a failure', async () => {
    const row = record(1);
    vi.mocked(loadMigration).mockResolvedValue({ plan: { ...plan(row), versionAttempt: {
      ...checked(row, 'V1').versionAttempt!, state: 'Unavailable',
    } }, events: [] });
    setup({ records: [row] });
    await screen.findByText('Version API unavailable');
    fireEvent.click(workspaceDisclosure('Advisor'));
    const summary = screen.getByLabelText('Migration summary for Advisor');
    const unavailable = within(summary).getByText('1 check unavailable');
    const unchecked = within(summary).getByText('1 not checked');
    expect(unavailable.compareDocumentPosition(unchecked) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(summary).not.toHaveTextContent('verified');
  });

  it('keeps verified completion, V2 validation pending, V1 and unchecked counts distinct in semantic summaries', async () => {
    const records = [record(0), record(1), record(2)];
    const data = { ...snapshot, workspaces: [{ ...snapshot.workspaces[0], endpoints: Array.from({ length: 4 }, (_, i) => ({
      ...snapshot.workspaces[0].endpoints[0], id: id(100 + i), displayName: `Endpoint ${i}`,
    })) }] };
    vi.mocked(loadMigration).mockImplementation(async row => ({
      plan: row.id === records[0].id ? validated(row) : checked(row, row.id === records[1].id ? 'V2' : 'V1'), events: [],
    }));
    setup({ snapshot: data, records });
    const summary = screen.getByLabelText('Migration summary for Advisor');
    await waitFor(() => expect(summary).toHaveTextContent('1 migration complete'));
    expect(within(summary).getByText('1 migration complete')).toHaveClass('text-success');
    expect(within(summary).getByText('1 validation pending')).toHaveClass('text-info');
    expect(within(summary).getByText('1 upgrade required')).toHaveClass('text-warning');
    expect(within(summary).getByText('1 not checked')).toHaveClass('text-muted-foreground');
    fireEvent.click(workspaceDisclosure('Advisor'));
    expect(summary).toHaveTextContent('1 validation pending');
    expect(summary).not.toHaveTextContent('2 migration complete');
  });

  it('retains explicit domain filtering and qualifies filtered incomplete counts in compact headers', () => {
    const domain = { id: id(800), displayName: 'Finance', description: '', parentDomainId: null };
    const data: DiscoverySnapshot = { ...snapshot, domains: [domain], workspaces: [
      { ...snapshot.workspaces[0], workspace: { ...snapshot.workspaces[0].workspace, domainId: domain.id },
        endpointState: 'error', domain, domainPath: [domain] },
      snapshot.workspaces[1],
    ] };
    const view = setup({ snapshot: data });
    fireEvent.click(within(openInventoryFilter('Domain')).getByRole('button', { name: `Finance ${domain.id}` }));
    expect(screen.getAllByRole('article', { name: /^Workspace group / })).toHaveLength(1);
    const toggle = workspaceDisclosure('Advisor');
    expect(workspaceCount('Advisor')).toHaveTextContent('2+ matching endpoints');
    fireEvent.click(toggle);
    expect(screen.getByLabelText('Migration summary for Advisor')).toHaveTextContent('Inventory incomplete');
    fireEvent.change(screen.getByRole('textbox', { name: 'Search discovered inventory' }), { target: { value: 'TPCH' } });
    expect(workspaceCount('Advisor')).toHaveTextContent('1+ matching endpoints');
    expect(screen.getByLabelText('Migration summary for Advisor')).toHaveTextContent('1 not checked');
    expect(view.onSelect).not.toHaveBeenCalled();
    expect(view.enqueue).not.toHaveBeenCalled();
  });

  it('removes identifier disclosures from rows while preserving full-ID search and actions', () => {
    const view = setup();
    expect(screen.queryByLabelText('Identifiers for TPCH')).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole('textbox', { name: 'Search discovered inventory' }), { target: { value: id(101) } });
    expect(endpointRows()).toHaveLength(1);
    expect(endpointRows()[0]).not.toHaveTextContent(id(101));
    fireEvent.click(within(endpointRows()[0]).getByRole('button', { name: 'Review TPCH' }));
    expect(view.onSelect).toHaveBeenCalledWith(snapshot.workspaces[0].endpoints[1], snapshot.workspaces[0].workspace, stamp);
  });

  it('pages searchable workspace options without building thousands of native options', async () => {
    const data = { ...snapshot, workspaces: Array.from({ length: 60 }, (_, i) => ({
      ...snapshot.workspaces[0], workspace: { ...snapshot.workspaces[0].workspace, id: id(i + 1), displayName: `Workspace ${i}` },
      endpoints: [{ ...snapshot.workspaces[0].endpoints[0], workspaceId: id(i + 1) }],
    })) };
    setup({ snapshot: data });
    const trigger = screen.getByRole('button', { name: 'Workspace: All' });
    openInventoryFilter('Workspace');
    const search = screen.getByRole('textbox', { name: 'Search workspace options' });
    expect(within(screen.getByRole('list', { name: 'Workspace options' })).getAllByRole('listitem')).toHaveLength(10);
    fireEvent.click(screen.getByRole('button', { name: 'Next workspace options page' }));
    fireEvent.change(search, { target: { value: id(60) } });
    fireEvent.click(screen.getByRole('button', { name: `Workspace 59 ${id(60)}` }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(endpointRows()).toHaveLength(1);
    expect(screen.getByRole('article', { name: 'Workspace group Workspace 59' })).toContainElement(endpointRows()[0]);
    expect(document.querySelectorAll('option').length).toBe(0);
  });

  it('reads the entire summary scope with at most four simultaneous requests while rendering 25 rows', async () => {
    const rows = Array.from({ length: 50 }, (_, i) => record(i));
    const data = { ...snapshot, workspaces: [{ ...snapshot.workspaces[0], endpoints: rows.map(row => ({
      ...snapshot.workspaces[0].endpoints[0], id: row.endpointId!, displayName: row.name,
    })) }] };
    let active = 0, peak = 0;
    const pending: (() => void)[] = [];
    vi.mocked(loadMigration).mockImplementation(row => new Promise(resolve => {
      active++; peak = Math.max(peak, active);
      pending.push(() => { active--; resolve({ plan: plan(row), events: [] }); });
    }));
    setup({ snapshot: data, records: rows });
    expect(loadMigration).toHaveBeenCalledTimes(4);
    await act(async () => { while (pending.length) { pending.shift()!(); await Promise.resolve(); } });
    await waitFor(() => expect(loadMigration).toHaveBeenCalledTimes(50));
    expect(peak).toBe(4);
    expect(endpointRows()).toHaveLength(25);
  });

  it('keeps the four-request bound when filters change while prior reads are still pending', async () => {
    const rows = Array.from({ length: 10 }, (_, i) => record(i));
    const data = { ...snapshot, workspaces: [{ ...snapshot.workspaces[0], endpoints: rows.map(row => ({
      ...snapshot.workspaces[0].endpoints[0], id: row.endpointId!, displayName: row.name,
    })) }] };
    let active = 0, peak = 0;
    const pending: (() => void)[] = [];
    vi.mocked(loadMigration).mockImplementation(row => new Promise(resolve => {
      active++; peak = Math.max(peak, active);
      pending.push(() => { active--; resolve({ plan: plan(row), events: [] }); });
    }));
    setup({ snapshot: data, records: rows });
    fireEvent.change(screen.getByRole('textbox', { name: 'Search discovered inventory' }), { target: { value: 'Endpoint 9' } });
    expect(loadMigration).toHaveBeenCalledTimes(4);
    await act(async () => pending.splice(0).forEach(resolve => resolve()));
    expect(loadMigration).toHaveBeenCalledTimes(5);
    await act(async () => pending.splice(0).forEach(resolve => resolve()));
    expect(peak).toBe(4);
    expect(endpointRows()).toHaveLength(1);
    expect(endpointRows()[0]).toHaveTextContent('Version not checked');
  });

  it('separates unchecked, unavailable, and migration follow-up statuses across all pages', async () => {
    const rows = [record(), record(1), record(30), record(29)];
    const data = { ...snapshot, workspaces: [{ ...snapshot.workspaces[0],
      endpoints: Array.from({ length: 31 }, (_, i) => ({ ...snapshot.workspaces[0].endpoints[0], id: id(100 + i), displayName: `Endpoint ${String(i).padStart(2, '0')}` })) }] };
    vi.mocked(loadMigration).mockImplementation(async row => ({
      plan: row.id === rows[0].id ? validated(row) : row.id === rows[1].id ? checked(row, 'V2') : row.id === rows[3].id ? {
        ...plan(row), versionAttempt: { ...checked(row, 'V2').versionAttempt!, state: 'Unavailable' },
      } : {
        ...checked(row, 'V2'), preflightAttempt: { ...checked(row, 'V2').versionAttempt!, kind: 'preflight', state: 'Failed' },
        tables: [{ ...newTable('dbo.blocked'), readiness: 'fail', freshness: 'fail' }],
      }, events: [],
    }));
    setup({ snapshot: data, records: rows });
    await screen.findByText('V2 - Migration complete');
    chooseStatus('Migration follow-up');
    await waitFor(() => expect(loadMigration).toHaveBeenCalledWith(rows[2]));
    await waitFor(() => expect(screen.getByText('2 of 31 endpoints match')).toBeVisible());
    expect(screen.queryByRole('row', { name: 'SQL endpoint Endpoint 00' })).not.toBeInTheDocument();
    expect(screen.getByRole('row', { name: 'SQL endpoint Endpoint 01' })).toHaveTextContent('Table outcomes not confirmed');
    const failed = screen.getByRole('row', { name: 'SQL endpoint Endpoint 30' });
    expect(failed).toHaveTextContent('Preflight check failed');
    expect(failed).toHaveTextContent('Preflight blockers');
    expect(failed).not.toHaveTextContent('Validation checks failed');
    expect(screen.queryByText('V2 - Migration complete')).not.toBeInTheDocument();
    chooseStatus('Check unavailable');
    await waitFor(() => expect(screen.getByText('1 of 31 endpoints match')).toBeVisible());
    expect(screen.getByRole('row', { name: 'SQL endpoint Endpoint 29' })).toHaveTextContent('Version API unavailable');
    chooseStatus('Not checked');
    await waitFor(() => expect(screen.getByText('27 of 31 endpoints match')).toBeVisible());
    fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
    expect(screen.getByText('1-25 of 31 sql endpoints')).toBeVisible();
    expect(screen.queryByRole('group', { name: 'Endpoint attention view' })).not.toBeInTheDocument();
  });

  it('keeps unread off-page evidence explicit in workspace summaries and mixed origins visible on children', () => {
    const row = record(30);
    const data = { ...snapshot, workspaces: [{ ...snapshot.workspaces[0],
      endpoints: Array.from({ length: 31 }, (_, i) => ({ ...snapshot.workspaces[0].endpoints[0], id: id(100 + i), displayName: `Endpoint ${String(i).padStart(2, '0')}` })) }] };
    setup({ snapshot: data, records: [row] });
    fireEvent.click(workspaceDisclosure('Advisor'));
    expect(screen.getByLabelText('Migration summary for Advisor')).toHaveTextContent('30 not checked');
    expect(screen.getByLabelText('Migration summary for Advisor')).toHaveTextContent('1 evidence unread');
    expect(loadMigration).toHaveBeenCalledTimes(2);
    fireEvent.click(workspaceDisclosure('Advisor'));
    expect(screen.getByText('Mixed origins')).toBeVisible();
    expect(within(endpointRows()[0]).getByText('Discovered')).toBeVisible();
  });

  it('keeps known capacity state separate from verified migration status', async () => {
    const row = record();
    const item = snapshot.workspaces[0];
    const data = { ...snapshot, workspaces: [{ ...item, endpoints: [item.endpoints[0]], capacity: { ...item.capacity!, state: 'Paused' } }] };
    vi.mocked(loadMigration).mockResolvedValue({ plan: validated(row), events: [] });
    setup({ snapshot: data, records: [row] });
    await screen.findByText('V2 - Migration complete');
    chooseStatus('Migration complete');
    expect(endpointRows()).toHaveLength(1);
    expect(endpointRows()[0]).toHaveTextContent('V2 - Migration complete');
    expect(endpointRows()[0]).toHaveTextContent('Capacity state: Paused');
    expect(screen.queryByText('Capacity unavailable')).not.toBeInTheDocument();
  });

  it('filters parent domains including descendants and distinguishes explicit unassignment from older unknown observations', () => {
    const parent = { id: id(800), displayName: 'Finance', description: '', parentDomainId: null };
    const child = { id: id(801), displayName: 'Reporting', description: '', parentDomainId: parent.id };
    const data = { ...snapshot, domains: [parent, child], workspaces: [
      { ...snapshot.workspaces[0], workspace: { ...snapshot.workspaces[0].workspace, domainId: parent.id }, domain: parent, domainPath: [parent] },
      { ...snapshot.workspaces[1], workspace: { ...snapshot.workspaces[1].workspace, domainId: child.id }, domain: child, domainPath: [parent, child] },
      { ...snapshot.workspaces[2], workspace: { ...snapshot.workspaces[2].workspace, domainId: null }, domain: null, domainPath: [] },
      { ...snapshot.workspaces[2], workspace: { ...snapshot.workspaces[2].workspace, id: id(4), displayName: 'Older snapshot' },
        endpoints: [{ ...snapshot.workspaces[2].endpoints[0], workspaceId: id(4) }] },
    ] };
    setup({ snapshot: data });
    const choose = (name: string, value: string) => {
      const disclosure = openInventoryFilter('Domain');
      fireEvent.click(within(disclosure).getByRole('button', { name: `${name} ${value}` }));
    };
    choose('Finance', parent.id);
    expect(endpointRows()).toHaveLength(3);
    expect(screen.getAllByRole('article', { name: /^Workspace group / })).toHaveLength(2);
    expect(screen.getByText(/Domain filter includes subdomains/)).toBeVisible();
    expect(screen.getByText('Finance / Reporting', { selector: 'span.truncate' })).toBeVisible();
    expect(screen.queryByRole('button', { name: /Unknown \/ unavailable/ })).not.toBeInTheDocument();
    choose('No domain assigned (1)', 'unassigned');
    expect(endpointRows()).toHaveLength(1);
    expect(screen.queryByText('Domain: Unassigned')).not.toBeInTheDocument();
    fireEvent.click(within(openInventoryFilter('Domain')).getByRole('button', { name: 'All' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Search discovered inventory' }), { target: { value: 'Older snapshot' } });
    expect(endpointRows()).toHaveLength(1);
    expect(screen.getByRole('article', { name: 'Workspace group Older snapshot' })).toBeVisible();
    expect(screen.queryByRole('textbox', { name: 'Search mode options', hidden: true })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
    chooseTab('Domains');
    expect(screen.getByRole('tab', { name: 'Domains (2)' })).toBeVisible();
    const domainRows = screen.getByRole('table', { name: 'Assigned domains' }).querySelectorAll('tbody tr');
    expect(domainRows).toHaveLength(2);
    expect(domainRows[0]).toHaveTextContent('Finance');
    expect(within(domainRows[0] as HTMLElement).getAllByRole('cell').map(cell => cell.textContent).slice(1, 3)).toEqual(['2', '3']);
    fireEvent.click(within(domainRows[0] as HTMLElement).getByRole('button', { name: 'View workspaces' }));
    expect(screen.getByRole('tab', { name: /^Workspaces/ })).toHaveAttribute('aria-selected', 'true');
    expect(within(screen.getByRole('table', { name: 'Workspaces' })).getAllByRole('row')).toHaveLength(3);
  });

  it('surfaces unavailable domain discovery without relabeling verified migration as failed or unassigned', async () => {
    const failure = { code: 'HTTP403', message: 'Domain.Read.All is required', requestId: 'domain-trace', retryAfterSeconds: null };
    const item = snapshot.workspaces[0];
    vi.mocked(loadMigration).mockResolvedValue({ plan: validated(record()), events: [] });
    setup({ records: [record()], snapshot: { ...snapshot, domainError: failure, domains: [], workspaces: [{
      ...item, workspace: { ...item.workspace, domainId: id(800) }, endpoints: [item.endpoints[0]],
      domain: null, domainPath: [], domainError: failure,
    }] } });
    expect(await screen.findByText('V2 - Migration complete')).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByText('Domain: Name unavailable')).not.toBeInTheDocument();
    expect(screen.queryByText('Domain: Unassigned')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Endpoint list incomplete' })).not.toBeInTheDocument();
  });
});
