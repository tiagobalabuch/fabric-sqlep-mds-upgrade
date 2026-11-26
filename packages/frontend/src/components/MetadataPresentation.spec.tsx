import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Identifier, RelativeTime, StatusPill } from './MetadataPresentation';
import { endpointStatus, initialPlan } from '@/lib/migration';

describe('metadata presentation', () => {
  it('keeps V1 migration-needed amber and V2 informative, reserving green for verified acceptance', () => {
    const status = { ...endpointStatus(initialPlan), version: 'V1' as const, label: 'V1 - Upgrade required' };
    const view = render(<StatusPill status={status} />);
    expect(screen.getByText('V1 - Upgrade required')).toHaveClass('text-warning');
    view.rerender(<StatusPill status={{ ...status, version: 'V2', label: 'V2 - Validation pending' }} />);
    expect(screen.getByText('V2 - Validation pending')).toHaveClass('text-primary');
    expect(screen.getByText('V2 - Validation pending')).not.toHaveClass('text-success');
    view.rerender(<StatusPill status={{ ...status, version: 'V2', label: 'V2 - Verified', verified: true }} />);
    expect(screen.getByText('V2 - Verified')).toHaveClass('text-success');
  });
  it('does not present API unavailability as a failed migration when other checks have failed', () => {
    render(<StatusPill status={{ ...endpointStatus(initialPlan), label: 'Version API unavailable' }} failed />);
    expect(screen.getByText('Version API unavailable')).toHaveClass('text-warning');
    expect(screen.getByText('Version API unavailable')).not.toHaveClass('text-destructive');
  });

  it.each([
    { label: 'Upgrade running', failed: true, tone: 'text-info' },
    { label: 'Assessment in progress', failed: true, tone: 'text-info' },
    { label: 'Loading evidence...', failed: false, tone: 'text-info' },
    { label: 'Version not verified', failed: true, tone: 'text-warning' },
    { label: 'V2 - Partial / unresolved', failed: true, tone: 'text-warning' },
  ])('preserves the meaning of $label despite older failed checks', ({ label, failed, tone }) => {
    render(<StatusPill status={{ ...endpointStatus(initialPlan), label }} failed={failed} />);
    expect(screen.getByText(label)).toHaveClass(tone);
    expect(screen.getByText(label)).not.toHaveClass('text-destructive');
  });

  it('makes a recorded failed upgrade explicit and red without turning partial completion into failure', () => {
    const status = endpointStatus({ ...initialPlan, operation: 'Failed' });
    render(<StatusPill status={status} />);
    expect(screen.getByText('Upgrade failed - remediation needed')).toHaveClass('text-destructive');
  });

  it('distinguishes a failed preflight check from an unverified API response', () => {
    const at = '2026-11-15T12:00:00Z';
    const attempt = { kind: 'preflight' as const, workspaceId: '00000000-0000-0000-0000-000000000001',
      endpointId: '00000000-0000-0000-0000-000000000002', requestedAt: at, observedAt: at,
      state: 'Failed' as const, httpStatus: 500, requestId: null, operationId: null, retryAfterSeconds: null, message: 'API check failed.' };
    const view = render(<StatusPill status={endpointStatus({ ...initialPlan, preflightAttempt: attempt }, true)} />);
    expect(screen.getByText('Preflight check failed')).toHaveClass('text-destructive');
    view.rerender(<StatusPill status={endpointStatus({ ...initialPlan, preflightAttempt: { ...attempt, state: 'Unmapped' } }, true)} />);
    expect(screen.getByText('Assessment not verified')).toHaveClass('text-warning');
  });
  it.each([[true, false], [false, false], [true, true]])('copies the complete detail identifier and reports failures (success=%s, full=%s)', async (success, full) => {
    const value = 'c3ab64c0-aab1-4d3d-8f25-0ead5586d4c1';
    const descriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const writeText = vi.fn(async () => { if (!success) throw new Error('Clipboard permission denied'); });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    try {
      const view = render(<Identifier label="endpoint ID" value={value} full={full} />);
      expect(screen.getByTitle(value)).toHaveTextContent(full ? value : 'c3ab64c0...d4c1');
      fireEvent.click(screen.getByRole('button', { name: `Copy endpoint ID ${value}` }));
      expect(writeText).toHaveBeenCalledWith(value);
      if (success) expect(await screen.findByRole('status', { name: 'endpoint ID copied' })).toHaveTextContent('Copied');
      else expect(await screen.findByRole('alert')).toHaveTextContent('Could not copy endpoint ID');
      view.rerender(<Identifier label="endpoint ID" value="another-endpoint" />);
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Copy endpoint ID another-endpoint' })).toBeVisible();
    } finally {
      if (descriptor) Object.defineProperty(navigator, 'clipboard', descriptor);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('shows a green copy confirmation for 1.5 seconds after the latest copy, then restores the control', async () => {
    vi.useFakeTimers();
    const descriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn(async () => {}) } });
    try {
      render(<Identifier label="Workspace ID" value="workspace-id" />);
      const copy = screen.getByRole('button', { name: 'Copy Workspace ID workspace-id' });
      await act(async () => fireEvent.click(copy));
      expect(screen.getByRole('status', { name: 'Workspace ID copied' })).toBeVisible();
      expect(copy).toHaveClass('text-success');
      act(() => vi.advanceTimersByTime(1000));
      await act(async () => fireEvent.click(copy));
      act(() => vi.advanceTimersByTime(1000));
      expect(screen.getByRole('status', { name: 'Workspace ID copied' })).toBeVisible();
      act(() => vi.advanceTimersByTime(500));
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
      expect(copy).not.toHaveClass('text-success');
      expect(copy).toHaveAttribute('title', 'Copy Workspace ID');
    } finally {
      vi.useRealTimers();
      if (descriptor) Object.defineProperty(navigator, 'clipboard', descriptor);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('keeps exact UTC accessible alongside relative observations and exposes invalid saved timestamps', () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-15T14:00:00Z'));
    try {
      const view = render(<RelativeTime value="2026-11-15T12:00:00Z" />);
      expect(screen.getByText('2 hours ago')).toHaveAttribute('title', '2026-11-15T12:00:00.000Z');
      expect(screen.getByText('2 hours ago')).toHaveAttribute('tabindex', '0');
      view.rerender(<RelativeTime value="invalid" />);
      expect(screen.getByRole('alert')).toHaveTextContent('Invalid timestamp');
    } finally { now.mockRestore(); }
  });
});
