import { useEffect, useRef, useState } from 'react';
import { ArrowRight, ArrowUpRight, ChevronDown, ClipboardCheck, Database, Info, ListChecks, ShieldAlert, Upload } from 'lucide-react';
import { guideSteps } from '@/lib/migration';
import { guideResources, preflightBlockers } from '@/lib/migration-guide';

const link = 'inline-flex min-h-control items-center gap-200 rounded-lg px-200 py-100 text-200 font-medium text-primary hover:bg-accent';
const sections = [
  ['guide-defaults', 'Defaults'],
  ['guide-blockers', 'Blockers'], ['guide-prepare', 'Prepare'],
  ['guide-execute', 'Assess & upgrade'], ['guide-validate', 'Validate'],
  ['guide-references', 'References'],
] as const;
const phases = [
  { id: 'guide-prepare', title: 'A. Prepare & identify', start: 0 },
  { id: 'guide-execute', title: 'B. Assess & upgrade', start: 2 },
  { id: 'guide-validate', title: 'C. Validate & review pipelines', start: 4 },
];
const stepDetails = [
  { title: 'Planning checklist', action: 'Identify the target, owner, maintenance window, and recovery procedure.',
    evidence: 'Reviewed scope and change references.', blocked: 'Resolve missing ownership or recovery arrangements before proceeding.',
    points: 'checklist' in guideSteps[0] ? guideSteps[0].checklist : [] },
  { title: 'Version check guidance', points: [
    'Record the returned synchronization version and UTC observation time. A workspace setting does not establish the version of an existing endpoint.',
    'If the endpoint reports V2, still check whether any tables remain on legacy sync or unable to synchronize.',
  ], action: 'Open the endpoint and check readiness.', evidence: 'A supported version response and its UTC observation time.',
    blocked: 'Review access, identifiers, and the saved API trace; unknown is not V1 or V2.', method: 'GET', route: 'metadataSyncMigrationStatus' },
  { title: 'Assessment and coverage', points: [
    'Assess the entire SQL endpoint; no customer-entered table list is required. Incomplete or empty endpoint-wide results do not establish readiness.',
    'Resolve findings using runtime-supported procedures, then rerun preflight. A remediation notebook completing does not replace a successful assessment.',
  ], action: 'Assess endpoint-wide table readiness and reconcile inventory.', evidence: 'Complete table coverage, eligibility, and returned blockers.',
    blocked: 'Review supported remediation, then rerun preflight. A notebook finishing is not readiness.', method: 'POST', route: 'preflightMetadataSyncUpgrade' },
  { title: 'Operation tracking and partial completion', points: [
    'Review the endpoint and passing safeguards, then explicitly confirm Start upgrade. Track the recorded operation before another submission.',
    'An accepted request is submission, not completion. Follow documented polling and retry guidance; do not submit another upgrade while an operation is pending or its outcome is unknown.',
    'For a partial upgrade, retain per-table results, remediate remaining tables, rerun preflight, and obtain approval for a controlled retry. Do not update pipelines before resolving partial completion.',
  ], action: 'Review safeguards and explicitly confirm the whole-endpoint upgrade.', evidence: 'Saved operation state and per-table upgrade outcomes.',
    blocked: 'Do not resubmit while pending or unknown. Investigate the saved operation first.', method: 'POST', route: 'upgradeMetadataSync' },
  { title: 'Validation evidence', points: [
    "Wait for the upgrade operation to finish. Review each table's upgrade result before validating synchronization. At least one successful table makes the endpoint V2; failed tables remain V1 and do not sync automatically. With no successful tables, the endpoint remains V1.",
    'Inspect synchronization observations with sys.dm_db_external_tables_log_status. A zero is_blocked flag alone does not prove freshness or table sync version.',
    'Check agreed freshness, schema visibility, reports, queries, and other required consumers. Investigate failures before accepting operational readiness; these external checks are separate from API-derived technical completion.',
  ], action: 'Review technical results, then perform agreed external synchronization and consumer checks.',
    evidence: 'Version verification, expected table outcomes, and separate external acceptance references.',
    blocked: 'Investigate incomplete table results or external checks; V2 alone does not establish completion.' },
  { title: 'Pipeline and acceptance checklist', action: 'Review downstream pipelines after the relevant migration and validation checks.',
    evidence: 'Operator-reviewed change and acceptance references.', blocked: 'Coordinate changes with the pipeline owner; the app does not modify pipelines.',
    points: 'checklist' in guideSteps[5] ? guideSteps[5].checklist : [] },
];
const executors = ['Change planning', 'App - read-only API', 'App - read-only API', 'App - confirmed upgrade', 'Post-upgrade checks', 'External pipeline review'];
const process = [
  { title: 'Check version', Icon: Database, description: 'Establish the recorded sync version.', target: 'guide-prepare' },
  { title: 'Run preflight', Icon: ListChecks, description: 'Reconcile tables and review blockers.', target: 'guide-execute' },
  { title: 'Run upgrade', Icon: Upload, description: 'Confirm the target and track the operation.', target: 'guide-execute' },
  { title: 'Migration results', Icon: ClipboardCheck, description: 'Review version and every required table.', target: 'guide-validate' },
];

