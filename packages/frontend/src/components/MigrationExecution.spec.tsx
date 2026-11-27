import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MigrationExecution } from './MigrationExecution';
import { initialPlan, newTable, type MigrationPlan } from '@/lib/migration';

const plan = { ...initialPlan, name: 'Endpoint', workspaceId: '00000000-0000-0000-0000-000000000001',
  endpointId: '00000000-0000-0000-0000-000000000002' };

function completedPlan(itemMigrationStatus: string): MigrationPlan {
  const at = new Date().toISOString();
  const tableStatuses = Array.from({ length: 36 }, (_, index) => ({
    schema: 'dbo', tableName: `Table_${index}`, syncArchitectureVersion: 'V2' as const, lastSuccessfulSyncDateTime: at, error: null,
  }));
  const completed: MigrationPlan = { ...plan, operation: 'Unknown', version: 'V2', versionCheckedAt: at, versionEvidence: 'Version API result',
    upgradeAttempt: { kind: 'upgrade', workspaceId: plan.workspaceId, endpointId: plan.endpointId, requestedAt: at, observedAt: at,
      state: 'Succeeded', httpStatus: 200, operationId: '00000000-0000-0000-0000-000000000003', requestId: null,
      retryAfterSeconds: null, message: `Fabric outcome: ${itemMigrationStatus}` },
    upgradeResult: { syncArchitectureVersion: 'V2', itemMigrationStatus, tableStatuses },
    preflightResult: { evaluatedTableCount: 36, eligibleTableCount: 36, blockers: [] },
    tables: tableStatuses.map(table => ({ ...newTable(`dbo.${table.tableName}`), version: 'V2' })),
  };
  return { ...completed, versionAttempt: { ...completed.upgradeAttempt!, kind: 'version', operationId: null } };
}

