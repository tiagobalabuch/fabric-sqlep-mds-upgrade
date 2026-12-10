import { useEffect, useRef, useState } from 'react';
import { ArrowRight, ArrowUpRight, ClipboardCheck, Database, Info, ListChecks, Upload } from 'lucide-react';
import { guideSteps } from '@/lib/migration';
import { guideResources, preflightBlockers } from '@/lib/migration-guide';

const link = 'inline-flex min-h-control items-center gap-200 rounded-lg px-200 py-100 text-200 font-medium text-primary hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring';
const steps = [
  { id: 'guide-version', title: 'Check version', Icon: Database, description: 'Identify the endpoint and prepare.',
    action: 'Record the target and change plan, then open the endpoint workflow to check its current sync version.',
    evidence: 'Workspace and endpoint IDs, responsible owner, supported version response, and UTC observation time.',
    blocked: 'Unknown is not V1 or V2. Review access, identifiers, and the saved API trace before continuing.',
    caution: 'A workspace default does not establish an existing endpoint’s version. Even when it reports V2, check for tables still on legacy sync or unable to synchronize.',
    details: 'Preparation and version reference', resources: [0, 1] },
  { id: 'guide-preflight', title: 'Preflight', Icon: ListChecks, description: 'Reconcile coverage and blockers.',
    action: 'Assess readiness for the entire SQL endpoint in the workflow, reconcile the required inventory, and review returned table findings.',
    evidence: 'Complete endpoint-wide table coverage, eligibility, and returned blockers. No customer-entered table list is required.',
    blocked: 'Resolve findings using runtime-supported remediation, then rerun preflight. A completed remediation notebook is not assessment success.',
    caution: 'Incomplete or empty endpoint-wide results do not establish readiness. Discovery inventories resources; it does not verify blockers. Track pending or unknown assessments before another submission.',
    details: 'Assessment API reference', resources: [1, 4] },
  { id: 'guide-upgrade', title: 'Upgrade', Icon: Upload, description: 'Review safeguards and track the operation.',
    action: 'Review the selected endpoint and passing safeguards in the workflow, obtain approval, then explicitly confirm Start upgrade there.',
    evidence: 'Saved operation state, request and operation references, and per-table upgrade outcomes.',
    blocked: 'Do not resubmit while pending or unknown. Investigate and track the saved operation first; an accepted request is submission, not completion.',
    caution: 'For a partial upgrade, retain per-table results, remediate remaining tables, rerun preflight, and obtain approval for a controlled retry. Do not update pipelines before resolving partial completion.',
    details: 'Upgrade and operation reference', resources: [1] },
  { id: 'guide-results', title: 'Validate results', Icon: ClipboardCheck, description: 'Separate technical results from acceptance.',
    action: 'Wait for the upgrade operation to finish, verify the recorded version, and review every required table’s upgrade result.',
    evidence: 'Finished operation, version verification, and complete expected table outcomes. Record external acceptance references separately.',
    blocked: 'Investigate missing, failed, or incomplete table results before accepting technical completion. Investigate external check failures before organizational acceptance.',
    caution: 'V2 alone does not establish completion. At least one successful table makes the endpoint V2; failed tables remain V1 and do not sync automatically. With no successful tables, the endpoint remains V1.',
    details: 'External freshness, consumers, and pipeline follow-up', resources: [2, 3] },
] as const;
const aliases: Record<string, number> = {
  'guide-defaults': 0, 'guide-prepare': 0,
  'guide-blockers': 1, 'guide-runbook': 0,
  'guide-execute': 2, 'guide-validate': 3,
};

function destination(id: string) {
  const blocker = preflightBlockers.find(item => item.id === id);
  const index = steps.findIndex(step => step.id === id);
  if (blocker) return { index: 1, id };
  if (index >= 0) return { index, id };
  if (id in aliases) return { index: aliases[id], id };
  if (id === 'guide-references') return { index: 0, id };
  return undefined;
}

