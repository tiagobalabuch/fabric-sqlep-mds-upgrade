import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MigrationExecution } from './MigrationExecution';
import { initialPlan } from '@/lib/migration';

const plan = { ...initialPlan, name: 'Endpoint', workspaceId: '00000000-0000-0000-0000-000000000001',
  endpointId: '00000000-0000-0000-0000-000000000002' };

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
    expect(screen.getByText('Not submitted by the app. Execution awaits API integration.')).toBeVisible();
    expect(screen.getByText('GET https://api.fabric.microsoft.com/v1/operations/{operationId}')).toBeVisible();
  });

  it('distinguishes version API references from SQL monitoring and does not offer self-certified completion', () => {
    render(<MigrationExecution plan={plan} stage="validation" />);
    expect(screen.getByText('Upgrade results are required before validation can complete.')).toBeVisible();
    expect(screen.getByText(/FROM sys.dm_db_external_tables_log_status/)).not.toBeVisible();
    fireEvent.click(screen.getByText('Synchronization and consumer checks', { selector: 'summary' }));
    expect(screen.getByText(/FROM sys.dm_db_external_tables_log_status/)).toBeVisible();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('API trace details', { selector: 'summary' }));
    expect(screen.getByText(`GET https://api.fabric.microsoft.com/v1/workspaces/${plan.workspaceId}/sqlEndpoints/${plan.endpointId}/metadataSyncMigrationStatus`)).toBeVisible();
    expect(screen.getByText('No API attempt recorded.')).toBeVisible();
  });
});
