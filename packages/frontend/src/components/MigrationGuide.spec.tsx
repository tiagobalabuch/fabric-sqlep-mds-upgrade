import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MigrationGuide } from './MigrationGuide';
import { MigrationAssessment } from './MigrationAssessment';
import { initialPlan, newTable } from '@/lib/migration';
import type { AssessmentAttempt } from '@rayfin-app/shared';

describe('migration runbook', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/');
    HTMLElement.prototype.scrollIntoView = vi.fn();
  });

  it('defaults to one freely selectable panel with preparation, explicit safety, and no completion state', () => {
    const assessment = vi.fn();
    const choose = vi.fn();
    render(<MigrationGuide onChooseEndpoint={choose} onAssessment={assessment} />);
    expect(screen.getAllByRole('tabpanel')).toHaveLength(1);
    const panel = screen.getByRole('tabpanel', { name: 'Check version' });
    expect(panel).toHaveTextContent('What to do');
    expect(panel).toHaveTextContent('Expected evidence');
    expect(panel).toHaveTextContent('If blocked');
    expect(panel).toHaveTextContent('Unknown is not V1 or V2');
    expect(panel).toHaveTextContent('V1 and V2 can coexist');
    expect(panel).toHaveTextContent('Default enabled does not mean existing endpoints upgraded');
    expect(screen.getByText('Guidance only. No operations run here.')).toBeVisible();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Expand all steps' })).not.toBeInTheDocument();
    expect(assessment).not.toHaveBeenCalled();
    expect(choose).not.toHaveBeenCalled();
  });

  it('switches directly to any panel without certifying readiness or running operations', () => {
    const assessment = vi.fn();
    const choose = vi.fn();
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    render(<MigrationGuide endpointName="Finance endpoint" onChooseEndpoint={choose} onAssessment={assessment} />);
    fireEvent.click(screen.getByRole('tab', { name: /Upgrade/ }));
    expect(screen.getAllByRole('tabpanel')).toHaveLength(1);
    expect(screen.getByRole('tabpanel', { name: 'Upgrade' })).toHaveTextContent('Do not resubmit while pending or unknown');
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Do not update pipelines before resolving partial completion');
    expect(screen.getByRole('tab', { name: /Upgrade/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: /Check version/ })).toHaveAttribute('aria-selected', 'false');
    fireEvent.click(screen.getByRole('tab', { name: /Preflight/ }));
    expect(screen.getByRole('tabpanel', { name: 'Preflight' })).toHaveTextContent('Incomplete or empty endpoint-wide results do not establish readiness');
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Track pending or unknown assessments');
    expect(assessment).not.toHaveBeenCalled();
    expect(choose).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Open endpoint assessment' }));
    expect(assessment).toHaveBeenCalledOnce();
    expect(fetch).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('shows technical table warnings separately from external freshness and consumer acceptance', () => {
    render(<MigrationGuide onChooseEndpoint={vi.fn()} onAssessment={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Validate results/ }));
    const panel = screen.getByRole('tabpanel', { name: 'Validate results' });
    expect(panel).toHaveTextContent('V2 alone does not establish completion');
    expect(panel).toHaveTextContent('failed tables remain V1 and do not sync automatically');
    expect(panel).toHaveTextContent('With no successful tables, the endpoint remains V1');
    const external = within(panel).getByRole('region', { name: 'External follow-up — separate from technical completion' });
    expect(external).toHaveTextContent('A zero is_blocked flag alone does not prove freshness or table sync version');
    fireEvent.click(within(panel).getByText('External freshness, consumers, and pipeline follow-up', { selector: 'summary' }));
    expect(within(panel).getByText(/Remove unnecessary routine blanket metadata refresh calls only for successfully upgraded tables/)).toBeVisible();
    expect(within(panel).getByText(/Rerun each affected pipeline end to end/)).toBeVisible();
  });

  it('provides all guidance and a TOC in full mode, then returns to the selected focused panel', () => {
    const choose = vi.fn();
    render(<MigrationGuide onChooseEndpoint={choose} onAssessment={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Preflight/ }));
    const readingMode = screen.getByRole('button', { name: 'Read full guide' });
    readingMode.focus();
    fireEvent.click(readingMode);
    expect(readingMode).toHaveFocus();
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
    expect(screen.queryByRole('tabpanel')).not.toBeInTheDocument();
    const contents = screen.getByRole('navigation', { name: 'Full migration guide contents' });
    expect(within(contents).getAllByRole('link')).toHaveLength(5);
    const disclosures = [...document.querySelectorAll('details')];
    expect(disclosures).toHaveLength(7);
    expect(disclosures.every(detail => detail.open)).toBe(true);
    expect(screen.getByText(/do not delete transaction logs as a shortcut/)).toBeVisible();
    expect(screen.getByText(/A direct table-property edit is not universally safe/)).toBeVisible();
    expect(screen.getByText(/If explicit refresh is still required/)).toBeVisible();
    expect(screen.getByText(/GET https:\/\/api.fabric.microsoft.com/)).toBeVisible();
    expect(screen.getByRole('region', { name: 'Authoritative references' })).toBeVisible();
    fireEvent.click(within(contents).getByRole('link', { name: 'Upgrade' }));
    expect(screen.getByRole('region', { name: 'Upgrade' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Return to focused guide' }));
    expect(screen.getAllByRole('tabpanel')).toHaveLength(1);
    expect(screen.getByRole('tabpanel', { name: 'Upgrade' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Choose an endpoint' }));
    expect(choose).toHaveBeenCalledOnce();
  });

  it('uses roving tab focus with arrow wrapping, Home and End, not completion semantics', () => {
    render(<MigrationGuide onChooseEndpoint={vi.fn()} onAssessment={vi.fn()} />);
    const first = screen.getByRole('tab', { name: /Check version/ });
    fireEvent.keyDown(first, { key: 'End' });
    const last = screen.getByRole('tab', { name: /Validate results/ });
    expect(last).toHaveFocus();
    expect(last).toHaveAttribute('aria-selected', 'true');
    expect(first).toHaveAttribute('tabindex', '-1');
    fireEvent.keyDown(last, { key: 'ArrowRight' });
    expect(first).toHaveFocus();
    fireEvent.keyDown(first, { key: 'ArrowLeft' });
    expect(last).toHaveFocus();
    fireEvent.keyDown(last, { key: 'Home' });
    expect(first).toHaveFocus();
    fireEvent.keyDown(first, { key: 'ArrowDown' });
    expect(screen.getByRole('tab', { name: /Preflight/ })).toHaveFocus();
    expect(screen.getAllByRole('tabpanel')).toHaveLength(1);
    vi.spyOn(last, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, window.innerHeight + 20, 200, 80));
    fireEvent.keyDown(screen.getByRole('tab', { name: /Preflight/ }), { key: 'End' });
    expect(last).toHaveFocus();
    expect(HTMLElement.prototype.scrollIntoView).toHaveBeenCalledExactlyOnceWith({ block: 'nearest', behavior: 'instant' });
  });

  it('switches focused steps in place without scrolling or moving focus into the panel', () => {
    render(<MigrationGuide onChooseEndpoint={vi.fn()} onAssessment={vi.fn()} />);
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    for (const name of ['Preflight', 'Upgrade', 'Validate results', 'Check version']) {
      const tab = screen.getByRole('tab', { name });
      fireEvent.click(tab);
      expect(tab).toHaveFocus();
      expect(screen.getByRole('tabpanel', { name })).toBeVisible();
    }
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Check version' }), { key: 'End' });
    expect(screen.getByRole('tab', { name: 'Validate results' })).toHaveFocus();
    expect(HTMLElement.prototype.scrollIntoView).not.toHaveBeenCalled();
    expect(focus).toHaveBeenLastCalledWith({ preventScroll: true });
    focus.mockRestore();
  });

  it.each([
    ['guide-defaults', 'Check version'], ['guide-prepare', 'Check version'],
    ['guide-blockers', 'Preflight'], ['guide-execute', 'Upgrade'], ['guide-validate', 'Validate results'],
    ['multipart-checkpoints', 'Preflight'], ['checkpoint-commit-count', 'Preflight'], ['column-mapping-id', 'Preflight'],
  ])('reveals an initial legacy hash #%s in %s', (hash, panel) => {
    window.history.replaceState(null, '', `/#${hash}`);
    render(<MigrationGuide onChooseEndpoint={vi.fn()} onAssessment={vi.fn()} />);
    expect(screen.getAllByRole('tabpanel')).toHaveLength(1);
    expect(screen.getByRole('tabpanel', { name: panel })).toBeVisible();
    const detail = document.getElementById(hash)?.closest('details');
    if (detail) {
      expect(detail).toHaveAttribute('open');
      expect(document.getElementById(hash)).toHaveFocus();
    }
  });

  it('handles repeated target revisions and live hashes without resetting the endpoint or calling operations', () => {
    const props = { endpointName: 'Retained endpoint', onChooseEndpoint: vi.fn(), onAssessment: vi.fn() };
    const view = render(<MigrationGuide {...props} />);
    view.rerender(<MigrationGuide {...props} target={{ id: 'column-mapping-id', revision: 1 }} />);
    const blocker = document.getElementById('column-mapping-id')!;
    expect(blocker).toHaveFocus();
    expect(blocker.closest('details')).toHaveAttribute('open');
    expect(screen.getByText(/A direct table-property edit is not universally safe/)).toBeVisible();
    fireEvent.click(screen.getByRole('tab', { name: /Validate results/ }));
    view.rerender(<MigrationGuide {...props} target={{ id: 'column-mapping-id', revision: 1 }} />);
    expect(screen.getByRole('tabpanel', { name: 'Validate results' })).toBeVisible();
    view.rerender(<MigrationGuide {...props} target={{ id: 'column-mapping-id', revision: 2 }} />);
    expect(blocker).toHaveFocus();
    expect(screen.getByRole('tabpanel', { name: 'Preflight' })).toBeVisible();
    window.history.replaceState(window.history.state, '', '/#checkpoint-commit-count');
    fireEvent(window, new HashChangeEvent('hashchange'));
    expect(document.getElementById('checkpoint-commit-count')).toHaveFocus();
    expect(screen.getByText(/do not delete transaction logs as a shortcut/)).toBeVisible();
    expect(screen.getByText('Selected endpoint: Retained endpoint. Fabric calls in the workflow use the app owner\'s access and records are shared. Keep tokens out of evidence.')).toBeVisible();
    expect(props.onAssessment).not.toHaveBeenCalled();
    expect(props.onChooseEndpoint).not.toHaveBeenCalled();
  });

  it('preserves history state and follows browser Back, including the original default panel', async () => {
    const operationContext = { operationId: 'pending-operation', endpointId: 'retained-endpoint' };
    window.history.replaceState(operationContext, '', '/');
    render(<MigrationGuide onChooseEndpoint={vi.fn()} onAssessment={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: /Preflight/ }));
    expect(window.location.hash).toBe('#guide-preflight');
    expect(window.history.state).toEqual(operationContext);
    fireEvent.click(screen.getByRole('tab', { name: /Upgrade/ }));
    window.history.back();
    await waitFor(() => expect(screen.getByRole('tabpanel', { name: 'Preflight' })).toBeVisible());
    expect(window.history.state).toEqual(operationContext);
    window.history.back();
    await waitFor(() => expect(screen.getByRole('tabpanel', { name: 'Check version' })).toBeVisible());
    expect(window.location.hash).toBe('');
  });

  it('leaves unrelated fragments, query parameters, and unresolved operation context untouched', () => {
    const operationContext = { operationId: 'unknown-operation' };
    window.history.replaceState(operationContext, '', '/?endpoint=retained#operation/pending');
    const props = { onChooseEndpoint: vi.fn(), onAssessment: vi.fn() };
    const view = render(<MigrationGuide {...props} />);
    fireEvent.click(screen.getByRole('tab', { name: /Upgrade/ }));
    expect(window.location.hash).toBe('#operation/pending');
    expect(window.location.search).toBe('?endpoint=retained');
    expect(window.history.state).toEqual(operationContext);
    window.history.replaceState(operationContext, '', '/?endpoint=retained#unrelated');
    fireEvent(window, new HashChangeEvent('hashchange'));
    expect(screen.getByRole('tabpanel', { name: 'Upgrade' })).toBeVisible();
    view.rerender(<MigrationGuide {...props} target={{ id: 'multipart-checkpoints', revision: 1 }} />);
    expect(screen.getByRole('tabpanel', { name: 'Preflight' })).toBeVisible();
    expect(document.getElementById('multipart-checkpoints')).toHaveFocus();
    expect(window.location.hash).toBe('#unrelated');
    expect(window.history.state).toEqual(operationContext);
    expect(props.onAssessment).not.toHaveBeenCalled();
    expect(props.onChooseEndpoint).not.toHaveBeenCalled();
  });

  it('opens the complete references view for an initial references hash', () => {
    window.history.replaceState(null, '', '/#guide-references');
    render(<MigrationGuide onChooseEndpoint={vi.fn()} onAssessment={vi.fn()} />);
    expect(screen.getByRole('navigation', { name: 'Full migration guide contents' })).toBeVisible();
    expect(screen.getByRole('region', { name: 'Authoritative references' })).toHaveFocus();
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
});
