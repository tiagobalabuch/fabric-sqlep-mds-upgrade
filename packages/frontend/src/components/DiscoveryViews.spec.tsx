import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { DiscoveryIssue, DiscoveryRun } from '@rayfin-app/shared';
import { archiveDiscoveryRun, countDiscoveryRuns, getDiscoveryRun, listDiscoveryPage } from '@/services/discovery-store';
import { acknowledgeIssue, listIssuePage, reopenIssue, resolveIssue } from '@/services/discovery-issues';
import { DiscoveryHistory } from './DiscoveryHistory';
import { DiscoveryIssues } from './DiscoveryIssues';
import { DiscoveryPage } from './DiscoveryPage';
import type { DiscoveryController } from '@/hooks/use-persistent-discovery';

vi.mock('@/services/discovery-store', async importOriginal => ({
  ...await importOriginal<typeof import('@/services/discovery-store')>(),
  archiveDiscoveryRun: vi.fn(), getDiscoveryRun: vi.fn(), listDiscoveryPage: vi.fn(), countDiscoveryRuns: vi.fn(),
}));
vi.mock('@/services/discovery-issues', () => ({ acknowledgeIssue: vi.fn(), listIssuePage: vi.fn(), resolveIssue: vi.fn(), reopenIssue: vi.fn() }));
vi.mock('@/services/discovery-audit', () => ({
  loadDiscoveryAuditOverview: async () => [],
  listDiscoveryEventPage: async () => ({ items: [], hasNextPage: false }),
  exportDiscoveryEvents: async () => ({ version: 1, detailedTracingCollected: false, events: [] }),
}));

