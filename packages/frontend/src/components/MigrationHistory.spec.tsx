import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
const showModalDescriptor = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal');
const closeDescriptor = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'close');

describe('item evidence timeline', () => {
  beforeEach(() => {
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value: vi.fn(function (this: HTMLDialogElement) { this.open = true; }) });
    Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value: vi.fn(function (this: HTMLDialogElement) { this.open = false; }) });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    if (showModalDescriptor) Object.defineProperty(HTMLDialogElement.prototype, 'showModal', showModalDescriptor);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
    if (closeDescriptor) Object.defineProperty(HTMLDialogElement.prototype, 'close', closeDescriptor);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
  });

  it('expands individual activity evidence independently of date groups and the side panel', () => {
    render(<MigrationHistory events={events} context={context} />);
    const controls = screen.getAllByRole('button', { name: /^Activity details:/ });
    fireEvent.click(controls[0]); fireEvent.click(controls[1]);
    expect(screen.getAllByRole('region', { name: /^Inline evidence:/ })).toHaveLength(2);
    expect(screen.getByText('Original response message.')).toBeVisible();
    fireEvent.click(controls[0]);
    expect(controls[0]).toHaveAttribute('aria-expanded', 'false');
    expect(controls[1]).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByRole('region', { name: /^Inline evidence:/ })).toHaveLength(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText(/Showing 2 of 2 activities \(3 saved entries\)/)).toBeVisible();
  });

  it('shows one outcome per correlated check, keeps full details expandable, and filters without changing the saved evidence', () => {
    render(<MigrationHistory events={events} context={context} />);
    const timeline = screen.getByRole('list', { name: 'Item evidence timeline' });
    expect(within(timeline).getAllByRole('article')).toHaveLength(2);
    expect(screen.getByText('HTTP 404')).toHaveClass('text-warning');
    expect(screen.getByText(/Showing 2 of 2 activities \(3 saved entries\)/)).toBeVisible();
    expect(screen.queryByText('Original response message.')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'View evidence: Version check: Unavailable' }));
    fireEvent.click(screen.getByText('Request & trace details', { selector: 'summary' }));
    expect(screen.getByText('Original response message.')).toBeVisible();
    expect(screen.getByRole('button', { name: `Copy Recorded workspace ID ${context.workspaceId}` })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Copy Fabric request ID historic-request-id' })).toBeVisible();
    expect(screen.getByText(/GET https:\/\/api.fabric.microsoft.com/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Close evidence' }));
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
      fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'historic-request-id' } });
      fireEvent.change(screen.getByRole('combobox', { name: 'Recorded outcome' }), { target: { value: 'Unavailable' } });
      fireEvent.change(screen.getByRole('combobox', { name: 'Activity order' }), { target: { value: 'oldest' } });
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
      expect(exported.criteria).toEqual({ category: 'attention', search: 'historic-request-id', outcome: 'Unavailable', order: 'oldest', timeZone: 'UTC', includesCollapsedGroups: true });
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
    fireEvent.click(screen.getByRole('button', { name: 'View evidence: Preflight request recorded' }));
    fireEvent.click(screen.getByText('Request & trace details', { selector: 'summary' }));
    expect(screen.getByText(`GET https://api.fabric.microsoft.com/v1/operations/${operationId}`)).toBeVisible();
    expect(screen.queryByText(/POST https:/)).not.toBeInTheDocument();
  });

  it('groups UTC days with counts, preserves collapse across ordering and resets combined filters', () => {
    render(<MigrationHistory events={[
      ...events,
      { at: '2026-11-17T00:30:00+02:00', action: 'Late on UTC day', detail: 'Find original words' },
      { at: '2026-11-16T23:30:00-02:00', action: 'Next UTC day', detail: 'Other saved text' },
    ]} context={context} />);
    const previousDay = screen.getByRole('button', { name: '2026-11-16 UTC (3 activities)' });
    const nextDay = screen.getByRole('button', { name: '2026-11-17 UTC (1 activity)' });
    const titles = () => within(screen.getByRole('list', { name: 'Item evidence timeline' })).getAllByRole('heading', { level: 4 }).map(element => element.textContent);
    expect(titles()).toEqual(['Next UTC day', 'Late on UTC day', 'Version check: Unavailable', 'Migration registered']);
    fireEvent.click(previousDay);
    expect(previousDay).toHaveAttribute('aria-expanded', 'false');
    expect(titles()).toEqual(['Next UTC day']);
    fireEvent.change(screen.getByRole('combobox', { name: 'Activity order' }), { target: { value: 'oldest' } });
    expect(previousDay).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(previousDay);
    expect(titles()).toEqual(['Migration registered', 'Version check: Unavailable', 'Late on UTC day', 'Next UTC day']);
    expect(nextDay).toHaveAttribute('aria-expanded', 'true');
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search history' }), { target: { value: 'historic-request-id' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Recorded outcome' }), { target: { value: 'Unavailable' } });
    fireEvent.click(screen.getByRole('button', { name: 'Version (1)' }));
    expect(titles()).toEqual(['Version check: Unavailable']);
    expect(screen.getByText('Unavailable', { selector: 'span' })).toBeVisible();
    expect(screen.getByText('HTTP 404')).toBeVisible();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'no match' } });
    expect(screen.getByText('No activities match this filter.')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
    expect(titles()).toHaveLength(4);
    expect(screen.getByRole('searchbox')).toHaveFocus();
  });

  it('contains keyboard focus, closes with Escape or close, restores focus, and closes removed selections', () => {
    render(<MigrationHistory events={events} context={context} />);
    const opener = screen.getByRole('button', { name: 'View evidence: Version check: Unavailable' });
    opener.focus(); fireEvent.click(opener);
    const dialog = screen.getByRole('dialog', { name: 'Version check: Unavailable' });
    const close = within(dialog).getByRole('button', { name: 'Close evidence' });
    expect(HTMLDialogElement.prototype.showModal).toHaveBeenCalledOnce();
    expect(close).toHaveFocus();
    fireEvent.keyDown(close, { key: 'Tab', shiftKey: true });
    expect(within(dialog).getByText('Request & trace details', { selector: 'summary' })).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: 'Tab' });
    expect(close).toHaveFocus();
    fireEvent.click(within(dialog).getByText('Request & trace details', { selector: 'summary' }));
    fireEvent.keyDown(close, { key: 'Tab', shiftKey: true });
    expect(within(dialog).getByText('Original saved entries (2)', { selector: 'summary' })).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: 'Tab' });
    expect(close).toHaveFocus();
    fireEvent.keyDown(close, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
    fireEvent.click(opener);
    fireEvent.click(screen.getByRole('button', { name: 'Close evidence' }));
    expect(opener).toHaveFocus();
    fireEvent.click(opener);
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
    fireEvent.click(opener);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'planning' } });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('searchbox')).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('exports the exact filtered ordered set including collapsed groups while all history ignores criteria', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    try {
      render(<MigrationHistory events={[
        ...events,
        { at: '2026-11-17T00:00:00Z', action: 'Version check: Failed', detail: 'Find this saved text' },
      ]} context={context} />);
      fireEvent.click(screen.getByRole('button', { name: 'Version (2)' }));
      fireEvent.change(screen.getByRole('combobox', { name: 'Activity order' }), { target: { value: 'oldest' } });
      fireEvent.change(screen.getByRole('combobox', { name: 'Export scope' }), { target: { value: 'filtered' } });
      fireEvent.click(screen.getByRole('button', { name: '2026-11-16 UTC (1 activity)' }));
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copy evidence summary' })));
      const filtered = writeText.mock.calls[0][0];
      expect(filtered).not.toContain('Migration registered');
      expect(filtered).toContain('Full original HTTP 404 response.');
      expect(filtered.indexOf('Version check: Unavailable')).toBeLessThan(filtered.indexOf('Version check: Failed'));
      expect(filtered).toContain('order=oldest');
      fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'find this' } });
      fireEvent.change(screen.getByRole('combobox', { name: 'Recorded outcome' }), { target: { value: 'Failed' } });
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copy evidence summary' })));
      expect(writeText.mock.calls[1][0]).toContain('1 activities; 1 saved entries');
      expect(writeText.mock.calls[1][0]).not.toContain('Full original HTTP 404 response.');
      expect(writeText.mock.calls[1][0]).toContain('search="find this"; outcome=Failed');
      fireEvent.change(screen.getByRole('combobox', { name: 'Export scope' }), { target: { value: 'all' } });
      await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copy evidence summary' })));
      expect(writeText.mock.calls[2][0]).toContain('3 activities; 4 saved entries');
      expect(writeText.mock.calls[2][0]).toContain('Migration registered');
      expect(writeText.mock.calls[2][0]).toContain('search=""; outcome=all; order=newest');
    } finally {
      if (descriptor) Object.defineProperty(navigator, 'clipboard', descriptor);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });
});
