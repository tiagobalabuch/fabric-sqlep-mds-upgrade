import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { AssessmentAttempt } from '@rayfin-app/shared';
import { AssessmentAction, MigrationAssessment } from './MigrationAssessment';
import { initialPlan } from '@/lib/migration';

const workspaceId = '00000000-0000-0000-0000-000000000001';
const endpointId = '00000000-0000-0000-0000-000000000002';
const attempt: AssessmentAttempt = { kind: 'version', workspaceId, endpointId, requestedAt: '2026-11-16T15:00:00Z',
  observedAt: '2026-11-16T15:01:00Z', state: 'Unavailable', httpStatus: 404, requestId: 'test-reference',
  operationId: null, retryAfterSeconds: null, message: 'Full technical response retained in the trace.' };

describe('assessment status hierarchy', () => {
  it('allows a direct preflight retry without an operation ID but still requires valid target IDs', () => {
    const run = vi.fn();
    const view = render(<AssessmentAction kind="preflight" busy={false} onRun={run}
      plan={{ ...initialPlan, workspaceId, endpointId, preflightAttempt: { ...attempt, kind: 'preflight', state: 'Unknown' } }} />);
    const button = screen.getByRole('button', { name: 'Run preflight' });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    expect(run).toHaveBeenCalledExactlyOnceWith('preflight', undefined);
    view.rerender(<AssessmentAction kind="preflight" busy={false} onRun={run} plan={initialPlan} />);
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription('Collect workspace and endpoint IDs in inventory first.');
    expect(screen.getByText('Collect workspace and endpoint IDs in inventory first.')).toBeVisible();
  });

  it.each(['Pending', 'Unknown', 'Unmapped'] as const)('shows one concise %s preflight message and one retry in Next action', state => {
    const onRun = vi.fn();
    render(<MigrationAssessment kind="preflight" busy={false} onRun={onRun}
      plan={{ ...initialPlan, workspaceId, endpointId, preflightAttempt: { ...attempt, kind: 'preflight', state } }} />);
    expect(screen.getByRole('alert')).toHaveTextContent("Preflight couldn't be trackedYou can run it again.");
    const next = screen.getByRole('region', { name: 'Next migration action' });
    const retry = within(next).getByRole('button', { name: 'Run preflight' });
    expect(retry).toBeEnabled();
    expect(within(next).getAllByRole('button')).toHaveLength(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText(/No operation ID was saved/)).not.toBeVisible();
    fireEvent.click(retry);
    expect(onRun).toHaveBeenCalledExactlyOnceWith('preflight', undefined);
  });

  it('keeps unknown upgrades without an operation ID blocked rather than offering another submission', () => {
    const onRun = vi.fn();
    render(<AssessmentAction kind="upgrade" busy={false} onRun={onRun}
      plan={{ ...initialPlan, workspaceId, endpointId, upgradeAttempt: { ...attempt, kind: 'upgrade', state: 'Unknown' } }} />);
    expect(screen.getByRole('button', { name: 'Upgrade endpoint' })).toBeDisabled();
    expect(screen.getByText(/No operation ID is available/)).toBeVisible();
    expect(onRun).not.toHaveBeenCalled();
  });

  it('distinguishes a failed attempt from never checked and exposes one complete trace disclosure without another request', () => {
    const run = vi.fn();
    render(<MigrationAssessment kind="version" busy={false} onRun={run}
      plan={{ ...initialPlan, workspaceId, endpointId, versionAttempt: attempt, version: 'V2', versionCheckedAt: '2026-11-15T10:00:00Z' }} />);
    const status = screen.getByRole('alert');
    expect(status).toHaveTextContent('Version check unavailable');
    expect(status).not.toHaveTextContent(/HTTP|Last attempt/);
    expect(within(status).queryByRole('time')).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Endpoint version result' })).toHaveTextContent('Version not confirmed');
    expect(screen.getByText(/Previous recorded version: V2/)).toBeVisible();
    expect(screen.getByText(attempt.message)).not.toBeVisible();
    expect(screen.queryByRole('button', { name: 'View API trace' })).not.toBeInTheDocument();
    const summary = screen.getByText('API trace details', { selector: 'summary' });
    fireEvent.click(summary);
    expect(summary.parentElement).toHaveAttribute('open');
    expect(screen.getByText(attempt.message)).toBeVisible();
    expect(screen.getByText('HTTP status (last observation)').nextElementSibling).toHaveTextContent('404');
    expect(screen.getByText('Requested').nextElementSibling?.querySelector('time')).toHaveAttribute('datetime', attempt.requestedAt);
    expect(screen.getByLabelText(`GET https://api.fabric.microsoft.com/v1/workspaces/${workspaceId}/sqlEndpoints/${endpointId}/metadataSyncMigrationStatus`)).toBeVisible();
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
    expect(screen.getByRole('region', { name: 'Endpoint version result' })).toHaveTextContent('Version not confirmed');
  });

  it('shows the failed Fabric operation error and owner remediation without opening the API trace', () => {
    const run = vi.fn();
    const failure = { ...attempt, kind: 'preflight' as const, state: 'Failed' as const, httpStatus: 200,
      operationId: '00000000-0000-0000-0000-000000000003',
      message: 'The assessment operation failed. AdalRefreshTokenException: The Microsoft Entra ID token needs to be refreshed. Have the warehouse owner log in again. If unavailable, use the takeover feature. Fabric marked this error as non-retriable. Resolve the cause before submitting another request.' };
    render(<MigrationAssessment kind="preflight" busy={false} onRun={run}
      plan={{ ...initialPlan, workspaceId, endpointId, preflightAttempt: failure }} />);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Assessment operation failed');
    expect(alert).toHaveTextContent('AdalRefreshTokenException');
    expect(alert).toHaveTextContent('Have the warehouse owner log in again.');
    expect(alert).toHaveTextContent('takeover feature');
    expect(alert).toHaveTextContent('non-retriable');
    const trace = screen.getByText('API trace details', { selector: 'summary' });
    expect(trace.parentElement).not.toHaveAttribute('open');
    fireEvent.click(trace);
    expect(screen.getByText('Result details').nextElementSibling).toHaveTextContent(failure.message);
    expect(screen.getByText('HTTP status (last observation)').nextElementSibling).toHaveTextContent('200');
    expect(screen.getByText('Result state').nextElementSibling).toHaveTextContent('Failed');
    expect(run).not.toHaveBeenCalled();
  });

  it('shows a service error without claiming Fabric returned the Functions HTTP status', () => {
    render(<MigrationAssessment kind="preflight" busy={false} onRun={vi.fn()}
      plan={{ ...initialPlan, workspaceId, endpointId, preflightAttempt: { ...attempt, kind: 'preflight',
        state: 'Unknown', httpStatus: null, message: 'Functions invocation failed (HTTP 502). The Functions host is unavailable. This is not a Fabric operation-state response.' } }} />);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Assessment service error');
    expect(alert).toHaveTextContent('Functions invocation failed (HTTP 502)');
    expect(alert).not.toHaveTextContent('You can run it again');
    expect(screen.getByText('HTTP status (last observation)').nextElementSibling).toHaveTextContent('No response');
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
    const onRun = vi.fn(), onPreflight = vi.fn(), onValidate = vi.fn();
    render(<MigrationAssessment kind="version" busy={false} onRun={onRun} onPreflight={onPreflight} onValidate={onValidate}
      plan={{ ...initialPlan, workspaceId, endpointId, version, versionAttempt: { ...attempt, state: 'Succeeded', httpStatus: 200 } }} />);
    expect(screen.getByRole('region', { name: 'Endpoint version result' })).toHaveTextContent(`Version: ${version}`);
    expect(screen.getByText(version === 'V2' ? 'V2 detected' : 'Legacy V1 detected')).toBeVisible();
    const panel = screen.getByRole('region', { name: 'Version action panel' });
    expect(panel).not.toHaveTextContent(/HTTP 200|Last attempt|Preflight checks table readiness|V2 alone is not migration acceptance/);
    expect(within(panel).queryByRole('time')).not.toBeInTheDocument();
    const continuation = within(panel).getByRole('button', { name: version === 'V1' ? 'Continue to preflight' : 'Review results' });
    expect(continuation).toHaveClass('bg-primary');
    expect(within(panel).getByRole('button', { name: 'Recheck version' })).toBeVisible();
    expect(panel).toHaveClass(version === 'V1' ? 'bg-card' : 'bg-success-background/40');
    expect(within(screen.getByRole('region', { name: 'Endpoint version result' })).getByText(`Version: ${version}`)).toHaveClass(version === 'V1' ? 'text-warning' : 'text-success');
    expect(screen.queryByText(/No migration needed|Ready for Step 2/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Recheck version' })).not.toHaveClass('bg-primary');
    fireEvent.click(continuation);
    expect(version === 'V1' ? onPreflight : onValidate).toHaveBeenCalledOnce();
    expect(version === 'V1' ? onValidate : onPreflight).not.toHaveBeenCalled();
    expect(onRun).not.toHaveBeenCalled();
  });

  it('promotes eligible preflight continuation while preserving explicit upgrade submission and blocker review', () => {
    const at = new Date(Date.now() - 1000).toISOString();
    const successful = { ...attempt, state: 'Succeeded' as const, httpStatus: 200, requestedAt: at, observedAt: at };
    const plan = { ...initialPlan, workspaceId, endpointId, version: 'V1' as const, versionCheckedAt: at, versionEvidence: 'Version API',
      versionAttempt: successful, preflightAttempt: { ...successful, kind: 'preflight' as const }, preflightAt: at, preflightEvidence: 'Preflight API',
      preflightResult: { evaluatedTableCount: 16, eligibleTableCount: 16, blockers: [] } };
    const onRun = vi.fn(), onUpgrade = vi.fn();
    const view = render(<MigrationAssessment plan={plan} kind="preflight" busy={false} onRun={onRun} onUpgrade={onUpgrade} />);
    expect(within(screen.getByRole('region', { name: 'Preflight summary' })).getByRole('button', { name: 'Review upgrade' })).toHaveClass('bg-primary');
    expect(screen.getByRole('region', { name: 'Preflight summary' })).not.toHaveTextContent(/no upgrade is submitted|evaluated tables are eligible/);
    expect(screen.getByRole('button', { name: 'Rerun preflight' })).not.toHaveClass('bg-primary');
    fireEvent.click(screen.getByRole('button', { name: 'Review upgrade' }));
    expect(onUpgrade).toHaveBeenCalledOnce();
    expect(onRun).not.toHaveBeenCalled();
    HTMLElement.prototype.scrollIntoView = vi.fn();
    view.rerender(<MigrationAssessment plan={{ ...plan, preflightResult: { evaluatedTableCount: 16, eligibleTableCount: 15,
      blockers: [{ schema: 'dbo', tableName: 'Blocked', correctiveAction: 'Create a supported checkpoint.' }] } }} kind="preflight" busy={false} onRun={onRun} onUpgrade={onUpgrade} />);
    expect(screen.queryByRole('button', { name: 'Review upgrade' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Review blockers' }));
    expect(screen.getByLabelText('Preflight blockers')).toHaveFocus();
    expect(onRun).not.toHaveBeenCalled();
    expect(onUpgrade).toHaveBeenCalledOnce();
  });

  it('does not restart preflight from a saved pre-upgrade version check when an upgrade result already exists', () => {
    const onRun = vi.fn(), onResults = vi.fn(), onPreflight = vi.fn();
    render(<MigrationAssessment kind="version" busy={false} onRun={onRun} onResults={onResults} onPreflight={onPreflight}
      plan={{ ...initialPlan, workspaceId, endpointId, version: 'V1', versionAttempt: { ...attempt, state: 'Succeeded', httpStatus: 200 },
        upgradeResult: { syncArchitectureVersion: 'V2', itemMigrationStatus: 'succeeded',
          tableStatuses: [{ schema: 'dbo', tableName: 'Required', syncArchitectureVersion: 'V2', lastSuccessfulSyncDateTime: null, error: null }] } }} />);
    expect(screen.queryByRole('button', { name: 'Continue to preflight' })).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Version action panel' })).not.toHaveTextContent('Continue with preflight');
    fireEvent.click(screen.getByRole('button', { name: 'Review results' }));
    expect(onResults).toHaveBeenCalledOnce();
    expect(onPreflight).not.toHaveBeenCalled();
    expect(onRun).not.toHaveBeenCalled();
  });

  it('hides empty migration metadata without treating an absent attempt as proof of no migration', () => {
    render(<MigrationAssessment kind="version" busy={false} onRun={vi.fn()} onPreflight={vi.fn()}
      plan={{ ...initialPlan, workspaceId, endpointId, version: 'V1', versionAttempt: { ...attempt, state: 'Succeeded', httpStatus: 200 },
        migrationStatusResult: { syncArchitectureVersion: 'V1', itemMigrationDirection: null, lastMigrationAttempt: null, tableFailures: [] } }} />);
    expect(screen.queryByLabelText('Migration status details')).not.toBeInTheDocument();
    expect(screen.queryByText(/None reported|No attempt reported/)).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Continue to preflight' })).toHaveLength(1);
  });

  it.each(['Failed', 'PartiallySucceeded', 'FutureOutcome', 'Succeeded'])('retains %s attempt evidence, placing successful history inside diagnostics', status => {
    const lastMigrationAttempt = { sourceSyncArchitectureVersion: 'V1' as const, targetSyncArchitectureVersion: 'V2' as const,
      itemMigrationStatus: status, completedDateTime: attempt.observedAt };
    const view = render(<MigrationAssessment kind="version" busy={false} onRun={vi.fn()} plan={{ ...initialPlan, workspaceId, endpointId,
      version: 'V2', versionAttempt: { ...attempt, state: 'Succeeded', httpStatus: 200 },
      migrationStatusResult: { syncArchitectureVersion: 'V2', itemMigrationDirection: null, lastMigrationAttempt, tableFailures: [] } }} />);
    if (status === 'Succeeded') {
      expect(screen.queryByLabelText('Migration status details')).not.toBeInTheDocument();
      expect(screen.getByRole('region', { name: 'Version action panel' })).not.toHaveTextContent('Upgrade Succeeded:');
      expect(screen.getByText('Last completed migration').nextElementSibling).not.toBeVisible();
      fireEvent.click(screen.getByText('API trace details', { selector: 'summary' }));
      expect(screen.getByText('Last completed migration').nextElementSibling).toHaveTextContent('Succeeded');
      expect(screen.queryByText('Last completed migration attempt', { selector: 'summary' })).not.toBeInTheDocument();
    } else {
      expect(screen.getByRole('status', { name: 'Migration status details' })).toHaveTextContent(status);
    }
    view.rerender(<MigrationAssessment kind="version" busy={false} onRun={vi.fn()} onUpgrade={vi.fn()} plan={{ ...initialPlan, workspaceId, endpointId,
      version: 'V1', versionAttempt: { ...attempt, state: 'Succeeded', httpStatus: 200 },
      migrationStatusResult: { syncArchitectureVersion: 'V1', itemMigrationDirection: 'V1ToV2', lastMigrationAttempt,
        tableFailures: [{ schema: 'dbo', tableName: 'Blocked', error: { errorCode: 'InternalError', message: 'Checkpoint unsupported.' } }] } }} />);
    expect(screen.getByRole('status', { name: 'Migration status details' })).toHaveTextContent('Do not submit another upgrade');
    expect(screen.getByRole('status', { name: 'Migration status details' })).toHaveTextContent('dbo.Blocked: InternalError');
    expect(screen.queryByRole('button', { name: 'Continue to preflight' })).not.toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Version action panel' })).getByRole('button', { name: 'Review upgrade status' })).toBeVisible();
  });

  it('blocks both result navigation and rechecks while a failed save is unresolved', () => {
    const onRun = vi.fn(), onPreflight = vi.fn();
    render(<MigrationAssessment kind="version" busy={false} blocked onRun={onRun} onPreflight={onPreflight}
      plan={{ ...initialPlan, workspaceId, endpointId, version: 'V1', versionAttempt: { ...attempt, state: 'Succeeded', httpStatus: 200 } }} />);
    for (const name of ['Continue to preflight', 'Recheck version']) {
      const control = screen.getByRole('button', { name });
      expect(control).toBeDisabled();
      fireEvent.click(control);
    }
    expect(onRun).not.toHaveBeenCalled();
    expect(onPreflight).not.toHaveBeenCalled();
  });

  it('retains older evidence as previous data rather than presenting it as an API-verified result', () => {
    render(<MigrationAssessment kind="version" busy={false} onRun={vi.fn()}
      plan={{ ...initialPlan, workspaceId, endpointId, version: 'V2', versionEvidence: 'Legacy manual evidence' }} />);
    expect(screen.queryByText('Last attempt: Never')).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Endpoint version result' })).toHaveTextContent('Not checked');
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
    expect(screen.queryByRole('group', { name: 'Result count filters' })).not.toBeInTheDocument();
    expect(screen.queryByText('Results incomplete')).not.toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Finding / corrective action' })).toBeVisible();
    expect(screen.getByText(/No passing table rows have been inferred/)).not.toBeVisible();
  });

  it('presents successful preflight as one concise card while keeping technical evidence collapsed', () => {
    const run = vi.fn();
    const operationId = '00000000-0000-0000-0000-000000000003';
    render(<MigrationAssessment kind="preflight" busy={false} onRun={run} plan={{ ...initialPlan, workspaceId, endpointId,
      preflightAttempt: { ...attempt, kind: 'preflight', state: 'Succeeded', httpStatus: 200, operationId },
      preflightResult: { evaluatedTableCount: 36, eligibleTableCount: 36, blockers: [] } }} />);
    const summary = screen.getByRole('region', { name: 'Preflight summary' });
    expect(summary).toHaveTextContent('Preflight complete');
    expect(within(summary).queryByRole('time')).not.toBeInTheDocument();
    expect(summary).not.toHaveTextContent(/HTTP|No passing table|Result state/);
    expect(screen.queryByRole('region', { name: 'Preflight action panel' })).not.toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(within(summary).getByRole('button', { name: 'Rerun preflight' })).toBeEnabled();
    const trace = screen.getByText('API trace details', { selector: 'summary' });
    expect(trace.parentElement).not.toHaveAttribute('open');
    fireEvent.click(trace);
    expect(screen.getByText('Last observed').nextElementSibling?.querySelector('time')).toHaveAttribute('datetime', attempt.observedAt);
    expect(screen.getByLabelText(`GET https://api.fabric.microsoft.com/v1/operations/${operationId}/result`)).toBeVisible();
    fireEvent.click(screen.getByText('About this trace', { selector: 'summary' }));
    expect(screen.getByText(/Eligibility is not upgrade or synchronization completion/)).toBeVisible();
    expect(run).not.toHaveBeenCalled();
  });

  it('keeps an initial readiness card free of empty telemetry and filler copy', () => {
    const run = vi.fn();
    render(<MigrationAssessment kind="version" busy={false} onRun={run} actionLabel="Check readiness"
      plan={{ ...initialPlan, workspaceId, endpointId }} />);
    const panel = screen.getByRole('region', { name: 'Version action panel' });
    expect(panel).toHaveTextContent('Check migration readiness');
    expect(panel).toHaveTextContent('Not checked');
    expect(panel).not.toHaveTextContent(/Last attempt|Never|Identify legacy/);
    fireEvent.click(within(panel).getByRole('button', { name: 'Check readiness' }));
    expect(run).toHaveBeenCalledExactlyOnceWith('version', undefined);
  });

  it('reviews an existing blocked preflight instead of implying another request', () => {
    const run = vi.fn(), onPreflight = vi.fn();
    render(<MigrationAssessment kind="version" busy={false} onRun={run} onPreflight={onPreflight}
      plan={{ ...initialPlan, workspaceId, endpointId, version: 'V1',
        versionAttempt: { ...attempt, state: 'Succeeded', httpStatus: 200 },
        preflightAttempt: { ...attempt, kind: 'preflight', state: 'Succeeded', httpStatus: 200 },
        preflightResult: { evaluatedTableCount: 8, eligibleTableCount: 7,
          blockers: [{ schema: 'dbo', tableName: 'Blocked', correctiveAction: 'Review checkpoint.' }] } }} />);
    expect(screen.queryByRole('button', { name: 'Continue to preflight' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Review preflight' }));
    expect(onPreflight).toHaveBeenCalledOnce();
    expect(run).not.toHaveBeenCalled();
  });

  it('does not label an unrecognized successful response as V1 or an unrequested check', () => {
    render(<MigrationAssessment kind="version" busy={false} onRun={vi.fn()}
      plan={{ ...initialPlan, workspaceId, endpointId, versionAttempt: { ...attempt, state: 'Succeeded', httpStatus: 200 } }} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Version not confirmed');
    expect(screen.getByRole('alert')).toHaveTextContent('unrecognized sync version');
    expect(screen.queryByText('Legacy V1 detected')).not.toBeInTheDocument();
    expect(screen.queryByText('Not checked')).not.toBeInTheDocument();
  });

  it('never presents zero evaluated tables as eligible and explains automatic tracking limits', () => {
    const plan = { ...initialPlan, workspaceId, endpointId,
      preflightAttempt: { ...attempt, kind: 'preflight' as const, state: 'Succeeded' as const, httpStatus: 200 },
      preflightResult: { evaluatedTableCount: 0, eligibleTableCount: 0, blockers: [] } };
    const { rerender } = render(<MigrationAssessment kind="preflight" busy={false} onRun={vi.fn()} plan={plan} />);
    expect(screen.getByRole('region', { name: 'Preflight summary' })).toHaveTextContent('No tables evaluated');
    expect(screen.queryByText('All evaluated tables eligible')).not.toBeInTheDocument();
    rerender(<MigrationAssessment kind="preflight" busy={false} onRun={vi.fn()} polling={{ active: false, paused: 'limit' }}
      plan={{ ...plan, preflightAttempt: { ...plan.preflightAttempt, state: 'Pending', operationId: '00000000-0000-0000-0000-000000000003' } }} />);
    expect(screen.getByText(/Automatic checks paused after 10 minutes or 60 checks/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Check assessment progress' })).toBeEnabled();
    expect(screen.queryByRole('region', { name: 'Preflight summary' })).not.toBeInTheDocument();
  });

  it('shows the observed blocker error and remediation guidance while retaining correctiveAction as the primary text when supplied', () => {
    const onRemediation = vi.fn();
    const error = { errorCode: 'InternalError',
      message: "The SQL query failed while running. Message=<ccon>Can't access the table as the latest checkpoint is a multi-part checkpoint that isn't supported.</ccon>, Code=24795, State=3" };
    const blocker = { schema: 'dbo', tableName: 'repro_multipart_9825124c', error };
    const plan = { ...initialPlan, workspaceId, endpointId,
      preflightAttempt: { ...attempt, kind: 'preflight' as const, state: 'Succeeded' as const, httpStatus: 200 },
      preflightResult: { evaluatedTableCount: 8, eligibleTableCount: 7, blockers: [blocker] } };
    const { rerender } = render(<MigrationAssessment kind="preflight" busy={false} onRun={vi.fn()} onRemediation={onRemediation} plan={plan} />);
    expect(screen.getByRole('region', { name: 'Preflight summary' })).toHaveTextContent('Blockers need attention');
    expect(screen.getByRole('table')).toHaveTextContent(blocker.tableName);
    fireEvent.click(screen.getByLabelText(`Details for dbo.${blocker.tableName}`));
    expect(screen.getByText(/Fabric error: InternalError. No corrective action was returned/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: `Review remediation guidance for dbo.${blocker.tableName}` }));
    expect(onRemediation).toHaveBeenCalledWith('multipart-checkpoints');
    const correctiveAction = 'Create a supported checkpoint, then rerun preflight.';
    rerender(<MigrationAssessment kind="preflight" busy={false} onRun={vi.fn()} onRemediation={onRemediation}
      plan={{ ...plan, preflightResult: { ...plan.preflightResult, blockers: [{ ...blocker, correctiveAction }] } }} />);
    expect(screen.getByLabelText(`Details for dbo.${blocker.tableName}`)).toHaveTextContent(correctiveAction);
    expect(screen.getByText(`Fabric error: InternalError. ${error.message}`)).toBeVisible();
    expect(screen.queryByText(/No corrective action was returned/)).not.toBeInTheDocument();
  });

  it('rechecks a saved unsupported preflight result with GET rather than offering another preflight submission', () => {
    const run = vi.fn();
    const operationId = '00000000-0000-0000-0000-000000000003';
    render(<MigrationAssessment kind="preflight" busy={false} onRun={run}
      plan={{ ...initialPlan, workspaceId, endpointId, preflightAttempt: { ...attempt, kind: 'preflight', state: 'Unmapped', httpStatus: 200, operationId } }} />);
    expect(screen.queryByRole('button', { name: 'Run preflight' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Check assessment progress' }));
    expect(run).toHaveBeenCalledExactlyOnceWith('preflight', operationId);
  });

  it('disables preflight during an uncertain upgrade without hiding its investigation guidance', () => {
    const run = vi.fn();
    render(<MigrationAssessment kind="preflight" busy={false} onRun={run}
      plan={{ ...initialPlan, workspaceId, endpointId, operation: 'Unknown' }} />);
    expect(screen.getByRole('button', { name: 'Run preflight' })).toBeDisabled();
    expect(screen.getByText(/The last upgrade outcome has not been verified/)).toBeVisible();
    expect(screen.getByText(/No saved operation ID is available/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Run preflight' })).not.toHaveAttribute('title', 'Resolve the failed save before continuing.');
  });

  it('offers a direct navigation action for an unresolved upgrade without submitting another request', () => {
    const onUpgrade = vi.fn(), onRun = vi.fn();
    render(<MigrationAssessment kind="preflight" busy={false} onRun={onRun} onUpgrade={onUpgrade}
      plan={{ ...initialPlan, workspaceId, endpointId, operation: 'Unknown',
        upgradeAttempt: { ...attempt, kind: 'upgrade', state: 'Unknown', operationId: '00000000-0000-0000-0000-000000000003' } }} />);
    fireEvent.click(screen.getByRole('button', { name: 'View upgrade progress' }));
    expect(onUpgrade).toHaveBeenCalledOnce();
    expect(onRun).not.toHaveBeenCalled();
  });

  it('does not call a recognized completed upgrade uncertain or block a read-only preflight', () => {
    render(<MigrationAssessment kind="preflight" busy={false} onRun={vi.fn()}
      plan={{ ...initialPlan, workspaceId, endpointId, operation: 'Unknown',
        preflightAttempt: { ...attempt, kind: 'preflight', state: 'Succeeded' },
        preflightResult: { evaluatedTableCount: 1, eligibleTableCount: 1, blockers: [] },
        upgradeAttempt: { ...attempt, kind: 'upgrade', state: 'Succeeded' },
        upgradeResult: { syncArchitectureVersion: 'V2', itemMigrationStatus: 'succeeded', tableStatuses: [] } }} />);
    expect(screen.queryByText(/New preflight is paused/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Rerun preflight' })).toBeEnabled();
    expect(screen.getByText('Preflight predates the upgrade. Review upgrade results.')).toBeVisible();
  });
});