const run: DiscoveryRun = {
  id: '00000000-0000-0000-0000-000000000001', scope: 'environment', target: '', registrationId: null,
  workspaceId: null, resolvedEndpointId: null, status: 'Completed', queuedAt: '2026-11-15T10:00:00Z',
  startedAt: '2026-11-15T10:00:00Z', finishedAt: '2026-11-15T10:01:00Z', message: '',
  scannedWorkspaces: 1, totalWorkspaces: 1, workspaceCount: 1, endpointCount: 2, workspaceFailures: 0,
  added: 1, changed: 0, unchanged: 0, snapshotId: null, chunkCount: 0, owner_id: 'owner',
};
const issue: DiscoveryIssue = {
  id: '00000000-0000-0000-0000-000000000002', kind: 'endpoint', resourceId: 'workspace',
  area: 'Endpoint inventory', code: 'Forbidden', message: 'Workspace access denied',
  affectedItems: JSON.stringify([{ id: 'workspace', name: 'Advisor' }]), firstSeenAt: run.queuedAt,
  lastSeenAt: run.finishedAt, lastRunId: run.id, acknowledgedAt: '', resolvedAt: '', owner_id: 'owner',
};
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(listDiscoveryPage).mockResolvedValue({ items: [], hasNextPage: false });
  vi.mocked(listIssuePage).mockResolvedValue({ items: [], hasNextPage: false });
  vi.mocked(countDiscoveryRuns).mockResolvedValue(12);
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('paged discovery destinations', () => {
  it('keeps the selected audit view open when a running run finishes and history refreshes', async () => {
    const active = { ...run, status: 'Running', finishedAt: '' };
    vi.mocked(listDiscoveryPage).mockResolvedValue({ items: [active], hasNextPage: false });
    const props = { records: [], onRetry: vi.fn() };
    const view = render(<DiscoveryHistory {...props} runs={[active]} />);
    fireEvent.click(await screen.findByText('Environment discovery'));
    fireEvent.click(await screen.findByRole('tab', { name: 'API calls' }));
    vi.mocked(listDiscoveryPage).mockResolvedValue({ items: [run], hasNextPage: false });
    view.rerender(<DiscoveryHistory {...props} runs={[run]} />);
    await screen.findByText('Completed', { selector: 'span' });
    expect(screen.getByRole('tab', { name: 'API calls' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('listitem').querySelector('details')).toHaveAttribute('open');
  });

  it('exports failed-run audit evidence even when no observation manifest was saved', async () => {
    const failed = { ...run, status: 'Failed' };
    vi.mocked(listDiscoveryPage).mockResolvedValue({ items: [failed], hasNextPage: false });
    const create = vi.fn<(blob: Blob) => string>().mockReturnValue('blob:discovery-audit');
    vi.stubGlobal('URL', { createObjectURL: create, revokeObjectURL: vi.fn() });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    render(<DiscoveryHistory runs={[]} records={[]} onRetry={vi.fn()} />);
    fireEvent.click(await screen.findByText('Environment discovery'));
    fireEvent.click(screen.getByRole('button', { name: 'Export run' }));
    await waitFor(() => expect(create).toHaveBeenCalledOnce());
    const text = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result)); reader.onerror = reject;
      reader.readAsText(create.mock.calls[0][0]);
    });
    expect(JSON.parse(text)).toMatchObject({ run: { status: 'Failed' }, manifestStatus: 'not-recorded', manifest: null,
      audit: { detailedTracingCollected: false } });
  });

  it('uses server cursors, reports archive failures, and only hides a run after a successful archive', async () => {
    let archived = false;
    const second = { ...run, id: '00000000-0000-0000-0000-000000000003' };
    vi.mocked(listDiscoveryPage).mockImplementation(async (_filter, cursor) => cursor
      ? { items: archived ? [] : [second], hasNextPage: false }
      : { items: [run], hasNextPage: true, endCursor: 'next-page' });
    vi.mocked(archiveDiscoveryRun).mockRejectedValueOnce(new Error('Write denied')).mockImplementation(async () => {
      archived = true; return { ...second, archivedAt: run.finishedAt };
    });
    render(<DiscoveryHistory runs={[]} records={[]} onRetry={vi.fn()} />);
    expect(await screen.findByRole('listitem', { name: `Discovery run ${run.id}` })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByRole('listitem', { name: `Discovery run ${second.id}` })).toBeVisible();
    expect(listDiscoveryPage).toHaveBeenLastCalledWith(expect.objectContaining({ archive: 'current' }), 'next-page');
    fireEvent.click(screen.getByText('Environment discovery'));
    fireEvent.click(screen.getByRole('button', { name: 'Archive run' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Write denied');
    expect(screen.getByRole('listitem', { name: `Discovery run ${second.id}` })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Archive run' }));
    await waitFor(() => expect(screen.queryByRole('listitem')).not.toBeInTheDocument());
    expect(archiveDiscoveryRun).toHaveBeenLastCalledWith(second.id, true);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole('combobox', { name: 'Discovery status' }), { target: { value: 'Failed' } });
    await waitFor(() => expect(listDiscoveryPage).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'Failed' }), undefined));
  });

  it('opens an archived source directly without walking history and does not steal focus on refresh', async () => {
    const source = { ...run, archivedAt: run.finishedAt };
    vi.mocked(getDiscoveryRun).mockResolvedValue(source);
    const props = { records: [], onRetry: vi.fn(), focus: { id: run.id, revision: 1 } };
    const view = render(<DiscoveryHistory {...props} runs={[]} />);
    const row = await screen.findByRole('listitem', { name: `Discovery run ${run.id}` });
    await waitFor(() => expect(row).toHaveFocus());
    expect(screen.getByText('Archived', { selector: 'span' })).toBeVisible();
    expect(listDiscoveryPage).not.toHaveBeenCalled();
    const all = screen.getByRole('button', { name: 'Clear source run filter' });
    expect(screen.getByRole('combobox', { name: 'Discovery archive filter' })).toBeDisabled();
    expect(screen.getByRole('combobox', { name: 'Discovery archive filter' })).toHaveValue('all');
    expect(screen.getByRole('textbox', { name: 'Search discovery history' })).toBeDisabled();
    expect(screen.getByRole('status', { name: 'History result count' })).toHaveTextContent('1 source run shown');
    all.focus();
    view.rerender(<DiscoveryHistory {...props} runs={[{ ...run, status: 'Partial' }]} />);
    await waitFor(() => expect(getDiscoveryRun).toHaveBeenCalledTimes(2));
    expect(all).toHaveFocus();
    fireEvent.click(all);
    expect(await screen.findByText('No discovery runs match these filters.')).toBeVisible();
    expect(listDiscoveryPage).toHaveBeenCalledOnce();
  });

  it('labels real run and target IDs, resolves names from inventory, and restores suspended filters', async () => {
    const workspaceId = '00000000-0000-0000-0000-000000000010', endpointId = '00000000-0000-0000-0000-000000000011';
    const source = { ...run, scope: 'endpoint', target: endpointId, workspaceId, resolvedEndpointId: endpointId,
      archivedAt: run.finishedAt, message: 'Resolved wrong_workspace / wrong_endpoint' };
    vi.mocked(listDiscoveryPage).mockResolvedValue({ items: [run], hasNextPage: true, endCursor: 'next' });
    vi.mocked(getDiscoveryRun).mockResolvedValue(source);
    const props = { runs: [], records: [], onRetry: vi.fn(), totalCount: 12, workspaces: [{
      workspace: { id: workspaceId, displayName: 'Verified workspace', description: '', type: 'Workspace', capacityId: null, capacityRegion: null, tags: [] },
      endpoints: [{ id: endpointId, displayName: 'Verified endpoint', description: '', workspaceId, tags: [] }],
      endpointState: 'complete' as const, endpointError: null, capacity: null, capacityError: null,
    }] };
    const view = render(<DiscoveryHistory {...props} />);
    await screen.findByRole('listitem');
    expect(screen.getByRole('status', { name: 'History result count' })).toHaveTextContent('1 run on this page · 12 saved runs (including archives)');
    fireEvent.change(screen.getByRole('combobox', { name: 'Discovery status' }), { target: { value: 'Failed' } });
    await waitFor(() => expect(listDiscoveryPage).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'Failed' }), undefined));
    view.rerender(<DiscoveryHistory {...props} focus={{ id: run.id, revision: 1 }} />);
    const row = await screen.findByRole('listitem', { name: `Discovery run ${run.id}` });
    expect(screen.getByRole('combobox', { name: 'Discovery status' })).toHaveValue('all');
    expect(screen.getByRole('combobox', { name: 'Discovery status' })).toBeDisabled();
    expect(screen.getByRole('status', { name: 'History result count' })).toHaveTextContent('1 source run shown · 12 saved runs');
    expect(within(row).getByRole('button', { name: `Copy discovery run ID ${run.id}` })).toBeVisible();
    expect(within(row).getByRole('button', { name: `Copy lookup target ${endpointId}` })).toBeVisible();
    fireEvent.click(within(row).getByText('SQL endpoint lookup'));
    expect(within(row).getByText('Verified workspace')).toBeVisible();
    expect(within(row).getByText('Verified endpoint')).toBeVisible();
    expect(within(row).getByText(source.message)).not.toBeVisible();
    expect(screen.queryByText(/Correlation ID/)).not.toBeInTheDocument();
    expect(within(row).getByRole('button', { name: 'Repeat lookup' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Clear source run filter' }));
    await waitFor(() => expect(listDiscoveryPage).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'Failed', archive: 'current' }), undefined));
    expect(screen.getByRole('combobox', { name: 'Discovery status' })).toHaveValue('Failed');
    expect(screen.getByRole('combobox', { name: 'Discovery status' })).toBeEnabled();
  });

  it('restores an archived run through Undo even after the current-history row disappears', async () => {
    let saved = run;
    vi.mocked(listDiscoveryPage).mockImplementation(async () => ({ items: saved.archivedAt ? [] : [saved], hasNextPage: false }));
    vi.mocked(archiveDiscoveryRun).mockImplementation(async (_id, archived) => {
      saved = { ...saved, archivedAt: archived ? run.finishedAt : null }; return saved;
    });
    render(<DiscoveryHistory runs={[]} records={[]} onRetry={vi.fn()} />);
    await screen.findByRole('listitem');
    fireEvent.click(screen.getByText('Environment discovery'));
    fireEvent.click(screen.getByRole('button', { name: 'Archive run' }));
    await waitFor(() => expect(screen.queryByRole('listitem')).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByRole('listitem')).toBeVisible();
    expect(archiveDiscoveryRun).toHaveBeenLastCalledWith(run.id, false);
    expect(screen.getByText('Run restored.')).toBeVisible();
  });

  it('clears the inclusive UTC range without clearing other filters and closes the date panel with Escape', async () => {
    render(<DiscoveryHistory runs={[]} records={[]} onRetry={vi.fn()} />);
    await screen.findByText('No discovery runs match these filters.');
    fireEvent.change(screen.getByRole('combobox', { name: 'Discovery status' }), { target: { value: 'Failed' } });
    const summary = screen.getByText('Date range · All', { selector: 'summary' });
    fireEvent.click(summary);
    const from = screen.getByLabelText('Discovery from date');
    fireEvent.change(from, { target: { value: '2026-11-15' } });
    fireEvent.change(screen.getByLabelText('Discovery through date'), { target: { value: '2026-11-16' } });
    await waitFor(() => expect(listDiscoveryPage).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'Failed', from: '2026-11-15', to: '2026-11-16' }), undefined));
    fireEvent.keyDown(from, { key: 'Escape' });
    expect(summary.parentElement).not.toHaveAttribute('open');
    expect(summary).toHaveFocus();
    fireEvent.click(summary);
    fireEvent.click(screen.getByRole('button', { name: 'Clear dates' }));
    await waitFor(() => expect(listDiscoveryPage).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'Failed', from: '', to: '' }), undefined));
  });

  it('surfaces failed review writes and preserves acknowledged issues under All unresolved', async () => {
    let saved = issue;
    vi.mocked(listIssuePage).mockImplementation(async filter => ({
      items: filter.state === 'unreviewed' && saved.acknowledgedAt ? [] : [saved], hasNextPage: false,
    }));
    vi.mocked(acknowledgeIssue).mockRejectedValueOnce(new Error('Review write denied')).mockImplementation(async () => {
      saved = { ...issue, acknowledgedAt: run.finishedAt };
      return saved;
    });
    const onRun = vi.fn();
    render(<DiscoveryIssues workspaces={[]} records={[]} onWorkspace={vi.fn()} onRecord={vi.fn()} onRun={onRun} />);
    const review = await screen.findByText('Advisor');
    expect(screen.getByRole('button', { name: 'Acknowledge' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'View source run' })).not.toBeVisible();
    fireEvent.click(review);
    fireEvent.click(screen.getByRole('button', { name: 'View source run' }));
    expect(onRun).toHaveBeenCalledWith(run.id);
    fireEvent.click(screen.getByRole('button', { name: 'Acknowledge' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Review write denied');
    expect(screen.getByRole('button', { name: 'Acknowledge' })).toBeVisible();
    expect(screen.queryByText(/^Finding acknowledged/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Acknowledge' }));
    await waitFor(() => expect(screen.queryByRole('listitem')).not.toBeInTheDocument());
    expect(screen.getByText(/^Finding acknowledged/)).toHaveTextContent('remains unresolved');
    expect(await screen.findByText('No findings need review.')).toBeVisible();
    expect(screen.getByText('Acknowledged findings may remain unresolved.')).toBeVisible();
    expect(screen.queryByText('No saved discovery findings.')).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole('combobox', { name: 'Issue review state' }), { target: { value: 'unresolved' } });
    expect(await screen.findByText('Acknowledged · unresolved')).toBeVisible();
    expect(saved.resolvedAt).toBe('');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('scopes findings server-side, retains paging, and resets cursors when the latest scan changes', async () => {
    vi.mocked(listIssuePage).mockImplementation(async (_filter, cursor) => ({
      items: [{ ...issue, kind: 'capacity', area: 'Capacity metadata unavailable' }],
      hasNextPage: !cursor, endCursor: cursor ? undefined : 'next-findings',
    }));
    const props = { workspaces: [], records: [], onWorkspace: vi.fn(), onRecord: vi.fn(), onRun: vi.fn() };
    const view = render(<DiscoveryIssues {...props} latestRunId={run.id} />);
    expect(await screen.findByText('Advisor')).toBeVisible();
    expect(screen.getByText('· Metadata only')).toBeVisible();
    expect(screen.getByText('Last reported:')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Reset filters' })).not.toBeInTheDocument();
    expect(listIssuePage).toHaveBeenLastCalledWith(expect.objectContaining({ runId: run.id }), undefined);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(listIssuePage).toHaveBeenLastCalledWith(expect.objectContaining({ runId: run.id }), 'next-findings'));
    view.rerender(<DiscoveryIssues {...props} latestRunId="00000000-0000-0000-0000-000000000004" />);
    await waitFor(() => expect(listIssuePage).toHaveBeenLastCalledWith(expect.objectContaining({ runId: '00000000-0000-0000-0000-000000000004' }), undefined));
    fireEvent.change(screen.getByRole('combobox', { name: 'Finding scope' }), { target: { value: 'all' } });
    await waitFor(() => expect(listIssuePage).toHaveBeenLastCalledWith(expect.objectContaining({ runId: undefined, state: 'unresolved' }), undefined));
    expect(screen.getByRole('button', { name: 'Reset filters' })).toBeEnabled();
  });

  it('confirms an empty scan scope before showing an empty state without table chrome', async () => {
    render(<DiscoveryIssues latestRunId={run.id} workspaces={[]} records={[]} onWorkspace={vi.fn()} onRecord={vi.fn()} onRun={vi.fn()} />);
    expect(await screen.findByText('No findings recorded for this scan.')).toBeVisible();
    expect(listIssuePage).toHaveBeenLastCalledWith({ state: 'all', query: '', runId: run.id });
    expect(screen.queryByText('0 findings shown')).not.toBeInTheDocument();
    expect(screen.queryByText('Workspace / Finding')).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'View all unresolved' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Next' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Previous' })).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole('textbox', { name: 'Search discovery issues' }), { target: { value: 'Missing item' } });
    expect(await screen.findByText('No findings match your filters.')).toBeVisible();
    expect(screen.queryByText('No findings recorded for this scan.')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
    await screen.findByText('No findings recorded for this scan.');
    expect(screen.queryByRole('button', { name: 'Reset filters' })).not.toBeInTheDocument();
  });

  it('does not present a failed empty-scope confirmation as a clean scan', async () => {
    vi.mocked(listIssuePage).mockImplementation(async filter => {
      if (filter.state === 'all') throw new Error('Scope confirmation denied');
      return { items: [], hasNextPage: false };
    });
    render(<DiscoveryIssues latestRunId={run.id} workspaces={[]} records={[]} onWorkspace={vi.fn()} onRecord={vi.fn()} onRun={vi.fn()} />);
    expect(screen.getByText('Loading discovery issues...')).toBeVisible();
    expect(await screen.findByRole('alert')).toHaveTextContent('Scope confirmation denied');
    expect(screen.queryByText('No findings recorded for this scan.')).not.toBeInTheDocument();
    expect(screen.queryByText('No findings need review.')).not.toBeInTheDocument();
  });

  it('does not let a stale empty-scope confirmation replace a newly filtered result', async () => {
    let finish!: (value: Awaited<ReturnType<typeof listIssuePage>>) => void;
    vi.mocked(listIssuePage).mockImplementation(filter => filter.state === 'all'
      ? new Promise(resolve => { finish = resolve; })
      : Promise.resolve({ items: filter.query ? [issue] : [], hasNextPage: false }));
    render(<DiscoveryIssues latestRunId={run.id} workspaces={[]} records={[]} onWorkspace={vi.fn()} onRecord={vi.fn()} onRun={vi.fn()} />);
    await waitFor(() => expect(finish).toBeTypeOf('function'));
    fireEvent.change(screen.getByRole('textbox', { name: 'Search discovery issues' }), { target: { value: 'Advisor' } });
    expect(await screen.findByText('Advisor')).toBeVisible();
    await act(async () => finish({ items: [], hasNextPage: false }));
    expect(screen.getByText('Advisor')).toBeVisible();
    expect(screen.queryByText('No findings recorded for this scan.')).not.toBeInTheDocument();
  });

  it('offers explicit resolution for acknowledged findings, retains failed edits, and labels manual closures truthfully', async () => {
    let saved = { ...issue, acknowledgedAt: run.finishedAt };
    vi.mocked(listIssuePage).mockImplementation(async filter => ({ items: filter.state === 'unreviewed' ? [] : [saved], hasNextPage: false }));
    vi.mocked(resolveIssue).mockRejectedValueOnce(new Error('Resolution write denied')).mockImplementation(async (_id, note) => {
      saved = { ...saved, resolvedAt: run.finishedAt, userResolvedAt: run.finishedAt, resolutionNote: note };
      return saved;
    });
    const onChanged = vi.fn();
    render(<DiscoveryIssues workspaces={[]} records={[]} onWorkspace={vi.fn()} onRecord={vi.fn()} onRun={vi.fn()} onChanged={onChanged} />);
    fireEvent.change(screen.getByRole('combobox', { name: 'Issue review state' }), { target: { value: 'unresolved' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Record resolution' }));
    const reason = screen.getByRole('textbox', { name: 'Resolution reason for Advisor' });
    expect(screen.getByRole('button', { name: 'Confirm resolution' })).toBeDisabled();
    fireEvent.change(reason, { target: { value: 'Capacity access remediated.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm resolution' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Resolution write denied');
    expect(reason).toHaveValue('Capacity access remediated.');
    expect(onChanged).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm resolution' }));
    expect(await screen.findByText('Resolved · user reported')).toBeVisible();
    expect(resolveIssue).toHaveBeenLastCalledWith(issue.id, 'Capacity access remediated.');
    expect(onChanged).toHaveBeenCalledOnce();
    expect(screen.queryByText('Recovery observed:')).not.toBeInTheDocument();
    vi.mocked(reopenIssue).mockImplementation(async () => { saved = { ...saved, resolvedAt: '', acknowledgedAt: '' }; return saved; });
    fireEvent.click(screen.getByRole('button', { name: 'Reopen finding' }));
    expect(await screen.findByText('Needs review')).toBeVisible();
  });

  it('groups matching error types without merging resources and reports partial batch acknowledgement writes', async () => {
    const second = { ...issue, id: 'second', resourceId: 'other-capacity', affectedItems: JSON.stringify([{ id: 'second-workspace', name: 'Second workspace' }]) };
    vi.mocked(listIssuePage).mockResolvedValue({ items: [issue, second], hasNextPage: false });
    vi.mocked(acknowledgeIssue).mockResolvedValueOnce(issue).mockRejectedValueOnce(new Error('Second resource denied'));
    render(<DiscoveryIssues workspaces={[]} records={[]} onWorkspace={vi.fn()} onRecord={vi.fn()} onRun={vi.fn()} />);
    await screen.findByText('Advisor');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select finding Advisor' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select finding Second workspace' }));
    expect(screen.getByRole('button', { name: 'Acknowledge selected (2)' })).toBeVisible();
    expect(acknowledgeIssue).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole('combobox', { name: 'Group findings by' }), { target: { value: 'type' } });
    expect(screen.getByRole('region', { name: 'Forbidden findings on this page' })).toHaveTextContent('2 on this page');
    fireEvent.click(screen.getByRole('button', { name: 'Acknowledge unreviewed in this group' }));
    const confirmation = screen.getByRole('region', { name: 'Confirm batch acknowledgement' });
    expect(confirmation).toHaveTextContent('Advisor'); expect(confirmation).toHaveTextContent('Second workspace');
    expect(acknowledgeIssue).not.toHaveBeenCalled();
    fireEvent.click(within(confirmation).getByRole('button', { name: 'Confirm acknowledgement' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Second workspace: Second resource denied');
    expect(screen.getByText(/1 findings acknowledged/)).toHaveTextContent('1 not acknowledged');
    expect(acknowledgeIssue).toHaveBeenNthCalledWith(1, issue.id, true);
    expect(acknowledgeIssue).toHaveBeenNthCalledWith(2, second.id, true);
  });
});

describe('persistent discovery outcome', () => {
  const controller = (runs: DiscoveryRun[]): DiscoveryController => ({
    runs, loading: false, running: false, error: '', enqueue: vi.fn(), stop: vi.fn(), reload: vi.fn(),
  });

  it('shows only exact returned workspace identities, copyable IDs and consistent singular summary metrics', async () => {
    const workspaceId = '00000000-0000-0000-0000-000000000010';
    const scoped = { ...run, scope: 'workspace', workspaceId, target: workspaceId, endpointCount: 1 };
    const discovery: DiscoveryController = { ...controller([scoped]), snapshot: {
      startedAt: run.startedAt, completedAt: run.finishedAt, scannedWorkspaces: 1, totalWorkspaces: 1, workspaceErrors: [],
      workspaces: [{ workspace: { id: workspaceId, displayName: 'Advisor', type: 'Workspace', description: '', capacityId: null, capacityRegion: null, tags: [] },
        endpoints: [], endpointState: 'complete', endpointError: null, capacity: null, capacityError: null }],
    } };
    const props = { records: [], onWorkspace: vi.fn(), onRecord: vi.fn(), onRun: vi.fn() };
    const view = render(<DiscoveryPage {...props} discovery={discovery} />);
    const summary = screen.getByRole('region', { name: 'Last finished scan' });
    expect(within(summary).getByText('Workspace: Advisor')).toBeVisible();
    expect(within(summary).getByRole('button', { name: `Copy workspace ID ${workspaceId}` })).toBeVisible();
    expect(summary).toHaveTextContent('1 Endpoints found');
    expect(summary).toHaveTextContent('Workspace checked');
    expect(within(summary).getByText('Discovery succeeded')).toHaveClass('text-success');
    expect(summary.querySelector('time')).toHaveAttribute('title', new Date(run.finishedAt).toISOString());
    expect(summary.querySelector('time')).toHaveClass('text-400');
    view.rerender(<DiscoveryPage {...props} discovery={{ ...discovery, runs: [{ ...scoped, workspaceId: run.id, target: run.id }] }} />);
    expect(within(summary).queryByText('Workspace: Advisor')).not.toBeInTheDocument();
    expect(within(summary).getByRole('button', { name: `Copy workspace ID ${run.id}` })).toBeVisible();
    await screen.findByText('No findings recorded for this scan.');
  });
  it.each([
    { status: 'Completed', scannedWorkspaces: 1, workspaceFailures: 0, label: 'Discovery succeeded', text: 'require separate checks' },
    { status: 'Partial', scannedWorkspaces: 1, workspaceFailures: 0, label: 'Finished with metadata findings', text: 'capacity or domain details were unavailable' },
    { status: 'Partial', scannedWorkspaces: 1, workspaceFailures: 1, label: 'Endpoint inventory incomplete', text: 'inventories could not be confirmed' },
    { status: 'Partial', scannedWorkspaces: 0, workspaceFailures: 0, label: 'Endpoint inventory incomplete', text: 'inventories could not be confirmed' },
    { status: 'Failed', scannedWorkspaces: 1, workspaceFailures: 0, label: 'Scan failed', text: 'Previously saved inventory remains available' },
    { status: 'Cancelled', scannedWorkspaces: 1, workspaceFailures: 0, label: 'Scan stopped', text: 'observations may be incomplete' },
    { status: 'Needs selection', scannedWorkspaces: 1, workspaceFailures: 0, label: 'Needs selection', text: 'did not establish a confirmed identity' },
  ])('distinguishes $status without implying migration success', async ({ label, text, ...patch }) => {
    render(<DiscoveryPage discovery={controller([{ ...run, ...patch }])} records={[]} onWorkspace={vi.fn()} onRecord={vi.fn()} onRun={vi.fn()} />);
    const summary = screen.getByRole('region', { name: 'Last finished scan' });
    expect(within(summary).getByText(label)).toBeVisible();
    expect(summary).toHaveTextContent(text);
    expect(summary).toHaveTextContent('2 Endpoints found');
    await screen.findByText('No findings recorded for this scan.');
  });

  it('keeps scoped counts and the last finished outcome while another scan runs and after reload', async () => {
    const onRun = vi.fn();
    const finished = { ...run, scope: 'workspace', target: 'Advisor', endpointCount: 101 };
    const queued = { ...run, id: 'queued', status: 'Queued', finishedAt: '', endpointCount: 0 };
    const props = { records: [], onWorkspace: vi.fn(), onRecord: vi.fn(), onRun };
    const view = render(<DiscoveryPage {...props} discovery={controller([queued, finished])} />);
    const summary = screen.getByRole('region', { name: 'Last finished scan' });
    expect(summary).toHaveTextContent('Workspace lookup: Advisor');
    expect(summary).toHaveTextContent('101 Endpoints found');
    expect(screen.getByRole('region', { name: 'Active discovery tasks' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'View run details' }));
    expect(onRun).toHaveBeenCalledWith(run.id);
    view.rerender(<DiscoveryPage {...props} discovery={controller([finished])} />);
    expect(screen.getByRole('region', { name: 'Last finished scan' })).toHaveTextContent('101 Endpoints found');
    expect(screen.queryByRole('region', { name: 'Active discovery tasks' })).not.toBeInTheDocument();
    await screen.findByText('No findings recorded for this scan.');
  });
});
