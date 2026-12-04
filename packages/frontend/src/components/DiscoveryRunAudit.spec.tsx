import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { DiscoveryRun } from '@rayfin-app/shared';
import { listDiscoveryEventPage, loadDiscoveryAuditOverview, type ParsedDiscoveryEvent } from '@/services/discovery-audit';
import { DiscoveryRunAudit } from './DiscoveryRunAudit';

vi.mock('@/services/discovery-audit', () => ({ listDiscoveryEventPage: vi.fn(), loadDiscoveryAuditOverview: vi.fn() }));
const run: DiscoveryRun = {
  id: '00000000-0000-0000-0000-000000000001', scope: 'environment', target: '', registrationId: null,
  workspaceId: null, resolvedEndpointId: null, status: 'Completed', queuedAt: '2026-11-15T10:00:00Z',
  startedAt: '2026-11-15T10:00:00Z', finishedAt: '2026-11-15T10:01:00Z', message: '',
  scannedWorkspaces: 24, totalWorkspaces: 24, workspaceCount: 16, endpointCount: 45, workspaceFailures: 0,
  added: 0, changed: 0, unchanged: 16, snapshotId: null, chunkCount: 0, owner_id: 'initiator',
};
const event: ParsedDiscoveryEvent = {
  id: 'event', runId: run.id, correlationId: run.id, kind: 'lifecycle', stage: 'run', action: 'started',
  at: run.startedAt, severity: 'info', title: 'Discovery started', workspaceId: null, owner_id: 'initiator', details: { message: 'Started' },
};
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(loadDiscoveryAuditOverview).mockResolvedValue([event]);
  vi.mocked(listDiscoveryEventPage).mockResolvedValue({ items: [], hasNextPage: false });
});
it('explains legacy runs even if archive activity exists, without fabricating API calls', async () => {
  vi.mocked(loadDiscoveryAuditOverview).mockResolvedValue([{ ...event, action: 'archived', title: 'Archived' }]);
  render(<DiscoveryRunAudit run={run} workspaces={[]} />);
  expect(await screen.findByText(/Detailed API tracing was not collected/)).toBeVisible();
  expect(listDiscoveryEventPage).not.toHaveBeenCalled();
  expect(screen.getByText('App item owner, not the viewer')).toBeVisible();
  expect(screen.getByText('24 / 24')).toBeVisible();
  expect(screen.getByText('16 workspaces · 45 endpoints')).toBeVisible();
});
it('defaults to attention, preserves unconfirmed attempts, pages server-side and supports all calls', async () => {
  const api: ParsedDiscoveryEvent = { ...event, kind: 'api', stage: 'workspaces', action: 'request-started', severity: 'warning',
    title: 'GET /workspaces', details: { message: 'Dispatch and outcome are unconfirmed.', phase: 'request', method: 'GET', path: '/workspaces', page: 1, attempt: 1 } };
  vi.mocked(listDiscoveryEventPage).mockResolvedValue({ items: [api], hasNextPage: true, endCursor: 'next' });
  render(<DiscoveryRunAudit run={run} workspaces={[]} />);
  fireEvent.click(screen.getByRole('tab', { name: 'API calls' }));
  expect(await screen.findByText('Unconfirmed')).toBeVisible();
  expect(listDiscoveryEventPage).toHaveBeenLastCalledWith(expect.objectContaining({ view: 'api', attention: true }), undefined);
  fireEvent.click(screen.getByText('GET /workspaces'));
  expect(screen.getByText('Dispatch and outcome are unconfirmed.')).toBeVisible();
  expect(screen.queryByText('HTTP 200')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  await waitFor(() => expect(listDiscoveryEventPage).toHaveBeenLastCalledWith(expect.objectContaining({ view: 'api' }), 'next'));
  fireEvent.change(screen.getByRole('combobox', { name: 'API attempt filter' }), { target: { value: 'all' } });
  await waitFor(() => expect(listDiscoveryEventPage).toHaveBeenLastCalledWith(expect.objectContaining({ attention: false }), undefined));
});
it('shows actionable failures, refreshes explicitly and navigates detail views with the keyboard', async () => {
  vi.mocked(loadDiscoveryAuditOverview).mockRejectedValueOnce(new Error('Audit access denied'));
  render(<DiscoveryRunAudit run={run} workspaces={[]} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Audit access denied');
  expect(screen.queryByText(/Detailed API tracing was not collected/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: `Refresh audit for run ${run.id}` }));
  await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  const overview = screen.getByRole('tab', { name: 'Overview' });
  overview.focus(); fireEvent.keyDown(overview, { key: 'End' });
  expect(screen.getByRole('tab', { name: 'Inventory changes' })).toHaveFocus();
  expect(await screen.findByText(/No inventory changes were recorded/)).toBeVisible();
});
