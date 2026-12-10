import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '@/App';
import { listMigrations, loadMigration, saveMigration, type MigrationDocument } from '@/services/migration-store';
import { initialPlan, newTable, type MigrationPlan } from '@/lib/migration';
import { removeInventoryItem, resolvedRegistration } from '@/services/discovery-store';
import type { DiscoveryIssue, DiscoveryRun, MigrationRecord } from '@rayfin-app/shared';
import type { DiscoverySnapshot, WorkspaceInventory } from '@/services/fabric-discovery';
import { ItemOverview } from '@/components/ItemOverview';
import { ResourceInspectorProvider } from '@/components/ResourceInspector';
import { AssessmentServiceError, runMigrationAssessment } from '@/services/migration-assessment';
import { acknowledgeIssue, listIssuePage, loadIssueSummary } from '@/services/discovery-issues';
import type { AssessmentResult } from '@rayfin-app/shared';
import { appRelease, supportDetails } from '@/lib/app-release';

vi.mock('@/services/migration-assessment', async importOriginal => ({
  ...await importOriginal<typeof import('@/services/migration-assessment')>(), runMigrationAssessment: vi.fn(),
}));

const discovery = vi.hoisted(() => ({ enqueue: vi.fn(async () => {}), reload: vi.fn(async () => {}), stop: vi.fn(),
  runs: [] as DiscoveryRun[], snapshot: undefined as DiscoverySnapshot | undefined, running: false, loading: false, error: '' }));
vi.mock('@/hooks/use-persistent-discovery', () => ({ usePersistentDiscovery: () => discovery }));
vi.mock('@/services/discovery-store', async importOriginal => ({
  ...await importOriginal<typeof import('@/services/discovery-store')>(),
  resolvedRegistration: vi.fn(),
  removeInventoryItem: vi.fn(),
  getDiscoveryRun: vi.fn(async (id: string) => discovery.runs.find(run => run.id === id)),
  listDiscoveryPage: vi.fn(async () => ({ items: discovery.runs.slice(0, 10), hasNextPage: discovery.runs.length > 10, endCursor: 'next' })),
  countDiscoveryRuns: vi.fn(async () => discovery.runs.length),
}));
vi.mock('@/services/discovery-issues', () => ({ listIssuePage: vi.fn(async () => ({ items: [], hasNextPage: false })), acknowledgeIssue: vi.fn(),
  loadIssueSummary: vi.fn(async () => ({ unreviewed: 0, unresolved: 0 })), resolveIssue: vi.fn(), reopenIssue: vi.fn() }));

vi.mock('@/services/migration-store', () => ({
  listMigrations: vi.fn(async () => []),
  loadMigration: vi.fn(),
  saveMigration: vi.fn(),
  parseDocument: vi.fn(),
}));
vi.mock('@/lib/rayfin-client', () => ({
  getRayfinClient: vi.fn(async () => ({ auth: { getSession: () => ({ isAuthenticated: true, user: { id: 'current-operator' } }) } })),
}));

async function blurAndSave(label: string) {
  fireEvent.blur(screen.getByLabelText(label));
  await waitFor(() => {
    const registration = screen.queryByRole('status', { name: 'Registration status' });
    if (registration) expect(registration).toHaveTextContent(/^(Workspace|SQL endpoint) added$/);
    else expect(screen.getByRole('status', { name: 'Automatic saving' })).toHaveTextContent(/^Saved$/);
  });
}

function addExisting(label: string) {
  fireEvent.click(screen.getByText('Add existing', { selector: 'summary' }));
  fireEvent.click(screen.getByRole('button', { name: label }));
}

