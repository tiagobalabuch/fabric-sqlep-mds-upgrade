import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { AssessmentAttempt } from '@rayfin-app/shared';
import { initialPlan } from '@/lib/migration';
import { MigrationApiTrace } from './MigrationApiTrace';

const plan = { ...initialPlan, workspaceId: '00000000-0000-0000-0000-000000000001',
  endpointId: '00000000-0000-0000-0000-000000000002' };
const attempt: AssessmentAttempt = { kind: 'upgrade', workspaceId: plan.workspaceId, endpointId: plan.endpointId,
  operationId: '00000000-0000-0000-0000-000000000003', requestedAt: '2026-11-27T12:36:40Z', observedAt: '2026-11-27T12:38:18Z',
  state: 'Succeeded', httpStatus: 200, requestId: null, retryAfterSeconds: null, message: 'Results received.' };

describe('compact API diagnostics', () => {
  it('hides absent optional telemetry and duplicate context while preserving elapsed evidence, zero retry and standalone targets', () => {
    const view = render(<MigrationApiTrace plan={plan} kind="upgrade" attempt={attempt} contextVisible />);
    fireEvent.click(screen.getByText('API trace details', { selector: 'summary' }));
    expect(screen.queryByText('Request ID (last observation)')).not.toBeInTheDocument();
    expect(screen.queryByText('Retry-After (seconds)')).not.toBeInTheDocument();
    expect(screen.queryByText('Workspace ID')).not.toBeInTheDocument();
    expect(screen.queryByText('Endpoint ID')).not.toBeInTheDocument();
    expect(screen.getByText('Result received after: 1m 38s')).toBeVisible();
    expect(screen.getByText(/HTTP status and request ID describe/)).not.toBeVisible();
    fireEvent.click(screen.getByText('About this trace', { selector: 'summary' }));
    expect(screen.getByText(/not server execution duration/)).toBeVisible();
    view.rerender(<MigrationApiTrace plan={plan} kind="upgrade" attempt={{ ...attempt, state: 'Pending', retryAfterSeconds: 0 }} />);
    expect(screen.getByText('Observed elapsed: 1m 38s')).toBeVisible();
    expect(screen.getByText('Retry-After (seconds)').nextElementSibling).toHaveTextContent('0');
    expect(screen.getByText('Workspace ID').nextElementSibling).toHaveTextContent(plan.workspaceId);
  });

  it('keeps missing operation references and mismatched request targets actionable rather than hiding them', () => {
    render(<MigrationApiTrace plan={plan} kind="upgrade" attempt={{ ...attempt, state: 'Pending', operationId: null,
      workspaceId: '00000000-0000-0000-0000-000000000004' }} contextVisible />);
    expect(screen.getByRole('alert')).toHaveTextContent('request target differs');
    expect(screen.getByText(/No operation ID returned. Automatic tracking is unavailable/)).toBeVisible();
    const summary = screen.getByText('API trace details', { selector: 'summary' });
    expect(summary.parentElement).not.toHaveAttribute('open');
    expect(summary).toHaveTextContent('upgradeMetadataSync');
    expect(summary).toHaveTextContent('Pending · Last HTTP: 200');
    fireEvent.click(summary);
    expect(screen.getByText('Workspace ID').nextElementSibling).toHaveTextContent('00000000-0000-0000-0000-000000000004');
    expect(screen.queryByText('Endpoint ID')).not.toBeInTheDocument();
  });

  it('copies the exact result URL and operation ID without folding method labels into the URL', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    try {
      render(<MigrationApiTrace plan={plan} kind="upgrade" attempt={attempt} contextVisible />);
      fireEvent.click(screen.getByText('API trace details', { selector: 'summary' }));
      const url = `https://api.fabric.microsoft.com/v1/operations/${attempt.operationId}/result`;
      expect(screen.getByLabelText(`GET ${url}`)).toBeVisible();
      await act(async () => fireEvent.click(screen.getByRole('button', { name: `Copy Operation result API URL ${url}` })));
      expect(writeText).toHaveBeenLastCalledWith(url);
      expect(screen.getByRole('status', { name: 'Operation result API URL copied' })).toBeVisible();
      await act(async () => fireEvent.click(screen.getByRole('button', { name: `Copy Operation ID ${attempt.operationId}` })));
      expect(writeText).toHaveBeenLastCalledWith(attempt.operationId);
    } finally {
      if (descriptor) Object.defineProperty(navigator, 'clipboard', descriptor);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });
});
