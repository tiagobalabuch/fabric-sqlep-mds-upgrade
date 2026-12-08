import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MigrationGuide } from './MigrationGuide';
import { MigrationAssessment } from './MigrationAssessment';
import { initialPlan, newTable } from '@/lib/migration';
import type { AssessmentAttempt } from '@rayfin-app/shared';

describe('migration runbook', () => {
  beforeEach(() => {
    HTMLElement.prototype.scrollIntoView = vi.fn();
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false })));
    Object.defineProperty(HTMLElement.prototype, 'animate', { configurable: true, value: vi.fn(() => ({ cancel: vi.fn() })) });
  });

  it('switches reading modes without hiding safety boundaries or marking any step complete', () => {
    const assessment = vi.fn();
    const choose = vi.fn();
    render(<MigrationGuide onChooseEndpoint={choose} onAssessment={assessment} />);
    const steps = [...document.querySelectorAll<HTMLDetailsElement>('details[data-guide-step]')];
    fireEvent.click(screen.getByRole('button', { name: 'Concise guide' }));
    expect(steps.every(step => !step.open)).toBe(true);
    expect(screen.getByRole('button', { name: 'Concise guide' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('region', { name: 'Guide safety boundaries' })).toBeVisible();
    expect(screen.getByRole('region', { name: 'New metadata sync defaults' })).toBeVisible();
    expect(screen.getByRole('tabpanel')).toBeVisible();
    expect(screen.queryByText('Illustrative layout - not live evidence')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Full guide' }));
    expect(steps.every(step => step.open)).toBe(true);
    expect(screen.getAllByText('Illustrative layout - not live evidence')).toHaveLength(6);
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(assessment).not.toHaveBeenCalled();
    expect(choose).not.toHaveBeenCalled();
  });

  it('reveals linked chapters from a concise runbook while keeping operational callbacks idle', () => {
    const assessment = vi.fn();
    render(<MigrationGuide onChooseEndpoint={vi.fn()} onAssessment={assessment} />);
    fireEvent.click(screen.getByRole('button', { name: 'Concise guide' }));
    fireEvent.click(screen.getByRole('link', { name: 'Assess & upgrade' }));
    const section = document.querySelector<HTMLElement>('#guide-execute')!;
    expect(section).toHaveFocus();
    expect([...section.querySelectorAll('details')].every(step => step.open)).toBe(true);
    expect(within(section).getByText(/Do not resubmit while pending or unknown/)).toBeVisible();
    expect(assessment).not.toHaveBeenCalled();
  });

  it('keeps six chronological steps, safe blocker guidance and navigation without self-certified readiness', () => {
    const choose = vi.fn();
    const assessment = vi.fn();
    render(<MigrationGuide onChooseEndpoint={choose} onAssessment={assessment} />);
    const steps = screen.getAllByRole('listitem').filter(element => element.querySelector('h3'));
    expect(steps.map(element => element.querySelector('h3')?.textContent)).toEqual([
      'Prepare outside the app', 'Check the current sync version', 'Assess the endpoint',
      'Upgrade this endpoint', 'Check synchronization and consumers outside the app', 'Review pipelines after validation',
    ]);
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    const defaults = screen.getByRole('region', { name: 'New metadata sync defaults' });
    expect(defaults).toHaveTextContent(/V1 and V2 can coexist/);
    expect(defaults).toHaveTextContent(/Assess and upgrade where required/);
    expect(defaults).toHaveTextContent(/Default enabled does not mean existing endpoints upgraded/);
    expect(defaults).not.toHaveTextContent('Requires migration');
    expect(screen.getByText(/Discovery inventories resources; it does not verify/)).toBeVisible();
    fireEvent.click(screen.getByRole('tab', { name: 'Column mapping by ID' }));
    const detail = screen.getByRole('tabpanel', { name: 'Column mapping by ID' });
    expect(screen.getAllByRole('tabpanel')).toHaveLength(1);
    expect(within(detail).getByText(/A direct table-property edit is not universally safe/)).toBeVisible();
    expect(within(detail).getByText(/Always rerun preflight/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Choose an endpoint' }));
    expect(choose).toHaveBeenCalledOnce();
    expect(assessment).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('link', { name: 'Validate' }));
    expect(document.querySelector('#guide-validate')).toHaveFocus();
    expect(screen.getByRole('link', { name: 'Validate' })).toHaveAttribute('aria-current', 'location');
  });

  it.each([
    ['Multipart checkpoints detected', 'multipart-checkpoints'],
    ['More than 1,000 commits since the last checkpoint', 'checkpoint-commit-count'],
    ['Column mapping by ID', 'column-mapping-id'],
    ['An unfamiliar readiness finding', 'guide-blockers'],
  ])('routes table finding "%s" to guidance without changing its result', (finding, target) => {
    const remediation = vi.fn();
    const run = vi.fn();
    render(<MigrationAssessment kind="preflight" busy={false} plan={{ ...initialPlan,
      workspaceId: '00000000-0000-0000-0000-000000000001', endpointId: '00000000-0000-0000-0000-000000000002',
      preflightAttempt: { kind: 'preflight', workspaceId: '00000000-0000-0000-0000-000000000001', endpointId: '00000000-0000-0000-0000-000000000002',
        state: 'Succeeded', requestedAt: '2026-11-16T15:00:00Z', observedAt: '2026-11-16T15:01:00Z',
        httpStatus: 200, requestId: 'synthetic-result', operationId: null, retryAfterSeconds: null, message: 'Synthetic normalized result.' },
      preflightEvidence: 'Reviewed table evidence', tables: [{ ...newTable('dbo.Events'), readiness: 'fail', finding }],
    }} onRun={run} onRemediation={remediation} />);
    expect(screen.getByRole('table')).toHaveTextContent(finding);
    fireEvent.click(screen.getByLabelText('Details for dbo.Events'));
    fireEvent.click(screen.getByRole('button', { name: target === 'guide-blockers' ? 'Review common preflight blockers' : 'Review remediation guidance for dbo.Events' }));
    expect(remediation).toHaveBeenCalledWith(target);
    expect(run).not.toHaveBeenCalled();
    expect(screen.getByRole('table')).toHaveTextContent(finding);
  });

  it.each(['version', 'preflight'] as const)('shows the endpoint %s API URL and observation metadata without another remediation disclosure', kind => {
    const workspaceId = '00000000-0000-0000-0000-000000000001';
    const endpointId = '00000000-0000-0000-0000-000000000002';
    const operationId = '00000000-0000-0000-0000-000000000003';
    const onRun = vi.fn();
    const onRemediation = vi.fn();
    const attempt = { kind, workspaceId, endpointId, requestedAt: '2026-11-16T14:00:00Z', observedAt: '2026-11-16T14:01:00Z',
      state: 'Pending' as const, httpStatus: 202, requestId: 'request-reference', operationId, retryAfterSeconds: 30,
      message: 'Assessment is still running.' };
    render(<MigrationAssessment kind={kind} busy={false} plan={{ ...initialPlan, workspaceId, endpointId,
      [kind === 'version' ? 'versionAttempt' : 'preflightAttempt']: attempt }} onRun={onRun} onRemediation={onRemediation} />);
    fireEvent.click(screen.getByText('API trace details', { selector: 'summary' }));
    const route = kind === 'version' ? 'metadataSyncMigrationStatus' : 'preflightMetadataSyncUpgrade';
    expect(screen.getByLabelText(`${kind === 'version' ? 'GET' : 'POST'} https://api.fabric.microsoft.com/v1/workspaces/${workspaceId}/sqlEndpoints/${endpointId}/${route}`)).toBeVisible();
    expect(screen.getByLabelText(`GET https://api.fabric.microsoft.com/v1/operations/${operationId}`)).toBeVisible();
    expect(screen.getByText('request-reference')).toBeVisible();
    expect(screen.getByText('Retry-After (seconds)').nextElementSibling).toHaveTextContent('30');
    expect(screen.queryByText('Remediation guidance', { selector: 'summary' })).not.toBeInTheDocument();
    if (kind === 'preflight') {
      expect(screen.queryByRole('region', { name: 'Preflight empty state' })).not.toBeInTheDocument();
      expect(screen.getByText('Preflight in progress')).toBeVisible();
      expect(screen.queryByRole('button', { name: 'Review common preflight blockers' })).not.toBeInTheDocument();
    }
    expect(onRun).not.toHaveBeenCalled();
  });

  it.each([undefined, 'Unavailable', 'Unknown'] satisfies (AssessmentAttempt['state'] | undefined)[])('does not present retained blockers as returned API results when the latest state is %s', state => {
    const workspaceId = '00000000-0000-0000-0000-000000000001';
    const endpointId = '00000000-0000-0000-0000-000000000002';
    const attempt: AssessmentAttempt | undefined = state ? { kind: 'preflight', workspaceId, endpointId, state,
      requestedAt: '2026-11-16T15:00:00Z', observedAt: '2026-11-16T15:01:00Z', httpStatus: 404,
      requestId: null, operationId: null, retryAfterSeconds: null, message: 'Synthetic attempt.' } : undefined;
    render(<MigrationAssessment kind="preflight" busy={false} onRun={vi.fn()} onRemediation={vi.fn()}
      plan={{ ...initialPlan, workspaceId, endpointId, preflightAttempt: attempt, preflightEvidence: 'Legacy readiness evidence',
        tables: [{ ...newTable('dbo.OldBlocker'), readiness: 'fail', finding: 'Multipart checkpoints' }] }} />);
    expect(screen.queryByRole('button', { name: 'Review common preflight blockers' })).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Result count filters' })).not.toBeInTheDocument();
    expect(screen.queryByText('Execution safeguards')).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Preflight action panel' })).toBeVisible();
  });

  it('starts at Defaults and supports focused section jumps without marking workflow progress', () => {
    render(<MigrationGuide onChooseEndpoint={vi.fn()} onAssessment={vi.fn()} />);
    const navigation = screen.getByRole('navigation', { name: 'Migration guide sections' });
    const defaults = within(navigation).getByRole('link', { name: 'Defaults' });
    expect(defaults).toHaveAttribute('aria-current', 'location');
    fireEvent.click(within(navigation).getByRole('link', { name: 'Prepare' }));
    expect(document.querySelector('#guide-prepare')).toHaveFocus();
    fireEvent.click(defaults);
    expect(screen.getByRole('region', { name: 'New metadata sync defaults' })).toHaveFocus();
    expect(defaults).toHaveAttribute('aria-current', 'location');
    expect(within(navigation).getByRole('link', { name: 'Prepare' })).not.toHaveAttribute('aria-current');
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });

  it('expands and collapses only the six steps, preserving individual disclosure and blocker selection', () => {
    render(<MigrationGuide onChooseEndpoint={vi.fn()} onAssessment={vi.fn()} />);
    const steps = [...document.querySelectorAll<HTMLDetailsElement>('details[data-guide-step]')];
    expect(steps.map(step => step.open)).toEqual([true, false, false, false, false, false]);
    fireEvent.click(screen.getByRole('button', { name: 'Expand all steps' }));
    expect(steps.every(step => step.open)).toBe(true);
    expect(screen.getByText(/\/upgradeMetadataSync$/)).toBeVisible();
    fireEvent.click(screen.getByLabelText('02 Check the current sync version'));
    expect(steps[1].open).toBe(false);
    expect(steps.filter(step => step.open)).toHaveLength(5);
    fireEvent.click(screen.getByRole('tab', { name: 'Column mapping by ID' }));
    expect(steps.filter(step => step.open)).toHaveLength(5);
    fireEvent.click(screen.getByRole('button', { name: 'Collapse all steps' }));
    expect(steps.every(step => !step.open)).toBe(true);
    expect(screen.getByRole('tabpanel', { name: 'Column mapping by ID' })).toBeVisible();
    expect(screen.getByRole('region', { name: 'New metadata sync defaults' })).toBeVisible();
    expect(screen.getByRole('region', { name: 'Authoritative references' })).toBeVisible();
    for (const step of steps) expect(step.querySelector('summary')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'A. Prepare & identify' })).toBeVisible();
    fireEvent.click(screen.getByLabelText('03 Assess the endpoint'));
    expect(steps[2].open).toBe(true);
    expect(steps.filter(step => step.open)).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Expand all steps' }));
    expect(steps.every(step => step.open)).toBe(true);
  });

  it('prioritizes assessment deep links arriving after an ordinary guide visit', () => {
    const props = { onChooseEndpoint: vi.fn(), onAssessment: vi.fn() };
    const view = render(<MigrationGuide {...props} />);
    expect(screen.getByRole('link', { name: 'Defaults' })).toHaveAttribute('aria-current', 'location');
    view.rerender(<MigrationGuide {...props} target={{ id: 'column-mapping-id', revision: 1 }} />);
    expect(screen.getByRole('link', { name: 'Blockers' })).toHaveAttribute('aria-current', 'location');
    expect(screen.getByRole('link', { name: 'Defaults' })).not.toHaveAttribute('aria-current');
    expect(document.querySelector('#column-mapping-id')).toHaveFocus();
    expect(screen.getByLabelText('01 Prepare outside the app').closest('details')).not.toHaveAttribute('open');
    fireEvent.click(screen.getByRole('link', { name: 'Validate' }));
    expect(screen.getByRole('link', { name: 'Validate' })).toHaveAttribute('aria-current', 'location');
    view.rerender(<MigrationGuide {...props} target={{ id: 'column-mapping-id', revision: 2 }} />);
    expect(screen.getByRole('link', { name: 'Blockers' })).toHaveAttribute('aria-current', 'location');
  });

  it('selects and focuses targeted guidance instead of expanding planning, and exposes non-executable API guidance', () => {
    render(<MigrationGuide target={{ id: 'checkpoint-commit-count', revision: 1 }} endpointName="Selected endpoint"
      onChooseEndpoint={vi.fn()} onAssessment={vi.fn()} />);
    const details = document.querySelector('#checkpoint-commit-count')!;
    expect(details).toHaveFocus();
    expect(screen.getByRole('tab', { name: 'More than 1,000 commits since the last checkpoint' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByLabelText('01 Prepare outside the app').closest('details')).not.toHaveAttribute('open');
    expect(details).toHaveTextContent('do not delete transaction logs');
    expect(screen.getByRole('button', { name: 'Open endpoint assessment' })).toBeVisible();
    fireEvent.click(screen.getByLabelText('03 Assess the endpoint'));
    expect(screen.getByText(/\/preflightMetadataSyncUpgrade$/)).toBeVisible();
    expect(screen.getByText(/Incomplete or empty endpoint-wide results/)).toBeVisible();
  });

  it('supports roving keyboard selection and repeated deep links with a single guidance panel', () => {
    const view = render(<MigrationGuide onChooseEndpoint={vi.fn()} onAssessment={vi.fn()} />);
    expect(screen.getByLabelText('01 Prepare outside the app').closest('details')).toHaveAttribute('open');
    const first = screen.getByRole('tab', { name: 'Multipart checkpoints' });
    fireEvent.keyDown(first, { key: 'End' });
    const last = screen.getByRole('tab', { name: 'Column mapping by ID' });
    expect(last).toHaveFocus();
    expect(last).toHaveAttribute('aria-selected', 'true');
    expect(first).toHaveAttribute('tabindex', '-1');
    expect(screen.getByRole('tabpanel')).toHaveAccessibleName('Column mapping by ID');
    fireEvent.keyDown(last, { key: 'ArrowRight' });
    expect(first).toHaveFocus();
    expect(first).toHaveAttribute('aria-selected', 'true');
    const props = { onChooseEndpoint: vi.fn(), onAssessment: vi.fn() };
    view.rerender(<MigrationGuide {...props} target={{ id: 'column-mapping-id', revision: 1 }} />);
    expect(document.querySelector('#column-mapping-id')).toHaveFocus();
    fireEvent.click(first);
    expect(first).toHaveAttribute('aria-selected', 'true');
    view.rerender(<MigrationGuide {...props} target={{ id: 'column-mapping-id', revision: 2 }} />);
    expect(last).toHaveAttribute('aria-selected', 'true');
    expect(document.querySelector('#column-mapping-id')).toHaveFocus();
  });

  it('keeps the guidance node and keyboard focus stable during selection, and skips fading with reduced motion', () => {
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true })));
    render(<MigrationGuide onChooseEndpoint={vi.fn()} onAssessment={vi.fn()} />);
    const panel = screen.getByRole('tabpanel');
    const first = screen.getByRole('tab', { name: 'Multipart checkpoints' });
    fireEvent.keyDown(first, { key: 'End' });
    expect(screen.getByRole('tabpanel')).toBe(panel);
    expect(screen.getByRole('tab', { name: 'Column mapping by ID' })).toHaveFocus();
    expect(HTMLElement.prototype.animate).not.toHaveBeenCalled();
    expect(within(panel).getByRole('link', { name: 'Review Databricks column mapping removal' })).toBeVisible();
  });
});