describe('migration cockpit', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    HTMLElement.prototype.scrollIntoView = vi.fn();
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false })));
    Object.defineProperty(HTMLElement.prototype, 'animate', { configurable: true, value: vi.fn(() => ({ cancel: vi.fn() })) });
    vi.mocked(runMigrationAssessment).mockReset();
    vi.mocked(removeInventoryItem).mockReset();
    vi.mocked(removeInventoryItem).mockResolvedValue();
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value: function(this: HTMLDialogElement) { this.open = true; } });
    Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value: function(this: HTMLDialogElement) { this.open = false; } });
    vi.mocked(loadMigration).mockReset();
    vi.mocked(loadMigration).mockImplementation(async record => ({ plan: { ...initialPlan, name: record.name,
      kind: record.kind === 'workspace' ? 'workspace' : 'endpoint', workspaceId: record.workspaceId || '', endpointId: record.endpointId || '' }, events: [] }));
    discovery.snapshot = undefined;
    discovery.runs = [];
    discovery.running = false; discovery.loading = false;
    vi.mocked(loadIssueSummary).mockResolvedValue({ unreviewed: 0, unresolved: 0 });
    vi.mocked(listIssuePage).mockResolvedValue({ items: [], hasNextPage: false });
    vi.mocked(listMigrations).mockResolvedValue([]);
    vi.mocked(saveMigration).mockImplementation(async ({ plan }, existing) => ({
      id: existing?.id ?? 'record', name: plan.name || plan.endpointId || plan.workspaceId,
      workspaceId: plan.workspaceId || null, endpointId: plan.endpointId || null, kind: plan.kind,
      mode: existing?.mode || plan.mode || 'manual',
      snapshotId: 'snapshot', chunkCount: 1, updatedAt: new Date().toISOString(), owner_id: 'owner',
    }));
  });

  it('separates persisted theme and accent choices into exclusive menus with Escape focus restoration', async () => {
    try {
      const first = render(<App />);
      await screen.findByRole('heading', { name: 'Migration overview' });
      expect(screen.queryByRole('button', { name: 'Toggle color theme' })).not.toBeInTheDocument();
      const trigger = screen.getByRole('button', { name: 'Theme settings' });
      fireEvent.click(trigger);
      const settings = screen.getByRole('dialog', { name: 'Theme settings' });
      expect(within(settings).getByRole('group', { name: 'Theme' })).toBeVisible();
      expect(within(settings).getByRole('radio', { name: 'System' })).toHaveAccessibleDescription('Follow your host appearance, otherwise your device theme.');
      expect(within(settings).queryByRole('radio', { name: 'Ocean' })).not.toBeInTheDocument();
      fireEvent.click(within(settings).getByRole('radio', { name: 'Dark' }));
      expect(document.documentElement).toHaveClass('dark');
      expect(trigger).toHaveAttribute('title', 'Theme: Dark');
      fireEvent.keyDown(settings, { key: 'Escape' });
      await waitFor(() => expect(trigger).toHaveFocus());
      const accentTrigger = screen.getByRole('button', { name: 'Accent color settings' });
      fireEvent.click(accentTrigger);
      const accents = screen.getByRole('dialog', { name: 'Accent color settings' });
      expect(within(accents).queryByRole('radio', { name: 'Dark' })).not.toBeInTheDocument();
      fireEvent.click(within(accents).getByRole('radio', { name: 'Ocean' }));
      expect(document.documentElement).toHaveAttribute('data-palette', 'ocean');
      expect(accentTrigger).toHaveAttribute('title', 'Accent color: Ocean');
      fireEvent.keyDown(accents, { key: 'Escape' });
      await waitFor(() => expect(accentTrigger).toHaveFocus());
      first.unmount();
      document.documentElement.removeAttribute('data-theme');
      document.documentElement.removeAttribute('data-palette');
      document.documentElement.classList.remove('dark');
      render(<App />);
      await screen.findByRole('heading', { name: 'Migration overview' });
      expect(document.documentElement).toHaveAttribute('data-palette', 'ocean');
      expect(document.documentElement).toHaveClass('dark');
      fireEvent.click(screen.getByRole('button', { name: 'Accent color settings' }));
      expect(screen.getByRole('radio', { name: 'Ocean' })).toBeChecked();
      fireEvent.click(screen.getByRole('button', { name: 'Theme settings' }));
      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Accent color settings' })).not.toBeInTheDocument());
      expect(screen.getAllByRole('dialog')).toHaveLength(1);
      expect(screen.getByRole('radio', { name: 'Dark' })).toBeChecked();
      expect(saveMigration).not.toHaveBeenCalled();
      expect(discovery.enqueue).not.toHaveBeenCalled();
    } finally {
      cleanup();
      localStorage.clear();
      document.documentElement.removeAttribute('data-theme');
      document.documentElement.removeAttribute('data-palette');
      document.documentElement.classList.remove('dark');
    }
  });

  it('keeps the API identity and shared-access warning visible across navigation', async () => {
    render(<App />);
    await screen.findByRole('heading', { name: 'Migration overview' });
    const banner = screen.getByRole('region', { name: 'API identity and shared data' });
    expect(banner).toBeVisible();
    expect(banner).toHaveTextContent('Fabric API calls run as the app owner, not you.');
    expect(banner).toHaveTextContent('All signed-in app users share inventory, migration evidence, and edit/delete access.');
    for (const name of ['Discovery', 'Migration guide', 'Migration overview']) {
      fireEvent.click(screen.getByRole('button', { name }));
      expect(banner).toBeVisible();
    }
    expect(discovery.enqueue).not.toHaveBeenCalled();
    expect(runMigrationAssessment).not.toHaveBeenCalled();
  });

  it('dismisses the API identity notice until the app is opened again', async () => {
    const first = render(<App />);
    await screen.findByRole('heading', { name: 'Migration overview' });
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss API identity notice' }));
    expect(screen.queryByRole('region', { name: 'API identity and shared data' })).not.toBeInTheDocument();
    for (const name of ['Discovery', 'Migration guide', 'Migration overview']) {
      fireEvent.click(screen.getByRole('button', { name }));
      expect(screen.queryByRole('region', { name: 'API identity and shared data' })).not.toBeInTheDocument();
    }
    first.unmount();
    render(<App />);
    await screen.findByRole('heading', { name: 'Migration overview' });
    expect(screen.getByRole('region', { name: 'API identity and shared data' })).toBeVisible();
    expect(saveMigration).not.toHaveBeenCalled();
    expect(discovery.enqueue).not.toHaveBeenCalled();
    expect(runMigrationAssessment).not.toHaveBeenCalled();
  });

  it('does not turn acknowledged metadata findings into an actionable discovery indicator', async () => {
    vi.mocked(loadIssueSummary).mockResolvedValue({ unreviewed: 0, unresolved: 1 });
    const failure = { code: 'Forbidden', message: 'Capacity permission unavailable', requestId: null, retryAfterSeconds: null };
    discovery.snapshot = { startedAt: '2026-11-15T10:00:00Z', completedAt: '2026-11-15T10:01:00Z',
      scannedWorkspaces: 1, totalWorkspaces: 1, workspaceErrors: [], workspaces: [{
        workspace: { id: '00000000-0000-0000-0000-000000000001', displayName: 'Workspace', description: '', type: 'Workspace', tags: [],
          capacityId: '00000000-0000-0000-0000-000000000002', capacityRegion: null },
        endpoints: [], endpointState: 'complete', endpointError: null, capacity: null, capacityError: failure,
      }] };
    render(<App />);
    await screen.findByRole('heading', { name: 'Migration overview' });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Open discovery' })).toHaveAttribute('title', expect.stringContaining('No findings need review.')));
    expect(screen.getByRole('button', { name: 'Open discovery' }).querySelector('.text-warning')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Endpoint list incomplete' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Open discovery' }));
    expect(await screen.findByRole('heading', { name: 'Findings' })).toBeVisible();
    expect(discovery.enqueue).not.toHaveBeenCalled();
  });

  it('keeps estate, discovery and guide in one header and exposes the playbook through dismissible Help', async () => {
    render(<App />);
    await screen.findByRole('heading', { level: 1, name: 'Migration overview' });
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
    const header = screen.getByRole('banner', { name: 'Application header' });
    const navigation = within(header).getByRole('navigation', { name: 'Main navigation' });
    expect(screen.getAllByRole('navigation', { name: 'Main navigation' })).toHaveLength(1);
    expect(screen.queryByRole('navigation', { name: 'Mobile navigation' })).not.toBeInTheDocument();
    expect(screen.queryByText('METADATA SYNC, IN FOCUS.')).not.toBeInTheDocument();
    expect(screen.queryByText(/Explore your SQL endpoints by workspace and domain/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open discovery' })).toBeVisible();
    fireEvent.click(screen.getByText('Add existing', { selector: 'summary' }));
    expect(screen.getByRole('button', { name: 'Add existing workspace' })).toBeVisible();
    fireEvent.keyDown(screen.getByText('Add existing', { selector: 'summary' }), { key: 'Escape' });
    expect(screen.getByRole('button', { name: 'Add existing workspace' })).not.toBeVisible();
    expect(within(navigation).getByRole('button', { name: 'Discovery' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Rediscover environment' })).not.toBeInTheDocument();
    fireEvent.click(within(navigation).getByRole('button', { name: 'Discovery' }));
    expect(await screen.findByRole('heading', { name: 'Findings' })).toBeVisible();
    const rediscover = screen.getByRole('button', { name: 'Rediscover environment' });
    expect(rediscover).toHaveClass('bg-primary');
    expect(screen.queryByRole('navigation', { name: 'Discovery breadcrumb' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'View Migration overview' })).not.toBeInTheDocument();
    await act(async () => fireEvent.click(rediscover));
    expect(discovery.enqueue).toHaveBeenCalledWith();
    expect(screen.getByRole('tab', { name: 'Issues' })).toBeVisible();
    expect(screen.queryByText('METADATA SYNC, IN FOCUS.')).not.toBeInTheDocument();
    fireEvent.click(within(navigation).getByRole('button', { name: 'Migration overview' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Migration overview' })).toBeVisible();
    expect(screen.getByText('MD SyncLens Help')).not.toBeVisible();
    expect(screen.queryByText('Every table counts.')).not.toBeInTheDocument();
    const help = screen.getByLabelText('Migration help');
    fireEvent.click(help);
    const helpPanel = screen.getByRole('region', { name: 'MD SyncLens Help' });
    expect(helpPanel).toBeVisible();
    expect(screen.getByRole('link', { name: 'Open migration documentation' })).toHaveAttribute('href', 'https://learn.microsoft.com/fabric/data-engineering/sql-analytics-endpoint-metadata-sync');
    fireEvent.click(within(helpPanel).getByText('Permissions & API prerequisites', { selector: 'summary' }));
    expect(within(helpPanel).getByRole('link', { name: 'Workspace & item permissions' })).toHaveAttribute('href', 'https://learn.microsoft.com/fabric/security/permission-model');
    expect(within(helpPanel).getByRole('link', { name: 'API scopes & reference requirements' })).toHaveAttribute('href', 'https://learn.microsoft.com/rest/api/fabric/articles/scopes');
    expect(helpPanel).toHaveTextContent('signing in alone does not establish access');
    expect(within(helpPanel).queryByRole('link', { name: /Report an issue|Feedback/ })).not.toBeInTheDocument();
    fireEvent.keyDown(help, { key: 'Escape' });
    expect(helpPanel).not.toBeVisible();
    expect(help).toHaveFocus();
    fireEvent.click(help);
    fireEvent.click(screen.getByRole('button', { name: 'Close migration help' }));
    expect(helpPanel).not.toBeVisible();
    expect(help).toHaveFocus();
    fireEvent.click(help);
    fireEvent.pointerDown(screen.getByRole('heading', { level: 1, name: 'Migration overview' }));
    expect(helpPanel).not.toBeVisible();
    fireEvent.click(help);
    fireEvent.click(within(navigation).getByRole('button', { name: 'Migration guide' }));
    expect(helpPanel).not.toBeVisible();
    expect(screen.getByRole('heading', { level: 1, name: 'Migration guide' })).toBeVisible();
    expect(screen.queryByText('METADATA SYNC, IN FOCUS.')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Guide execution scope')).not.toBeInTheDocument();
    expect(screen.queryByText(/An operational runbook, not a readiness certificate/)).not.toBeInTheDocument();
    expect(within(navigation).getByRole('button', { name: 'Migration guide' })).toHaveAttribute('aria-current', 'page');
    fireEvent.click(within(navigation).getByRole('button', { name: 'Migration overview' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Migration overview' })).toBeVisible();
    expect(saveMigration).not.toHaveBeenCalled();
    expect(discovery.enqueue).toHaveBeenCalledExactlyOnceWith();
    expect(runMigrationAssessment).not.toHaveBeenCalled();
  });

  it('shows the deployed release on every page and opens focused, dismissible support details without customer data', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    try {
      render(<App />);
      await screen.findByRole('heading', { level: 1, name: 'Migration overview' });
      const footer = screen.getByRole('contentinfo', { name: 'Application information' });
      expect(within(footer).queryByText(/^App workspace:/)).not.toBeInTheDocument();
      fireEvent.click(within(footer).getByRole('button', { name: `MD SyncLens · Release ${appRelease.version}` }));
      expect(screen.getByLabelText('Migration help')).toHaveFocus();
      const about = screen.getByRole('region', { name: 'About MD SyncLens' });
      expect(about).toHaveTextContent(appRelease.buildId);
      expect(within(about).getByText(appRelease.buildId)).not.toBeVisible();
      expect(within(about).getByText(appRelease.builtAt)).not.toBeVisible();
      expect(within(about).getByText('Release date (UTC)')).not.toBeVisible();
      fireEvent.click(within(about).getByText('Technical build details', { selector: 'summary' }));
      expect(within(about).getByText(appRelease.buildId)).toBeVisible();
      expect(within(about).getByText(appRelease.builtAt)).toBeVisible();
      fireEvent.click(within(about).getByText('Release notes', { selector: 'summary' }));
      expect(within(about).getByText(appRelease.notes[0])).toBeVisible();
      fireEvent.click(within(about).getByRole('button', { name: 'Copy support details' }));
      expect(await within(about).findByRole('status')).toHaveTextContent('Support details copied.');
      expect(writeText).toHaveBeenCalledWith(supportDetails());
      expect(writeText.mock.calls[0][0]).not.toMatch(/UpdadeSQLEPV2|workspace|endpoint|token|owner/i);
      fireEvent.keyDown(screen.getByLabelText('Migration help'), { key: 'Escape' });
      expect(about).not.toBeVisible();
      fireEvent.click(screen.getByRole('button', { name: 'Migration guide' }));
      expect(within(footer).getByRole('button', { name: `MD SyncLens · Release ${appRelease.version}` })).toBeVisible();
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^Discovery$/ })); });
      expect(within(footer).getByRole('button', { name: `MD SyncLens · Release ${appRelease.version}` })).toBeVisible();
      expect(saveMigration).not.toHaveBeenCalled();
      expect(runMigrationAssessment).not.toHaveBeenCalled();
    } finally {
      if (descriptor) Object.defineProperty(navigator, 'clipboard', descriptor);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('clears stale copy success and reports clipboard failure with a retry and manual-copy path', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('Denied')).mockResolvedValueOnce(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    try {
      render(<App />);
      await screen.findByRole('heading', { level: 1, name: 'Migration overview' });
      fireEvent.click(screen.getByLabelText('Migration help'));
      const about = screen.getByRole('region', { name: 'About MD SyncLens' });
      const copy = within(about).getByRole('button', { name: 'Copy support details' });
      fireEvent.click(copy);
      await within(about).findByRole('status');
      fireEvent.click(copy);
      expect(await within(about).findByRole('alert')).toHaveTextContent(/clipboard permissions.*expand Technical build details to copy manually/);
      expect(within(about).queryByRole('status')).not.toBeInTheDocument();
      fireEvent.click(copy);
      await within(about).findByRole('status');
      expect(within(about).queryByRole('alert')).not.toBeInTheDocument();
    } finally {
      if (descriptor) Object.defineProperty(navigator, 'clipboard', descriptor);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('ignores dismissed clipboard results and keeps confirmation for 1.5 seconds after the latest copy', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    let finishDismissed!: () => void;
    const writeText = vi.fn().mockImplementationOnce(() => new Promise<void>(resolve => { finishDismissed = resolve; }))
      .mockRejectedValueOnce(new Error('Denied')).mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    try {
      render(<App />);
      await screen.findByRole('heading', { level: 1, name: 'Migration overview' });
      const help = screen.getByLabelText('Migration help');
      fireEvent.click(help);
      fireEvent.click(screen.getByRole('button', { name: 'Copy support details' }));
      expect(screen.getByRole('button', { name: 'Copying support details...' })).toBeDisabled();
      fireEvent.keyDown(help, { key: 'Escape' });
      fireEvent.click(help);
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copy support details' })));
      expect(screen.getByRole('alert')).toHaveTextContent('Could not copy support details');
      await act(async () => finishDismissed());
      expect(screen.getByRole('alert')).toBeVisible();
      expect(screen.queryByRole('button', { name: 'Copied' })).not.toBeInTheDocument();
      vi.useFakeTimers();
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copy support details' })));
      expect(screen.getByRole('button', { name: 'Copied' })).toHaveClass('text-success');
      await act(async () => vi.advanceTimersByTimeAsync(1000));
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copied' })));
      await act(async () => vi.advanceTimersByTimeAsync(1499));
      expect(screen.getByRole('button', { name: 'Copied' })).toBeEnabled();
      await act(async () => vi.advanceTimersByTimeAsync(1));
      expect(screen.getByRole('button', { name: 'Copy support details' })).toBeEnabled();
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
      expect(saveMigration).not.toHaveBeenCalled();
      expect(runMigrationAssessment).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
      if (descriptor) Object.defineProperty(navigator, 'clipboard', descriptor);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('removes the overview attention mark after the final persisted acknowledgement and restores it when marked unreviewed', async () => {
    let acknowledged = false;
    const finding: DiscoveryIssue = { id: 'finding', kind: 'capacity', resourceId: 'capacity', area: 'Capacity unavailable', code: 'HTTP403',
      message: 'Capacity access denied', affectedItems: JSON.stringify([{ id: 'workspace', name: 'Workspace' }]),
      firstSeenAt: '2026-11-15T10:00:00Z', lastSeenAt: '2026-11-15T10:01:00Z', lastRunId: null,
      acknowledgedAt: '', resolvedAt: '', owner_id: 'owner' };
    vi.mocked(loadIssueSummary).mockImplementation(async () => ({ unreviewed: acknowledged ? 0 : 1, unresolved: 1 }));
    vi.mocked(listIssuePage).mockImplementation(async filter => ({
      items: filter.state === 'unreviewed' && acknowledged ? [] : [{ ...finding, acknowledgedAt: acknowledged ? finding.lastSeenAt : '' }], hasNextPage: false,
    }));
    vi.mocked(acknowledgeIssue).mockImplementation(async (_id, value) => { acknowledged = value; return finding; });
    render(<App />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Open discovery' })).toHaveAttribute('title', '1 finding needs review.'));
    fireEvent.click(screen.getByRole('button', { name: 'Open discovery' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Acknowledge' }));
    await screen.findByText(/Finding acknowledged/);
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Main navigation' })).getByRole('button', { name: 'Migration overview' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Open discovery' }).querySelector('.text-warning')).toBeNull());
    expect(screen.getByRole('button', { name: 'Open discovery' })).toHaveAttribute('title', expect.stringContaining('acknowledged findings remain unresolved'));
    fireEvent.click(screen.getByRole('button', { name: 'Open discovery' }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Issue review state' }), { target: { value: 'unresolved' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Mark unreviewed' }));
    await screen.findByText('Finding returned to Needs review.');
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Main navigation' })).getByRole('button', { name: 'Migration overview' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Open discovery' })).toHaveAttribute('title', '1 finding needs review.'));
  });

  it.each(['complete', 'cancel', 'save-failure'])('preserves queued version trace safety: %s', async mode => {
    const cancel = mode === 'cancel';
    const workspaceId = '00000000-0000-0000-0000-000000000001';
    const endpointIds = ['00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000003'];
    discovery.snapshot = { startedAt: '2026-11-15T10:00:00Z', completedAt: '2026-11-15T10:01:00Z',
      scannedWorkspaces: 1, totalWorkspaces: 1, workspaceErrors: [], workspaces: [{
        workspace: { id: workspaceId, displayName: 'Workspace', description: '', type: 'Workspace', capacityId: null, capacityRegion: null, tags: [] },
        endpoints: endpointIds.map((id, index) => ({ id, workspaceId, displayName: `Endpoint ${index}`, description: '', tags: [] })),
        endpointState: 'complete', endpointError: null, capacity: null, capacityError: null,
      }] };
    const documents = new Map<string, Parameters<typeof saveMigration>[0]>();
    vi.mocked(saveMigration).mockImplementation(async (document, existing) => {
      if (mode === 'save-failure' && document.plan.versionAttempt?.state === 'Unavailable') throw new Error('Final trace write denied');
      const saved = { id: existing?.id || document.plan.endpointId, name: document.plan.name, workspaceId,
        endpointId: document.plan.endpointId, kind: 'endpoint', mode: 'auto', snapshotId: 'snapshot', chunkCount: 1, updatedAt: '', owner_id: 'owner' };
      documents.set(saved.id, document);
      return saved;
    });
    vi.mocked(loadMigration).mockImplementation(async record => documents.get(record.id)!);
    let finishFirst!: (result: AssessmentResult) => void;
    vi.mocked(runMigrationAssessment).mockImplementationOnce(() => new Promise(resolve => { finishFirst = resolve; }));
    vi.mocked(runMigrationAssessment).mockImplementation(async plan => ({
      attempt: { kind: 'version', workspaceId, endpointId: plan.endpointId, requestedAt: '2026-11-15T10:01:00Z',
        observedAt: '2026-11-15T10:01:01Z', state: 'Unavailable', message: 'API unavailable', httpStatus: 404,
        requestId: null, operationId: null, retryAfterSeconds: null }, version: null, tables: null,
    }));
    render(<App />);
    const start = await screen.findByRole('button', { name: 'Check unchecked versions (2)' });
    await waitFor(() => expect(start).toBeEnabled());
    fireEvent.click(start); fireEvent.click(screen.getByRole('button', { name: 'Start version checks' }));
    await waitFor(() => expect(runMigrationAssessment).toHaveBeenCalledOnce());
    if (cancel) fireEvent.click(screen.getByRole('button', { name: 'Cancel pending checks' }));
    await act(async () => finishFirst({ attempt: { kind: 'version', workspaceId, endpointId: endpointIds[0],
      requestedAt: '2026-11-15T10:01:00Z', observedAt: '2026-11-15T10:01:01Z', state: 'Unavailable', message: 'API unavailable',
      httpStatus: 404, requestId: null, operationId: null, retryAfterSeconds: null }, version: null, tables: null }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Cancel pending checks' })).not.toBeInTheDocument());
    expect(runMigrationAssessment).toHaveBeenCalledTimes(mode === 'complete' ? 2 : 1);
    expect(saveMigration).toHaveBeenCalledTimes(mode === 'complete' ? 4 : 2);
    expect(documents.size).toBe(mode === 'complete' ? 2 : 1);
    for (const document of documents.values()) {
      expect(document.plan.versionAttempt?.state).toBe(mode === 'save-failure' ? 'Unknown' : 'Unavailable');
      expect(document.events.map(event => event.action)).toContain('Version API check requested');
      if (mode !== 'save-failure') expect(document.events.map(event => event.action)).toContain('Version check: Unavailable');
      const evidence = document.events.flatMap(event => event.assessment ? [event.assessment] : []);
      expect(evidence).toHaveLength(mode === 'save-failure' ? 1 : 2);
      expect(evidence[0]).toMatchObject({ phase: 'request', attempt: { state: 'Unknown', endpointId: document.plan.endpointId } });
      if (mode !== 'save-failure') expect(evidence[1]).toMatchObject({
        phase: 'result', correlationId: evidence[0].correlationId, attempt: { state: 'Unavailable', httpStatus: 404 },
      });
    }
    expect(new Set([...documents.values()].map(document => document.events.find(event => event.assessment)?.assessment?.correlationId)).size).toBe(documents.size);
    if (mode === 'save-failure') {
      expect(screen.getByRole('alert')).toHaveTextContent('Final trace write denied');
      expect(screen.getByRole('region', { name: 'Version check batch' })).toHaveTextContent('1 outcome uncertain');
      expect(screen.getByText('Outcome uncertain')).toBeInTheDocument();
    } else expect(screen.queryByText('Outcome uncertain')).not.toBeInTheDocument();
  });

  it('returns from a running scan without stopping it or clearing overview filters', async () => {
    vi.mocked(listMigrations).mockResolvedValue([{ id: 'record', name: 'TPCH', kind: 'endpoint',
      workspaceId: '00000000-0000-0000-0000-000000000001', endpointId: '00000000-0000-0000-0000-000000000002',
      snapshotId: 'snapshot', chunkCount: 1, updatedAt: '', owner_id: 'owner' }]);
    render(<App />);
    const search = await screen.findByRole('textbox', { name: 'Search discovered inventory' });
    fireEvent.change(search, { target: { value: 'TPCH' } });
    discovery.running = true;
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Open discovery' }));
      expect(await screen.findByRole('button', { name: 'Stop scan' })).toBeVisible();
      fireEvent.click(within(screen.getByRole('navigation', { name: 'Main navigation' })).getByRole('button', { name: 'Migration overview' }));
      expect(screen.getByRole('textbox', { name: 'Search discovered inventory' })).toHaveValue('TPCH');
      expect(discovery.stop).not.toHaveBeenCalled();
      expect(discovery.enqueue).not.toHaveBeenCalled();
    } finally { discovery.running = false; }
  });

  it('opens the exact saved discovery run from compact item details, including later history pages', async () => {
    const workspaceId = '00000000-0000-0000-0000-000000000001';
    const endpointId = '00000000-0000-0000-0000-000000000101';
    const stamp = '2026-11-15T12:00:00.000Z';
    discovery.runs = Array.from({ length: 12 }, (_, i) => ({
      id: `saved-run-${i}`, scope: 'environment', target: '', registrationId: null, workspaceId: null,
      resolvedEndpointId: null, status: 'Completed', queuedAt: stamp, startedAt: stamp, finishedAt: stamp,
      message: '', scannedWorkspaces: 1, totalWorkspaces: 1, workspaceCount: 1, endpointCount: 1,
      workspaceFailures: 0, added: 1, changed: 0, unchanged: 0, snapshotId: null, chunkCount: 0, owner_id: 'owner',
    }));
    discovery.snapshot = { startedAt: stamp, completedAt: stamp, scannedWorkspaces: 1, totalWorkspaces: 1, workspaceErrors: [], workspaces: [{
      workspace: { id: workspaceId, displayName: 'Advisor', type: 'Workspace', capacityId: null, description: '', capacityRegion: null, tags: null },
      endpoints: [{ id: endpointId, workspaceId, displayName: 'AdventureWorks', description: '', tags: null }],
      endpointState: 'complete', endpointError: null, capacity: null, capacityError: null,
      observation: { runId: 'saved-run-10', firstSeenAt: stamp, lastSeenAt: stamp, changedAt: stamp, notSeenInLatestFullScan: false },
    }] };
    const view = render(<App />);
    for (let attempt = 0; attempt < 2; attempt++) {
      fireEvent.click(await screen.findByRole('button', { name: 'Review AdventureWorks' }));
      const overview = screen.getByRole('region', { name: 'Selected item information' });
      expect(within(overview).getByRole('region', { name: 'Item details' })).toBeVisible();
      expect(within(overview).getByTitle(endpointId)).toHaveTextContent(endpointId);
      expect(within(overview).getByTitle(workspaceId)).toHaveTextContent(workspaceId);
      expect(within(overview).getByText('Workspace ID')).toBeVisible();
      expect(within(overview).getByText('Domain')).toBeVisible();
      expect(within(overview).getByText('Not reported by discovery')).toBeVisible();
      expect(within(overview).queryByText('Endpoint & workspace')).not.toBeInTheDocument();
      expect(within(overview).queryByText('Capacity & discovery')).not.toBeInTheDocument();
      expect(within(overview).queryByText('Tags not returned')).not.toBeInTheDocument();
      const provenance = within(overview).getByRole('region', { name: 'Discovery' });
      expect(within(provenance).getByText('Last inventory observation')).toHaveAttribute('title', expect.stringContaining('Partial scans can retain older endpoint information'));
      expect(within(overview).getByRole('region', { name: 'Capacity information' })).not.toContainElement(provenance);
      expect(within(overview).getByTitle(stamp)).toHaveAttribute('datetime', stamp);
      expect(within(overview).getByRole('link', { name: 'Open Advisor workspace in Fabric' })).toHaveAttribute('href', `https://app.fabric.microsoft.com/groups/${workspaceId}/list`);
      fireEvent.click(within(provenance).getByRole('button', { name: 'View source run' }));
      await waitFor(() => expect(screen.getByRole('listitem', { name: 'Discovery run saved-run-10' })).toHaveFocus());
      expect(screen.queryByRole('listitem', { name: 'Discovery run saved-run-0' })).not.toBeInTheDocument();
      if (attempt === 0) {
        const help = screen.getByLabelText('Migration help');
        help.focus();
        discovery.runs = [{ ...discovery.runs[0], id: 'new-run' }, ...discovery.runs];
        view.rerender(<App />);
        expect(help).toHaveFocus();
        fireEvent.click(within(screen.getByRole('navigation', { name: 'Main navigation' })).getByRole('button', { name: 'Migration overview' }));
      }
    }
    expect(saveMigration).not.toHaveBeenCalled();
    expect(runMigrationAssessment).not.toHaveBeenCalled();
  });

  it.each([
    { state: 'resolved', domainId: 'reporting', expected: 'Finance / Reporting' },
    { state: 'unassigned', domainId: null, expected: 'No domain assigned' },
    { state: 'not reported', domainId: undefined, expected: 'Not reported by discovery' },
    { state: 'unresolved', domainId: 'reporting', expected: 'Domain name not resolved' },
    { state: 'lookup failed', domainId: 'reporting', expected: 'Domain lookup unavailable' },
  ])('explains $state domain metadata without inferring unassignment or hiding failures', ({ state, domainId, expected }) => {
    const workspaceId = '00000000-0000-0000-0000-000000000001';
    const capacityId = '00000000-0000-0000-0000-000000000009';
    const parent = { id: 'finance', displayName: 'Finance', description: '', parentDomainId: null };
    const domain = { id: 'reporting', displayName: 'Reporting', description: 'Reporting domain', parentDomainId: parent.id };
    const item: WorkspaceInventory = {
      workspace: { id: workspaceId, displayName: 'Advisor', type: 'Workspace', capacityId, description: '', capacityRegion: null, tags: null, domainId },
      endpoints: [], endpointState: 'complete', endpointError: null, capacityError: null,
      capacity: { id: capacityId, displayName: 'Analytics capacity', sku: 'F16', region: 'West US 3', state: 'Active' },
      domain: state === 'resolved' ? domain : null, domainPath: state === 'resolved' ? [parent, domain] : [],
      domainError: state === 'lookup failed' ? { code: 'HTTP403', message: 'Domain.Read.All is required', requestId: 'domain-trace', retryAfterSeconds: null } : null,
    };
    render(<ResourceInspectorProvider workspaces={[item]} records={[]} domains={[parent, domain]}>
      <ItemOverview plan={{ ...initialPlan, workspaceId }} records={[]} item={item}
        onRecord={vi.fn()} onEndpoint={vi.fn()} onWorkspace={vi.fn()} />
    </ResourceInspectorProvider>);
    const identity = screen.getByRole('region', { name: 'Workspace and item identifiers' });
    expect(within(identity).getByText('Domain')).toBeVisible();
    expect(within(identity).getByText(expected)).toBeVisible();
    if (state !== 'unassigned') expect(within(identity).queryByText('No domain assigned')).not.toBeInTheDocument();
    if (state === 'lookup failed') expect(within(identity).getByRole('alert')).toHaveTextContent('Domain.Read.All is required [HTTP403] Request ID: domain-trace');
    if (state === 'resolved') {
      Object.defineProperty(HTMLDialogElement.prototype, 'show', { configurable: true, value: function(this: HTMLDialogElement) { this.open = true; } });
      expect(within(identity).queryByText('Reporting domain')).not.toBeInTheDocument();
      fireEvent.click(within(identity).getByRole('button', { name: 'Inspect domain Finance / Reporting' }));
      expect(screen.getByRole('dialog', { name: 'Reporting' })).toHaveTextContent('Reporting domain');
      fireEvent.click(screen.getByRole('button', { name: 'Close resource information' }));
    }
    const capacity = screen.getByRole('region', { name: 'Capacity information' });
    expect(within(capacity).getByText('Capacity ID')).toBeVisible();
    expect(within(capacity).getByTitle(capacityId)).toHaveTextContent(capacityId);
    expect(within(capacity).queryByText('Discovery')).not.toBeInTheDocument();
    expect(screen.getByText('No saved inventory observation is available.')).toBeVisible();
  });

  it('keeps unavailable source runs disabled and preserves last-known inventory warnings', () => {
    const stamp = '2026-11-15T12:00:00.000Z';
    const item: WorkspaceInventory = {
      workspace: { id: 'workspace', displayName: 'Advisor', type: 'Workspace', capacityId: null, description: '', capacityRegion: null, tags: null },
      endpoints: [], endpointState: 'error', endpointError: null, capacity: null, capacityError: null,
      observation: { runId: 'missing-run', firstSeenAt: stamp, lastSeenAt: stamp, changedAt: stamp, notSeenInLatestFullScan: true },
    };
    const onDiscoveryRun = vi.fn();
    render(<ItemOverview plan={initialPlan} records={[]} item={item}
      onRecord={vi.fn()} onEndpoint={vi.fn()} onWorkspace={vi.fn()} />);
    const provenance = screen.getByRole('region', { name: 'Discovery' });
    const source = within(provenance).getByRole('button', { name: 'View source run' });
    expect(source).toBeDisabled();
    fireEvent.click(source);
    expect(onDiscoveryRun).not.toHaveBeenCalled();
    expect(within(provenance).getByText('Source run not available in loaded history.')).toBeVisible();
    expect(within(provenance).getByText('Not seen in the latest full scan. Last-known information is retained.')).toBeVisible();
    expect(within(provenance).getByTitle(stamp)).toHaveAttribute('datetime', stamp);
  });

  it.each(['tracked', 'discovered'] as const)('checks the exact %s endpoint inline without navigating or duplicating its record', async origin => {
    const workspaceId = '00000000-0000-0000-0000-000000000003';
    const endpointId = '00000000-0000-0000-0000-000000000001';
    const otherId = '00000000-0000-0000-0000-000000000002';
    const at = new Date().toISOString();
    const target: MigrationRecord = { id: 'target', name: 'Target endpoint', workspaceId, endpointId, kind: 'endpoint',
      mode: 'manual', snapshotId: 'initial', chunkCount: 1, updatedAt: at, owner_id: 'owner' };
    const other: MigrationRecord = { ...target, id: 'other', name: 'Other endpoint', endpointId: otherId };
    const records = origin === 'tracked' ? [target, other] : [other];
    const documents = new Map<string, Awaited<ReturnType<typeof loadMigration>>>(records.map(row => [row.id,
      { plan: { ...initialPlan, name: row.name, workspaceId, endpointId: row.endpointId! }, events: [] }]));
    vi.mocked(listMigrations).mockResolvedValue(records);
    vi.mocked(loadMigration).mockImplementation(async row => documents.get(row.id)!);
    vi.mocked(saveMigration).mockImplementation(async (document, existing) => {
      const saved: MigrationRecord = { ...target, id: existing?.id || 'new-record', mode: existing?.mode || document.plan.mode,
        snapshotId: `saved-${vi.mocked(saveMigration).mock.calls.length}`, updatedAt: at };
      documents.set(saved.id, document);
      return saved;
    });
    vi.mocked(runMigrationAssessment).mockResolvedValue({ attempt: { kind: 'version', workspaceId, endpointId,
      requestedAt: at, observedAt: at, state: 'Succeeded', httpStatus: 200, requestId: null, operationId: null,
      retryAfterSeconds: null, message: 'Synthetic version fixture' }, version: 'V1', tables: null });
    discovery.snapshot = { startedAt: at, completedAt: at, totalWorkspaces: 1, scannedWorkspaces: 1, workspaceErrors: [],
      workspaces: [{ workspace: { id: workspaceId, displayName: 'Advisor', type: 'Workspace', tags: [], description: '',
          capacityId: null, capacityRegion: null },
        endpoints: [{ id: endpointId, workspaceId, displayName: target.name, tags: [], description: '' },
          { id: otherId, workspaceId, displayName: other.name, tags: [], description: '' }],
        endpointState: 'complete', endpointError: null, capacity: null, capacityError: null }] };
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Review Other endpoint' }));
    await screen.findByRole('heading', { level: 1, name: 'Other endpoint' });
    fireEvent.click(screen.getByRole('button', { name: 'Back to overview' }));
    const row = screen.getByRole('row', { name: 'SQL endpoint Target endpoint' });
    fireEvent.click(within(row).getByRole('button', { name: 'Check version' }));
    await screen.findByText('V1 - Upgrade required');
    expect(screen.getByRole('heading', { level: 1, name: 'Migration overview' })).toBeVisible();
    expect(runMigrationAssessment).toHaveBeenCalledWith(expect.objectContaining({ workspaceId, endpointId }), 'version', '');
    expect(saveMigration).toHaveBeenCalledTimes(2);
    expect(vi.mocked(saveMigration).mock.calls[0][1]?.id).toBe(origin === 'tracked' ? 'target' : undefined);
    expect(vi.mocked(saveMigration).mock.calls[1][1]?.id).toBe(origin === 'tracked' ? 'target' : 'new-record');
    expect(vi.mocked(saveMigration).mock.calls[1][0].plan.version).toBe('V1');
    expect(screen.getAllByRole('row', { name: /^SQL endpoint / })).toHaveLength(2);
    expect(screen.getByRole('row', { name: 'SQL endpoint Other endpoint' })).not.toHaveTextContent('V1');
    expect(discovery.enqueue).not.toHaveBeenCalled();
  });

  it.each([false, true])('runs explicitly selected prior-version checks while respecting a saved retry interval (cooling=%s)', async cooling => {
    const workspaceId = '00000000-0000-0000-0000-000000000001', endpointId = '00000000-0000-0000-0000-000000000100';
    const at = new Date().toISOString();
    const record: MigrationRecord = { id: 'selected-prior', name: 'Prior version', workspaceId, endpointId,
      kind: 'endpoint', mode: 'manual', snapshotId: 'snapshot', chunkCount: 1, updatedAt: at, owner_id: 'owner' };
    let document: Awaited<ReturnType<typeof loadMigration>> = {
      plan: { ...initialPlan, name: record.name, workspaceId, endpointId, version: 'V1', versionCheckedAt: at,
        versionEvidence: 'Prior version result', versionAttempt: { kind: 'version', workspaceId, endpointId,
          requestedAt: at, observedAt: at, state: 'Succeeded', httpStatus: 200, requestId: null, operationId: null,
          retryAfterSeconds: cooling ? 3600 : null, message: 'Prior successful check' } }, events: [],
    };
    vi.mocked(listMigrations).mockResolvedValue([record]);
    vi.mocked(loadMigration).mockImplementation(async () => document);
    vi.mocked(saveMigration).mockImplementation(async next => { document = next; return { ...record, snapshotId: 'updated-snapshot' }; });
    vi.mocked(runMigrationAssessment).mockResolvedValue({
      attempt: { ...document.plan.versionAttempt!, retryAfterSeconds: null }, version: 'V2', tables: null,
    });
    render(<App />);
    const checkbox = await screen.findByRole('checkbox', { name: 'Select endpoint Prior version for version check' });
    await waitFor(() => expect(checkbox).toBeEnabled());
    fireEvent.click(checkbox);
    fireEvent.click(screen.getByRole('button', { name: 'Check selected versions (1)' }));
    expect(runMigrationAssessment).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Start version checks' }));
    if (cooling) {
      await screen.findByText("Fabric's retry interval is still active. This endpoint was not submitted.");
      expect(runMigrationAssessment).not.toHaveBeenCalled();
      expect(saveMigration).not.toHaveBeenCalled();
    } else {
      await waitFor(() => expect(runMigrationAssessment).toHaveBeenCalledOnce());
      await waitFor(() => expect(document.plan.version).toBe('V2'));
      expect(runMigrationAssessment).toHaveBeenCalledWith(expect.objectContaining({ version: 'V1', endpointId }), 'version', '');
      expect(document.events.map(event => event.action)).toContain('Version check: Succeeded');
    }
  });

  it.each(['workspace', 'endpoint'] as const)('confirms app-only removal of a %s and refreshes the inventory only after success', async kind => {
    const record: MigrationRecord = { id: 'removal-record', kind, name: 'Remove fixture', workspaceId: null, endpointId: null,
      snapshotId: 'snapshot', chunkCount: 1, updatedAt: '', owner_id: 'owner' };
    vi.mocked(listMigrations).mockResolvedValue([record]);
    render(<App />);
    if (kind === 'workspace') fireEvent.click(await screen.findByRole('tab', { name: /Workspaces \(/ }));
    const trigger = await screen.findByRole('button', { name: 'Remove Remove fixture from MD SyncLens' });
    const focusTarget = kind === 'endpoint' ? screen.getByLabelText('Actions for endpoint Remove fixture') : trigger;
    if (kind === 'endpoint') fireEvent.click(focusTarget);
    trigger.focus();
    fireEvent.click(trigger);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('Remove fixture');
    expect(within(dialog).getByRole('heading', { name: kind === 'workspace' ? 'Remove workspace' : 'Remove SQL endpoint' })).toBeVisible();
    expect(dialog).toHaveTextContent(`Your Fabric ${kind === 'workspace' ? 'workspace and SQL endpoints' : 'SQL endpoint'} will not be deleted or changed.`);
    expect(dialog).toHaveTextContent('This removes the item from this app.');
    expect(dialog).not.toHaveTextContent('Discovery history');
    expect(dialog).not.toHaveTextContent('permanently deletes');
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(removeInventoryItem).not.toHaveBeenCalled();
    expect(focusTarget).toHaveFocus();
    if (kind === 'endpoint') fireEvent.click(focusTarget);
    fireEvent.click(trigger);
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(focusTarget).toHaveFocus();
    if (kind === 'endpoint') fireEvent.click(focusTarget);
    fireEvent.click(trigger);
    let finish: (() => void) | undefined;
    vi.mocked(removeInventoryItem).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remove' }));
    expect(screen.getByRole('button', { name: 'Removing...' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
    expect(screen.getByRole('dialog')).toBeVisible();
    expect(removeInventoryItem).toHaveBeenCalledWith(expect.objectContaining({ kind, recordId: record.id, name: record.name }));
    expect(screen.getByRole('dialog')).toBeVisible();
    vi.mocked(listMigrations).mockResolvedValue([]);
    await act(async () => finish?.());
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'Remove Remove fixture from MD SyncLens' })).not.toBeInTheDocument();
    expect(screen.getByText(/was removed from MD SyncLens/)).toBeVisible();
    expect(discovery.reload).toHaveBeenCalled();
    expect(runMigrationAssessment).not.toHaveBeenCalled();
    expect(saveMigration).not.toHaveBeenCalled();
  });

  it('retains the removal confirmation and an explicit error on failure, and blocks removal during discovery', async () => {
    const record: MigrationRecord = { id: 'removal-record', kind: 'endpoint', name: 'Keep fixture', workspaceId: null, endpointId: null,
      snapshotId: 'snapshot', chunkCount: 1, updatedAt: '', owner_id: 'owner' };
    vi.mocked(listMigrations).mockResolvedValue([record]);
    vi.mocked(removeInventoryItem).mockRejectedValueOnce(new Error('Delete rejected'));
    const app = render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Remove Keep fixture from MD SyncLens' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remove' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Delete rejected');
    expect(screen.getByRole('dialog')).toBeVisible();
    expect(screen.getByRole('alert')).toHaveTextContent('outcome is uncertain');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    discovery.running = true;
    app.rerender(<App />);
    expect(screen.getByRole('button', { name: 'Remove Keep fixture from MD SyncLens' })).toBeDisabled();
    expect(removeInventoryItem).toHaveBeenCalledTimes(1);
  });

  it('quickly registers a name-only endpoint without requiring planning fields or a workspace ID', async () => {
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Migration overview' })).toBeVisible();
    addExisting('Add existing SQL endpoint');
    expect(screen.queryByRole('button', { name: /Save registration|Save details|Save evidence/ })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Workspace ID')).toBeVisible();
    expect(screen.queryByLabelText('Migration owner')).not.toBeInTheDocument();
    expect(screen.queryByText('Optional details', { selector: 'summary' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Use table list' })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Endpoint name'), { target: { value: 'Reviewed endpoint' } });
    expect(screen.queryByRole('navigation', { name: 'Migration steps' })).not.toBeInTheDocument();
    expect(saveMigration).not.toHaveBeenCalled();
    await blurAndSave('Endpoint name');
    expect(saveMigration).toHaveBeenCalledWith(expect.objectContaining({ plan: expect.objectContaining({
      name: 'Reviewed endpoint', endpointId: '', workspaceId: '', tables: [], owner: '',
    }) }), undefined);
    expect(discovery.enqueue).toHaveBeenCalledWith(expect.objectContaining({ name: 'Reviewed endpoint', endpointId: null }));
    fireEvent.click(screen.getByRole('button', { name: 'Back to overview' }));
    expect(screen.getByRole('article', { name: /^Workspace group / })).toHaveTextContent('Added manually');
    expect(screen.queryByText('Registered inventory')).not.toBeInTheDocument();
  });

  it('registers a workspace by ID only without pretending it is an endpoint migration', async () => {
    render(<App />);
    await screen.findByRole('heading', { name: 'Migration overview' });
    addExisting('Add existing workspace');
    expect(screen.queryByText('Optional details', { selector: 'summary' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Migration owner')).not.toBeInTheDocument();
    expect(screen.queryByText('METADATA SYNC, IN FOCUS.')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add workspace' })).toBeDisabled();
    expect(screen.queryByLabelText('Item type')).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Migration steps' })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Workspace ID'), { target: { value: 'not-an-id' } });
    fireEvent.blur(screen.getByLabelText('Workspace ID'));
    await act(async () => new Promise(resolve => setTimeout(resolve, 100)));
    expect(saveMigration).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Workspace ID'), { target: { value: '00000000-0000-0000-0000-000000000001' } });
    await blurAndSave('Workspace ID');
    expect(saveMigration).toHaveBeenCalledWith(expect.objectContaining({ plan: expect.objectContaining({
      kind: 'workspace', workspaceId: '00000000-0000-0000-0000-000000000001', name: '', endpointId: '',
    }) }), undefined);
    expect(screen.getByRole('status', { name: 'Registration status' })).toHaveTextContent('Workspace added');
    expect(screen.getByText('Metadata discovery queued.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'View discovery progress' })).toBeEnabled();
  });

  it('saves a pasted workspace ID through its primary action and opens discovery without a second save', async () => {
    render(<App />);
    await screen.findByRole('heading', { name: 'Migration overview' });
    addExisting('Add existing workspace');
    fireEvent.change(screen.getByLabelText('Workspace ID'), { target: { value: '00000000-0000-0000-0000-000000000001' } });
    expect(screen.getByRole('status', { name: 'Registration status' })).toHaveTextContent('Ready to add');
    fireEvent.click(screen.getByRole('button', { name: 'Add workspace' }));
    await screen.findByRole('heading', { level: 1, name: 'Discovery' });
    expect(saveMigration).toHaveBeenCalledTimes(1);
    expect(discovery.enqueue).toHaveBeenCalledTimes(1);
    expect(runMigrationAssessment).not.toHaveBeenCalled();
  });

  it('offers the workspace endpoint list after metadata is available and does not start a check', async () => {
    discovery.snapshot = { startedAt: '', completedAt: '', scannedWorkspaces: 1, totalWorkspaces: 1, workspaceErrors: [], workspaces: [{
      workspace: { id: '00000000-0000-0000-0000-000000000001', displayName: 'Advisor', description: '', type: 'Workspace', tags: [], capacityId: '00000000-0000-0000-0000-000000000009', capacityRegion: 'West US 3' },
      endpoints: [], endpointState: 'complete', endpointError: null,
      capacity: { id: '00000000-0000-0000-0000-000000000009', displayName: 'Analytics capacity', sku: 'F16', state: 'Active', region: 'West US 3' }, capacityError: null,
    }] };
    render(<App />);
    await screen.findByRole('heading', { name: 'Migration overview' });
    addExisting('Add existing workspace');
    fireEvent.change(screen.getByLabelText('Workspace ID'), { target: { value: '00000000-0000-0000-0000-000000000001' } });
    await blurAndSave('Workspace ID');
    fireEvent.click(screen.getByRole('button', { name: 'View SQL endpoints' }));
    await screen.findByRole('heading', { name: 'Advisor', level: 1 });
    expect(screen.getByRole('heading', { name: 'SQL endpoints' })).toBeVisible();
    const header = within(screen.getByLabelText('Selected item header'));
    expect(header.getByText('West US 3 · F16')).toBeVisible();
    expect(header.getByText('Added manually')).toBeVisible();
    expect(screen.queryByText('Workspace type')).not.toBeInTheDocument();
    expect(screen.getByText('Not reported by discovery')).toHaveClass('text-muted-foreground');
    expect(saveMigration).toHaveBeenCalledTimes(1);
    expect(runMigrationAssessment).not.toHaveBeenCalled();
  });

  it('continues an identified endpoint to the version step without automatically calling its API', async () => {
    render(<App />);
    await screen.findByRole('heading', { name: 'Migration overview' });
    addExisting('Add existing SQL endpoint');
    fireEvent.change(screen.getByLabelText('SQL analytics endpoint ID'), { target: { value: '00000000-0000-0000-0000-000000000002' } });
    fireEvent.change(screen.getByLabelText('Workspace ID'), { target: { value: '00000000-0000-0000-0000-000000000001' } });
    await blurAndSave('Workspace ID');
    fireEvent.click(screen.getByRole('button', { name: 'Continue to version check' }));
    await screen.findByRole('navigation', { name: 'Migration steps' });
    expect(screen.getByRole('tab', { name: 'Migration workflow' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('heading', { name: 'Check version', level: 3 })).toBeVisible();
    expect(saveMigration).toHaveBeenCalledTimes(1);
    expect(runMigrationAssessment).not.toHaveBeenCalled();
  });

  it('keeps endpoint registration limited to identity rather than planning details', async () => {
    render(<App />);
    await screen.findByRole('heading', { name: 'Migration overview' });
    addExisting('Add existing SQL endpoint');
    fireEvent.change(screen.getByLabelText('Endpoint name'), { target: { value: 'Endpoint' } });
    expect(screen.getByLabelText('Workspace ID')).toHaveValue('');
    expect(screen.queryByText('Optional details', { selector: 'summary' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Migration owner')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Change note for the next saved revision')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Expected tables - one schema-qualified name per line')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Use table list' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Migration targets the entire SQL endpoint/)).not.toBeInTheDocument();
    await blurAndSave('Endpoint name');
    expect(saveMigration).toHaveBeenCalledWith(expect.objectContaining({ plan: expect.objectContaining({
      name: 'Endpoint', owner: '', tables: [],
    }) }), undefined);
  });

  it('can enrich a saved name-only registration with real IDs without losing the other ID', async () => {
    const record = { id: 'record', name: 'Endpoint', workspaceId: null, endpointId: null, snapshotId: 'snapshot', chunkCount: 1, updatedAt: '', owner_id: 'owner' };
    vi.mocked(listMigrations).mockResolvedValueOnce([record]);
    vi.mocked(loadMigration).mockResolvedValue({ plan: { ...initialPlan, name: record.name }, events: [] });
    const app = render(<App showItemDetails />);
    fireEvent.click(await screen.findByRole('button', { name: 'Review Endpoint' }));
    fireEvent.click(await screen.findByRole('tab', { name: 'Item details' }));
    await screen.findByLabelText('Endpoint name');
    fireEvent.change(screen.getByLabelText('SQL analytics endpoint ID'), { target: { value: '00000000-0000-0000-0000-000000000001' } });
    fireEvent.click(screen.getByText('Optional details', { selector: 'summary' }));
    fireEvent.change(screen.getByLabelText('Workspace ID'), { target: { value: '00000000-0000-0000-0000-000000000002' } });
    expect(screen.getByLabelText('SQL analytics endpoint ID')).toHaveValue('00000000-0000-0000-0000-000000000001');
    await blurAndSave('Workspace ID');
    expect(saveMigration).toHaveBeenCalledWith(expect.objectContaining({ plan: expect.objectContaining({
      workspaceId: '00000000-0000-0000-0000-000000000002', endpointId: '00000000-0000-0000-0000-000000000001',
    }) }), record);
    app.rerender(<App />);
    expect(screen.getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('tab', { name: 'Item details' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('SQL analytics endpoint ID')).not.toBeInTheDocument();
  });

  it('preserves previous table evidence when editing planning details without exposing table-list inputs', async () => {
    const record = { id: 'record', name: 'Endpoint', workspaceId: null, endpointId: null, snapshotId: 'snapshot', chunkCount: 1, updatedAt: '', owner_id: 'owner' };
    vi.mocked(listMigrations).mockResolvedValueOnce([record]);
    vi.mocked(loadMigration).mockResolvedValue({ plan: { ...initialPlan, name: record.name,
      tables: [newTable('dbo.Customers')], preflightAt: '2026-11-14T10:00:00Z', preflightEvidence: 'Old assessment', inventoryReconciled: true }, events: [] });
    render(<App showItemDetails />);
    fireEvent.click(await screen.findByRole('button', { name: 'Review Endpoint' }));
    fireEvent.click(await screen.findByRole('tab', { name: 'Item details' }));
    await screen.findByLabelText('Endpoint name');
    fireEvent.click(screen.getByText('Optional details', { selector: 'summary' }));
    expect(screen.queryByLabelText('Expected tables - one schema-qualified name per line')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Migration owner'), { target: { value: 'Owner' } });
    await blurAndSave('Migration owner');
    expect(saveMigration).toHaveBeenCalledWith(expect.objectContaining({ plan: expect.objectContaining({
      owner: 'Owner', preflightAt: '2026-11-14T10:00:00Z', preflightEvidence: 'Old assessment', inventoryReconciled: true,
      tables: [expect.objectContaining({ name: 'dbo.Customers' })],
    }) }), record);
  });

  it('keeps a successful registration saved and surfaces a background queue failure', async () => {
    discovery.enqueue.mockRejectedValueOnce(new Error('Queue unavailable'));
    render(<App />);
    await screen.findByRole('heading', { name: 'Migration overview' });
    addExisting('Add existing SQL endpoint');
    fireEvent.change(screen.getByLabelText('Endpoint name'), { target: { value: 'Endpoint' } });
    await blurAndSave('Endpoint name');
    expect(saveMigration).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('alert')).toHaveTextContent('Registration was saved, but background discovery could not be queued');
    expect(screen.getByRole('status', { name: 'Registration status' })).toHaveTextContent('SQL endpoint added');
    expect(screen.getByText('Metadata collection could not start. Your registration is saved.')).toBeVisible();
  });

  it('loads discovered IDs without silently accepting old assessment evidence or losing planning fields', async () => {
    const record = { id: 'record', name: 'Endpoint', workspaceId: null, endpointId: null, snapshotId: 'snapshot', chunkCount: 1, updatedAt: '', owner_id: 'owner' };
    vi.mocked(listMigrations).mockResolvedValueOnce([record]);
    vi.mocked(loadMigration).mockResolvedValue({ plan: { ...initialPlan, name: record.name, owner: 'Owner',
      preflightEvidence: 'Old assessment', inventoryReconciled: true, tables: [newTable('dbo.Customers')] }, events: [] });
    vi.mocked(resolvedRegistration).mockResolvedValueOnce({
      workspace: { id: '00000000-0000-0000-0000-000000000001', displayName: 'Workspace', type: 'Workspace', description: '', tags: [], capacityId: null, capacityRegion: null },
      endpoint: { id: '00000000-0000-0000-0000-000000000002', workspaceId: '00000000-0000-0000-0000-000000000001', displayName: 'Endpoint', description: '', tags: [] },
    });
    render(<App showItemDetails />);
    fireEvent.click(await screen.findByRole('button', { name: 'Review Endpoint' }));
    fireEvent.click(await screen.findByRole('tab', { name: 'Item details' }));
    await screen.findByLabelText('Endpoint name');
    expect(screen.getByLabelText('SQL analytics endpoint ID')).toHaveValue('00000000-0000-0000-0000-000000000002');
    await blurAndSave('SQL analytics endpoint ID');
    expect(saveMigration).toHaveBeenCalledWith(expect.objectContaining({ plan: expect.objectContaining({
      owner: 'Owner', workspaceId: '00000000-0000-0000-0000-000000000001', preflightEvidence: '', inventoryReconciled: false,
    }) }), record);
  });

  it('surfaces a permanent service failure without a fabricated inventory', async () => {
    let rejectLoad: ((reason: Error) => void) | undefined;
    vi.mocked(listMigrations).mockImplementationOnce(() => new Promise((_, reject) => { rejectLoad = reject; }));
    render(<App />);
    await act(async () => rejectLoad?.(new Error('Data service unavailable')));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load saved inventory');
    await waitFor(() => expect(screen.queryByText('Loading saved inventory...')).toBeNull());
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
  });

  it('opens an endpoint in a focused read-only view and returns to the same inventory without creating a record', async () => {
    discovery.snapshot = {
      startedAt: '2026-11-14T17:00:00Z', completedAt: '2026-11-14T17:01:00Z', scannedWorkspaces: 1, totalWorkspaces: 1, workspaceErrors: [],
      workspaces: [{
        workspace: { id: 'workspace', displayName: 'Workspace', type: 'Workspace', description: '', capacityId: null, capacityRegion: 'West US 3', tags: [] },
        endpoints: ['TPCH', 'Other endpoint'].map(name => ({ id: name, displayName: name, workspaceId: 'workspace', description: '', tags: [] })),
        endpointState: 'complete', endpointError: null, capacity: null, capacityError: null,
      }],
    };
    const confirm = vi.spyOn(window, 'confirm');
    render(<App />);
    await screen.findByRole('heading', { name: 'Migration overview' });
    fireEvent.change(screen.getByRole('textbox', { name: 'Search discovered inventory' }), { target: { value: 'TPCH' } });
    fireEvent.click(screen.getByRole('button', { name: 'Review TPCH' }));
    expect(screen.getByRole('heading', { level: 1, name: 'TPCH' })).toBeVisible();
    expect(screen.getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('navigation', { name: 'Migration steps' })).not.toBeInTheDocument();
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
    expect(screen.queryByText('Registered inventory')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add existing SQL endpoint' })).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Selected item information' })).not.toHaveTextContent('Other endpoint');
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Overview' }), { key: 'End' });
    expect(screen.getByRole('tab', { name: 'Item history' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Back to overview' }));
    expect(screen.getByRole('textbox', { name: 'Search discovered inventory' })).toHaveValue('TPCH');
    expect(confirm).not.toHaveBeenCalled();
    expect(saveMigration).not.toHaveBeenCalled();
    confirm.mockRestore();
  });

  it('keeps saved endpoint evidence behind the workflow tab and shows history only for that item', async () => {
    const record = { id: 'record', name: 'Endpoint', workspaceId: null, endpointId: null, snapshotId: 'snapshot', chunkCount: 1, updatedAt: '', owner_id: 'owner' };
    vi.mocked(listMigrations).mockResolvedValueOnce([record]);
    vi.mocked(loadMigration).mockResolvedValue({ plan: { ...initialPlan, name: record.name, tables: [newTable('dbo.Customers')] },
      events: [{ at: '2026-11-14T17:00:00Z', action: 'Endpoint evidence saved', detail: 'Selected endpoint only' }] });
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Review Endpoint' }));
    await screen.findByRole('tab', { name: 'Migration workflow' });
    expect(screen.queryByLabelText('Endpoint name')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Migration workflow' }));
    expect(screen.queryByLabelText('Endpoint name')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Registration' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Optional details' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Migration owner')).not.toBeInTheDocument();
    const workflow = screen.getByRole('navigation', { name: 'Migration steps' });
    expect(within(workflow).getAllByRole('button').map(button => button.textContent)).toEqual([
      '1Check version', '2Run preflight', '3Run upgrade', '4Migration results',
    ]);
    expect(screen.getByRole('heading', { name: 'Check version', level: 3 })).toBeVisible();
    expect(screen.queryByText(/API evidence:/)).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: /maintenance window, required tables/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Check readiness' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'View preflight' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Previous step' })).not.toBeInTheDocument();
    fireEvent.click(within(workflow).getByRole('button', { name: /Run preflight/ }));
    expect(screen.getByRole('region', { name: 'Preflight action panel' })).toHaveTextContent('Check table readiness');
    expect(screen.queryByRole('region', { name: 'Preflight table results' })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: /I reviewed this assessment/ })).not.toBeInTheDocument();
    fireEvent.click(within(workflow).getByRole('button', { name: /Run upgrade/ }));
    expect(screen.getByRole('button', { name: 'Review and confirm upgrade' })).toBeDisabled();
    expect(screen.getByText(/Run a successful current version check/)).toBeVisible();
    for (const label of ['Recorded operation state', 'Response mode', 'Operation ID (required for asynchronous completion)',
      'Request submitted at (ISO UTC)', 'Operation evidence / attempt history', 'Change note for the next saved revision']) {
      expect(screen.queryByLabelText(label)).not.toBeInTheDocument();
    }
    expect(screen.queryByText('Notebook-led execution:')).not.toBeInTheDocument();
    fireEvent.click(within(workflow).getByRole('button', { name: /Migration results/ }));
    expect(screen.getByRole('region', { name: 'Upgrade results' })).toHaveTextContent('No upgrade results yet');
    fireEvent.click(screen.getByText('How to interpret results', { selector: 'summary' }));
    expect(screen.getByRole('region', { name: 'How to interpret upgrade results' })).toHaveTextContent("Failed tables remain on V1 and don't sync automatically.");
    expect(screen.getByRole('heading', { name: 'Migration results', level: 3 })).toBeVisible();
    expect(screen.queryByRole('region', { name: 'Operational follow-up' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('dbo.Customers version')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'End of workflow' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Operational follow-up' }));
    expect(screen.getByRole('region', { name: 'Operational follow-up' })).toBeVisible();
    expect(screen.queryByLabelText('Pipeline and final acceptance evidence')).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Item details' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Item history' }));
    expect(screen.getByText('Endpoint evidence saved')).toBeVisible();
    expect(screen.queryByRole('navigation', { name: 'Migration steps' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Migration guide' }));
    fireEvent.click(screen.getByRole('button', { name: 'Read full guide' }));
    expect(screen.getByLabelText('Full migration guide contents')).toBeVisible();
    expect(screen.getByText(/Prepare outside the app through your change process/)).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Validate results' })).toBeVisible();
    const followUp = screen.getByText('External freshness, consumers, and pipeline follow-up', { selector: 'summary' });
    expect(followUp).toBeVisible();
    expect(followUp.parentElement).toHaveAttribute('open');
  });

  it('opens finding-specific guide remediation and returns to the same endpoint preflight without submitting an API check', async () => {
    const record: MigrationRecord = { id: 'record', kind: 'endpoint', name: 'Selected endpoint',
      workspaceId: '00000000-0000-0000-0000-000000000001', endpointId: '00000000-0000-0000-0000-000000000002',
      snapshotId: 'snapshot', chunkCount: 1, updatedAt: '', owner_id: 'owner' };
    vi.mocked(listMigrations).mockResolvedValue([record]);
    vi.mocked(loadMigration).mockResolvedValue({ plan: { ...initialPlan, name: record.name, workspaceId: record.workspaceId!,
      endpointId: record.endpointId!, preflightEvidence: 'Reviewed existing table results', tables: [
        { ...newTable('dbo.Events'), readiness: 'fail', finding: 'Multipart checkpoints are not supported.' },
      ], preflightAttempt: { kind: 'preflight', workspaceId: record.workspaceId!, endpointId: record.endpointId!, state: 'Succeeded',
        requestedAt: '2026-11-16T15:00:00Z', observedAt: '2026-11-16T15:01:00Z', httpStatus: 200,
        requestId: 'synthetic-normalized-result', operationId: null, retryAfterSeconds: null, message: 'Synthetic normalized readiness.' } }, events: [] });
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Review Selected endpoint' }));
    fireEvent.click(await screen.findByRole('tab', { name: 'Migration workflow' }));
    fireEvent.click(screen.getByRole('button', { name: /Run preflight/ }));
    fireEvent.click(screen.getByLabelText('Details for dbo.Events'));
    fireEvent.click(screen.getByRole('button', { name: 'Review remediation guidance for dbo.Events' }));
    await screen.findByRole('heading', { name: 'Common preflight blockers' });
    await waitFor(() => expect(document.querySelector('#multipart-checkpoints')).toHaveFocus());
    const guidance = within(screen.getByRole('tabpanel', { name: 'Preflight' })).getByText('Multipart checkpoints', { selector: 'summary' });
    expect(guidance).toBeVisible();
    expect(guidance.parentElement).toHaveAttribute('open');
    expect(screen.getByText(/Selected endpoint: Selected endpoint/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Open endpoint assessment' }));
    await screen.findByRole('heading', { name: 'Run preflight' });
    expect(screen.getByRole('table')).toHaveTextContent('dbo.Events');
    expect(runMigrationAssessment).not.toHaveBeenCalled();
    expect(saveMigration).not.toHaveBeenCalled();
  });

  it.each(['endpoint', 'workspace'] as const)('hides Item details for a saved %s without changing its data or exposing the panel through keyboard navigation', async kind => {
    const record = { id: 'record', kind, name: 'Saved item', workspaceId: null, endpointId: null,
      snapshotId: 'snapshot', chunkCount: 1, updatedAt: '', owner_id: 'owner' };
    vi.mocked(listMigrations).mockResolvedValueOnce([record]);
    vi.mocked(loadMigration).mockResolvedValue({ plan: { ...initialPlan, kind, name: record.name, owner: 'Preserved owner' }, events: [] });
    render(<App />);
    if (kind === 'workspace') fireEvent.click(screen.getByRole('tab', { name: /Workspaces \(/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Review Saved item' }));
    const tabs = await screen.findByRole('tablist', { name: 'Selected item sections' });
    expect(within(tabs).getAllByRole('tab').map(tab => tab.textContent)).toEqual(kind === 'workspace'
      ? ['Overview', 'Item history'] : ['Overview', 'Migration workflow', 'Item history']);
    expect(screen.queryByRole('tab', { name: 'Item details' })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Saved item' })).toHaveFocus());
    fireEvent.keyDown(within(tabs).getByRole('tab', { name: 'Overview' }), { key: 'ArrowRight' });
    expect(within(tabs).getByRole('tab', { name: kind === 'workspace' ? 'Item history' : 'Migration workflow' })).toHaveFocus();
    expect(screen.queryByRole('button', { name: 'Save details' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Migration owner')).not.toBeInTheDocument();
    expect(saveMigration).not.toHaveBeenCalled();
  });

  it('automatically saves before navigating away and starts the next registration blank', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(<App />);
    await screen.findByRole('heading', { name: 'Migration overview' });
    addExisting('Add existing SQL endpoint');
    fireEvent.change(screen.getByLabelText('Endpoint name'), { target: { value: 'First draft' } });
    fireEvent.click(screen.getByRole('button', { name: 'Back to overview' }));
    await screen.findByRole('heading', { name: 'Migration overview' });
    expect(confirm).not.toHaveBeenCalled();
    addExisting('Add existing SQL endpoint');
    expect(screen.getByLabelText('Endpoint name')).toHaveValue('');
    expect(screen.queryByLabelText('Change note for the next saved revision')).not.toBeInTheDocument();
    expect(saveMigration).toHaveBeenCalledTimes(1);
    confirm.mockRestore();
  });

  async function openApiStep(kind: 'version' | 'preflight', baseline = false) {
    const record = { id: 'record', name: 'Endpoint', workspaceId: '00000000-0000-0000-0000-000000000001',
      endpointId: '00000000-0000-0000-0000-000000000002', snapshotId: 'snapshot', chunkCount: 1, updatedAt: '', owner_id: 'owner' };
    vi.mocked(listMigrations).mockResolvedValueOnce([record]);
    vi.mocked(loadMigration).mockResolvedValue({ plan: { ...initialPlan, name: record.name, workspaceId: record.workspaceId, endpointId: record.endpointId,
      tables: [newTable('dbo.Ready'), newTable('dbo.Missing')],
      ...(baseline ? { version: 'V1', versionCheckedAt: new Date().toISOString(), versionEvidence: 'Recorded baseline' } : {}) }, events: [] });
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Review Endpoint' }));
    fireEvent.click(await screen.findByRole('tab', { name: 'Migration workflow' }));
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Migration steps' })).getByRole('button', { name: kind === 'version' ? /Check version/ : /Run preflight/ }));
    const at = new Date().toISOString();
    return { attempt: { kind, workspaceId: record.workspaceId, endpointId: record.endpointId, requestedAt: at, observedAt: at,
      state: 'Succeeded', httpStatus: 200, requestId: 'trace-test', operationId: null, retryAfterSeconds: null, message: 'Test adapter response.' },
      version: kind === 'version' ? 'V2' : null, tables: kind === 'preflight' ? [] : null } satisfies AssessmentResult;
  }

  it('runs version and preflight from one saved readiness action and opens upgrade without submitting it', async () => {
    const fixture = await openApiStep('version');
    vi.mocked(runMigrationAssessment).mockImplementation(async (plan, kind) => {
      expect(vi.mocked(saveMigration).mock.lastCall![0].plan.readinessRequestedAt).toBeTruthy();
      const at = new Date().toISOString();
      return { ...fixture, attempt: { ...fixture.attempt, kind, requestedAt: at, observedAt: at },
        version: kind === 'version' ? 'V1' : null, tables: null,
        ...(kind === 'preflight' ? { preflight: { evaluatedTableCount: plan.tables.length, eligibleTableCount: plan.tables.length, blockers: [] } } : {}) };
    });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Check readiness' })));
    await screen.findByRole('heading', { name: 'Run upgrade', level: 3 });
    expect(vi.mocked(runMigrationAssessment).mock.calls.map(call => [call[1], call[2]])).toEqual([['version', ''], ['preflight', '']]);
    expect(saveMigration).toHaveBeenCalledTimes(4);
    expect(screen.getByRole('button', { name: 'Review and confirm upgrade' })).toBeEnabled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const persisted = vi.mocked(saveMigration).mock.lastCall![0];
    cleanup(); vi.mocked(loadMigration).mockResolvedValue(persisted);
    vi.mocked(listMigrations).mockResolvedValue([{ id: 'record', name: persisted.plan.name,
      workspaceId: fixture.attempt.workspaceId, endpointId: fixture.attempt.endpointId, snapshotId: 'snapshot',
      chunkCount: 1, updatedAt: '', owner_id: 'owner' }]);
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Review Endpoint' }));
    fireEvent.click(await screen.findByRole('tab', { name: 'Migration workflow' }));
    expect(screen.getByRole('heading', { name: 'Run upgrade', level: 3 })).toBeVisible();
    expect(runMigrationAssessment).toHaveBeenCalledTimes(2);
  });

  it('stops readiness at a failed version read instead of submitting preflight', async () => {
    const fixture = await openApiStep('version');
    vi.mocked(runMigrationAssessment).mockResolvedValue({ ...fixture, version: null,
      attempt: { ...fixture.attempt, state: 'Failed', httpStatus: 403 } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Check readiness' })));
    expect(screen.getByText('Access denied')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Check version', level: 3 })).toBeVisible();
    expect(vi.mocked(runMigrationAssessment).mock.calls.map(call => call[1])).toEqual(['version']);
    expect(vi.mocked(saveMigration).mock.lastCall![0].plan.readinessRequestedAt).toBeTruthy();
  });

  async function openValidationFixture() {
    const record: MigrationRecord = { id: 'validation-record', name: 'Validation endpoint',
      workspaceId: '00000000-0000-0000-0000-000000000001', endpointId: '00000000-0000-0000-0000-000000000002',
      snapshotId: 'snapshot', chunkCount: 1, updatedAt: '', owner_id: 'current-operator' };
    const at = new Date(Date.now() - 60_000).toISOString();
    const attempt = { workspaceId: record.workspaceId!, endpointId: record.endpointId!, requestedAt: at, observedAt: at,
      state: 'Succeeded' as const, httpStatus: 200, operationId: null, requestId: null, retryAfterSeconds: null, message: 'API result' };
    const baseline: MigrationPlan = { ...initialPlan, name: record.name, workspaceId: attempt.workspaceId, endpointId: attempt.endpointId,
      version: 'V2', versionCheckedAt: at, versionEvidence: 'API result',
      versionAttempt: { ...attempt, kind: 'version' }, upgradeAttempt: { ...attempt, kind: 'upgrade' },
      tables: [{ ...newTable('dbo.Required'), version: 'V2' }],
      upgradeResult: { syncArchitectureVersion: 'V2', itemMigrationStatus: 'succeeded',
        tableStatuses: [{ schema: 'dbo', tableName: 'Required', syncArchitectureVersion: 'V2', error: null, lastSuccessfulSyncDateTime: null }] } };
    let document: MigrationDocument = { plan: baseline, events: [] };
    vi.mocked(listMigrations).mockResolvedValue([record]);
    vi.mocked(loadMigration).mockImplementation(async () => document);
    vi.mocked(saveMigration).mockImplementation(async next => { document = next; return record; });
    const view = render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Review Validation endpoint' }));
    fireEvent.click(await screen.findByRole('tab', { name: 'Migration workflow' }));
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Migration steps' })).getByRole('button', { name: /Migration results/ }));
    fireEvent.click(screen.getByRole('tab', { name: 'Operational follow-up' }));
    return { view, read: () => document };
  }

  it('saves operator identity and attempt-scoped evidence, reloads it, and leaves API verification unchanged', async () => {
    const fixture = await openValidationFixture();
    const checks = screen.getByRole('region', { name: 'Operational follow-up' });
    const trace = screen.getByText('Upgrade API trace', { selector: 'summary' }).closest('details')!;
    expect(checks.compareDocumentPosition(trace) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(trace).not.toHaveAttribute('open');
    expect(screen.queryByText('Last completed migration attempt')).not.toBeInTheDocument();
    expect(checks).toHaveTextContent('These do not affect technical migration completion');
    const row = screen.getByRole('region', { name: 'Table results review' });
    fireEvent.click(within(row).getByText(/Record evidence/, { selector: 'summary' }));
    fireEvent.change(within(row).getByRole('textbox', { name: /Evidence or reference/ }), { target: { value: 'All required table outcomes / change record' } });
    fireEvent.click(within(row).getByRole('checkbox'));
    await act(async () => fireEvent.click(within(row).getByRole('button', { name: /Save evidence/ })));
    expect(fixture.read().plan.validationEvidence?.[0].checks[0]).toMatchObject({ id: 'tables', confirmed: true, recordedBy: 'current-operator' });
    expect(fixture.read().events[0].action).toBe('Operator validation recorded');
    expect(fixture.read().plan.tables[0].synchronization).toBe('unknown');
    expect(screen.getByRole('status', { name: 'Follow-up records' })).toHaveTextContent('1 of 4 optional checks recorded');
    expect(within(screen.getByRole('navigation', { name: 'Migration steps' })).getByRole('button', { name: /Migration results/ })).toHaveTextContent('Migration complete');
    expect(runMigrationAssessment).not.toHaveBeenCalled();
    fixture.view.unmount();
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Review Validation endpoint' }));
    fireEvent.click(await screen.findByRole('tab', { name: 'Migration workflow' }));
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Migration steps' })).getByRole('button', { name: /Migration results/ }));
    fireEvent.click(screen.getByRole('tab', { name: 'Operational follow-up' }));
    expect(screen.getByRole('region', { name: 'Table results review' })).toHaveTextContent('Operator-confirmed');
    expect(screen.getByRole('status', { name: 'Follow-up records' })).toHaveTextContent('1 of 4');
  });

  it('does not show a durable operator confirmation when its write fails and retains the form entries', async () => {
    await openValidationFixture();
    vi.mocked(saveMigration).mockRejectedValueOnce(new Error('Data service unavailable'));
    const row = screen.getByRole('region', { name: 'Table results review' });
    fireEvent.click(within(row).getByText(/Record evidence/, { selector: 'summary' }));
    const reference = within(row).getByRole('textbox', { name: /Evidence or reference/ });
    fireEvent.change(reference, { target: { value: 'Unsaved table evidence' } });
    fireEvent.click(within(row).getByRole('checkbox'));
    await act(async () => fireEvent.click(within(row).getByRole('button', { name: /Save evidence/ })));
    expect(screen.getByRole('alert')).toHaveTextContent('Validation evidence was not confirmed as saved or its outcome is uncertain');
    expect(reference).toHaveValue('Unsaved table evidence');
    expect(screen.getByRole('status', { name: 'Follow-up records' })).toHaveTextContent('No follow-up recorded');
    expect(within(row).queryByText('Operator-confirmed')).not.toBeInTheDocument();
    expect(runMigrationAssessment).not.toHaveBeenCalled();
  });

  it('shares target context across all steps and places actions in compact panels rather than headers', async () => {
    const fixture = await openApiStep('version');
    const context = screen.getByRole('region', { name: 'Migration context' });
    expect(context).toHaveTextContent('Endpoint');
    expect(context).toHaveTextContent('Name unavailable');
    expect(screen.queryByRole('status', { name: 'Automatic saving' })).not.toBeInTheDocument();
    const navigation = screen.getByRole('navigation', { name: 'Migration steps' });
    for (const [title, action] of [['Check version', 'Check readiness'], ['Run preflight', 'Run preflight'],
      ['Run upgrade', 'Review and confirm upgrade'], ['Migration results', 'Review upgrade status']]) {
      fireEvent.click(within(navigation).getByRole('button', { name: new RegExp(title) }));
      expect(screen.getByRole('region', { name: 'Migration context' })).toBe(context);
      expect(within(context).getByRole('button', { name: `Copy Workspace ID ${fixture.attempt.workspaceId}` })).toBeVisible();
      expect(within(context).getByRole('button', { name: `Copy SQL endpoint ID ${fixture.attempt.endpointId}` })).toBeVisible();
      const stepHeader = screen.getByLabelText('Current migration step');
      expect(within(stepHeader).queryByRole('button')).not.toBeInTheDocument();
      expect(screen.getByRole(title === 'Migration results' ? 'region' : 'group', { name: title === 'Migration results' ? 'Next migration action' : 'Step actions' })).toContainElement(screen.getByRole('button', { name: action }));
      expect(screen.queryByText('Execution safeguards')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Review common preflight blockers' })).not.toBeInTheDocument();
      expect(within(screen.getByLabelText('Selected item header')).queryByRole('button', { name: 'Check version' })).not.toBeInTheDocument();
      expect(within(screen.getByLabelText('Selected item header')).queryByRole('status', { name: 'Endpoint migration status' })).not.toBeInTheDocument();
      expect(screen.queryByRole('region', { name: 'Migration target' })).not.toBeInTheDocument();
      expect(screen.queryByText(/Scope:/)).not.toBeInTheDocument();
    }
    expect(runMigrationAssessment).not.toHaveBeenCalled();
    expect(saveMigration).not.toHaveBeenCalled();
  });

  it('keeps unavailable preflight concise without a contradictory ready state and retains technical trace details', async () => {
    const fixture: AssessmentResult = await openApiStep('preflight');
    fixture.attempt.state = 'Unavailable'; fixture.attempt.httpStatus = 404; fixture.tables = null;
    fixture.attempt.message = 'Fabric returned HTTP 404. API not available yet.';
    vi.mocked(runMigrationAssessment).mockResolvedValueOnce(fixture);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Run preflight' })));
    expect(screen.getByRole('alert')).toHaveTextContent('API unavailable');
    expect(screen.getByRole('alert')).not.toHaveTextContent(/HTTP 404|Last attempt:/);
    expect(screen.queryByRole('region', { name: 'Preflight empty state' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Ready to assess/)).not.toBeInTheDocument();
    expect(within(screen.getByRole('group', { name: 'Step actions' })).getByRole('button', { name: 'Run preflight' })).toBeEnabled();
    expect(screen.getByText('Fabric returned HTTP 404. API not available yet.')).not.toBeVisible();
    fireEvent.click(screen.getByText('API trace details', { selector: 'summary' }));
    expect(screen.getByText('Fabric returned HTTP 404. API not available yet.')).toBeVisible();
    expect(screen.getByLabelText(`POST https://api.fabric.microsoft.com/v1/workspaces/${fixture.attempt.workspaceId}/sqlEndpoints/${fixture.attempt.endpointId}/preflightMetadataSyncUpgrade`)).toBeVisible();
  });

  it('rechecks version from the results diagnostics without inventing table completion', async () => {
    const fixture: AssessmentResult = await openApiStep('version');
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Migration steps' })).getByRole('button', { name: /Migration results/ }));
    fireEvent.click(screen.getByRole('tab', { name: 'API details' }));
    vi.mocked(runMigrationAssessment).mockResolvedValueOnce(fixture);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Recheck endpoint' })));
    expect(runMigrationAssessment).toHaveBeenCalledWith(expect.anything(), 'version', '');
    expect(screen.getByRole('heading', { name: 'Migration results', level: 3 })).toBeVisible();
    expect(screen.getByRole('region', { name: 'Endpoint version result' })).toHaveTextContent('V2');
    expect(screen.queryByRole('heading', { name: 'Migration complete' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Recheck endpoint' })).not.toHaveClass('bg-primary');
    expect(screen.queryByRole('status', { name: 'Automatic saving' })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('status', { name: 'Automatic saving' })).not.toBeInTheDocument(), { timeout: 4500 });
    expect(screen.getByRole('region', { name: 'Endpoint version result' })).toHaveTextContent('V2');
  });

  it('keeps the step action in place while a preflight request is running without prematurely reporting uncertainty', async () => {
    const fixture: AssessmentResult = await openApiStep('preflight');
    let finish: ((result: AssessmentResult) => void) | undefined;
    vi.mocked(runMigrationAssessment).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    fireEvent.click(screen.getByRole('button', { name: 'Run preflight' }));
    await waitFor(() => expect(runMigrationAssessment).toHaveBeenCalledOnce());
    const actions = screen.getByRole('group', { name: 'Step actions' });
    expect(within(actions).getByRole('button', { name: 'Running preflight...' })).toBeDisabled();
    expect(screen.getByRole('region', { name: 'Preflight action panel' })).toHaveTextContent('Running preflight...');
    expect(screen.queryByText('Waiting for the API response.')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Preflight empty state' })).not.toBeInTheDocument();
    fixture.attempt.state = 'Pending';
    fixture.attempt.operationId = '00000000-0000-0000-0000-000000000003';
    fixture.tables = null;
    await act(async () => finish?.(fixture));
    expect(screen.getByRole('group', { name: 'Step actions' })).toBe(actions);
    expect(within(actions).getByRole('button', { name: 'Check assessment progress' })).toBeEnabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('executes and durably records a 404 version attempt without requiring optional preparation fields', async () => {
    const fixture: AssessmentResult = await openApiStep('version');
    fixture.attempt.state = 'Unavailable'; fixture.attempt.httpStatus = 404; fixture.attempt.message = 'Fabric returned HTTP 404. API not available yet.'; fixture.version = null;
    vi.mocked(runMigrationAssessment).mockResolvedValueOnce(fixture);
    expect(screen.queryByLabelText('Reported endpoint version')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Version checked at (ISO UTC)')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Overview' }));
    const assessment = screen.getByRole('region', { name: 'Metadata sync assessment' });
    expect(within(assessment).getByRole('status', { name: 'Endpoint migration status' })).toHaveTextContent('Not assessed');
    expect(within(screen.getByLabelText('Selected item header')).queryByRole('button', { name: 'Check version' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('heading', { name: 'Endpoint' })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Export' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('More item actions')).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Check version' })).toHaveLength(1);
    await act(async () => fireEvent.click(within(assessment).getByRole('button', { name: 'Check version' })));
    expect(screen.getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true');
    expect(within(assessment).getByRole('status', { name: 'Endpoint migration status' })).toHaveTextContent('Version API unavailable');
    expect(runMigrationAssessment).toHaveBeenCalledWith(expect.objectContaining({ owner: '', permissionsConfirmed: false }), 'version', '');
    fireEvent.click(within(assessment).getByText('API response (HTTP 404)'));
    expect(within(assessment).getByRole('alert')).toHaveTextContent('Fabric returned HTTP 404');
    expect(assessment).toHaveTextContent('Not determined');
    expect(assessment).not.toHaveTextContent('Not yet checked');
    expect(within(assessment).getByText('Last check attempt:')).toBeVisible();
    expect(saveMigration).toHaveBeenCalledTimes(2);
    expect(vi.mocked(saveMigration).mock.calls[0][0].plan.versionAttempt?.state).toBe('Unknown');
    expect(vi.mocked(saveMigration).mock.calls[1][0].plan.versionAttempt).toMatchObject({ state: 'Unavailable', httpStatus: 404 });
    fireEvent.click(within(assessment).getByRole('button', { name: 'View assessment details' }));
    expect(screen.getByRole('region', { name: 'Endpoint version result' })).toHaveTextContent('Version not confirmed');
    fireEvent.click(screen.getByRole('tab', { name: 'Item history' }));
    expect(screen.getByText('Version check: Unavailable')).toBeVisible();
  });

  it('populates assessment cards while keeping previous missing rows unresolved without manual coverage approval', async () => {
    const fixture: AssessmentResult = await openApiStep('preflight');
    fixture.tables = [{ name: 'dbo.Ready', readiness: 'pass', finding: '' }, { name: 'dbo.Blocked', readiness: 'fail', finding: 'Checkpoint required.' }];
    vi.mocked(runMigrationAssessment).mockResolvedValueOnce(fixture);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Run preflight' })));
    expect(screen.getByRole('button', { name: 'Ready: 1 table' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Blocked: 1 table' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('table')).toHaveTextContent('dbo.Blocked');
    expect(screen.getByRole('table')).not.toHaveTextContent('dbo.Missing');
    expect(screen.getByText('Previously recorded tables not returned (1)', { selector: 'summary' })).toBeVisible();
    const savesBeforeFiltering = vi.mocked(saveMigration).mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'Ready: 1 table' }));
    expect(screen.getByRole('table')).toHaveTextContent('dbo.Ready');
    expect(screen.queryByRole('checkbox', { name: /I reviewed this assessment/ })).not.toBeInTheDocument();
    expect(screen.getByText('Results incomplete')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Review common preflight blockers' })).toBeVisible();
    const search = screen.getByRole('textbox', { name: 'Search table results' });
    fireEvent.change(search, { target: { value: 'ready' } });
    await act(async () => fireEvent.blur(search));
    expect(runMigrationAssessment).toHaveBeenCalledOnce();
    expect(saveMigration).toHaveBeenCalledTimes(savesBeforeFiltering);
    expect(vi.mocked(saveMigration).mock.calls[1][0].plan).toMatchObject({ inventoryReconciled: false, preflightEvidence: expect.stringContaining('trace-test') });
    const version: AssessmentResult = { ...fixture, attempt: { ...fixture.attempt, kind: 'version' }, tables: null, version: 'V2' };
    vi.mocked(runMigrationAssessment).mockResolvedValueOnce(version);
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Migration steps' })).getByRole('button', { name: /Check version/ }));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Check readiness' })));
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Migration steps' })).getByRole('button', { name: /Check version/ }));
    expect(screen.getByRole('region', { name: 'Endpoint version result' })).toHaveTextContent('V2');
    expect(vi.mocked(saveMigration).mock.calls[3][0].plan.versionCheckedAt).toBe(version.attempt.observedAt);
  });

  it('keeps the version action on every endpoint tab and does not label a V2 response as completed validation', async () => {
    const fixture: AssessmentResult = await openApiStep('version');
    fixture.version = 'V1';
    vi.mocked(runMigrationAssessment).mockResolvedValueOnce(fixture);
    fireEvent.click(screen.getByRole('tab', { name: 'Item history' }));
    await act(async () => fireEvent.click(within(screen.getByLabelText('Selected item header')).getByRole('button', { name: 'Check version' })));
    expect(screen.getByRole('region', { name: 'Endpoint version result' })).toHaveTextContent('Version: V1');
    expect(screen.getByText('Legacy V1 detected')).toBeVisible();
    expect(within(screen.getByLabelText('Selected item header')).queryByRole('status')).not.toBeInTheDocument();
    vi.mocked(runMigrationAssessment).mockResolvedValueOnce({ ...fixture, version: 'V2' });
    fireEvent.click(screen.getByRole('tab', { name: 'Overview' }));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Check version' })));
    expect(screen.getByRole('status', { name: 'Endpoint migration status' })).toHaveTextContent('V2 - Table outcomes not confirmed');
    expect(screen.getByRole('status', { name: 'Endpoint migration status' })).not.toHaveTextContent('Migration complete');
    expect(screen.getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true');
    const assessment = screen.getByRole('region', { name: 'Metadata sync assessment' });
    expect(within(assessment).getByText('Current version').nextElementSibling).toHaveTextContent('V2');
    expect(within(assessment).getByText('Migration status').nextElementSibling).not.toHaveTextContent('Migration complete');
  });

  it('keeps legacy self-attested table validation distinct from API migration completion', async () => {
    const workspaceId = '00000000-0000-0000-0000-000000000001';
    const endpointId = '00000000-0000-0000-0000-000000000002';
    const at = new Date().toISOString();
    const record = { id: 'record', name: 'Endpoint', workspaceId, endpointId, snapshotId: 'snapshot', chunkCount: 1, updatedAt: at, owner_id: 'owner' };
    vi.mocked(listMigrations).mockResolvedValueOnce([record]);
    vi.mocked(loadMigration).mockResolvedValue({ plan: { ...initialPlan, workspaceId, endpointId, name: record.name,
      version: 'V2', versionCheckedAt: at, versionEvidence: 'Version evidence',
      versionAttempt: { kind: 'version', workspaceId, endpointId, requestedAt: at, observedAt: at, state: 'Succeeded',
        httpStatus: 200, requestId: 'test', operationId: null, retryAfterSeconds: null, message: 'Synthetic normalized evidence' },
      preflightAt: at, preflightEvidence: 'Assessment evidence', inventoryReconciled: true,
      operation: 'Succeeded', operationMode: 'Synchronous', submittedAt: at, operationEvidence: 'Complete operation results',
      tables: [{ ...newTable('dbo.Required'), readiness: 'pass', version: 'V2', synchronization: 'pass',
        freshness: 'pass', schema: 'pass', consumers: 'pass', evidence: 'Per-table validation evidence' }],
    }, events: [] });
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Review Endpoint' }));
    expect(await screen.findByRole('status', { name: 'Endpoint migration status' })).toHaveTextContent('Outcome not confirmed');
    fireEvent.click(screen.getByRole('tab', { name: 'Migration workflow' }));
    expect(within(screen.getByRole('navigation', { name: 'Migration steps' })).getByRole('button', { name: /Check version/ })).toHaveTextContent('V2 at last check');
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Migration steps' })).getByRole('button', { name: /Migration results/ }));
    expect(screen.getByRole('region', { name: 'Upgrade results' })).toHaveTextContent('Outcome not confirmed');
    fireEvent.click(screen.getByRole('tab', { name: 'API details' }));
    fireEvent.click(screen.getByText('Previously recorded upgrade evidence (read-only)', { selector: 'summary' }));
    expect(screen.getByText('Complete operation results')).toBeVisible();
    expect(screen.getByText(/dbo.Required: recorded version V2/)).toBeVisible();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(saveMigration).not.toHaveBeenCalled();
  });

  it('retains an ambiguous preflight attempt and offers an explicit retry without a recovery form', async () => {
    await openApiStep('preflight');
    vi.mocked(runMigrationAssessment).mockRejectedValueOnce(new AssessmentServiceError(new DOMException('Invocation timed out', 'TimeoutError')));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Run preflight' })));
    expect(screen.getByRole('alert')).toHaveTextContent('Assessment service error');
    expect(screen.getByRole('alert')).toHaveTextContent('Functions request timed out');
    expect(screen.getByRole('button', { name: 'Run preflight' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Recover preflight' })).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Preflight table results' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Preflight empty state' })).not.toBeInTheDocument();
    expect(vi.mocked(saveMigration).mock.calls[1][0].plan.preflightAttempt?.state).toBe('Unknown');
  });

  it('displays and saves a Functions routing 404 without relabeling it as a Fabric HTTP response', async () => {
    await openApiStep('preflight');
    vi.mocked(runMigrationAssessment).mockRejectedValueOnce(new AssessmentServiceError({ status: 404 }));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Run preflight' })));
    expect(screen.getByRole('alert')).toHaveTextContent('Functions invocation failed (HTTP 404)');
    expect(screen.getByRole('alert')).toHaveTextContent('Start the Functions host');
    const saved = vi.mocked(saveMigration).mock.lastCall![0];
    expect(saved.plan.preflightAttempt).toMatchObject({ state: 'Unknown', httpStatus: null, operationId: null,
      message: expect.stringContaining('not a Fabric operation-state response') });
    expect(saved.events.at(-1)?.assessment?.attempt.message).toContain('Functions invocation failed (HTTP 404)');
    const record = await vi.mocked(saveMigration).mock.results.at(-1)!.value;
    vi.mocked(listMigrations).mockResolvedValue([record]);
    vi.mocked(loadMigration).mockResolvedValue(saved);
    vi.mocked(runMigrationAssessment).mockClear();
    cleanup();
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Review Endpoint' }));
    fireEvent.click(await screen.findByRole('tab', { name: 'Migration workflow' }));
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Migration steps' })).getByRole('button', { name: /Run preflight/ }));
    expect(screen.getByRole('alert')).toHaveTextContent('Functions invocation failed (HTTP 404)');
    expect(runMigrationAssessment).not.toHaveBeenCalled();
  });

  async function openUntrackablePreflight() {
    const fixture: AssessmentResult = await openApiStep('preflight');
    fixture.attempt = { ...fixture.attempt, state: 'Unknown', httpStatus: null, requestId: null,
      message: 'The original request outcome could not be verified.' };
    fixture.tables = null;
    vi.mocked(runMigrationAssessment).mockResolvedValueOnce(fixture);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Run preflight' })));
    vi.mocked(runMigrationAssessment).mockClear();
    vi.mocked(saveMigration).mockClear();
    return fixture;
  }

  it('saves the original attempt and retry before one new POST, prevents duplicate clicks, and retains history after reopening', async () => {
    const fixture = await openUntrackablePreflight();
    let finish!: (record: MigrationRecord) => void;
    vi.mocked(saveMigration).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    vi.mocked(runMigrationAssessment).mockResolvedValueOnce({ ...fixture,
      attempt: { ...fixture.attempt, state: 'Failed', httpStatus: 403, message: 'Fabric denied access.' } });
    const retry = screen.getByRole('button', { name: 'Run preflight' });
    await act(async () => { fireEvent.click(retry); fireEvent.click(retry); });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(runMigrationAssessment).not.toHaveBeenCalled();
    expect(saveMigration).toHaveBeenCalledTimes(1);
    const [prepared, existing, guarded] = vi.mocked(saveMigration).mock.calls[0];
    expect(guarded).toBe(true);
    expect(prepared.events.find(event => event.action === 'Preflight retry requested')).toMatchObject({
      detail: expect.stringContaining('current-operator'), assessment: { phase: 'result', attempt: fixture.attempt },
    });
    expect(prepared.plan.readinessRequestedAt).toBeUndefined();
    await act(async () => finish({ ...existing!, snapshotId: 'retry-snapshot' }));
    expect(runMigrationAssessment).toHaveBeenCalledTimes(1);
    expect(vi.mocked(runMigrationAssessment).mock.calls[0].slice(1)).toEqual(['preflight', '']);
    expect(saveMigration).toHaveBeenCalledTimes(2);
    const saved = vi.mocked(saveMigration).mock.lastCall![0];
    const record = await vi.mocked(saveMigration).mock.results.at(-1)!.value;
    vi.mocked(listMigrations).mockResolvedValue([record]);
    vi.mocked(loadMigration).mockResolvedValue(saved);
    vi.mocked(runMigrationAssessment).mockClear();
    cleanup();
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Review Endpoint' }));
    fireEvent.click(await screen.findByRole('tab', { name: 'Item history' }));
    expect(screen.getByText('Preflight retry requested')).toBeVisible();
    expect(saved.events.find(event => event.action === 'Preflight retry requested')?.assessment?.attempt).toEqual(fixture.attempt);
    expect(runMigrationAssessment).not.toHaveBeenCalled();
  });

  it('automatically saves the returned operation reference and checks it with GET after reopening', async () => {
    const fixture = await openUntrackablePreflight();
    const operationId = '00000000-0000-0000-0000-000000000003';
    vi.mocked(runMigrationAssessment).mockResolvedValueOnce({ ...fixture, attempt: { ...fixture.attempt,
      state: 'Unknown', httpStatus: 202, operationId, message: 'Operation reference received; progress could not be verified.' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Run preflight' })));
    const saved = vi.mocked(saveMigration).mock.lastCall![0];
    expect(saved.plan.preflightAttempt?.operationId).toBe(operationId);
    const record = await vi.mocked(saveMigration).mock.results.at(-1)!.value;
    vi.mocked(listMigrations).mockResolvedValue([record]);
    vi.mocked(loadMigration).mockResolvedValue(saved);
    vi.mocked(runMigrationAssessment).mockClear();
    cleanup();
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Review Endpoint' }));
    fireEvent.click(await screen.findByRole('tab', { name: 'Migration workflow' }));
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Migration steps' })).getByRole('button', { name: /Run preflight/ }));
    expect(screen.getByRole('button', { name: 'Check assessment progress' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Run preflight' })).not.toBeInTheDocument();
    expect(runMigrationAssessment).not.toHaveBeenCalled();
    vi.mocked(runMigrationAssessment).mockResolvedValueOnce({ ...fixture, attempt: { ...fixture.attempt, state: 'Failed', operationId,
      httpStatus: 200, message: 'AdalRefreshTokenException: Have the warehouse owner log in again or use the takeover feature.' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Check assessment progress' })));
    expect(runMigrationAssessment).toHaveBeenCalledTimes(1);
    expect(vi.mocked(runMigrationAssessment).mock.calls[0].slice(1)).toEqual(['preflight', operationId]);
    expect(screen.getByRole('alert')).toHaveTextContent('AdalRefreshTokenException');
  });

  it('does not submit a retry and keeps actions locked when the guarded history save fails', async () => {
    await openUntrackablePreflight();
    vi.mocked(saveMigration).mockRejectedValueOnce(new Error('The saved item changed during retry.'));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Run preflight' })));
    expect(screen.getByText(/The API check was not submitted/)).toHaveTextContent('The saved item changed during retry.');
    expect(vi.mocked(saveMigration).mock.calls[0][2]).toBe(true);
    expect(runMigrationAssessment).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Run preflight' })).toBeDisabled();
  });

  it.each(['Pending', 'Unmapped'] as const)('resumes a saved %s preflight through its operation instead of submitting another assessment', async state => {
    const fixture: AssessmentResult = await openApiStep('preflight');
    fixture.attempt.state = state;
    fixture.attempt.operationId = '00000000-0000-0000-0000-000000000003';
    fixture.attempt.retryAfterSeconds = 0;
    fixture.tables = null;
    vi.mocked(runMigrationAssessment).mockResolvedValueOnce(fixture);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Run preflight' })));
    expect(screen.queryByRole('button', { name: 'Run preflight' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Check assessment progress' })).toBeEnabled();
    const completed: AssessmentResult = { ...fixture, attempt: { ...fixture.attempt, state: 'Succeeded' }, tables: [{ name: 'dbo.Ready', readiness: 'pass', finding: '' }] };
    vi.mocked(runMigrationAssessment).mockResolvedValueOnce(completed);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Check assessment progress' })));
    expect(vi.mocked(runMigrationAssessment).mock.calls[1][2]).toBe(fixture.attempt.operationId);
    expect(screen.getByRole('table')).toHaveTextContent('dbo.Ready');
  });

  it('automatically completes and saves an accepted preflight after Retry-After without another click or POST', async () => {
    const fixture = await openApiStep('preflight');
    vi.useFakeTimers();
    vi.setSystemTime(fixture.attempt.observedAt);
    try {
      const operationId = '00000000-0000-0000-0000-000000000003';
      const accepted: AssessmentResult = { ...fixture, attempt: { ...fixture.attempt, state: 'Pending', httpStatus: 202,
        operationId, retryAfterSeconds: 5 }, tables: null };
      vi.mocked(runMigrationAssessment).mockResolvedValueOnce(accepted).mockImplementationOnce(async () => ({
        ...fixture, attempt: { ...fixture.attempt, state: 'Succeeded', operationId, observedAt: new Date().toISOString() },
        preflight: { evaluatedTableCount: 36, eligibleTableCount: 36, blockers: [] },
      }));
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Run preflight' })));
      expect(screen.getByText(/Progress is checked automatically/)).toBeVisible();
      await act(async () => { await vi.advanceTimersByTimeAsync(4999); });
      expect(runMigrationAssessment).toHaveBeenCalledTimes(1);
      await act(async () => { await vi.advanceTimersByTimeAsync(1); });
      expect(runMigrationAssessment).toHaveBeenCalledTimes(2);
      expect(vi.mocked(runMigrationAssessment).mock.calls.map(call => call[2])).toEqual(['', operationId]);
      expect(screen.getByRole('region', { name: 'Preflight summary' })).toHaveTextContent('Preflight complete');
      const saved = vi.mocked(saveMigration).mock.lastCall![0];
      expect(saved.plan.preflightResult).toEqual({ evaluatedTableCount: 36, eligibleTableCount: 36, blockers: [] });
      expect(saved.plan.preflightAttempt).toMatchObject({ state: 'Succeeded', operationId, requestedAt: fixture.attempt.requestedAt });
      expect(saved.events.at(-1)?.assessment).toMatchObject({ phase: 'result', attempt: { state: 'Succeeded' } });
      await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
      expect(runMigrationAssessment).toHaveBeenCalledTimes(2);
    } finally { vi.useRealTimers(); }
  });

  it('saves and shows a terminal preflight error after automatic polling, stops polling, and restores the error on reopening', async () => {
    const fixture = await openApiStep('preflight');
    const operationId = '00000000-0000-0000-0000-000000000003';
    const failureMessage = 'The assessment operation failed. AdalRefreshTokenException: The Microsoft Entra ID token needs to be refreshed. Have the warehouse owner log in again. If unavailable, use the takeover feature. Fabric marked this error as non-retriable. Resolve the cause before submitting another request.';
    let saved: MigrationDocument;
    vi.useFakeTimers();
    vi.setSystemTime(fixture.attempt.observedAt);
    try {
      vi.mocked(runMigrationAssessment).mockResolvedValueOnce({
        ...fixture, attempt: { ...fixture.attempt, state: 'Pending', httpStatus: 202, operationId, retryAfterSeconds: 5 }, tables: null,
      }).mockImplementationOnce(async () => ({
        ...fixture, attempt: { ...fixture.attempt, state: 'Failed', operationId, observedAt: new Date().toISOString(), message: failureMessage }, tables: null,
      }));
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Run preflight' })));
      await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
      expect(screen.getByRole('alert')).toHaveTextContent(failureMessage);
      expect(screen.queryByText(/Progress is checked automatically/)).not.toBeInTheDocument();
      expect(vi.mocked(runMigrationAssessment).mock.calls.map(call => call[2])).toEqual(['', operationId]);
      saved = vi.mocked(saveMigration).mock.lastCall![0];
      expect(saved.plan.preflightAttempt).toMatchObject({ state: 'Failed', operationId, httpStatus: 200, message: failureMessage });
      expect(saved.events.at(-1)?.assessment).toMatchObject({ phase: 'result', attempt: { state: 'Failed', message: failureMessage } });
      await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
      expect(runMigrationAssessment).toHaveBeenCalledTimes(2);
    } finally { vi.useRealTimers(); }
    const record = await vi.mocked(saveMigration).mock.results.at(-1)!.value;
    vi.mocked(listMigrations).mockResolvedValue([record]);
    vi.mocked(loadMigration).mockResolvedValue(saved);
    cleanup();
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Review Endpoint' }));
    fireEvent.click(await screen.findByRole('tab', { name: 'Migration workflow' }));
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Migration steps' })).getByRole('button', { name: /Run preflight/ }));
    expect(screen.getByRole('alert')).toHaveTextContent(failureMessage);
    expect(runMigrationAssessment).toHaveBeenCalledTimes(2);
  });

  it.each(['preflight', 'upgrade'] as const)('resumes saved pending %s automatically and stops when its progress cannot be saved', async kind => {
    const fixture = await openApiStep('preflight');
    const operationId = '00000000-0000-0000-0000-000000000003';
    const pending = { ...fixture.attempt, kind, state: 'Pending' as const, httpStatus: 202, operationId, retryAfterSeconds: 5 };
    const record = { id: 'pending-record', name: 'Pending endpoint', workspaceId: fixture.attempt.workspaceId,
      endpointId: fixture.attempt.endpointId, snapshotId: 'snapshot', chunkCount: 1, updatedAt: '', owner_id: 'owner' };
    vi.mocked(listMigrations).mockResolvedValue([record]);
    vi.mocked(loadMigration).mockResolvedValue({ plan: { ...initialPlan, name: record.name, workspaceId: record.workspaceId,
      endpointId: record.endpointId, [kind === 'preflight' ? 'preflightAttempt' : 'upgradeAttempt']: pending,
      operation: kind === 'upgrade' ? 'Running' : 'Not submitted' }, events: [] });
    cleanup();
    render(<App />);
    const review = await screen.findByRole('button', { name: 'Review Pending endpoint' });
    vi.useFakeTimers();
    vi.setSystemTime(pending.observedAt);
    try {
      await act(async () => fireEvent.click(review));
      expect(screen.getByRole('heading', { name: 'Pending endpoint', level: 1 })).toBeVisible();
      vi.mocked(saveMigration).mockRejectedValueOnce(new Error('Storage unavailable'));
      await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
      expect(screen.getByRole('alert')).toHaveTextContent('The API check was not submitted.');
      expect(runMigrationAssessment).not.toHaveBeenCalled();
      await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
      expect(saveMigration).toHaveBeenCalledTimes(1);
    } finally { vi.useRealTimers(); }
  });

  it('allows browsing the prepared flow without self-certifying preflight or sending an upgrade', async () => {
    const fixture: AssessmentResult = await openApiStep('preflight', true);
    expect(screen.getAllByRole('button', { name: 'Run preflight' })).toHaveLength(1);
    expect(screen.getByRole('region', { name: 'Preflight action panel' })).toHaveTextContent('Check table readiness');
    expect(screen.queryByRole('checkbox', { name: /I reviewed this assessment/ })).not.toBeInTheDocument();
    const navigation = screen.getByRole('navigation', { name: 'Migration steps' });
    expect(within(navigation).getByRole('button', { name: /Run upgrade/ })).toBeEnabled();
    fixture.tables = [{ name: 'dbo.Ready', readiness: 'pass', finding: '' }, { name: 'dbo.Missing', readiness: 'pass', finding: '' }];
    vi.mocked(runMigrationAssessment).mockResolvedValueOnce(fixture);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Run preflight' })));
    expect(screen.queryByRole('region', { name: 'Preflight empty state' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Rerun preflight' })).toBeVisible();
    expect(screen.queryByRole('checkbox', { name: /I reviewed this assessment/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('status', { name: 'Automatic saving' })).not.toBeInTheDocument();
    expect(saveMigration).toHaveBeenCalledTimes(2);
    expect(vi.mocked(saveMigration).mock.calls[1][0].plan.inventoryReconciled).toBe(false);
    expect(within(navigation).getByRole('button', { name: /Run upgrade/ })).toBeEnabled();
    fireEvent.click(within(navigation).getByRole('button', { name: /Run upgrade/ }));
    expect(screen.getByRole('heading', { name: 'Run upgrade', level: 3 })).toBeVisible();
    const upgrade = screen.getByRole('button', { name: 'Review and confirm upgrade' });
    expect(upgrade).toBeDisabled();
    fireEvent.click(upgrade);
    expect(runMigrationAssessment).toHaveBeenCalledTimes(1);
    expect(saveMigration).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByText('Upgrade API trace', { selector: 'summary' }));
    expect(screen.getByLabelText(`POST https://api.fabric.microsoft.com/v1/workspaces/${fixture.attempt.workspaceId}/sqlEndpoints/${fixture.attempt.endpointId}/upgradeMetadataSync`)).toBeVisible();
    expect(screen.getByText('No API attempt recorded.')).toBeVisible();
    fireEvent.click(within(navigation).getByRole('button', { name: /Migration results/ }));
    expect(screen.getByRole('heading', { name: 'Migration results', level: 3 })).toBeVisible();
    expect(screen.queryByRole('region', { name: 'Operational follow-up' })).not.toBeInTheDocument();
    expect(runMigrationAssessment).toHaveBeenCalledTimes(1);
  });

  async function openUpgrade() {
    const at = new Date(Date.now() - 60000).toISOString();
    const workspaceId = '00000000-0000-0000-0000-000000000001', endpointId = '00000000-0000-0000-0000-000000000002';
    const record = { id: 'record', name: 'Endpoint', workspaceId, endpointId, snapshotId: 'snapshot', chunkCount: 1, updatedAt: at, owner_id: 'owner' };
    const attempt = { workspaceId, endpointId, requestedAt: at, observedAt: at, state: 'Succeeded' as const,
      httpStatus: 200, requestId: 'trace', operationId: null, retryAfterSeconds: null, message: 'Documented API response.' };
    const baseline = { ...initialPlan, name: record.name, workspaceId, endpointId,
      version: 'V1' as const, versionCheckedAt: at, versionEvidence: 'Version API',
      versionAttempt: { ...attempt, kind: 'version' as const }, preflightAttempt: { ...attempt, kind: 'preflight' as const },
      preflightAt: at, preflightEvidence: 'Preflight API', preflightResult: { evaluatedTableCount: 1, eligibleTableCount: 1, blockers: [] } };
    vi.mocked(listMigrations).mockResolvedValue([record]);
    vi.mocked(loadMigration).mockResolvedValue({ plan: baseline, events: [] });
    const view = render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Review Endpoint' }));
    fireEvent.click(await screen.findByRole('tab', { name: 'Migration workflow' }));
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Migration steps' })).getByRole('button', { name: /Run upgrade/ }));
    return { view, record, baseline };
  }

  async function confirmUpgrade() {
    fireEvent.click(screen.getByRole('button', { name: 'Review and confirm upgrade' }));
    const dialog = screen.getByRole('dialog', { name: 'Upgrade Endpoint to V2?' });
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus();
    expect(within(dialog).getByRole('button', { name: 'Start upgrade' })).toBeDisabled();
    fireEvent.click(within(dialog).getByRole('checkbox'));
    await act(async () => fireEvent.click(within(dialog).getByRole('button', { name: 'Start upgrade' })));
  }

  it.each(['Succeeded', 'succeeded'])('requires upgrade confirmation and resumes a saved operation with outcome %s after reload', async itemMigrationStatus => {
    const { view, baseline } = await openUpgrade();
    screen.getByRole('button', { name: 'Review and confirm upgrade' }).focus();
    fireEvent.click(screen.getByRole('button', { name: 'Review and confirm upgrade' }));
    expect(runMigrationAssessment).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(saveMigration).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Review and confirm upgrade' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Review and confirm upgrade' }));
    fireEvent.keyDown(screen.getByRole('dialog', { name: 'Upgrade Endpoint to V2?' }), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(runMigrationAssessment).not.toHaveBeenCalled();
    const at = new Date().toISOString(), operationId = '00000000-0000-0000-0000-000000000003';
    const accepted: AssessmentResult = { attempt: { kind: 'upgrade', workspaceId: baseline.workspaceId, endpointId: baseline.endpointId,
      requestedAt: at, observedAt: at, state: 'Pending', httpStatus: 202, operationId,
      requestId: 'upgrade-request', retryAfterSeconds: 0, message: 'Accepted, not completed.' }, version: null, tables: null };
    vi.mocked(runMigrationAssessment).mockImplementationOnce(async () => {
      expect(saveMigration).toHaveBeenCalledTimes(1);
      expect(vi.mocked(saveMigration).mock.calls[0][0].plan).toMatchObject({ operation: 'Unknown', upgradeAttempt: { state: 'Unknown' } });
      return accepted;
    });
    await confirmUpgrade();
    expect(screen.getByRole('button', { name: 'Check upgrade progress' })).toBeEnabled();
    const persisted = vi.mocked(saveMigration).mock.calls[1][0];
    expect(persisted.plan.operation).toBe('Running');
    view.unmount();
    vi.mocked(loadMigration).mockResolvedValue(persisted);
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Review Endpoint' }));
    fireEvent.click(await screen.findByRole('tab', { name: 'Migration workflow' }));
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Migration steps' })).getByRole('button', { name: /Run upgrade/ }));
    vi.mocked(runMigrationAssessment).mockResolvedValueOnce({ ...accepted, attempt: { ...accepted.attempt, state: 'Succeeded', httpStatus: 200 },
      upgrade: { syncArchitectureVersion: 'V2', itemMigrationStatus,
        tableStatuses: [{ schema: 'dbo', tableName: 'Orders', syncArchitectureVersion: 'V2', lastSuccessfulSyncDateTime: at, error: null }] } });
    vi.mocked(runMigrationAssessment).mockImplementationOnce(async () => {
      const observedAt = new Date().toISOString();
      return { attempt: { ...accepted.attempt, kind: 'version', operationId: null, requestedAt: observedAt, observedAt,
        state: 'Succeeded', httpStatus: 200, retryAfterSeconds: null }, version: 'V2', tables: null };
    });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Check upgrade progress' })));
    expect(vi.mocked(runMigrationAssessment).mock.calls[1][2]).toBe(operationId);
    expect(within(screen.getByRole('navigation', { name: 'Migration steps' })).getByRole('button', { name: /Run upgrade/ })).toHaveTextContent('1/1 V2 results');
    expect(await screen.findByRole('heading', { name: 'Migration complete' })).toBeVisible();
    const resultsStep = within(screen.getByRole('navigation', { name: 'Migration steps' })).getByRole('button', { name: /Migration results/ });
    expect(resultsStep).toHaveTextContent('Migration complete');
    expect(within(resultsStep).getByLabelText('Evidence confirmed')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Operational follow-up' })).not.toBeInTheDocument();
    expect(vi.mocked(saveMigration).mock.lastCall?.[0].plan.tables[0]).toMatchObject({ synchronization: 'unknown', freshness: 'unknown', consumers: 'unknown' });
    expect(screen.queryByRole('button', { name: 'Review and confirm upgrade' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Migration results', level: 3 })).toBeVisible();
    expect(screen.getByRole('table')).toHaveTextContent('dbo.Orders');
    expect(screen.getByRole('heading', { name: 'Migration complete' })).toBeVisible();
    expect(screen.queryByText('Results incomplete')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'API details' }));
    expect(screen.getByRole('button', { name: 'Recheck endpoint' })).toBeVisible();
    expect(runMigrationAssessment).toHaveBeenCalledTimes(3);
  });

  it('does not send an upgrade when intent cannot be saved', async () => {
    await openUpgrade();
    vi.mocked(saveMigration).mockRejectedValueOnce(new Error('Storage unavailable'));
    await confirmUpgrade();
    expect(runMigrationAssessment).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('The API check was not submitted.');
    expect(screen.getByRole('button', { name: 'Review and confirm upgrade' })).toBeDisabled();
  });

  it('automatically rechecks partial upgrades without calling them complete or submitting another upgrade', async () => {
    const { baseline } = await openUpgrade();
    vi.mocked(runMigrationAssessment).mockImplementation(async (_plan, kind) => {
      const at = new Date().toISOString();
      const attempt = { kind, workspaceId: baseline.workspaceId, endpointId: baseline.endpointId, requestedAt: at, observedAt: at,
        state: 'Succeeded' as const, httpStatus: 200, requestId: null, operationId: null, retryAfterSeconds: null, message: 'Documented API result' };
      return kind === 'upgrade' ? { attempt, version: null, tables: null,
        upgrade: { syncArchitectureVersion: 'V2', itemMigrationStatus: 'PartiallySucceeded',
          tableStatuses: [{ schema: 'dbo', tableName: 'Remaining', syncArchitectureVersion: 'V1', lastSuccessfulSyncDateTime: null, error: null }] } }
        : { attempt, version: 'V2', tables: null };
    });
    await confirmUpgrade();
    await screen.findByText('V2 confirmed', { exact: true });
    expect(vi.mocked(runMigrationAssessment).mock.calls.map(call => [call[1], call[2]])).toEqual([['upgrade', ''], ['version', '']]);
    expect(screen.getByRole('heading', { name: 'Migration partial' })).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Migration complete' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Review preflight' })).toBeVisible();
    expect(screen.queryByRole('status', { name: 'Follow-up records' })).not.toBeInTheDocument();
    expect(vi.mocked(saveMigration).mock.lastCall![0].plan.tables[0]).toMatchObject({ version: 'V1', synchronization: 'unknown' });
  });

  it('pauses automatic post-upgrade verification when its request trace cannot be saved', async () => {
    const { baseline } = await openUpgrade();
    vi.mocked(runMigrationAssessment).mockImplementation(async (_plan, kind) => {
      const at = new Date().toISOString();
      return { attempt: { kind, workspaceId: baseline.workspaceId, endpointId: baseline.endpointId, requestedAt: at, observedAt: at,
        state: 'Succeeded', httpStatus: 200, requestId: null, operationId: null, retryAfterSeconds: null, message: 'Documented API result' },
        version: null, tables: null, upgrade: { syncArchitectureVersion: 'V2', itemMigrationStatus: 'Succeeded',
          tableStatuses: [{ schema: 'dbo', tableName: 'Required', syncArchitectureVersion: 'V2', lastSuccessfulSyncDateTime: null, error: null }] } };
    });
    const saveNormally = vi.mocked(saveMigration).getMockImplementation()!;
    vi.mocked(saveMigration).mockImplementation(async (...args) => {
      if (vi.mocked(saveMigration).mock.calls.length === 3) throw new Error('Post-upgrade trace storage unavailable');
      return saveNormally(...args);
    });
    await confirmUpgrade();
    await waitFor(() => expect(screen.getAllByRole('alert').some(alert => alert.textContent?.includes('Post-upgrade trace storage unavailable'))).toBe(true));
    expect(vi.mocked(runMigrationAssessment).mock.calls.map(call => call[1])).toEqual(['upgrade']);
    expect(saveMigration).toHaveBeenCalledTimes(3);
    expect(screen.getByRole('button', { name: 'Retry verification' })).toBeDisabled();
  });

  it('automatically resumes an accepted upgrade, opens results, and saves a post-upgrade version read without recording operator acceptance', async () => {
    const { view, baseline } = await openUpgrade();
    const at = new Date().toISOString(), operationId = '00000000-0000-0000-0000-000000000003';
    vi.useFakeTimers();
    vi.setSystemTime(at);
    try {
      const accepted: AssessmentResult = { attempt: { kind: 'upgrade', workspaceId: baseline.workspaceId, endpointId: baseline.endpointId,
        requestedAt: at, observedAt: at, state: 'Pending', httpStatus: 202, operationId,
        requestId: null, retryAfterSeconds: 5, message: 'Accepted, not completed.' }, version: null, tables: null };
      vi.mocked(runMigrationAssessment).mockResolvedValueOnce(accepted);
      await confirmUpgrade();
      expect(screen.getByText(/Checking automatically · Next check in 5s/)).toBeVisible();
      const persisted = vi.mocked(saveMigration).mock.lastCall![0];
      view.unmount();
      vi.mocked(loadMigration).mockResolvedValue(persisted);
      await act(async () => { render(<App />); });
      const review = screen.getByRole('button', { name: 'Review Endpoint' });
      vi.mocked(runMigrationAssessment).mockImplementationOnce(async () => ({ ...accepted,
        attempt: { ...accepted.attempt, state: 'Succeeded', httpStatus: 200, observedAt: new Date().toISOString(), retryAfterSeconds: null },
        upgrade: { syncArchitectureVersion: 'V2', itemMigrationStatus: 'succeeded',
          tableStatuses: [{ schema: 'dbo', tableName: 'Orders', syncArchitectureVersion: 'V2', lastSuccessfulSyncDateTime: at, error: null }] } }));
      vi.mocked(runMigrationAssessment).mockImplementationOnce(async () => ({
        attempt: { ...accepted.attempt, kind: 'version', operationId: null, requestedAt: new Date().toISOString(),
          observedAt: new Date().toISOString(), state: 'Succeeded', httpStatus: 200, retryAfterSeconds: null },
        version: 'V2', tables: null,
      }));
      await act(async () => fireEvent.click(review));
      fireEvent.click(screen.getByRole('tab', { name: 'Migration workflow' }));
      fireEvent.click(within(screen.getByRole('navigation', { name: 'Migration steps' })).getByRole('button', { name: /Run upgrade/ }));
      await act(async () => { await vi.advanceTimersByTimeAsync(4999); });
      expect(runMigrationAssessment).toHaveBeenCalledTimes(1);
      await act(async () => { await vi.advanceTimersByTimeAsync(1); });
      expect(vi.mocked(runMigrationAssessment).mock.calls.map(call => [call[1], call[2]])).toEqual([['upgrade', ''], ['upgrade', operationId]]);
      expect(screen.getByRole('region', { name: 'Upgrade results' })).toHaveClass('bg-warning-background/40');
      expect(screen.getByRole('heading', { name: 'Migration results', level: 3 })).toBeVisible();
      const navigation = screen.getByRole('navigation', { name: 'Migration steps' });
      expect(within(navigation).getByRole('button', { name: /Check version/ })).toHaveTextContent('V1 at last check');
      expect(within(navigation).getByRole('button', { name: /Run preflight/ })).toHaveTextContent('1/1 eligible · Before upgrade');
      expect(within(navigation).getByRole('button', { name: /Run upgrade/ })).toHaveTextContent('1/1 V2 results');
      expect(within(navigation).getByRole('button', { name: /Migration results/ })).toHaveTextContent('Outcome not confirmed');
      expect(within(navigation).getByRole('button', { name: /Migration results/ }).querySelector('[aria-label="Evidence confirmed"]')).toBeNull();
      expect(vi.mocked(saveMigration).mock.lastCall![0].plan).toMatchObject({ operation: 'Succeeded', upgradeAttempt: { state: 'Succeeded', operationId } });
      expect(vi.mocked(saveMigration).mock.lastCall![0].plan.tables[0].synchronization).toBe('unknown');
      await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
      expect(vi.mocked(runMigrationAssessment).mock.calls.map(call => [call[1], call[2]])).toEqual([['upgrade', ''], ['upgrade', operationId], ['version', '']]);
      expect(vi.mocked(saveMigration).mock.lastCall![0].plan.versionAttempt).toMatchObject({ state: 'Succeeded', kind: 'version' });
      expect(screen.getByRole('heading', { name: 'Migration complete' })).toBeVisible();
      expect(within(navigation).getByRole('button', { name: /Migration results/ }).querySelector('[aria-label="Evidence confirmed"]')).not.toBeNull();
      expect(screen.queryByRole('status', { name: 'Follow-up records' })).not.toBeInTheDocument();
      expect(screen.queryByText('Operational checks pending')).not.toBeInTheDocument();
      expect(vi.mocked(saveMigration).mock.lastCall![0].plan.validationEvidence).toBeUndefined();
    } finally { vi.useRealTimers(); }
  });

  it('retains an uncertain upgrade without permitting another POST when the service fails', async () => {
    await openUpgrade();
    vi.mocked(runMigrationAssessment).mockRejectedValueOnce(new Error('Connection interrupted'));
    await confirmUpgrade();
    expect(screen.getByRole('button', { name: 'Review and confirm upgrade' })).toBeDisabled();
    expect(vi.mocked(saveMigration).mock.lastCall?.[0].plan).toMatchObject({ operation: 'Unknown', upgradeAttempt: { state: 'Unknown' } });
    expect(screen.getByRole('alert')).toHaveTextContent('Do not resubmit');
  });

  it('keeps failed auto-saves unsaved and pauses repeat creation attempts', async () => {
    vi.mocked(saveMigration).mockRejectedValueOnce(new Error('Persistence unavailable'));
    render(<App />);
    await screen.findByRole('heading', { name: 'Migration overview' });
    addExisting('Add existing SQL endpoint');
    fireEvent.change(screen.getByLabelText('Endpoint name'), { target: { value: 'Unsaved endpoint' } });
    fireEvent.blur(screen.getByLabelText('Endpoint name'));
    expect(await screen.findByRole('alert')).toHaveTextContent('automatic retries are paused');
    expect(screen.getByRole('status', { name: 'Registration status' })).toHaveTextContent('Not saved');
    expect(screen.getByRole('button', { name: 'Add SQL endpoint' })).toBeDisabled();
    expect(screen.getByLabelText('Endpoint name')).toHaveValue('Unsaved endpoint');
    fireEvent.blur(screen.getByLabelText('Endpoint name'));
    await act(async () => new Promise(resolve => setTimeout(resolve, 100)));
    expect(saveMigration).toHaveBeenCalledTimes(1);
    expect(discovery.enqueue).not.toHaveBeenCalled();
  });

  it('preserves edits arriving during a save and updates the same registration rather than duplicating it', async () => {
    let finish: ((value: MigrationRecord) => void) | undefined;
    vi.mocked(saveMigration).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    render(<App />);
    await screen.findByRole('heading', { name: 'Migration overview' });
    addExisting('Add existing SQL endpoint');
    fireEvent.change(screen.getByLabelText('Endpoint name'), { target: { value: 'Original name' } });
    fireEvent.blur(screen.getByLabelText('Endpoint name'));
    await waitFor(() => expect(saveMigration).toHaveBeenCalledTimes(1));
    fireEvent.change(screen.getByLabelText('Endpoint name'), { target: { value: 'Latest name' } });
    await act(async () => finish?.({ id: 'record', name: 'Original name', workspaceId: null, endpointId: null,
      snapshotId: 'snapshot', chunkCount: 1, updatedAt: new Date().toISOString(), owner_id: 'owner' }));
    await waitFor(() => expect(saveMigration).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByRole('status', { name: 'Registration status' })).toHaveTextContent('SQL endpoint added'));
    expect(vi.mocked(saveMigration).mock.calls[1][0].plan.name).toBe('Latest name');
    expect(vi.mocked(saveMigration).mock.calls[1][1]?.id).toBe('record');
    expect(screen.getByLabelText('Endpoint name')).toHaveValue('Latest name');
    fireEvent.click(screen.getByRole('button', { name: 'Back to overview' }));
    expect(screen.getByRole('row', { name: 'SQL endpoint Latest name' })).toBeVisible();
    expect(screen.queryByRole('row', { name: 'SQL endpoint Original name' })).not.toBeInTheDocument();
  });
});