function locationDestination() {
  return destination(window.location.hash.slice(1));
}

function recordLocation(id: string) {
  const url = new URL(window.location.href);
  // Only standalone guide fragments belong to this component; preserve unrelated operation context.
  if (!url.hash || destination(url.hash.slice(1))) {
    url.hash = id;
  } else return;
  if (url.href !== window.location.href) window.history.pushState(window.history.state, '', url);
}

function Reference({ index }: { index: number }) {
  const resource = guideResources[index];
  return <a className={link} href={resource.url} target="_blank" rel="noreferrer">
    {resource.label}<ArrowUpRight aria-hidden="true" className="icon-size-200 shrink-0" />
  </a>;
}

function Points({ items }: { items: readonly string[] }) {
  return <ul className="list-disc space-y-200 pl-400 text-200 leading-relaxed text-metadata-foreground">
    {items.map(point => <li key={point}>{point}</li>)}
  </ul>;
}

function ApiReference({ method, route }: { method: string; route: string }) {
  return <div className="space-y-200 rounded-lg border border-border bg-background p-300 text-200">
    <p className="font-medium">API reference (not an executable request)</p>
    <p className="break-all font-monospace">{method} https://api.fabric.microsoft.com/v1/workspaces/{'{workspaceId}'}/sqlEndpoints/{'{sqlEndpointId}'}/{route}</p>
    <p className="text-metadata-foreground">Confirm current API requirements and response/operation schemas before automation. Follow documented polling and retry guidance.</p>
  </div>;
}

