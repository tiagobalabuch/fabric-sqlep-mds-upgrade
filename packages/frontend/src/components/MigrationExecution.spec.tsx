import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MigrationExecution } from './MigrationExecution';
import { initialPlan, newTable, type MigrationPlan } from '@/lib/migration';

const plan = { ...initialPlan, name: 'Endpoint', workspaceId: '00000000-0000-0000-0000-000000000001',
  endpointId: '00000000-0000-0000-0000-000000000002' };

function completedPlan(itemMigrationStatus: string): MigrationPlan {
  const at = new Date().toISOString();
  const tableStatuses = Array.from({ length: 36 }, (_, index) => ({
    schema: 'dbo', tableName: `Table_${index}`, syncArchitectureVersion: 'V2' as const, lastSuccessfulSyncDateTime: at, error: null,
  }));
  return { ...plan, operation: 'Unknown',
    upgradeAttempt: { kind: 'upgrade', workspaceId: plan.workspaceId, endpointId: plan.endpointId, requestedAt: at, observedAt: at,
      state: 'Succeeded', httpStatus: 200, operationId: '00000000-0000-0000-0000-000000000003', requestId: null,
      retryAfterSeconds: null, message: `Fabric outcome: ${itemMigrationStatus}` },
    upgradeResult: { syncArchitectureVersion: 'V2', itemMigrationStatus, tableStatuses },
    preflightResult: { evaluatedTableCount: 36, eligibleTableCount: 36, blockers: [] },
    tables: tableStatuses.map(table => ({ ...newTable(`dbo.${table.tableName}`), version: 'V2' })),
  };
}

