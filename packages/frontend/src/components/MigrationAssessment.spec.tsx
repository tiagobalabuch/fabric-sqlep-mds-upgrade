import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { AssessmentAttempt } from '@rayfin-app/shared';
import { MigrationAssessment } from './MigrationAssessment';
import { initialPlan } from '@/lib/migration';

const workspaceId = '00000000-0000-0000-0000-000000000001';
const endpointId = '00000000-0000-0000-0000-000000000002';
const attempt: AssessmentAttempt = { kind: 'version', workspaceId, endpointId, requestedAt: '2026-11-16T15:00:00Z',
  observedAt: '2026-11-16T15:01:00Z', state: 'Unavailable', httpStatus: 404, requestId: 'test-reference',
  operationId: null, retryAfterSeconds: null, message: 'Full technical response retained in the trace.' };

describe('assessment status hierarchy', () => {
  it('distinguishes a failed attempt from never checked and opens the complete trace without another request', () => {
    const run = vi.fn();
    render(<MigrationAssessment kind="version" busy={false} onRun={run}
      plan={{ ...initialPlan, workspaceId, endpointId, versionAttempt: attempt, version: 'V2', versionCheckedAt: '2026-11-15T10:00:00Z' }} />);
    const status = screen.getByRole('alert');
    expect(status).toHaveTextContent('Version check unavailable');
    expect(status).toHaveTextContent('HTTP 404');
    expect(status).toHaveTextContent('Last attempt:');
    expect(within(status).getByRole('time')).toHaveAttribute('datetime', attempt.requestedAt);
    expect(screen.getByRole('region', { name: 'Endpoint version result' })).toHaveTextContent('Version: Unknown');
    expect(screen.getByText(/Previous recorded version: V2/)).toBeVisible();
    expect(screen.getByText(attempt.message)).not.toBeVisible();
    const shortcut = screen.getByRole('button', { name: 'View API trace' });
    fireEvent.click(shortcut);
    const summary = screen.getByText('API trace details', { selector: 'summary' });
    expect(summary.parentElement).toHaveAttribute('id', shortcut.getAttribute('aria-controls'));
    expect(summary.parentElement).toHaveAttribute('open');
    expect(summary).toHaveFocus();
    expect(screen.getByText(attempt.message)).toBeVisible();
    expect(screen.getByText(`GET https://api.fabric.microsoft.com/v1/workspaces/${workspaceId}/sqlEndpoints/${endpointId}/metadataSyncMigrationStatus`)).toBeVisible();
    expect(run).not.toHaveBeenCalled();
  });

  it.each([
    ['Failed', 401, 'Authentication rejected', 'Reauthenticate the app connection.'],
    ['Failed', 403, 'Access denied', 'Verify app owner access and configured permissions.'],
    ['Failed', 429, 'Request throttled', 'Honor the retry interval'],
    ['Failed', 503, 'Fabric service error', 'Fabric returned a server error.'],
    ['Failed', null, 'No API response', 'the cause is not confirmed.'],
    ['Unmapped', 200, 'Response not yet supported', 'No passing evidence was recorded.'],
  ] satisfies [AssessmentAttempt['state'], number | null, string, string][])('explains %s / HTTP %s without inventing a root cause', (state, httpStatus, title, explanation) => {
    render(<MigrationAssessment kind="version" busy={false} onRun={vi.fn()}
      plan={{ ...initialPlan, workspaceId, endpointId, versionAttempt: { ...attempt, state, httpStatus } }} />);
    expect(screen.getByRole('alert')).toHaveTextContent(title);
    expect(screen.getByRole('alert')).toHaveTextContent(explanation);
    expect(screen.getByRole('alert')).not.toHaveTextContent(/capacity is paused|token expired|Workspace Contributor/);
    expect(screen.getByRole('region', { name: 'Endpoint version result' })).toHaveTextContent('Unknown');
  });

  it('names the running version check, suppresses stale HTTP feedback, and prevents duplicate submission', () => {
    const run = vi.fn();
    render(<MigrationAssessment kind="version" busy onRun={run}
      plan={{ ...initialPlan, workspaceId, endpointId, versionAttempt: attempt }} />);
    const status = screen.getByRole('region', { name: 'Version action panel' });
    expect(status).toHaveTextContent('Checking sync version...');
    expect(status).not.toHaveTextContent('HTTP 404');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    const checking = screen.getByRole('button', { name: 'Checking version...' });
    expect(checking).toBeDisabled();
    fireEvent.click(checking);
    expect(run).not.toHaveBeenCalled();
  });

  it.each(['V1', 'V2'] as const)('presents verified %s without claiming readiness or migration completion', version => {
    render(<MigrationAssessment kind="version" busy={false} onRun={vi.fn()}
      plan={{ ...initialPlan, workspaceId, endpointId, version, versionAttempt: { ...attempt, state: 'Succeeded', httpStatus: 200 } }} />);
    expect(screen.getByRole('region', { name: 'Endpoint version result' })).toHaveTextContent(`Version: ${version}`);
    expect(screen.getByText(version === 'V2' ? 'V2 detected' : 'Legacy V1 detected')).toBeVisible();
    expect(screen.getByRole('region', { name: 'Version action panel' })).toHaveTextContent(version === 'V2' ? 'Review table outcomes.' : 'Continue with preflight');
    expect(screen.queryByText(/No migration needed|Ready for Step 2/)).not.toBeInTheDocument();
  });

  it('retains older evidence as previous data rather than presenting it as an API-verified result', () => {
    render(<MigrationAssessment kind="version" busy={false} onRun={vi.fn()}
      plan={{ ...initialPlan, workspaceId, endpointId, version: 'V2', versionEvidence: 'Legacy manual evidence' }} />);
    expect(screen.getByText('Last attempt: Never')).toBeVisible();
    expect(screen.getByRole('region', { name: 'Endpoint version result' })).toHaveTextContent('Version: Unknown');
    expect(screen.getByText(/Previous recorded version: V2/)).toBeVisible();
    expect(screen.queryByText('V2 detected')).not.toBeInTheDocument();
  });

  it('shows aggregate preflight counts and only blocker identities without inventing passing rows', () => {
    render(<MigrationAssessment kind="preflight" busy={false} onRun={vi.fn()} plan={{ ...initialPlan, workspaceId, endpointId,
      preflightAttempt: { ...attempt, kind: 'preflight', state: 'Succeeded', httpStatus: 200 },
      preflightResult: { evaluatedTableCount: 1250, eligibleTableCount: 1248, blockers: [
        { schema: 'dbo', tableName: 'LegacyAudit', correctiveAction: 'Create a supported checkpoint.' },
        { schema: 'sales', tableName: 'ArchivedOrders', correctiveAction: 'Remediate column mapping.' },
      ] } }} />);
    expect(screen.getByRole('region', { name: 'Preflight summary' })).toHaveTextContent('1250');
    expect(screen.getByRole('region', { name: 'Preflight summary' })).toHaveTextContent('1248');
    expect(screen.getByRole('table')).toHaveTextContent('dbo.LegacyAudit');
    expect(screen.getByRole('table')).toHaveTextContent('sales.ArchivedOrders');
    expect(screen.getByRole('button', { name: 'Ready: 0 tables' })).toBeVisible();
    expect(screen.getByText(/No passing table rows have been inferred/)).toBeVisible();
  });

  it('disables preflight during an uncertain upgrade without hiding its investigation guidance', () => {
    const run = vi.fn();
    render(<MigrationAssessment kind="preflight" busy={false} onRun={run}
      plan={{ ...initialPlan, workspaceId, endpointId, operation: 'Unknown' }} />);
    expect(screen.getByRole('button', { name: 'Run preflight' })).toBeDisabled();
    expect(screen.getByText(/Resolve the active or uncertain upgrade/)).toBeVisible();
  });
});