export function MigrationGuide({ target, endpointName, onAssessment, onChooseEndpoint }: {
  target?: { id: string; revision: number }; endpointName?: string;
  onAssessment(): void; onChooseEndpoint(): void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const navigation = useRef<HTMLElement>(null);
  const guidance = useRef<HTMLDivElement>(null);
  const [readingMode, setReadingMode] = useState<'concise' | 'full'>('full');
  const [location, setLocation] = useState({ target, id: target ? 'guide-blockers' : 'guide-defaults' });
  const active = location.target === target ? location.id : target ? 'guide-blockers' : 'guide-defaults';
  const [selection, setSelection] = useState({ target, id: target?.id ?? preflightBlockers[0].id });
  const blocker = preflightBlockers.find(item => item.id === (selection.target === target ? selection.id : target?.id)) ?? preflightBlockers[0];
  useEffect(() => {
    if (!guidance.current || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const animation = guidance.current.animate([{ opacity: 0.99 }, { opacity: 1 }], { duration: 150, easing: 'ease-out' });
    return () => animation.cancel();
  }, [blocker.id]);
  function jump(id: string) {
    const element = container.current?.querySelector<HTMLElement>(`#${id}`);
    if (!element) return;
    for (const step of element.querySelectorAll<HTMLDetailsElement>('details[data-guide-step]')) step.open = true;
    element.scrollIntoView({ block: 'start', behavior: 'instant' });
    element.focus({ preventScroll: true });
  }
  function setStepsExpanded(open: boolean) {
    for (const step of container.current?.querySelectorAll<HTMLDetailsElement>('details[data-guide-step]') ?? []) {
      step.open = open;
    }
  }
  useEffect(() => {
    const nav = navigation.current;
    const root = container.current;
    if (!nav || !root) return;
    const updateOffset = () => root.style.setProperty('--guide-jump-offset', `${nav.getBoundingClientRect().height + 16}px`);
    updateOffset();
    const resize = new ResizeObserver(updateOffset);
    resize.observe(nav);
    const observer = new IntersectionObserver(entries => {
      const visible = entries.filter(entry => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (visible[0]) setLocation({ target, id: visible[0].target.id });
    }, { rootMargin: '-10% 0px -55% 0px' });
    for (const [id] of sections) {
      const element = root.querySelector(`#${id}`);
      if (element) observer.observe(element);
    }
    return () => { resize.disconnect(); observer.disconnect(); };
  }, [target]);
  useEffect(() => {
    if (!target) return;
    const element = container.current?.querySelector<HTMLElement>(`#${target.id}`);
    for (const step of element?.querySelectorAll<HTMLDetailsElement>('details[data-guide-step]') ?? []) step.open = true;
    element?.scrollIntoView({ block: 'start', behavior: 'instant' });
    element?.focus({ preventScroll: true });
  }, [target]);
  return <div ref={container} className="min-w-0 space-y-500 [overflow-wrap:anywhere]">
    <section aria-labelledby="guide-process-title" className="surface-panel overflow-hidden rounded-2xl border border-border">
      <header className="border-b border-border p-400 md:p-500">
        <p className="text-200 font-semibold uppercase tracking-wide text-primary">Understand the journey</p>
        <h2 id="guide-process-title" className="mt-100 text-500 font-semibold">Four steps. Evidence at every stage.</h2>
        <p className="mt-200 max-w-prose text-300 text-metadata-foreground">Prepare before acting. Follow the operational steps below, with external freshness and consumer acceptance recorded separately.</p>
      </header>
      <div className="grid gap-px bg-border sm:grid-cols-2 lg:grid-cols-4">
        {process.map(({ title, Icon, description, target: section }, index) => <a key={title} href={`#${section}`}
          onClick={event => { event.preventDefault(); setLocation({ target, id: section }); jump(section); }}
          className="interactive-card group min-w-0 bg-card bg-surface p-400 hover:bg-accent hover:bg-accent-wash md:p-500">
          <span className="flex items-center justify-between gap-200"><span className="card-icon rounded-lg bg-accent p-200 text-primary"><Icon aria-hidden="true" className="icon-size-300" /></span><span className="font-numeric text-200 text-muted-foreground">0{index + 1}</span></span>
          <strong className="mt-300 block text-300">{title}</strong><span className="mt-100 block text-200 leading-300 text-metadata-foreground">{description}</span>
          <span className="mt-300 inline-flex items-center gap-100 text-200 font-semibold text-primary">Read guidance<ArrowRight aria-hidden="true" className="icon-size-100" /></span>
        </a>)}
      </div>
    </section>
    <section aria-label="Guide safety boundaries" className="flex items-start gap-300 rounded-xl border border-warning/30 bg-warning-background p-400 text-200">
      <ShieldAlert aria-hidden="true" className="icon-size-300 shrink-0 text-warning" />
      <p><strong>Guidance is not migration evidence.</strong> Reading a chapter never runs an operation or confirms readiness. Fabric calls use the app owner's access and records are shared. Do not retry pending or unknown upgrades. V2 alone does not establish table-level completion, freshness, or consumer acceptance.</p>
    </section>
    <div role="group" aria-label="Guide reading mode" className="flex flex-wrap items-center justify-between gap-300">
      <p className="max-w-prose text-200 text-muted-foreground">Choose a concise runbook or illustrated detail. Safety notes remain available in both; chapters can always be expanded individually.</p>
      <div className="inline-flex rounded-lg border border-border bg-card p-100">
        {(['concise', 'full'] as const).map(mode => <button key={mode} aria-pressed={readingMode === mode}
          className={`${link} ${readingMode === mode ? 'bg-accent bg-accent-wash text-accent-foreground' : 'text-muted-foreground'}`}
          onClick={() => { setReadingMode(mode); setStepsExpanded(mode === 'full'); }}>{mode === 'concise' ? 'Concise guide' : 'Full guide'}</button>)}
      </div>
    </div>
    <nav ref={navigation} aria-label="Migration guide sections" className="sticky top-0 z-20 flex flex-wrap gap-100 rounded-xl border border-border bg-popover bg-popover-sheen p-200 shadow-soft">
      {sections.map(([id, label]) => <a key={id} href={`#${id}`} aria-current={active === id ? 'location' : undefined}
        onClick={event => { event.preventDefault(); setLocation({ target, id }); jump(id); }}
        className={`${link} transition-colors motion-reduce:transition-none ${active === id ? 'bg-accent text-accent-foreground' : ''}`}>{label}</a>)}
    </nav>
    <section id="guide-defaults" tabIndex={-1} aria-labelledby="guide-defaults-title" className="scroll-mt-[var(--guide-jump-offset)] rounded-xl border border-primary/20 bg-accent p-400 md:p-500">
      <h2 id="guide-defaults-title" className="flex items-center gap-200 text-400 font-semibold text-accent-foreground"><Info aria-hidden="true" className="icon-size-200 shrink-0" />New metadata sync defaults</h2>
      <p className="mt-200 text-200 leading-relaxed text-metadata-foreground">New endpoint defaults do not upgrade existing endpoints. Check each existing endpoint's sync version; V1 and V2 can coexist in a workspace.</p>
      <dl className="mt-400 grid divide-y divide-primary/20 md:grid-cols-3 md:divide-x md:divide-y-0">{[
        ['New workspace', 'V2 default', 'New metadata sync is enabled by default. Verify the setting before creating endpoints.'],
        ['New endpoint', 'Verify setting & version', "In an existing workspace, confirm New metadata sync is enabled and verify the created endpoint uses V2."],
        ['Existing endpoint', 'Check current version', 'Check its current version. Assess and upgrade where required, then validate every table. V2 alone is not migration completion.'],
      ].map(([label, context, description]) => <div key={label} className="min-w-0 py-300 md:px-400 md:first:pl-0 md:last:pr-0"><dt className="font-semibold">{label}</dt><dd><span className="mt-100 inline-block text-200 font-medium text-primary">{context}</span><p className="mt-200 text-200 leading-relaxed text-metadata-foreground">{description}</p></dd></div>)}</dl>
      <p className="mt-300 border-t border-primary/20 pt-300 text-200 font-semibold text-accent-foreground">Default enabled does not mean existing endpoints upgraded.</p>
    </section>
    <section id="guide-blockers" tabIndex={-1} aria-labelledby="guide-blockers-title" className="scroll-mt-[var(--guide-jump-offset)] space-y-400">
      <div><h2 id="guide-blockers-title" className="text-500 font-semibold">Common preflight blockers</h2><p className="mt-200 text-300 leading-relaxed text-metadata-foreground">These are common readiness findings, not an exhaustive checklist. Preflight assesses readiness for the entire endpoint. Discovery inventories resources; it does not verify these blockers.</p></div>
      <div role="tablist" aria-label="Common preflight blocker guidance" className="grid gap-300 lg:grid-cols-3">{preflightBlockers.map((item, index) => <button key={item.id}
        role="tab" id={`${item.id}-tab`} aria-label={item.title} aria-selected={blocker.id === item.id} aria-controls="guide-blocker-panel"
        tabIndex={blocker.id === item.id ? 0 : -1} onClick={() => setSelection({ target, id: item.id })}
        onKeyDown={event => {
          const direction = ['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : ['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : 0;
          if (!direction && !['Home', 'End'].includes(event.key)) return;
          event.preventDefault();
          const next = event.key === 'Home' ? 0 : event.key === 'End' ? preflightBlockers.length - 1 : (index + direction + preflightBlockers.length) % preflightBlockers.length;
          setSelection({ target, id: preflightBlockers[next].id });
          container.current?.querySelector<HTMLElement>(`#${preflightBlockers[next].id}-tab`)?.focus();
        }}
        className={`min-w-0 rounded-xl border-t-4 p-400 text-left transition-colors motion-reduce:transition-none hover:bg-warning-background focus-visible:outline-2 focus-visible:outline-ring ${blocker.id === item.id ? 'border-warning bg-warning-background shadow-sm ring-1 ring-warning/40' : 'border-warning/30 bg-card ring-1 ring-border'}`}>
        <span className="flex items-center justify-between gap-200 text-200 font-medium text-warning"><span className="flex items-center gap-100"><ShieldAlert aria-hidden="true" className="icon-size-200" />Common blocker {String(index + 1).padStart(2, '0')}</span>{blocker.id === item.id && <span>Selected</span>}</span>
        <span className="mt-300 block text-400 font-semibold">{item.title}</span><span className="mt-200 block text-200 leading-relaxed text-metadata-foreground">{item.summary}</span>
      </button>)}</div>
      <div id="guide-blocker-panel" role="tabpanel" aria-labelledby={`${blocker.id}-tab`} tabIndex={0} className="rounded-xl border-l-4 border-warning bg-warning-background p-400 md:p-500">
        <div id={blocker.id} tabIndex={-1} className="scroll-mt-[var(--guide-jump-offset)]">
          <h3 className="text-400 font-semibold">Remediation guidance</h3>
          <div ref={guidance} className="mt-400 space-y-400 text-200 leading-relaxed">
            <dl className="grid gap-400 md:grid-cols-2">
              <div><dt className="font-semibold">Recognize the finding</dt><dd className="mt-100 text-metadata-foreground">{blocker.recognize}</dd></div>
              <div><dt className="font-semibold">Affected scope</dt><dd className="mt-100 text-metadata-foreground">Use the specific table results and reconcile them against the required inventory. An endpoint-level version is not table-level evidence.</dd></div>
            </dl>
            <dl className="rounded-lg bg-card p-400">
              <dt className="font-semibold">Supported approach</dt><dd className="mt-200 text-metadata-foreground">{blocker.approach}
                <a className={`${link} mt-200`} href={blocker.reference} target="_blank" rel="noreferrer">{blocker.referenceLabel}<ArrowUpRight aria-hidden="true" className="icon-size-200 shrink-0" /></a>
              </dd>
            </dl>
            <dl className="grid gap-400 border-t border-warning/25 pt-400 md:grid-cols-2">
              <div><dt className="font-semibold">Before changing anything</dt><dd className="mt-100 text-metadata-foreground">{blocker.precautions}</dd></div>
              <div><dt className="font-semibold">Reassess</dt><dd className="mt-100 text-metadata-foreground">Always rerun preflight after remediation and reconcile every expected table. A completed remediation notebook is not assessment success.</dd></div>
            </dl>
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-200 border-b border-border pb-300 text-200">
        <p className="text-metadata-foreground">{endpointName ? `Selected endpoint: ${endpointName}. Opening assessment does not run a check or establish readiness.` : 'Choose an endpoint to inspect its table-level assessment. This guide has no endpoint readiness state.'}</p>
        <button className={`${link} group mt-100 bg-accent text-accent-foreground hover:bg-primary/10`} onClick={endpointName ? onAssessment : onChooseEndpoint}>{endpointName ? 'Open endpoint assessment' : 'Choose an endpoint'}<ArrowRight aria-hidden="true" className="icon-size-200 shrink-0 transition-transform group-hover:translate-x-1 group-focus-visible:translate-x-1 motion-reduce:transform-none motion-reduce:transition-none" /></button>
      </div>
    </section>
    <div id="guide-runbook" className="space-y-500">
      <div role="group" aria-label="Runbook step display" className="flex flex-wrap gap-200">
        <button className={link} aria-controls="guide-runbook" onClick={() => setStepsExpanded(true)}>Expand all steps</button>
        <button className={link} aria-controls="guide-runbook" onClick={() => setStepsExpanded(false)}>Collapse all steps</button>
      </div>
      {phases.map(phase => <section key={phase.id} id={phase.id} tabIndex={-1} aria-labelledby={`${phase.id}-title`} className="scroll-mt-[var(--guide-jump-offset)]">
      <h2 id={`${phase.id}-title`} className="mb-400 text-500 font-semibold">{phase.title}</h2>
      <ol start={phase.start + 1} className="ml-400 space-y-400 border-l-2 border-primary/30 pl-500 md:pl-600">{guideSteps.slice(phase.start, phase.start + 2).map((step, offset) => {
        const index = phase.start + offset;
        const detail = stepDetails[index];
        return <li key={step.title} className="relative min-w-0">
          <span aria-hidden="true" className="absolute -left-[calc(1.25rem+17px)] top-400 flex h-800 w-800 items-center justify-center rounded-full bg-accent font-numeric text-200 font-semibold text-accent-foreground ring-2 ring-background md:-left-[calc(1.5rem+17px)]">{String(index + 1).padStart(2, '0')}</span>
          <details data-guide-step open={index === 0 && !target} className={`${['category-teal', 'category-blue', 'category-violet'][index % 3]} group group-band rounded-xl ring-1 ring-border transition-colors open:ring-primary/40 motion-reduce:transition-none`}>
            <summary aria-label={`${String(index + 1).padStart(2, '0')} ${step.subtitle}`} className="flex min-h-control cursor-pointer list-none items-center justify-between gap-200 rounded-xl p-400 hover:bg-accent/40 md:p-500 [&::-webkit-details-marker]:hidden">
              <div className="min-w-0"><span className="flex flex-wrap items-center gap-200"><span className="text-200 font-medium text-primary">{step.title}</span><span className="rounded-md bg-muted px-200 py-100 text-200 text-metadata-foreground">{executors[index]}</span></span>
                <h3 className="mt-200 text-400 font-semibold">{step.subtitle}</h3><p className="mt-200 text-300 leading-relaxed text-metadata-foreground">{step.description}</p><span className="mt-200 block text-200 font-medium text-primary">{detail.title}</span></div>
              <ChevronDown aria-hidden="true" className="disclosure-chevron icon-size-300 shrink-0 text-primary" />
            </summary>
            <div className="border-t border-border px-400 py-300 md:px-500">
            <dl className="grid gap-300 text-200 leading-relaxed md:grid-cols-3">
              <div><dt className="font-semibold text-primary">Action</dt><dd className="mt-100 text-metadata-foreground">{detail.action}</dd></div>
              <div><dt className="font-semibold text-primary">Expected evidence</dt><dd className="mt-100 text-metadata-foreground">{detail.evidence}</dd></div>
              <div><dt className="font-semibold text-warning">If blocked</dt><dd className="mt-100 text-metadata-foreground">{detail.blocked}</dd></div>
            </dl>
            {readingMode === 'full' && <figure className="my-400 rounded-xl border border-border bg-background p-400">
              <figcaption className="mb-300 text-200 text-muted-foreground">Illustrative layout - not live evidence</figcaption>
              <div aria-hidden="true" className="flex flex-wrap items-center gap-300">
                <span className="flex h-control w-control items-center justify-center rounded-lg bg-accent font-numeric font-semibold text-primary">0{index + 1}</span>
                <div className="min-w-0 flex-1"><p className="font-heading text-300 font-semibold">{step.subtitle}</p><p className="mt-100 text-200 text-muted-foreground">{executors[index]}</p></div>
                <span className="rounded-lg border border-border bg-card px-300 py-200 text-200 text-metadata-foreground">Review evidence</span>
              </div>
            </figure>}
            <ul className="mt-200 list-disc space-y-200 pl-400 text-200 leading-relaxed text-metadata-foreground">{detail.points.map(point => <li key={point}>{point}</li>)}</ul>
            {'route' in detail && <div className="mt-300 rounded-lg bg-muted/40 p-300 text-200"><p className="font-medium">API reference (not an executable request)</p><p className="mt-200 break-all font-monospace">{detail.method} https://api.fabric.microsoft.com/v1/workspaces/{'{workspaceId}'}/sqlEndpoints/{'{sqlEndpointId}'}/{detail.route}</p><p className="mt-200 text-metadata-foreground">Confirm current API requirements and response/operation schemas before automation.</p></div>}
            {index === 2 && <a href="#guide-blockers" className={`${link} mt-200`} onClick={event => { event.preventDefault(); jump('guide-blockers'); }}>Review common preflight blockers<ArrowRight aria-hidden="true" className="icon-size-200" /></a>}
            </div>
          </details>
        </li>;
      })}</ol>
    </section>)}</div>
    <section id="guide-references" tabIndex={-1} aria-labelledby="guide-references-title" className="scroll-mt-[var(--guide-jump-offset)] border-t border-border pt-500">
      <h2 id="guide-references-title" className="text-500 font-semibold">Authoritative references</h2>
      <div className="mt-400 grid gap-300 md:grid-cols-2">{guideResources.map((resource, index) => <a key={resource.url} href={resource.url} target="_blank" rel="noreferrer" className={`group rounded-lg border border-border p-300 transition-colors hover:border-primary hover:bg-accent motion-reduce:transition-none ${index === guideResources.length - 1 ? 'md:col-span-2' : ''}`}>
        <span className="text-200 font-medium text-metadata-foreground">{resource.category}</span><span className="mt-100 flex items-center justify-between gap-200 font-medium text-primary">{resource.label}<ArrowUpRight aria-hidden="true" className="icon-size-200 shrink-0" /></span><span className="mt-200 block text-200 leading-relaxed text-metadata-foreground">{resource.description}</span>
      </a>)}</div>
      <p className="mt-400 text-200 leading-relaxed text-metadata-foreground">Execution sources: rest-api-foundation and sql-endpoint-upgrade-workflow notebooks. Keep tokens out of evidence. Raw notebook outputs may contain sensitive details; record reviewed references instead.</p>
    </section>
  </div>;
}
