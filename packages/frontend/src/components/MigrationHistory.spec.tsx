import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MigrationHistory } from './MigrationHistory';
import type { MigrationEvent } from '@/lib/migration';
import type { AssessmentAttempt } from '@rayfin-app/shared';

const context = { name: 'AdventureWorks', kind: 'endpoint' as const, workspaceId: '00000000-0000-0000-0000-000000000001', endpointId: '00000000-0000-0000-0000-000000000002' };
const at = '2026-11-16T18:50:00Z';
const attempt: AssessmentAttempt = { kind: 'version', workspaceId: context.workspaceId, endpointId: context.endpointId, state: 'Unknown',
  requestedAt: at, observedAt: at, httpStatus: null, requestId: null, operationId: null, retryAfterSeconds: null, message: 'Request prepared.' };
const events: MigrationEvent[] = [
  { at: '2026-11-16T17:00:00Z', action: 'Migration registered', detail: 'Planning is not API verification.' },
  { at, action: 'Version API check requested', detail: 'Recorded request metadata.', assessment: { correlationId: '00000000-0000-0000-0000-000000000003', phase: 'request', attempt } },
  { at, action: 'Version check: Unavailable', detail: 'Full original HTTP 404 response.', assessment: { correlationId: '00000000-0000-0000-0000-000000000003',
    phase: 'result', attempt: { ...attempt, state: 'Unavailable', httpStatus: 404, requestId: 'historic-request-id', message: 'Original response message.' } } },
];

describe('item evidence timeline', () => {
  it('shows one outcome per correlated check, keeps full details expandable, and filters without changing the saved evidence', () => {
    render(<MigrationHistory events={events} context={context} />);
    const timeline = screen.getByRole('list', { name: 'Item evidence timeline' });
    expect(within(timeline).getAllByRole('article')).toHaveLength(2);
    expect(screen.getByText('HTTP 404')).toHaveClass('text-warning');
    expect(screen.getByText(/Showing 2 of 2 activities \(3 saved entries\)/)).toBeVisible();
    expect(screen.getByText('Original response message.')).not.toBeVisible();
    fireEvent.click(screen.getByText('Request & trace details', { selector: 'summary' }));
    expect(screen.getByText('Original response message.')).toBeVisible();
    expect(screen.getByRole('button', { name: `Copy Recorded workspace ID ${context.workspaceId}` })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Copy Fabric request ID historic-request-id' })).toBeVisible();
    expect(screen.getByText(/GET https:\/\/api.fabric.microsoft.com/)).toBeVisible();
    const milestones = screen.getByRole('button', { name: 'Milestones (1)' });
    milestones.focus(); fireEvent.click(milestones);
    expect(milestones).toHaveFocus();
    expect(milestones).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('heading', { name: 'Version check: Unavailable' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Preflight (0)' }));
    expect(screen.getByText('No activities match this filter.')).toBeVisible();
    expect(events).toHaveLength(3);
  });

  it('copies the explicitly selected export scope and surfaces clipboard failure', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    try {
      render(<MigrationHistory events={events} context={context} />);
      fireEvent.click(screen.getByRole('button', { name: 'Milestones (1)' }));
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copy evidence summary' })));
      expect(writeText.mock.calls[0][0]).toContain('Full original HTTP 404 response.');
      fireEvent.change(screen.getByRole('combobox', { name: 'Export scope' }), { target: { value: 'filtered' } });
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copy evidence summary' })));
      expect(writeText.mock.calls[1][0]).toContain('Migration registered');
      expect(writeText.mock.calls[1][0]).not.toContain('HTTP 404');
      expect(screen.getByText('Copied filtered activities (Milestones): 1 activity.')).toBeVisible();
      writeText.mockRejectedValueOnce(new Error('Clipboard denied'));
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copy evidence summary' })));
      expect(screen.getByRole('alert')).toHaveTextContent('Could not copy evidence. Clipboard denied');
    } finally {
      if (descriptor) Object.defineProperty(navigator, 'clipboard', descriptor);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('downloads JSON containing scoped original evidence and full target IDs', async () => {
    const create = vi.fn<(blob: Blob) => string>().mockReturnValue('blob:history-evidence');
    const revoke = vi.fn();
    const createDescriptor = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
    const revokeDescriptor = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: create });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revoke });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    try {
      render(<MigrationHistory events={events} context={context} />);
      fireEvent.click(screen.getByRole('button', { name: 'Needs attention (1)' }));
      fireEvent.change(screen.getByRole('combobox', { name: 'Export scope' }), { target: { value: 'filtered' } });
      fireEvent.click(screen.getByRole('button', { name: 'Download JSON' }));
      const contents = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsText(create.mock.calls[0][0]);
      });
      const exported = JSON.parse(contents);
      expect(exported.scope).toEqual({ selection: 'filtered', filter: 'attention' });
      expect(exported.savedEntryCount).toBe(2);
      expect(exported.item.endpointId).toBe(context.endpointId);
      expect(exported.activities[0].savedEntries[1].assessment.attempt.requestId).toBe('historic-request-id');
      expect(click).toHaveBeenCalledOnce();
      click.mockImplementationOnce(() => { throw new Error('Download blocked'); });
      fireEvent.click(screen.getByRole('button', { name: 'Download JSON' }));
      expect(screen.getByRole('alert')).toHaveTextContent('Could not export evidence. Download blocked');
    } finally {
      await new Promise(resolve => setTimeout(resolve, 0));
      click.mockRestore();
      if (createDescriptor) Object.defineProperty(URL, 'createObjectURL', createDescriptor); else Reflect.deleteProperty(URL, 'createObjectURL');
      if (revokeDescriptor) Object.defineProperty(URL, 'revokeObjectURL', revokeDescriptor); else Reflect.deleteProperty(URL, 'revokeObjectURL');
    }
  });

  it('keeps legacy duplicate timestamps separate and identifies a missing result without a running spinner', () => {
    render(<MigrationHistory events={events.slice(1).map(({ at, action, detail }) => ({ at, action, detail }))} context={context} />);
    expect(screen.getByRole('list', { name: 'Item evidence timeline' })).toHaveTextContent('No outcome recorded');
    expect(screen.getAllByRole('article')).toHaveLength(2);
    expect(screen.getByText(/does not prove an operation is running/)).toBeVisible();
    expect(screen.queryByText('Checking sync version...')).not.toBeInTheDocument();
  });

  it('identifies recorded progress as a GET operation reference, never a repeated preflight submission', () => {
    const operationId = '00000000-0000-0000-0000-000000000005';
    render(<MigrationHistory events={[{
      ...events[1], action: 'Assessment progress requested',
      assessment: { ...events[1].assessment!, attempt: { ...attempt, kind: 'preflight', operationId } },
    }]} context={context} />);
    fireEvent.click(screen.getByText('Request & trace details', { selector: 'summary' }));
    expect(screen.getByText(`GET https://api.fabric.microsoft.com/v1/operations/${operationId}`)).toBeVisible();
    expect(screen.queryByText(/POST https:/)).not.toBeInTheDocument();
  });
});
