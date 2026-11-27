import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MigrationTableResults, type MigrationResultRow } from './MigrationTableResults';
import { MigrationExecution } from './MigrationExecution';
import { initialPlan } from '@/lib/migration';

const ready: MigrationResultRow = { name: 'dbo.Customers', outcome: 'pass', finding: '' };
const blocked: MigrationResultRow = { name: 'dbo.Orders', outcome: 'fail', finding: 'Multipart checkpoints detected', details: 'Synthetic per-table details' };
const unknown: MigrationResultRow = { name: 'dbo.Events', outcome: 'unknown', finding: 'Result unresolved' };

describe('migration table result presentation', () => {
  it('uses count cards as filters, starts with blockers, and combines search with the active outcome', () => {
    const onRemediation = vi.fn();
    render(<MigrationTableResults kind="preflight" rows={[ready, blocked, unknown]} complete={false} onRemediation={onRemediation} />);
    expect(screen.getByRole('button', { name: 'Blocked: 1 table' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('table')).toHaveTextContent('dbo.Orders');
    expect(screen.getByRole('table')).not.toHaveTextContent('dbo.Customers');
    expect(screen.getByText('Showing 1-1 of 1 matching tables (3 returned) - Blocked')).toBeVisible();
    expect(screen.getByText('Results incomplete')).toBeVisible();
    expect(screen.queryByText('All tables ready')).not.toBeInTheDocument();
    expect(screen.getByText('Synthetic per-table details')).not.toBeVisible();
    fireEvent.click(screen.getByLabelText('Details for dbo.Orders'));
    expect(screen.getByText('Synthetic per-table details')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Review remediation guidance for dbo.Orders' }));
    expect(onRemediation).toHaveBeenCalledWith('multipart-checkpoints');
    fireEvent.change(screen.getByRole('textbox', { name: 'Search table results' }), { target: { value: 'events' } });
    expect(screen.getByText('No tables match these filters.')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Unresolved: 1 table' }));
    expect(screen.getByRole('table')).toHaveTextContent('dbo.Events');
    fireEvent.change(screen.getByRole('textbox', { name: 'Search table results' }), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'All results (3)' }));
    expect(screen.getAllByRole('row')).toHaveLength(4);
    fireEvent.click(screen.getByRole('button', { name: 'Review common preflight blockers' }));
    expect(onRemediation).toHaveBeenLastCalledWith('guide-blockers');
  });

  it('paginates filtered results and returns to the first page when search changes', () => {
    const rows: MigrationResultRow[] = Array.from({ length: 60 }, (_, index) => ({ name: `dbo.Table${index}`, outcome: 'pass', finding: '' }));
    render(<MigrationTableResults kind="preflight" rows={rows} complete={false} />);
    expect(screen.getAllByRole('row')).toHaveLength(26);
    expect(screen.getByRole('button', { name: 'All results (60)' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Next results' }));
    expect(screen.getByText('Page 2 of 3 - Rows 26-50')).toBeVisible();
    expect(screen.getByRole('table')).not.toHaveTextContent('dbo.Table0');
    fireEvent.change(screen.getByRole('textbox', { name: 'Search table results' }), { target: { value: 'table59' } });
    expect(screen.getAllByRole('row')).toHaveLength(2);
    expect(screen.getByRole('table')).toHaveTextContent('dbo.Table59');
    expect(screen.queryByRole('navigation', { name: 'Table result pages' })).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole('textbox', { name: 'Search table results' }), { target: { value: '' } });
    expect(screen.getByText('Page 1 of 3 - Rows 1-25')).toBeVisible();
  });

  it('defaults to unresolved when there are no blockers and does not offer blocker guidance', () => {
    render(<MigrationTableResults kind="preflight" rows={[ready, unknown]} complete={false} onRemediation={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Unresolved: 1 table' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('table')).toHaveTextContent('dbo.Events');
    expect(screen.queryByRole('button', { name: 'Review common preflight blockers' })).not.toBeInTheDocument();
  });

  it.each([
    [[ready], 'All tables upgraded'],
    [[ready, blocked], 'Partially upgraded'],
    [[blocked], 'No tables upgraded'],
    [[ready, unknown], 'Results incomplete'],
    [[], 'Results incomplete'],
  ] satisfies [MigrationResultRow[], string][])('presents upgrade outcomes without treating missing or unresolved results as success: %j', (rows, headline) => {
    render(<MigrationExecution plan={initialPlan} stage="results" upgradeResults={{ rows, complete: true }} />);
    expect(screen.getByText(headline)).toBeVisible();
    expect(screen.getByRole('region', { name: 'Upgrade table results' })).toBeVisible();
    expect(screen.getByRole('button', { name: `Upgraded: ${rows.filter(row => row.outcome === 'pass').length} table${rows.filter(row => row.outcome === 'pass').length === 1 ? '' : 's'}` })).toBeVisible();
    expect(screen.getByRole('columnheader', { name: 'Upgrade outcome' })).toBeVisible();
    expect(screen.queryByRole('columnheader', { name: 'Readiness' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Review common preflight blockers' })).not.toBeInTheDocument();
  });

  it('never promotes an incomplete all-positive response to upgrade success', () => {
    render(<MigrationTableResults kind="upgrade" rows={[ready]} complete={false} />);
    expect(screen.getByText('Results incomplete')).toBeVisible();
    expect(screen.queryByText('All tables upgraded')).not.toBeInTheDocument();
  });

  it.each([
    [[ready], true, false],
    [[ready, blocked], true, true],
    [[ready], false, true],
    [[ready, unknown], true, true],
  ] satisfies [MigrationResultRow[], boolean, boolean][])('suppresses only a duplicated conclusive success summary: %j', (rows, complete, warning) => {
    render(<MigrationTableResults kind="upgrade" rows={rows} complete={complete} successSummarized />);
    expect(screen.queryByText('All tables upgraded')).not.toBeInTheDocument();
    expect(Boolean(screen.queryByText(/Results incomplete|Partially upgraded/))).toBe(warning);
    expect(screen.getByRole('group', { name: 'Result count filters' })).toBeVisible();
  });

  it.each([100, 1000])('keeps %i table results bounded, supports direct paging, and searches across every page', count => {
    const rows: MigrationResultRow[] = Array.from({ length: count }, (_, index) => ({
      name: `dbo.Table_${index}`, outcome: index === count - 1 ? 'fail' : 'pass', finding: index === count - 1 ? 'Requires remediation' : '',
    }));
    render(<MigrationTableResults kind="upgrade" rows={rows} complete />);
    expect(screen.getByRole('table')).toHaveTextContent(`dbo.Table_${count - 1}`);
    fireEvent.click(screen.getByRole('button', { name: `All results (${count.toLocaleString()})` }));
    expect(screen.getAllByRole('row')).toHaveLength(26);
    fireEvent.click(screen.getByRole('button', { name: 'Last results' }));
    expect(screen.getByRole('table')).toHaveTextContent(`dbo.Table_${count - 1}`);
    expect(screen.getByRole('button', { name: 'Next results' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'First results' }));
    expect(screen.getByRole('table')).toHaveTextContent('dbo.Table_0');
    fireEvent.change(screen.getByRole('combobox', { name: 'Table results per page' }), { target: { value: '100' } });
    expect(screen.getAllByRole('row')).toHaveLength(101);
    expect(screen.getByRole('button', { name: 'Failed: 1 table' })).toBeVisible();
    expect(screen.getByRole('button', { name: `Upgraded: ${count - 1} tables` })).toBeVisible();
    fireEvent.change(screen.getByRole('textbox', { name: 'Search table results' }), { target: { value: `Table_${count - 1}` } });
    expect(screen.getAllByRole('row')).toHaveLength(2);
    expect(screen.getByRole('table')).toHaveTextContent(`dbo.Table_${count - 1}`);
    expect(screen.queryByRole('navigation', { name: 'Table result pages' })).not.toBeInTheDocument();
  });

  it('shows no fabricated result counts before an app upgrade response exists', () => {
    render(<MigrationExecution plan={initialPlan} stage="results" />);
    expect(screen.getByText('No upgrade results yet')).toBeVisible();
    expect(screen.queryByRole('group', { name: 'Result count filters' })).not.toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });
});
