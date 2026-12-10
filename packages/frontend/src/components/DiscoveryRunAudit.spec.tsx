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
  expect(await screen.findByText(/Detailed collection audit is unavailable/)).toBeVisible();
  expect(screen.getByText('App owner')).not.toBeVisible();
  expect(screen.getByText('24 / 24')).toBeVisible();
  fireEvent.click(screen.getByRole('tab', { name: 'API calls' }));
  expect(await screen.findByText(/Detailed API tracing is unavailable/)).toBeVisible();
  expect(screen.queryByRole('combobox', { name: 'API attempt filter' })).not.toBeInTheDocument();
  expect(screen.queryByRole('textbox', { name: 'Search run audit' })).not.toBeInTheDocument();
  expect(screen.queryByText(/Select All/)).not.toBeInTheDocument();
  expect(screen.queryByText('0 attempts shown')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', { name: 'Inventory changes' }));
  expect(await screen.findByText(/Detailed inventory-change history is unavailable/)).toBeVisible();
  expect(screen.queryByRole('textbox', { name: 'Search run audit' })).not.toBeInTheDocument();
});
it('defaults to all recorded calls, preserves unconfirmed attempts and pages server-side', async () => {
  const api: ParsedDiscoveryEvent = { ...event, kind: 'api', stage: 'workspaces', action: 'request-started', severity: 'warning',
    title: 'GET /workspaces', details: { message: 'Dispatch and outcome are unconfirmed.', phase: 'request', method: 'GET', path: '/workspaces', page: 1, attempt: 1 } };
  vi.mocked(listDiscoveryEventPage).mockResolvedValue({ items: [api], hasNextPage: true, endCursor: 'next' });
  render(<DiscoveryRunAudit run={run} workspaces={[]} />);
  fireEvent.click(screen.getByRole('tab', { name: /^API calls/ }));
  expect(await screen.findByText('Unconfirmed')).toBeVisible();
  expect(listDiscoveryEventPage).toHaveBeenCalledWith({ runId: run.id, view: 'api' });
  expect(screen.getByRole('combobox', { name: 'API attempt filter' })).toHaveValue('all');
  fireEvent.click(screen.getByText('GET /v1/workspaces'));
  expect(screen.getByText('Dispatch and outcome are unconfirmed.')).toBeVisible();
  expect(screen.queryByText('HTTP 200')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  await waitFor(() => expect(listDiscoveryEventPage).toHaveBeenLastCalledWith(expect.objectContaining({ view: 'api' }), 'next'));
  fireEvent.change(screen.getByRole('combobox', { name: 'API attempt filter' }), { target: { value: 'attention' } });
  await waitFor(() => expect(listDiscoveryEventPage).toHaveBeenLastCalledWith(expect.objectContaining({ attention: true }), undefined));
});
it('shows actionable failures, refreshes explicitly and navigates detail views with the keyboard', async () => {
  vi.mocked(loadDiscoveryAuditOverview).mockRejectedValueOnce(new Error('Audit access denied'));
  render(<DiscoveryRunAudit run={run} workspaces={[]} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Audit access denied');
  expect(screen.queryByText(/Detailed collection audit is unavailable/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: `Refresh audit for run ${run.id}` }));
  await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  const overview = screen.getByRole('tab', { name: 'Overview' });
  overview.focus(); fireEvent.keyDown(overview, { key: 'End' });
  expect(screen.getByRole('tab', { name: 'Inventory changes' })).toHaveFocus();
  expect(await screen.findByText(/inventory save is unconfirmed/)).toBeVisible();
});

it('shows actual recorded API attempts even when overview lifecycle markers are absent', async () => {
  vi.mocked(loadDiscoveryAuditOverview).mockResolvedValue([]);
  vi.mocked(listDiscoveryEventPage).mockImplementation(async filter => ({ items: filter.view === 'api' ? [{
    ...event, kind: 'api', stage: 'domains', action: 'response-recorded', title: 'GET /domains',
    details: { message: 'Response received', method: 'GET', path: '/domains', phase: 'result', httpStatus: 200, durationMs: 120, page: 1, attempt: 1 },
  }] : [], hasNextPage: false }));
  render(<DiscoveryRunAudit run={run} workspaces={[]} />);
  fireEvent.click(screen.getByRole('tab', { name: /^API calls/ }));
  expect(await screen.findByText('GET /v1/domains')).toBeVisible();
  expect(screen.getByText('HTTP 200')).toBeVisible();
  expect(screen.queryByText(/Detailed API tracing is unavailable/)).not.toBeInTheDocument();
});

it('keeps filters available for no matches without displaying sampled tab counts', async () => {
  vi.mocked(listDiscoveryEventPage).mockImplementation(async filter => ({
    items: filter.query || filter.view !== 'changes' ? [] : [{ ...event, kind: 'change', stage: 'inventory', action: 'changed',
      details: { message: 'Name changed', change: 'changed', resourceKind: 'workspace' } }],
    hasNextPage: filter.view === 'changes' && !filter.query, endCursor: filter.query ? undefined : 'more',
  }));
  render(<DiscoveryRunAudit run={run} workspaces={[]} />);
  fireEvent.click(screen.getByRole('tab', { name: /^Inventory changes/ }));
  const search = await screen.findByRole('textbox', { name: 'Search run audit' });
  expect(screen.getByRole('tab', { name: 'Inventory changes' })).toHaveTextContent(/^Inventory changes$/);
  fireEvent.change(search, { target: { value: 'missing' } });
  expect(await screen.findByText('No recorded changes match these filters.')).toBeVisible();
  expect(search).toBeVisible();
  expect(screen.queryByText(/Detailed inventory-change history is unavailable/)).not.toBeInTheDocument();
});

it('keeps read failures distinct from unavailable or empty API history', async () => {
  vi.mocked(listDiscoveryEventPage).mockImplementation(async filter => {
    if (filter.view === 'api') throw new Error('Request history denied');
    return { items: [], hasNextPage: false };
  });
  render(<DiscoveryRunAudit run={run} workspaces={[]} />);
  fireEvent.click(screen.getByRole('tab', { name: 'API calls' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Request history denied');
  expect(screen.queryByText(/Detailed API tracing is unavailable|No API attempts were recorded/)).not.toBeInTheDocument();
});

it('shows compact key events without hiding warning explanations or useful identifiers', async () => {
  const warning = { ...event, correlationId: 'distinct-invocation', owner_id: 'other-actor', severity: 'warning' as const, title: 'Domain lookup incomplete',
    details: { message: 'Domain metadata could not be collected.' } };
  vi.mocked(listDiscoveryEventPage).mockImplementation(async filter => ({
    items: filter.view === 'activity' ? [warning] : [], hasNextPage: false,
  }));
  render(<DiscoveryRunAudit run={run} workspaces={[]} />);
  fireEvent.click(screen.getByRole('tab', { name: /^Activity/ }));
  expect(await screen.findByText(warning.details.message)).toBeVisible();
  expect(screen.getByRole('combobox', { name: 'Activity event filter' })).toHaveValue('key');
  await waitFor(() => expect(listDiscoveryEventPage).toHaveBeenLastCalledWith(expect.objectContaining({ view: 'activity', keyEvents: true }), undefined));
  fireEvent.click(screen.getByText(warning.title));
  expect(screen.getByText('Correlation ID')).toBeVisible();
  expect(screen.getByText('Recorded by')).toBeVisible();
  fireEvent.change(screen.getByRole('combobox', { name: 'Activity event filter' }), { target: { value: 'all' } });
  expect(screen.getByRole('combobox', { name: 'Activity event filter' })).toHaveValue('all');
  await waitFor(() => expect(listDiscoveryEventPage).toHaveBeenCalledWith({ runId: run.id, view: 'activity' }));
});

it('does not equate an unchanged workspace snapshot with missing legacy events', async () => {
  vi.mocked(loadDiscoveryAuditOverview).mockResolvedValue([event, { ...event, id: 'save', action: 'inventory-saved' }]);
  render(<DiscoveryRunAudit run={{ ...run, workspaceCount: 1, unchanged: 1 }} workspaces={[]} />);
  fireEvent.click(screen.getByRole('tab', { name: 'Inventory changes' }));
  expect(await screen.findByText(/No resource changes recorded/)).toBeVisible();
  expect(screen.queryByText(/Detailed inventory-change history is unavailable/)).not.toBeInTheDocument();
});

it('shows full event identifiers and contextual endpoint counts inside expanded activity', async () => {
  const workspaceId = '12345678-1234-1234-1234-123456789012';
  const correlationId = '87654321-4321-4321-4321-210987654321';
  vi.mocked(listDiscoveryEventPage).mockImplementation(async filter => ({
    items: filter.view === 'activity' ? [{ ...event, stage: 'endpoints', action: 'workspace-completed', workspaceId, correlationId,
      title: 'Workspace result', details: { message: 'Endpoint discovery completed.', returnedCount: 9, retainedCount: 8, excludedCount: 1 } }] : [],
    hasNextPage: false,
  }));
  render(<DiscoveryRunAudit run={run} workspaces={[]} />);
  fireEvent.click(screen.getByRole('tab', { name: 'Activity' }));
  fireEvent.click(await screen.findByText('Workspace result'));
  expect(screen.getByText(workspaceId, { exact: true })).toBeVisible();
  expect(screen.getByText(correlationId, { exact: true })).toBeVisible();
  expect(screen.getByRole('button', { name: `Copy event workspace ID ${workspaceId}` })).toBeVisible();
  expect(screen.getByText('Endpoints returned').nextElementSibling).toHaveTextContent('9');
  expect(screen.getByText('Endpoints retained').nextElementSibling).toHaveTextContent('8');
  expect(screen.getByText('Staging endpoints excluded').nextElementSibling).toHaveTextContent('1');
});

it('labels saved workspace counts without presenting them as endpoint counts', async () => {
  vi.mocked(listDiscoveryEventPage).mockImplementation(async filter => ({
    items: filter.view === 'activity' ? [{ ...event, stage: 'inventory', action: 'inventory-saved', title: 'Inventory saved',
      details: { message: 'Saved', retainedCount: 17 } }] : [], hasNextPage: false,
  }));
  render(<DiscoveryRunAudit run={run} workspaces={[]} />);
  fireEvent.click(screen.getByRole('tab', { name: 'Activity' }));
  fireEvent.click(await screen.findByText('Inventory saved'));
  expect(screen.getByText('Workspaces saved').nextElementSibling).toHaveTextContent('17');
  expect(screen.queryByText('Endpoints retained')).not.toBeInTheDocument();
});

it('keeps coverage and technical evidence closed and omits embedded documentation', async () => {
  vi.mocked(loadDiscoveryAuditOverview).mockResolvedValue([event, { ...event, id: 'coverage', kind: 'coverage',
    action: 'collection-completed', details: { message: 'Collected', coverage: {
      workspacesReturned: 26, personalExcluded: 0, outsideScope: 0, eligibleWorkspaces: 26, checkedWorkspaces: 26,
      workspacesWithEndpoints: 16, emptyWorkspaces: 8, filteredOnlyWorkspaces: 2, failedWorkspaces: 0,
      endpointsReturned: 48, endpointsExcluded: 3,
    } } }, { ...event, id: 'save', action: 'inventory-saved' }]);
  render(<DiscoveryRunAudit run={{ ...run, message: 'Original outcome evidence' }} workspaces={[]} />);
  const breakdown = await screen.findByText('Collection breakdown');
  expect(breakdown.closest('details')).not.toHaveAttribute('open');
  expect(screen.getByText('Technical run details').closest('details')).not.toHaveAttribute('open');
  expect(screen.getByText('Original outcome evidence')).not.toBeVisible();
  expect(screen.getByText('Confirmed')).toBeVisible();
  expect(screen.queryByText(/Evidence and timing limitations|How coverage is counted/)).not.toBeInTheDocument();
  fireEvent.click(breakdown);
  expect(screen.getByText('Staging endpoints excluded')).toBeVisible();
  fireEvent.click(screen.getByText('Technical run details'));
  expect(screen.getByRole('button', { name: `Copy discovery run ID ${run.id}` })).toBeVisible();
  expect(screen.getByText('Original outcome evidence')).toBeVisible();
});

it('uses compact API routes while retaining the actual saved URL, page and request evidence', async () => {
  const workspaceId = '12345678-1234-1234-1234-123456789012';
  const path = `/workspaces/${workspaceId}/sqlEndpoints?recursive=true`;
  vi.mocked(listDiscoveryEventPage).mockImplementation(async filter => ({
    items: filter.view === 'api' ? [{ ...event, kind: 'api', stage: 'endpoints', title: `GET ${path}`, workspaceId,
      details: { message: 'Response received', method: 'GET', path, phase: 'result', httpStatus: 200, durationMs: 440, page: 2, attempt: 1, requestId: 'fabric-request' } }] : [],
    hasNextPage: false,
  }));
  render(<DiscoveryRunAudit run={run} workspaces={[]} />);
  fireEvent.click(screen.getByRole('tab', { name: 'API calls' }));
  const route = await screen.findByText('GET /v1/workspaces/{id}/sqlEndpoints?recursive=true');
  expect(route).toBeVisible();
  expect(screen.getByText(`https://api.fabric.microsoft.com/v1${path}`)).not.toBeVisible();
  expect(screen.getByText('440 ms')).toBeVisible();
  fireEvent.click(route);
  expect(screen.getByText(`https://api.fabric.microsoft.com/v1${path}`)).toBeVisible();
  expect(screen.getByText('fabric-request')).toBeVisible();
  expect(screen.getByText('Page')).toBeVisible();
  expect(screen.queryByText('Response received')).not.toBeInTheDocument();
});

it('does not declare history unavailable when an empty page has a continuation', async () => {
  vi.mocked(listDiscoveryEventPage).mockImplementation(async (filter, cursor) => ({
    items: cursor ? [{ ...event, kind: 'api', title: 'GET /domains', stage: 'domains',
      details: { message: 'Response received', method: 'GET', path: '/domains', phase: 'result', httpStatus: 200 } }] : [],
    hasNextPage: filter.view === 'api' && !cursor, endCursor: cursor ? undefined : 'next',
  }));
  render(<DiscoveryRunAudit run={run} workspaces={[]} />);
  fireEvent.click(screen.getByRole('tab', { name: 'API calls' }));
  expect(await screen.findByText(/No records on this page/)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  expect(await screen.findByText('GET /v1/domains')).toBeVisible();
  expect(screen.queryByText(/Detailed API tracing is unavailable/)).not.toBeInTheDocument();
});