describe('prepared endpoint execution', () => {
  it.each(['Running', 'Unknown'] as const)('retains the no-resubmit warning and read-only legacy evidence for %s operations', operation => {
    render(<MigrationExecution plan={{ ...plan, operation, operationId: '00000000-0000-0000-0000-000000000003',
      operationEvidence: 'Previously retained evidence' }} stage="upgrade" />);
    expect(screen.getByRole('alert')).toHaveTextContent('Do not resubmit an active or uncertain upgrade.');
    expect(screen.getByRole('button', { name: 'Upgrade endpoint' })).toBeDisabled();
    expect(screen.queryByText('Execution safeguards')).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('Previously recorded upgrade evidence (read-only)', { selector: 'summary' }));
    expect(screen.getByText('Previously retained evidence')).toBeVisible();
    fireEvent.click(screen.getByText('API trace details', { selector: 'summary' }));
    expect(screen.getByText('No API attempt recorded.')).toBeVisible();
    expect(screen.getByLabelText('GET https://api.fabric.microsoft.com/v1/operations/{operationId}')).toBeVisible();
  });

  it('distinguishes version API references from SQL monitoring and blocks operator confirmation without upgrade evidence', () => {
    render(<MigrationExecution plan={plan} stage="validation" />);
    expect(screen.getByText(/^Upgrade results are required before validation can complete/)).toBeVisible();
    expect(screen.getByRole('region', { name: 'Required validation checks' })).toHaveTextContent('External check required');
    fireEvent.click(screen.getByText('SQL monitoring tools', { selector: 'summary' }));
    expect(screen.getByText('SELECT * FROM sys.dm_db_external_tables_log_status;')).toBeVisible();
    fireEvent.click(within(screen.getByRole('region', { name: 'Required table upgrade coverage' })).getByText(/Record evidence/, { selector: 'summary' }));
    expect(within(screen.getByRole('region', { name: 'Required table upgrade coverage' })).getByRole('checkbox')).toBeDisabled();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('API trace details', { selector: 'summary' }));
    expect(screen.getByLabelText(`GET https://api.fabric.microsoft.com/v1/workspaces/${plan.workspaceId}/sqlEndpoints/${plan.endpointId}/metadataSyncMigrationStatus`)).toBeVisible();
    expect(screen.getByText('No API attempt recorded.')).toBeVisible();
  });

  it('recognizes the observed succeeded outcome, removes stale uncertainty, and offers results then validation instead of another submission', () => {
    const upgraded = completedPlan('succeeded');
    const onRun = vi.fn(), onResults = vi.fn(), onValidate = vi.fn();
    const { rerender } = render(<MigrationExecution plan={upgraded} stage="upgrade" onRun={onRun} onResults={onResults} />);
    expect(screen.getByText('Upgrade complete')).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Upgrade endpoint' })).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Upgrade action panel' })).toHaveClass('bg-success-background/40');
    expect(screen.getByText('Endpoint: V2')).toHaveClass('text-success');
    fireEvent.click(within(screen.getByRole('region', { name: 'Upgrade action panel' })).getByRole('button', { name: 'Review results' }));
    expect(onResults).toHaveBeenCalledOnce();
    expect(onRun).not.toHaveBeenCalled();
    rerender(<MigrationExecution plan={upgraded} stage="results" onRun={onRun} onValidate={onValidate} />);
    expect(screen.getByText('All tables upgraded')).toBeVisible();
    expect(screen.queryByText('Results incomplete')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Upgraded: 36 tables' })).toBeVisible();
    expect(screen.getByLabelText('Details for dbo.Table_0')).toHaveTextContent('Metadata Sync Version: V2.');
    fireEvent.click(within(screen.getByRole('region', { name: 'Upgrade results' })).getByRole('button', { name: 'Continue to validation' }));
    expect(onValidate).toHaveBeenCalledOnce();
    expect(onRun).not.toHaveBeenCalled();
  });

  it('retains safe GET recovery for genuinely unrecognized completed migration outcomes', () => {
    const onRun = vi.fn();
    render(<MigrationExecution plan={completedPlan('FutureOutcome')} stage="upgrade" onRun={onRun} />);
    expect(screen.getByText(/The last upgrade result has not been verified/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Upgrade endpoint' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Check upgrade progress' }));
    expect(onRun).toHaveBeenCalledExactlyOnceWith('upgrade', '00000000-0000-0000-0000-000000000003');
  });

  it('routes partial and incomplete results to the actual missing requirement without offering validation', () => {
    const onRun = vi.fn(), onPreflight = vi.fn(), onUpgrade = vi.fn();
    const partial = completedPlan('PartiallySucceeded');
    partial.upgradeResult!.tableStatuses[0].syncArchitectureVersion = 'V1';
    const view = render(<MigrationExecution plan={partial} stage="results" onRun={onRun} onPreflight={onPreflight} onUpgrade={onUpgrade} />);
    expect(screen.queryByRole('button', { name: 'Continue to validation' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Review preflight' }));
    expect(onPreflight).toHaveBeenCalledOnce();
    view.rerender(<MigrationExecution plan={{ ...completedPlan('Succeeded'), preflightResult: { evaluatedTableCount: 37, eligibleTableCount: 37, blockers: [] } }} stage="results" onRun={onRun} onUpgrade={onUpgrade} />);
    expect(screen.getByRole('region', { name: 'Upgrade results' })).toHaveClass('bg-warning-background/40');
    expect(screen.queryByText('Upgrade complete')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Continue to validation' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Review upgrade status' }));
    expect(onUpgrade).toHaveBeenCalledOnce();
    expect(onRun).not.toHaveBeenCalled();
  });

  it('directs missing version evidence back to the version step instead of a disabled upgrade', () => {
    const onVersion = vi.fn(), onRun = vi.fn();
    render(<MigrationExecution plan={plan} stage="upgrade" onVersion={onVersion} onRun={onRun} />);
    expect(screen.getByRole('button', { name: 'Upgrade endpoint' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Continue to version check' }));
    expect(onVersion).toHaveBeenCalledOnce();
    expect(onRun).not.toHaveBeenCalled();
  });

  it('shows automatic retry countdown and keeps manual GET recovery secondary without permitting another submission', async () => {
    vi.useFakeTimers();
    const at = new Date().toISOString();
    try {
      const onRun = vi.fn();
      const pending = { ...completedPlan('Succeeded'), upgradeResult: undefined, operation: 'Running' as const };
      pending.upgradeAttempt = { ...pending.upgradeAttempt!, state: 'Pending', observedAt: at, retryAfterSeconds: 5 };
      const view = render(<MigrationExecution plan={pending} stage="upgrade" onRun={onRun}
        polling={{ active: true, nextCheckAt: Date.parse(at) + 5000 }} />);
      expect(screen.getByText(/Checking automatically · Next check in 5s/)).toBeVisible();
      expect(screen.getByRole('button', { name: 'Check upgrade progress' })).not.toHaveClass('bg-primary');
      expect(screen.queryByRole('button', { name: 'Upgrade endpoint' })).not.toBeInTheDocument();
      await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
      expect(screen.getByText(/Next check in 3s/)).toBeVisible();
      view.rerender(<MigrationExecution plan={pending} stage="upgrade" onRun={onRun} polling={{ active: false, paused: 'limit' }} />);
      expect(screen.getByText(/Automatic checks paused after 10 minutes or 60 checks. The upgrade operation may still be running/)).toBeVisible();
      await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
      fireEvent.click(screen.getByRole('button', { name: 'Check upgrade progress' }));
      expect(onRun).toHaveBeenCalledExactlyOnceWith('upgrade', pending.upgradeAttempt.operationId);
    } finally { vi.useRealTimers(); }
  });
});