describe('prepared endpoint execution', () => {
  beforeEach(() => {
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value: function(this: HTMLDialogElement) { this.open = true; } });
    Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value: function(this: HTMLDialogElement) { this.open = false; } });
  });

  it('keeps successful results compact with adjacent state badges and trace-only timestamps', () => {
    const upgraded = completedPlan('Succeeded');
    upgraded.version = 'V2';
    upgraded.versionAttempt = { ...upgraded.upgradeAttempt!, kind: 'version', operationId: null };
    render(<MigrationExecution plan={upgraded} stage="results" onRun={vi.fn()} />);
    const hero = screen.getByRole('region', { name: 'Upgrade results' });
    expect(hero).not.toHaveTextContent(/HTTP|Checked after upgrade|Technical upgrade results are recorded/);
    expect(within(hero).queryByRole('time')).not.toBeInTheDocument();
    const badges = within(hero).getByRole('region', { name: 'Endpoint version result' });
    expect(badges).toHaveTextContent('V2 confirmed');
    expect(hero).toHaveTextContent('Migration complete');
    expect(hero).not.toHaveTextContent(/pending|acceptance/);
    expect(within(hero).queryByRole('region', { name: 'Next migration action' })).not.toBeInTheDocument();
    expect(screen.queryByText('All tables upgraded')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Upgraded: 36 tables' })).toBeVisible();
    fireEvent.click(screen.getByRole('tab', { name: 'API details' }));
    const trace = screen.getByText('Endpoint version API trace', { selector: 'summary' });
    expect(trace.closest('details')).not.toHaveAttribute('open');
    fireEvent.click(trace);
    expect(within(trace.closest('details')!).getByText('Last observed').nextElementSibling?.querySelector('time'))
      .toHaveAttribute('datetime', upgraded.versionAttempt.observedAt);
  });

  it('shows concise whole-endpoint consent and copyable target details before any submission', () => {
    const at = new Date().toISOString();
    const attempt = { kind: 'version' as const, workspaceId: plan.workspaceId, endpointId: plan.endpointId,
      requestedAt: at, observedAt: at, state: 'Succeeded' as const, httpStatus: 200, requestId: null,
      operationId: null, retryAfterSeconds: null, message: 'Readiness result' };
    const onRun = vi.fn();
    render(<MigrationExecution stage="upgrade" onRun={onRun} plan={{ ...plan, workspaceName: 'Confirmed workspace',
      version: 'V1', versionCheckedAt: at, versionEvidence: 'Version API', versionAttempt: attempt,
      preflightAt: at, preflightEvidence: 'Preflight API', preflightAttempt: { ...attempt, kind: 'preflight' },
      preflightResult: { evaluatedTableCount: 4, eligibleTableCount: 4, blockers: [] } }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Review and confirm upgrade' }));
    const dialog = screen.getByRole('dialog', { name: 'Upgrade Endpoint to V2?' });
    expect(dialog).toHaveTextContent("Uses the app owner's Fabric permissions.");
    expect(dialog).toHaveTextContent('Switch this entire endpoint to V2');
    expect(dialog).toHaveTextContent('Confirmed workspace');
    expect(dialog).toHaveTextContent('4/4 evaluated tables eligible');
    expect(dialog).not.toHaveTextContent('Partial upgrades require');
    const submit = within(dialog).getByRole('button', { name: 'Start upgrade' });
    expect(submit).toBeDisabled();
    expect(onRun).not.toHaveBeenCalled();
    const target = within(dialog).getByText('Target details', { selector: 'summary' });
    expect(target.closest('details')).not.toHaveAttribute('open');
    fireEvent.click(target);
    expect(within(dialog).getByRole('button', { name: `Copy Endpoint ID ${plan.endpointId}` })).toBeVisible();
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'I reviewed preflight and permissions, and confirmed the maintenance window and recovery plan.' }));
    fireEvent.click(submit);
    expect(onRun).toHaveBeenCalledExactlyOnceWith('upgrade');
  });

  it.each(['Running', 'Unknown'] as const)('retains the no-resubmit warning and read-only legacy evidence for %s operations', operation => {
    render(<MigrationExecution plan={{ ...plan, operation, operationId: '00000000-0000-0000-0000-000000000003',
      operationEvidence: 'Previously retained evidence' }} stage="upgrade" />);
    expect(screen.getByRole('alert')).toHaveTextContent('Do not resubmit an active or uncertain upgrade.');
    expect(screen.getByRole('button', { name: 'Review and confirm upgrade' })).toBeDisabled();
    expect(screen.queryByText('Execution safeguards')).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('Previously recorded upgrade evidence (read-only)', { selector: 'summary' }));
    expect(screen.getByText('Previously retained evidence')).toBeVisible();
    fireEvent.click(screen.getByText('Upgrade API trace', { selector: 'summary' }));
    expect(within(screen.getByText('Upgrade API trace', { selector: 'summary' }).closest('details')!).getByText('No API attempt recorded.')).toBeVisible();
    expect(screen.getByLabelText('GET https://api.fabric.microsoft.com/v1/operations/{operationId}')).toBeVisible();
  });

  it('distinguishes version API references from SQL monitoring and blocks operator confirmation without upgrade evidence', () => {
    render(<MigrationExecution plan={plan} stage="results" />);
    fireEvent.click(screen.getByRole('tab', { name: 'Operational follow-up' }));
    expect(screen.getByRole('region', { name: 'Operational follow-up' })).toHaveTextContent('Optional');
    const coverage = screen.getByRole('region', { name: 'Table results review' });
    fireEvent.click(within(coverage).getByText(/Record evidence/, { selector: 'summary' }));
    expect(within(coverage).getByRole('checkbox')).toBeDisabled();
    fireEvent.click(screen.getByRole('tab', { name: 'SQL monitoring' }));
    expect(screen.getByText('SELECT * FROM sys.dm_db_external_tables_log_status;')).toBeVisible();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'API details' }));
    fireEvent.click(screen.getByText('Endpoint version API trace', { selector: 'summary' }));
    expect(screen.getByLabelText(`GET https://api.fabric.microsoft.com/v1/workspaces/${plan.workspaceId}/sqlEndpoints/${plan.endpointId}/metadataSyncMigrationStatus`)).toBeVisible();
    expect(within(screen.getByText('Endpoint version API trace', { selector: 'summary' }).closest('details')!).getByText('No API attempt recorded.')).toBeVisible();
  });

  it('recognizes the observed succeeded outcome, removes stale uncertainty, and offers results then validation instead of another submission', () => {
    const upgraded = completedPlan('succeeded');
    const onRun = vi.fn(), onResults = vi.fn();
    const { rerender } = render(<MigrationExecution plan={upgraded} stage="upgrade" onRun={onRun} onResults={onResults} />);
    expect(screen.getByText('Table upgrade succeeded')).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Review and confirm upgrade' })).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Upgrade action panel' })).toHaveClass('bg-success-background/40');
    expect(screen.getByText('Endpoint: V2')).toHaveClass('text-success');
    fireEvent.click(within(screen.getByRole('region', { name: 'Upgrade action panel' })).getByRole('button', { name: 'Review results' }));
    expect(onResults).toHaveBeenCalledOnce();
    expect(onRun).not.toHaveBeenCalled();
    rerender(<MigrationExecution plan={upgraded} stage="results" onRun={onRun} />);
    expect(screen.queryByText('All tables upgraded')).not.toBeInTheDocument();
    expect(screen.queryByText('Results incomplete')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Upgraded: 36 tables' })).toBeVisible();
    expect(screen.getByLabelText('Details for dbo.Table_0')).toHaveTextContent('Metadata Sync Version: V2.');
    expect(within(screen.getByRole('region', { name: 'Upgrade results' })).queryByRole('button')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Operational follow-up' }));
    expect(screen.getByRole('region', { name: 'Operational follow-up' })).toBeVisible();
    expect(onRun).not.toHaveBeenCalled();
  });

  it('retains safe GET recovery for genuinely unrecognized completed migration outcomes', () => {
    const onRun = vi.fn();
    render(<MigrationExecution plan={completedPlan('FutureOutcome')} stage="upgrade" onRun={onRun} />);
    expect(screen.getByText(/The last upgrade result has not been verified/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Review and confirm upgrade' })).not.toBeInTheDocument();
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
    view.rerender(<MigrationExecution plan={{ ...completedPlan('Succeeded'), preflightResult: { evaluatedTableCount: 37, eligibleTableCount: 37, blockers: [] } }} stage="results" onRun={onRun} onPreflight={onPreflight} onUpgrade={onUpgrade} />);
    expect(screen.getByRole('region', { name: 'Upgrade results' })).toHaveClass('bg-warning-background/40');
    expect(screen.queryByRole('heading', { name: 'Migration complete' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Continue to validation' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Review preflight' }));
    expect(onPreflight).toHaveBeenCalledTimes(2);
    expect(onRun).not.toHaveBeenCalled();
  });

  it('directs missing version evidence back to the version step instead of a disabled upgrade', () => {
    const onVersion = vi.fn(), onRun = vi.fn();
    render(<MigrationExecution plan={plan} stage="upgrade" onVersion={onVersion} onRun={onRun} />);
    expect(screen.getByRole('button', { name: 'Review and confirm upgrade' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Continue to version check' }));
    expect(onVersion).toHaveBeenCalledOnce();
    expect(onRun).not.toHaveBeenCalled();
  });

  it('surfaces post-upgrade version failures with an actionable retry, not a failed migration', () => {
    const upgraded = completedPlan('Succeeded');
    upgraded.versionAttempt = { ...upgraded.upgradeAttempt!, kind: 'version', operationId: null, state: 'Failed',
      httpStatus: 403, message: 'Fabric denied access. Verify app owner permissions.' };
    const onRun = vi.fn();
    render(<MigrationExecution plan={upgraded} stage="results" onRun={onRun} />);
    expect(screen.getAllByRole('alert').some(alert => alert.textContent?.includes('Endpoint version not confirmed (HTTP 403). Fabric denied access.'))).toBe(true);
    expect(screen.getByRole('heading', { name: 'Outcome not confirmed' })).toBeVisible();
    const recheck = screen.getByRole('button', { name: 'Retry verification' });
    expect(screen.getByText('Endpoint version API trace', { selector: 'summary' }).closest('details')).not.toHaveAttribute('open');
    fireEvent.click(recheck);
    expect(onRun).toHaveBeenCalledExactlyOnceWith('version', undefined);
  });

  it('defaults to results, supports keyboard tabs, and preserves unsaved optional notes without API calls', () => {
    const onRun = vi.fn();
    render(<MigrationExecution plan={completedPlan('Succeeded')} stage="results" onRun={onRun} onRecordValidation={vi.fn()} />);
    const results = screen.getByRole('tab', { name: 'Results' });
    expect(results).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('table')).toBeVisible();
    expect(screen.queryByRole('region', { name: 'Operational follow-up' })).not.toBeInTheDocument();
    fireEvent.keyDown(results, { key: 'ArrowRight' });
    const followup = screen.getByRole('tab', { name: 'Operational follow-up' });
    expect(followup).toHaveFocus();
    expect(followup).toHaveAttribute('aria-selected', 'true');
    const row = screen.getByRole('region', { name: 'Table results review' });
    fireEvent.click(within(row).getByText(/Record evidence/, { selector: 'summary' }));
    const notes = within(row).getByRole('textbox', { name: /Notes/ });
    fireEvent.change(notes, { target: { value: 'Unsaved follow-up note' } });
    fireEvent.keyDown(followup, { key: 'End' });
    expect(screen.getByRole('tab', { name: 'API details' })).toHaveFocus();
    expect(screen.getByText('Upgrade API trace', { selector: 'summary' })).toBeVisible();
    fireEvent.click(followup);
    expect(notes).toHaveValue('Unsaved follow-up note');
    fireEvent.keyDown(followup, { key: 'Home' });
    expect(results).toHaveFocus();
    expect(screen.getByRole('heading', { name: 'Migration complete' })).toBeVisible();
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
      expect(screen.queryByRole('button', { name: 'Review and confirm upgrade' })).not.toBeInTheDocument();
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
