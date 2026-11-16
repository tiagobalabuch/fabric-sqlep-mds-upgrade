import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MigrationContext } from './MigrationContext';

describe('shared migration identity', () => {
  it('shows both names and full copyable IDs without a scope label', () => {
    render(<MigrationContext workspaceName="Analytics" workspaceId="workspace-id" endpointName="AdventureWorks" endpointId="endpoint-id" />);
    const context = screen.getByRole('region', { name: 'Migration context' });
    expect(context).toHaveTextContent('Analytics');
    expect(context).toHaveTextContent('AdventureWorks');
    expect(within(context).getByRole('button', { name: 'Copy Workspace ID workspace-id' })).toBeVisible();
    expect(within(context).getByRole('button', { name: 'Copy SQL endpoint ID endpoint-id' })).toBeVisible();
    expect(context).not.toHaveTextContent(/scope|entire endpoint/i);
  });

  it('explicitly identifies missing names and IDs instead of substituting identifiers for names', () => {
    render(<MigrationContext workspaceId="workspace-id" endpointId="" />);
    expect(screen.getAllByText('Name unavailable')).toHaveLength(2);
    expect(screen.getByText('ID unavailable')).toBeVisible();
    expect(screen.queryByRole('button', { name: /^Copy SQL endpoint ID/ })).not.toBeInTheDocument();
  });
});