export function MigrationGuide({ target, endpointName, onAssessment, onChooseEndpoint }: {
  target?: { id: string; revision: number }; endpointName?: string;
  onAssessment(): void; onChooseEndpoint(): void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const panels = useRef<HTMLDivElement>(null);
  const [panelMinHeight, setPanelMinHeight] = useState(0);
  const [full, setFull] = useState(() => (destination(target?.id ?? '') ?? locationDestination())?.id === 'guide-references');
  const [location, setLocation] = useState(() => destination(target?.id ?? '') ?? locationDestination() ?? { index: 0, id: steps[0].id });
  const [focusRequest, setFocusRequest] = useState(() => {
    const id = target?.id ?? locationDestination()?.id;
    return id ? { id, fallbackId: steps[location.index].id } : null;
  });
  const [expandedBlocker, setExpandedBlocker] = useState<string | null>(() =>
    preflightBlockers.some(item => item.id === location.id) ? location.id : null);
  const [previousTarget, setPreviousTarget] = useState({ id: target?.id, revision: target?.revision });

  if (previousTarget.id !== target?.id || previousTarget.revision !== target?.revision) {
    setPreviousTarget({ id: target?.id, revision: target?.revision });
    const next = destination(target?.id ?? '');
    if (next) {
      setLocation(next);
      if (preflightBlockers.some(item => item.id === next.id)) setExpandedBlocker(next.id);
      if (next.id === 'guide-references') setFull(true);
      setFocusRequest({ id: next.id, fallbackId: steps[next.index].id });
    }
  }

  function reveal(id: string, updateUrl = false) {
    const next = destination(id);
    if (!next) return;
    setLocation(next);
    if (preflightBlockers.some(item => item.id === id)) setExpandedBlocker(id);
    if (id === 'guide-references') setFull(true);
    setFocusRequest({ id, fallbackId: steps[next.index].id });
    if (updateUrl) recordLocation(id);
  }

  function selectStep(index: number, ensureVisible = false) {
    const id = steps[index].id;
    const tab = container.current?.querySelector<HTMLElement>(`#${id}-tab`);
    tab?.focus({ preventScroll: true });
    if (ensureVisible && tab) {
      const bounds = tab.getBoundingClientRect();
      if (bounds.top < 0 || bounds.bottom > window.innerHeight) tab.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    }
    // Keep a shorter panel from clamping the document's current scroll position.
    const top = panels.current?.getBoundingClientRect().top;
    if (top != null) setPanelMinHeight(Math.max(0, window.innerHeight - top));
    setLocation({ index, id });
    setFocusRequest(null);
    recordLocation(id);
  }

  useEffect(() => {
    const followLocation = () => {
      const next = locationDestination();
      if (next) reveal(next.id);
      else if (!window.location.hash) reveal(steps[0].id);
    };
    window.addEventListener('hashchange', followLocation);
    window.addEventListener('popstate', followLocation);
    return () => {
      window.removeEventListener('hashchange', followLocation);
      window.removeEventListener('popstate', followLocation);
    };
  }, []);

  useEffect(() => {
    if (!focusRequest) return;
    const element = [...(container.current?.querySelectorAll<HTMLElement>('[id]') ?? [])].find(item => item.id === focusRequest.id)
      ?? container.current?.querySelector<HTMLElement>(`#${focusRequest.fallbackId}`);
    element?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    element?.focus({ preventScroll: true });
  }, [focusRequest]);

  return <div ref={container} className="min-w-0 space-y-400 [overflow-wrap:anywhere]">
    <header className="flex flex-wrap items-start justify-between gap-300">
      <div>
        <h2 className="text-500 font-semibold">Migration guide</h2>
        <p className="mt-100 text-200 text-metadata-foreground">Choose the guidance you need. Selection is not workflow progress.</p>
      </div>
      <button className={`${link} border border-border bg-card`} aria-pressed={full}
        onClick={() => setFull(value => !value)}>{full ? 'Return to focused guide' : 'Read full guide'}</button>
    </header>
    <p className="flex items-center gap-200 text-200 text-metadata-foreground">
      <Info aria-hidden="true" className="icon-size-200 shrink-0" />Guidance only. No operations run here.
    </p>
    <p className="text-200 text-metadata-foreground">{endpointName ? `Selected endpoint: ${endpointName}.` : 'No endpoint selected.'} Fabric calls in the workflow use the app owner's access and records are shared. Keep tokens out of evidence.</p>

    {full ? <nav aria-label="Full migration guide contents" className="rounded-xl border border-border bg-card p-400">
      <p className="mb-200 text-300 font-semibold">Contents · all guidance for search and printing</p>
      <div className="flex flex-wrap gap-200">
        {steps.map(step => <a key={step.id} className={link} href={`#${step.id}`}
          onClick={event => { event.preventDefault(); reveal(step.id, true); }}>{step.title}</a>)}
        <a className={link} href="#guide-references" onClick={event => { event.preventDefault(); reveal('guide-references', true); }}>References</a>
      </div>
    </nav> : <div role="tablist" aria-label="Migration guide steps" className="grid gap-200 sm:grid-cols-2 lg:grid-cols-4">
      {steps.map(({ id, title, Icon, description }, index) => <button key={id} type="button" role="tab" id={`${id}-tab`}
        aria-label={title} aria-selected={location.index === index} aria-controls={id} tabIndex={location.index === index ? 0 : -1}
        onClick={() => selectStep(index)}
        onKeyDown={event => {
          const direction = ['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : ['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : 0;
          if (!direction && !['Home', 'End'].includes(event.key)) return;
          event.preventDefault();
          const next = event.key === 'Home' ? 0 : event.key === 'End' ? steps.length - 1 : (index + direction + steps.length) % steps.length;
          selectStep(next, true);
        }}
        className={`interactive-card group min-w-0 rounded-xl border bg-card bg-surface p-300 text-left focus-visible:outline-2 focus-visible:outline-ring ${location.index === index ? 'border-primary ring-1 ring-primary' : 'border-border'}`}>
        <span className="flex items-center gap-200">
          <span className="card-icon rounded-lg bg-muted p-200 text-primary"><Icon aria-hidden="true" className="icon-size-200" /></span>
          <span className="text-200 text-muted-foreground">0{index + 1}</span>
          <strong className="text-300">{title}</strong>
        </span>
        <span className="mt-200 block text-200 text-metadata-foreground">{description}</span>
      </button>)}
    </div>}

    <div ref={panels} className={full ? 'space-y-400' : undefined} style={{ minHeight: full ? undefined : panelMinHeight }}>
    {steps.map((step, index) => <section key={step.id} id={step.id}
      role={full ? 'region' : 'tabpanel'} aria-labelledby={full ? `${step.id}-title` : `${step.id}-tab`}
      tabIndex={0} hidden={!full && location.index !== index}
      className="space-y-400 rounded-xl border border-border bg-card p-400 focus-visible:outline-2 focus-visible:outline-ring md:p-500">
      <h3 id={`${step.id}-title`} className="text-500 font-semibold">{step.title}</h3>
      <dl className="grid gap-400 text-200 leading-relaxed lg:grid-cols-3">
        <div><dt className="font-semibold">What to do</dt><dd className="mt-100 text-metadata-foreground">{step.action}</dd></div>
        <div><dt className="font-semibold">Expected evidence</dt><dd className="mt-100 text-metadata-foreground">{step.evidence}</dd></div>
        <div><dt className="font-semibold">If blocked</dt><dd className="mt-100 text-metadata-foreground">{step.blocked}</dd></div>
      </dl>
      <p className="border-l-2 border-warning pl-300 text-200 leading-relaxed text-metadata-foreground"><strong className="text-warning">Caution: </strong>{step.caution}</p>

      {index === 0 && <section id="guide-defaults" tabIndex={-1} aria-labelledby="guide-defaults-title" className="space-y-300 border-t border-border pt-400">
        <h4 id="guide-defaults-title" className="text-300 font-semibold">New metadata sync defaults</h4>
        <p className="text-200 text-metadata-foreground">New endpoint defaults do not upgrade existing endpoints. V1 and V2 can coexist in a workspace.</p>
        <dl className="grid gap-300 text-200 md:grid-cols-3">{[
          ['New workspace', 'New metadata sync is enabled by default. Verify the setting before creating endpoints.'],
          ['New endpoint', 'In an existing workspace, confirm New metadata sync is enabled and verify the created endpoint uses V2.'],
          ['Existing endpoint', 'Check its current version. Assess and upgrade where required, then validate every table.'],
        ].map(([label, description]) => <div key={label}><dt className="font-semibold">{label}</dt><dd className="mt-100 leading-relaxed text-metadata-foreground">{description}</dd></div>)}</dl>
        <p className="text-200 font-medium">Default enabled does not mean existing endpoints upgraded.</p>
      </section>}

      {index === 1 && <section id="guide-blockers" tabIndex={-1} aria-labelledby="guide-blockers-title" className="space-y-300">
        <h4 id="guide-blockers-title" className="text-400 font-semibold">Common preflight blockers</h4>
        <p className="text-200 text-metadata-foreground">Common findings, not an exhaustive checklist. Use specific table results and reconcile every required table; endpoint version is not table-level evidence.</p>
        {preflightBlockers.map(blocker => <details key={`${blocker.id}-${full}`} open={full || expandedBlocker === blocker.id}
          className="rounded-lg border border-border bg-background p-300">
          <summary id={blocker.id} tabIndex={0} className="cursor-pointer rounded-lg text-300 font-semibold focus-visible:outline-2 focus-visible:outline-ring"
            onClick={event => {
              event.preventDefault();
              if (!full) setExpandedBlocker(expandedBlocker === blocker.id ? null : blocker.id);
            }}>{blocker.title}</summary>
          <div className="mt-300 space-y-300 text-200 leading-relaxed">
            <p className="text-metadata-foreground">{blocker.summary}</p>
            <dl className="space-y-300">
              <div><dt className="font-semibold">Recognize the finding</dt><dd className="mt-100 text-metadata-foreground">{blocker.recognize}</dd></div>
              <div><dt className="font-semibold">Supported approach</dt><dd className="mt-100 text-metadata-foreground">{blocker.approach}</dd></div>
              <div><dt className="font-semibold">Before changing anything</dt><dd className="mt-100 text-metadata-foreground">{blocker.precautions}</dd></div>
              <div><dt className="font-semibold">Reassess</dt><dd className="mt-100 text-metadata-foreground">Always rerun preflight after remediation and reconcile every expected table. A completed remediation notebook is not assessment success.</dd></div>
            </dl>
            <a className={link} href={blocker.reference} target="_blank" rel="noreferrer">{blocker.referenceLabel}<ArrowUpRight aria-hidden="true" className="icon-size-200" /></a>
          </div>
        </details>)}
      </section>}

      {index === 3 && <section aria-labelledby="guide-external-title" className="space-y-300 border-t border-border pt-400">
        <h4 id="guide-external-title" className="text-400 font-semibold">External follow-up — separate from technical completion</h4>
        <p className="text-200 leading-relaxed text-metadata-foreground">Check agreed freshness, schema visibility, reports, queries, and other required consumers outside the app. A zero is_blocked flag alone does not prove freshness or table sync version. The app does not modify pipelines or certify organizational acceptance.</p>
      </section>}

      <details key={`${step.id}-${full}`} open={full} className="rounded-lg border border-border bg-background p-300">
        <summary className="cursor-pointer rounded-lg text-300 font-semibold focus-visible:outline-2 focus-visible:outline-ring">{step.details}</summary>
        <div className="mt-300 space-y-300">
          {index === 0 && <>
            <p className="text-200 text-metadata-foreground">Prepare outside the app through your change process; these recommendations are not app workflow gates.</p>
            <Points items={'checklist' in guideSteps[0] ? guideSteps[0].checklist : []} />
            <ApiReference method="GET" route="metadataSyncMigrationStatus" />
          </>}
          {index === 1 && <ApiReference method="POST" route="preflightMetadataSyncUpgrade" />}
          {index === 2 && <>
            <p className="text-200 leading-relaxed text-metadata-foreground">The upgrade targets the whole endpoint. Track the recorded operation before another submission. Follow documented polling and retry guidance; do not submit another upgrade while an operation is pending or its outcome is unknown.</p>
            <ApiReference method="POST" route="upgradeMetadataSync" />
          </>}
          {index === 3 && <>
            <p className="text-200 leading-relaxed text-metadata-foreground">Review each table's upgrade result before validating synchronization. Inspect synchronization observations with sys.dm_db_external_tables_log_status, then retain separate external acceptance evidence.</p>
            <Points items={'checklist' in guideSteps[5] ? guideSteps[5].checklist : []} />
          </>}
        </div>
      </details>
      <div className="flex flex-wrap gap-200" aria-label={`${step.title} references`}>
        {step.resources.map(resource => <Reference key={resource} index={resource} />)}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-200 border-t border-border pt-300">
        <p className="text-200 text-metadata-foreground">Opening the workflow does not run a check or establish readiness.</p>
        <button className={`${link} border border-border`} onClick={endpointName ? onAssessment : onChooseEndpoint}>
          {endpointName ? 'Open endpoint assessment' : 'Choose an endpoint'}<ArrowRight aria-hidden="true" className="icon-size-200" />
        </button>
      </div>
    </section>)}
    </div>

    {full && <section id="guide-references" tabIndex={-1} aria-labelledby="guide-references-title" className="space-y-300 border-t border-border pt-400">
      <h3 id="guide-references-title" className="text-400 font-semibold">Authoritative references</h3>
      {guideResources.map((resource, index) => <div key={resource.url}>
        <Reference index={index} /><p className="text-200 text-metadata-foreground">{resource.category}: {resource.description}</p>
      </div>)}
      <p className="text-200 leading-relaxed text-metadata-foreground">Execution sources: rest-api-foundation and sql-endpoint-upgrade-workflow notebooks. Keep tokens out of evidence. Raw notebook outputs may contain sensitive details; record reviewed references instead.</p>
    </section>}
  </div>;
}
