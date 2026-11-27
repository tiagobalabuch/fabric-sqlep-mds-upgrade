import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { initialPlan, newTable, recordOperatorValidation, type MigrationPlan } from '@/lib/migration';
import { MigrationValidation } from './MigrationValidation';

function upgraded(): MigrationPlan {
  const workspaceId = '00000000-0000-0000-0000-000000000001';
  const endpointId = '00000000-0000-0000-0000-000000000002';
  const at = '2026-11-27T12:00:00Z';
  const attempt = { workspaceId, endpointId, requestedAt: at, observedAt: at, state: 'Succeeded' as const,
    httpStatus: 200, requestId: null, operationId: null, retryAfterSeconds: null, message: 'API result' };
  return { ...initialPlan, workspaceId, endpointId, name: 'Endpoint', version: 'V2', versionCheckedAt: at,
    versionAttempt: { ...attempt, kind: 'version' }, upgradeAttempt: { ...attempt, kind: 'upgrade' },
    tables: [{ ...newTable('dbo.Required'), version: 'V2' }],
    upgradeResult: { syncArchitectureVersion: 'V2', itemMigrationStatus: 'succeeded',
      tableStatuses: [{ schema: 'dbo', tableName: 'Required', syncArchitectureVersion: 'V2', lastSuccessfulSyncDateTime: null, error: null }] } };
}

describe('operator validation checklist', () => {
  it('distinguishes the API check from manual progress and places pipeline work after acceptance', () => {
    render(<MigrationValidation plan={upgraded()} onRecord={vi.fn()} onRecheck={vi.fn()} />);
    expect(screen.getByRole('status', { name: 'Validation progress' })).toHaveTextContent('1 API check confirmed');
    expect(screen.getByRole('status', { name: 'Validation progress' })).toHaveTextContent('0 of 4 operator checks recorded · 4 pending');
    expect(screen.getByText('V2 confirmed')).toHaveClass('text-success');
    expect(screen.getByRole('button', { name: 'Recheck endpoint' })).not.toHaveClass('bg-primary');
    const pipeline = screen.getByRole('region', { name: 'Pipeline changes after acceptance' });
    fireEvent.click(within(pipeline).getByText(/Record evidence/, { selector: 'summary' }));
    expect(within(pipeline).getByRole('checkbox')).toBeDisabled();
    expect(screen.getByRole('heading', { name: 'After acceptance' })).toBeVisible();
  });

  it('requires a reference and explicit operator confirmation, forwarding notes without making an API call', () => {
    const onRecord = vi.fn(async () => true);
    render(<MigrationValidation plan={upgraded()} onRecord={onRecord} />);
    const row = screen.getByRole('region', { name: 'Synchronization and schema visibility' });
    fireEvent.click(within(row).getByText(/Record evidence/, { selector: 'summary' }));
    fireEvent.click(within(row).getByRole('checkbox'));
    const save = within(row).getByRole('button', { name: /Save evidence/ });
    expect(save).toBeDisabled();
    fireEvent.change(within(row).getByRole('textbox', { name: /Evidence or reference/ }), { target: { value: 'Monitoring record / all required tables' } });
    fireEvent.change(within(row).getByRole('textbox', { name: /Notes/ }), { target: { value: 'Schema visibility reviewed' } });
    fireEvent.click(save);
    expect(onRecord).toHaveBeenCalledExactlyOnceWith('synchronization', true, 'Monitoring record / all required tables', 'Schema visibility reviewed');
  });

  it('retains form entries when saving fails and keeps historical operator confirmation distinct from current API prerequisites', async () => {
    const plan = recordOperatorValidation(upgraded(), 'tables', true, 'Review evidence', '', 'operator', '2026-11-27T12:01:00Z');
    const view = render(<MigrationValidation plan={plan} onRecord={vi.fn(async () => false)} />);
    const row = screen.getByRole('region', { name: 'Required table upgrade coverage' });
    expect(row).toHaveTextContent('Operator-confirmed');
    fireEvent.click(within(row).getByText(/Edit evidence/, { selector: 'summary' }));
    const reference = within(row).getByRole('textbox', { name: /Evidence or reference/ });
    fireEvent.change(reference, { target: { value: 'Unsaved revised evidence' } });
    fireEvent.click(within(row).getByRole('button', { name: /Save evidence/ }));
    expect(reference).toHaveValue('Unsaved revised evidence');
    view.rerender(<MigrationValidation plan={{ ...plan, upgradeAttempt: { ...plan.upgradeAttempt!, observedAt: '2026-11-27T12:02:00Z' } }} />);
    expect(screen.getByText(/Earlier validation evidence is retained/)).toBeVisible();
    expect(screen.getByRole('status', { name: 'Validation progress' })).toHaveTextContent('0 of 4');
  });

  it('keeps SQL tools collapsed, copies the exact executable query, and uses secondary documentation styling', async () => {
    const writeText = vi.fn(async () => {});
    const descriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    try {
      render(<MigrationValidation plan={upgraded()} />);
      expect(screen.getByText('SELECT * FROM sys.dm_db_external_tables_log_status;')).not.toBeVisible();
      fireEvent.click(screen.getByText('SQL monitoring tools', { selector: 'summary' }));
      fireEvent.click(screen.getByRole('button', { name: /^Copy query/ }));
      expect(writeText).toHaveBeenCalledExactlyOnceWith('SELECT * FROM sys.dm_db_external_tables_log_status;');
      expect(await screen.findByRole('status', { name: 'query copied' })).toBeVisible();
      expect(screen.getByRole('link', { name: 'Open synchronization guidance' })).not.toHaveClass('bg-primary');
    } finally {
      if (descriptor) Object.defineProperty(navigator, 'clipboard', descriptor);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });
});
