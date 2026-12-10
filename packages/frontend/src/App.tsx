import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, Check,
  CircleHelp, Copy, Database, Layers3, LoaderCircle,
  Radar, ShieldCheck, Square, Trash2, X,
} from 'lucide-react';
import { metadataSyncMigrationOutcome, type AssessmentAttempt, type AssessmentKind, type AssessmentResult, type FabricEndpoint, type FabricWorkspace, type MigrationRecord } from '@rayfin-app/shared';
import { EndpointInventory, ModeBadge } from '@/components/EndpointInventory';
import { OverviewActions } from '@/components/OverviewActions';
import { VersionCheckBatch } from '@/components/VersionCheckBatch';
import { MigrationGuide } from '@/components/MigrationGuide';
import { MigrationExecution } from '@/components/MigrationExecution';
import { MigrationContext } from '@/components/MigrationContext';
import { ResourceInspectorProvider } from '@/components/ResourceInspector';
import { guideResources } from '@/lib/migration-guide';
import { appRelease, supportDetails } from '@/lib/app-release';
import { runVersionQueue, type VersionCheckOutcome, type VersionQueueItem } from '@/lib/version-queue';
import { ItemOverview } from '@/components/ItemOverview';
import { DiscoveryPage } from '@/components/DiscoveryPage';
import { MetadataProperty, RelativeTime, StatusPill } from '@/components/MetadataPresentation';
import type { DiscoveryFocus } from '@/components/DiscoveryHistory';
import { AssessmentAction, MigrationAssessment } from '@/components/MigrationAssessment';
import type { WorkspaceInventory } from '@/services/fabric-discovery';
import { AppearanceSettings } from '@/components/AppearanceSettings';
import { usePersistentDiscovery } from '@/hooks/use-persistent-discovery';
import { useDiscoveryReview } from '@/hooks/use-discovery-review';
import { useAssessmentPolling } from '@/hooks/use-assessment-polling';
import { getDiscoveryRun, InventoryRemovalError, removeInventoryItem, resolvedRegistration, type InventoryRemovalTarget } from '@/services/discovery-store';
import { RemoveInventoryItem } from '@/components/RemoveInventoryItem';
import {
  assessmentNeedsTracking, canRegister, canUpgrade, endpointStatus, hasUnresolvedUpgrade,
  initialPlan, isGuid, migrationGates, migrationStatus, steps, untrackedPreflightAttempt, upgradeResultsComplete,
  recordOperatorValidation, type MigrationEvent, type MigrationPlan, type OperatorCheckId,
} from '@/lib/migration';
import { getRayfinClient } from '@/lib/rayfin-client';
import { listMigrations, loadMigration, saveMigration, type MigrationDocument } from '@/services/migration-store';
import type { InventoryEndpoint } from '@/lib/inventory';
import { applyAssessment, AssessmentServiceError, runMigrationAssessment } from '@/services/migration-assessment';
import { parseAssessmentEvidence } from '@/lib/migration-history';
import { MigrationHistory } from '@/components/MigrationHistory';
import { MigrationCountsHelp } from '@/components/MigrationSummary';
import { automaticAssessment, postUpgradeVersionAttempt } from '@/lib/migration';

const button = 'inline-flex min-h-control items-center justify-center gap-200 rounded-xl border border-border bg-card px-400 py-200 text-300 font-medium transition-colors hover:bg-muted';
const control = 'w-full min-h-control rounded-lg border border-input bg-card px-300 py-200 text-300 text-foreground';
const card = 'surface-panel rounded-2xl border border-border';

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="flex flex-col gap-200 text-200 font-medium text-muted-foreground">{label}{children}</label>;
}

export default function App({ showItemDetails = false }: { showItemDetails?: boolean } = {}) {
  const discovery = usePersistentDiscovery();
  const review = useDiscoveryReview(discovery.revision);
  const [records, setRecords] = useState<MigrationRecord[]>([]);
  const [selected, setSelected] = useState<MigrationRecord>();
  const [plan, setPlan] = useState<MigrationPlan>({ ...initialPlan, tables: [] });
  const [events, setEvents] = useState<MigrationEvent[]>([]);
  const [editing, setEditing] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [step, setStep] = useState(0);
  const [page, setPage] = useState('inventory');
  const [guideTarget, setGuideTarget] = useState<{ id: string; revision: number }>();
  const [discoveryFocus, setDiscoveryFocus] = useState<DiscoveryFocus>();
  const sourceFocusRevision = useRef(0);
  const [helpOpen, setHelpOpen] = useState(false);
  const [identityNoticeOpen, setIdentityNoticeOpen] = useState(true);
  const helpTrigger = useRef<HTMLElement>(null);
  const [supportCopy, setSupportCopy] = useState<{ state: 'idle' | 'copying' | 'copied' | 'failed' }>({ state: 'idle' });
  const supportCopyRequest = useRef(0);
  const [selectedDetailTab, setDetailTab] = useState('overview');
  const detailTab = !showItemDetails && selectedDetailTab === 'details' ? 'overview' : selectedDetailTab;
  const [busy, setBusy] = useState(false);
  const [autoSaveRequested, setAutoSaveRequested] = useState(false);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle');
  const [registrationDiscovery, setRegistrationDiscovery] = useState<'idle' | 'queueing' | 'queued' | 'failed'>('idle');
  const writing = useRef(false);
  const editRevision = useRef(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [activityNote, setActivityNote] = useState('');
  const [inventoryChecking, setInventoryChecking] = useState<string>();
  const versionController = useRef<AbortController | undefined>(undefined);
  const [versionActive, setVersionActive] = useState(false);
  const [versionItems, setVersionItems] = useState<VersionQueueItem[]>([]);
  const [removalTarget, setRemovalTarget] = useState<InventoryRemovalTarget>();
  const [removing, setRemoving] = useState(false);
  const [removalError, setRemovalError] = useState('');
  const removalBlocked = busy || versionActive || discovery.loading || discovery.running
    || discovery.runs.some(run => ['Queued', 'Running'].includes(run.status));
  useEffect(() => () => versionController.current?.abort(), []);
  useEffect(() => {
    if (!helpOpen) return;
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !helpTrigger.current?.closest('details')?.contains(event.target)) setHelpOpen(false);
    };
    document.addEventListener('pointerdown', dismiss);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      supportCopyRequest.current += 1;
    };
  }, [helpOpen]);
  useEffect(() => {
    if (supportCopy.state !== 'copied') return;
    const timer = setTimeout(() => setSupportCopy({ state: 'idle' }), 1500);
    return () => clearTimeout(timer);
  }, [supportCopy]);
  const editor = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  // Legacy self-attested records cannot complete the prepared API-owned steps.
  const migrationChecks = migrationGates(plan);
  const confirmedUpgrade = Boolean(upgradeResultsComplete(plan) && plan.upgradeResult
    && metadataSyncMigrationOutcome(plan.upgradeResult.itemMigrationStatus) === 'Succeeded'
    && plan.tables.every(table => table.version === 'V2' && !table.finding));
  const gates = [Boolean(plan.versionAttempt?.state === 'Succeeded' && migrationChecks[0]),
    Boolean(plan.preflightResult && migrationChecks[1]), confirmedUpgrade, migrationChecks[3]];
  const workspaceOnly = plan.kind === 'workspace';
  const itemName = plan.name || (workspaceOnly ? plan.workspaceId : plan.endpointId) || (workspaceOnly ? 'New workspace' : 'New endpoint');
  const itemContext = useMemo(() => {
    const candidates = discovery.snapshot?.workspaces.filter(item => plan.workspaceId ? item.workspace.id === plan.workspaceId
      : Boolean(plan.endpointId) && item.endpoints.some(endpoint => endpoint.id === plan.endpointId)) ?? [];
    return candidates.length === 1 ? candidates[0] : undefined;
  }, [discovery.snapshot, plan.workspaceId, plan.endpointId]);
  const displayName = (workspaceOnly ? itemContext?.workspace.displayName : itemContext?.endpoints.find(endpoint => endpoint.id === plan.endpointId)?.displayName) || itemName;
  const workspaceSummary = [itemContext?.capacity?.region || itemContext?.workspace.capacityRegion, itemContext?.capacity?.sku].filter(Boolean).join(' · ');
  const registrationRun = selected ? discovery.runs.find(run => run.registrationId === selected.id) : undefined;
  const registrationSaved = Boolean(selected && !dirty && saveState !== 'failed');
  const registrationDestination = workspaceOnly
    ? itemContext ? 'workspace' : 'discovery'
    : isGuid(plan.workspaceId) && isGuid(plan.endpointId) ? 'migration' : 'discovery';
  const details = page === 'register' || (showItemDetails && detailTab === 'details');
  const workflowWorkspaceName = itemContext?.workspace.displayName || (plan.workspaceName !== plan.workspaceId ? plan.workspaceName : '');
  const workflowEndpointName = itemContext?.endpoints.find(endpoint => endpoint.id === plan.endpointId)?.displayName
    || (plan.name !== plan.endpointId ? plan.name : '');
  const detailTabs = [{ id: 'overview', label: 'Overview' }, ...(showItemDetails ? [{ id: 'details', label: 'Item details' }] : []),
    ...(!workspaceOnly ? [{ id: 'migration', label: 'Migration workflow' }] : []), { id: 'history', label: 'Item history' }];

  async function refresh() {
    setLoading(true); setError('');
    try { setRecords(await listMigrations()); }
    catch (cause) { setError(`Could not load saved inventory. ${message(cause)} Check the data service and your sign-in, then retry.`); }
    finally { setLoading(false); }
  }

  useEffect(() => {
    let active = true;
    listMigrations().then(rows => {
      if (active) { setRecords(rows); setLoading(false); }
    }).catch(cause => {
      if (active) { setError(`Could not load saved inventory. ${message(cause)} Check the data service and your sign-in, then retry.`); setLoading(false); }
    });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    const handler = (event: BeforeUnloadEvent) => { if (dirty) event.preventDefault(); };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);
  useEffect(() => {
    if (page === 'detail' || page === 'register') {
      heading.current?.focus();
      heading.current?.scrollIntoView?.({ behavior: 'instant', block: 'start' });
    }
  }, [page]);
  useEffect(() => {
    if (saveState !== 'saved') return;
    const timer = setTimeout(() => setSaveState('idle'), 3000);
    return () => clearTimeout(timer);
  }, [saveState, events.length]);

  function markDirty() {
    editRevision.current += 1;
    setAutoSaveRequested(false); setDirty(true); setNotice('');
  }
  function requestAutoSave() {
    if (canRegister(plan) && saveState !== 'failed') setAutoSaveRequested(true);
  }
  function update(patch: Partial<MigrationPlan>) {
    setPlan(current => {
      if ((patch.workspaceId !== undefined && patch.workspaceId !== current.workspaceId)
        || (patch.endpointId !== undefined && patch.endpointId !== current.endpointId)) {
        return { ...initialPlan, kind: current.kind, mode: current.mode, workspaceName: current.workspaceName, workspaceId: current.workspaceId,
          endpointId: current.endpointId, name: current.name, owner: current.owner, ...patch, tables: [] };
      }
      if ((patch.operationId !== undefined && patch.operationId !== current.operationId)
        || (patch.submittedAt !== undefined && patch.submittedAt !== current.submittedAt)) {
        return { ...current, ...patch, pipelinesReviewed: false, pipelinesTested: false,
          tables: current.tables.map(table => ({ ...table, version: 'Unknown', synchronization: 'unknown',
            freshness: 'unknown', schema: 'unknown', consumers: 'unknown' })) };
      }
      return { ...current, ...patch };
    });
    markDirty();
  }
  function canDiscard() { return !dirty || window.confirm('Discard unsaved migration evidence?'); }
  async function navigate(destination: string, source?: DiscoveryFocus) {
    if (busy || writing.current || versionController.current) return false;
    if (dirty && canRegister(plan) && saveState !== 'failed') {
      if (!await save()) return false;
    } else if (!canDiscard()) return false;
    if (destination === 'guide') setGuideTarget(undefined);
    setHelpOpen(false); setDirty(false); setAutoSaveRequested(false); setSaveState('idle'); setNotice(''); setActivityNote(''); setEditing(false); setPage(destination);
    if (destination === 'discovery') setDiscoveryFocus(source);
    return true;
  }
  async function showDiscoveryRun(id: string) {
    try {
      if (!await getDiscoveryRun(id)) throw new Error('This source run is not available to the signed-in user.');
      await navigate('discovery', { id, revision: ++sourceFocusRevision.current });
    } catch (cause) { setError(`Could not open discovery trace. ${message(cause)}`); }
  }
  async function showRemediation(id: string) {
    if (await navigate('guide')) setGuideTarget(current => ({ id, revision: (current?.revision ?? 0) + 1 }));
  }
  async function openEndpointAssessment() {
    if (plan.kind === 'workspace' || !isGuid(plan.workspaceId) || !isGuid(plan.endpointId)) {
      await navigate('inventory'); return;
    }
    if (await navigate('detail')) { setEditing(true); setDetailTab('migration'); setStep(1); }
  }
  function startNew(kind: 'endpoint' | 'workspace') {
    if (busy || versionController.current || !canDiscard()) return;
    setAutoSaveRequested(false); setSaveState('idle'); setRegistrationDiscovery('idle');
    setPlan({ ...initialPlan, kind, tables: [] }); setEvents([]); setSelected(undefined); setActivityNote('');
    setStep(0); setPage('register'); setEditing(true); setDirty(false); setNotice('');
    setTimeout(() => editor.current?.scrollIntoView({ behavior: 'instant', block: 'start' }), 0);
  }
  function discoveredDocument(endpoint: FabricEndpoint, workspace: FabricWorkspace, observedAt: string): MigrationDocument {
    return {
      plan: { ...initialPlan, mode: 'auto', name: endpoint.displayName, workspaceName: workspace.displayName, workspaceId: workspace.id, endpointId: endpoint.id, tables: [] },
      events: [{ at: new Date().toISOString(), action: 'Endpoint discovered from Fabric',
        detail: `Read-only API discovery at ${observedAt}. Workspace: ${workspace.displayName} (${workspace.id}); endpoint: ${endpoint.id}; capacity: ${workspace.capacityId ?? 'not returned'}; workspace tags: ${workspace.tags?.map(tag => tag.displayName).join(', ') || 'none returned'}. Sync version and migration readiness have not been assessed.` }],
    };
  }
  function selectDiscovered(endpoint: FabricEndpoint, workspace: FabricWorkspace, observedAt: string) {
    if (busy || writing.current || versionController.current) return;
    const existing = records.find(record => {
      const latest = discovery.runs.find(run => run.registrationId === record.id);
      const resolved = latest && ['Completed', 'Partial'].includes(latest.status) ? latest : undefined;
      return record.kind !== 'workspace' && (record.workspaceId || resolved?.workspaceId) === workspace.id
        && (record.endpointId || resolved?.resolvedEndpointId) === endpoint.id;
    });
    if (existing) { void openRecord(existing); return; }
    if (busy || !canDiscard()) return;
    setAutoSaveRequested(false); setSaveState('idle');
    const document = discoveredDocument(endpoint, workspace, observedAt);
    setPlan(document.plan); setEvents(document.events);
    setSelected(undefined); setActivityNote(''); setStep(0); setDetailTab('overview'); setPage('detail'); setEditing(true); setDirty(false);
    setNotice('');
  }
  function selectWorkspace(item: WorkspaceInventory) {
    if (busy || writing.current || versionController.current) return;
    const record = records.find(value => {
      const latest = discovery.runs.find(run => run.registrationId === value.id);
      return value.kind === 'workspace' && (value.workspaceId || (latest && ['Completed', 'Partial'].includes(latest.status) ? latest.workspaceId : null)) === item.workspace.id;
    });
    if (record) { void openRecord(record); return; }
    if (!canDiscard()) return;
    setAutoSaveRequested(false); setSaveState('idle');
    setPlan({ ...initialPlan, kind: 'workspace', mode: 'auto', name: item.workspace.displayName, workspaceName: item.workspace.displayName, workspaceId: item.workspace.id, tables: [] });
    setEvents([]); setSelected(undefined); setActivityNote(''); setStep(0);
    setDetailTab('overview'); setPage('detail'); setEditing(true); setDirty(false); setNotice('');
  }
  async function registeredDocument(record: MigrationRecord, fallback?: { workspace: FabricWorkspace; endpoint: FabricEndpoint }) {
      const loaded = await loadMigration(record);
      const document = { ...loaded, plan: { ...loaded.plan, tables: loaded.plan.tables.map(table => ({ ...table })) }, events: [...loaded.events] };
      document.plan.mode = record.mode === 'auto' ? 'auto' : 'manual';
      const resolved = await resolvedRegistration(record.id, discovery.runs) || fallback;
      let enriched = false;
      if (resolved) {
        if ((document.plan.workspaceId && document.plan.workspaceId !== resolved.workspace.id)
          || (document.plan.endpointId && document.plan.endpointId !== resolved.endpoint?.id)) {
          throw new Error('Discovered identifiers conflict with this registration. Review the discovery run; saved evidence was not changed.');
        }
        if (!document.plan.workspaceId || (document.plan.kind !== 'workspace' && !document.plan.endpointId)) {
          document.plan = { ...document.plan, workspaceId: resolved.workspace.id, endpointId: resolved.endpoint?.id ?? '',
            workspaceName: resolved.workspace.displayName, name: resolved.endpoint?.displayName ?? resolved.workspace.displayName,
            version: 'Unknown', versionCheckedAt: '', versionEvidence: '', versionAttempt: undefined, preflightAttempt: undefined, readinessRequestedAt: undefined,
            preflightAt: '', preflightEvidence: '', inventoryReconciled: false,
            operation: 'Not submitted', operationId: '', submittedAt: '', operationEvidence: '', pipelinesReviewed: false, pipelinesTested: false,
            acceptanceEvidence: '', tables: document.plan.tables.map(table => ({ ...table, readiness: 'unknown', version: 'Unknown',
              synchronization: 'unknown', freshness: 'unknown', schema: 'unknown', consumers: 'unknown', evidence: '' })) };
          enriched = true;
        }
      }
      return { document, enriched };
  }
  async function openRecord(record: MigrationRecord, initialTab: 'overview' | 'history' = 'overview') {
    if (busy || writing.current || versionController.current || !canDiscard()) return;
    setAutoSaveRequested(false); setSaveState('idle'); setBusy(true); setError(''); setNotice('');
    try {
      const { document, enriched } = await registeredDocument(record);
      if (enriched) setNotice('Discovered identity loaded and will save automatically. Planning details were preserved; previous assessment approval was reset.');
      setPlan(document.plan); setEvents(document.events); setSelected(record); setActivityNote('');
      setEditing(true); setDirty(enriched); setAutoSaveRequested(enriched);
      setStep(document.plan.upgradeAttempt ? document.plan.upgradeResult && document.plan.upgradeAttempt.state === 'Succeeded' ? 3 : 2
        : canUpgrade(document.plan) ? 2 : document.plan.preflightAttempt ? 1 : 0);
      setDetailTab(initialTab); setPage('detail');
    } catch (cause) { setError(`Could not open this migration. ${message(cause)}`); }
    finally { setBusy(false); }
  }
  const save = useCallback(async () => {
    if (writing.current || saveState === 'failed') return false;
    writing.current = true;
    const revision = editRevision.current;
    setAutoSaveRequested(false); setSaveState('saving'); setBusy(true); setError(''); setNotice('');
    try {
      const nextPlan = plan;
      const nextEvents = [...events, { at: new Date().toISOString(), action: selected ? details ? 'Item details updated' : 'Evidence updated' : 'Migration registered',
        detail: `${details ? 'Item details' : steps[step].title}: ${activityNote.trim() || migrationStatus(nextPlan)}. Self-attested evidence; not API verification.` }];
      const saved = await saveMigration({ plan: nextPlan, events: nextEvents }, selected);
      setRecords(current => [saved, ...current.filter(record => record.id !== saved.id)]);
      setSelected(saved); setEvents(nextEvents);
      if (editRevision.current === revision) {
        setPlan(nextPlan); setDirty(false); setActivityNote('');
      } else {
        setAutoSaveRequested(true);
      }
      setSaveState('saved');
      if (!selected || selected.name !== saved.name || selected.workspaceId !== saved.workspaceId || selected.endpointId !== saved.endpointId) {
        if (page === 'register') setRegistrationDiscovery('queueing');
        try {
          await discovery.enqueue(saved);
          if (page === 'register') setRegistrationDiscovery('queued');
        } catch (cause) {
          if (page === 'register') setRegistrationDiscovery('failed');
          setError(`Registration was saved, but background discovery could not be queued. Use Collect info in Migration overview to retry. ${message(cause)}`);
        }
      }
      return editRevision.current === revision;
    } catch (cause) {
      setSaveState('failed');
      setError(`Auto-save failed or its outcome is uncertain. Your edits are retained and automatic retries are paused. ${message(cause)} Reload inventory and review the saved item before continuing.`);
      return false;
    } finally { writing.current = false; setBusy(false); }
  }, [saveState, plan, events, selected, details, step, activityNote, discovery, page]);

  async function recordValidation(id: OperatorCheckId, confirmed: boolean, evidence: string, notes: string) {
    if (busy || writing.current || dirty || saveState === 'failed') {
      setError('Validation evidence was not saved. Finish the active operation or resolve unsaved edits before continuing.');
      return false;
    }
    writing.current = true;
    setAutoSaveRequested(false); setBusy(true); setError(''); setNotice('');
    let savingEvidence = false;
    try {
      const client = await getRayfinClient();
      const session = client.auth.getSession();
      if (!session.isAuthenticated || !session.user) throw new Error('Sign in before recording operator evidence.');
      const at = new Date().toISOString();
      const nextPlan = recordOperatorValidation(plan, id, confirmed, evidence, notes, session.user.id, at);
      const nextEvents = [...events, { at, action: confirmed ? 'Operator validation recorded' : 'Operator validation reopened',
        detail: `${id}; operator ${session.user.id}; upgrade result ${plan.upgradeAttempt?.observedAt}; evidence: ${evidence.trim()}; notes: ${notes.trim()}. Operator-reported, not API verification. Changes to prerequisites reset dependent acceptance and pipeline confirmations.` }];
      setSaveState('saving'); savingEvidence = true;
      const saved = await saveMigration({ plan: nextPlan, events: nextEvents }, selected);
      setPlan(nextPlan); setEvents(nextEvents); setSelected(saved);
      setRecords(current => [saved, ...current.filter(record => record.id !== saved.id)]);
      setDirty(false); setSaveState('saved');
      setNotice('Operator evidence saved. API verification and external acceptance are not performed by this action.');
      return true;
    } catch (cause) {
      if (savingEvidence) setSaveState('failed');
      setError(`Validation evidence was not confirmed as saved${savingEvidence ? ' or its outcome is uncertain' : ''}. ${message(cause)} ${savingEvidence ? 'Your form entries are retained. Reload inventory and review saved evidence before continuing.' : 'Review the prerequisites and retry.'}`);
      return false;
    } finally { writing.current = false; setBusy(false); }
  }

  async function continueRegistration() {
    if (!canRegister(plan) || busy || writing.current || saveState === 'failed') return;
    const destination = registrationDestination;
    if (!await navigate(destination === 'discovery' ? 'discovery' : 'detail')) return;
    if (destination !== 'discovery') {
      setEditing(true); setDetailTab(destination === 'migration' ? 'migration' : 'overview'); setStep(0);
    }
  }

  function requestRemoval(target: InventoryRemovalTarget) {
    if (removalBlocked || writing.current || !canDiscard()) return;
    setAutoSaveRequested(false); setRemovalError(''); setRemovalTarget(target);
  }

  async function confirmRemoval() {
    if (!removalTarget || removalBlocked || writing.current) return;
    writing.current = true;
    setRemoving(true); setBusy(true); setRemovalError(''); setAutoSaveRequested(false);
    try {
      await removeInventoryItem(removalTarget);
      setRecords(await listMigrations());
      await discovery.reload();
      setSelected(undefined); setPlan({ ...initialPlan, tables: [] }); setEvents([]); setDirty(false);
      setSaveState('idle'); setEditing(false); setPage('inventory'); setError(''); setRemovalTarget(undefined);
      setNotice(`${removalTarget.name} was removed from MD SyncLens. Fabric resources were not changed. Discovery can add the item back.`);
    } catch (cause) {
      if (cause instanceof InventoryRemovalError) setRemovalTarget(cause.target);
      const failure = `Removal did not finish or its outcome is uncertain. Some app data may already have been removed. ${message(cause)} Refresh the inventory before retrying.`;
      setRemovalError(failure);
      setSelected(undefined); setPlan({ ...initialPlan, tables: [] }); setEvents([]); setDirty(false);
      setSaveState('idle'); setEditing(false); setPage('inventory');
      try { setRecords(await listMigrations()); await discovery.reload(); }
      catch (reloadError) { setRemovalError(`${failure} Could not refresh inventory: ${message(reloadError)}`); }
    } finally { writing.current = false; setBusy(false); setRemoving(false); }
  }

  useEffect(() => {
    if (!autoSaveRequested || !dirty || busy || removalTarget || saveState === 'failed' || !canRegister(plan)) return;
    const timer = setTimeout(() => { void save(); }, 50);
    return () => clearTimeout(timer);
  }, [autoSaveRequested, dirty, busy, removalTarget, saveState, plan, save]);

  async function executeAssessment(kind: AssessmentKind, operationId = '', target?: { document: MigrationDocument; record?: MigrationRecord }, readiness = false): Promise<VersionCheckOutcome> {
    if ((!target && busy) || writing.current || saveState === 'failed') return { ok: false, stop: true, message: 'Another operation is active or a failed save requires review.' };
    writing.current = true;
    setAutoSaveRequested(false); setBusy(true); setError(''); setNotice('');
    let submitted = false;
    const currentPlan = target?.document.plan ?? plan;
    const currentRecord = target ? target.record : selected;
    let nextEvents = target?.document.events ?? events;
    let working = currentPlan;
    try {
      if (!isGuid(currentPlan.workspaceId) || !isGuid(currentPlan.endpointId)) throw new Error('Verified workspace and endpoint IDs are required.');
      const previous = kind === 'version' ? currentPlan.versionAttempt : kind === 'preflight' ? currentPlan.preflightAttempt : currentPlan.upgradeAttempt;
      if (previous?.retryAfterSeconds && Date.parse(previous.observedAt) + previous.retryAfterSeconds * 1000 > Date.now()) {
        throw new Error("Fabric's retry interval is still active. Wait before requesting another observation.");
      }
      if (kind === 'upgrade' && !operationId && !canUpgrade(currentPlan)) throw new Error('Review a successful current preflight and resolve active or uncertain migrations before upgrading.');
      if (kind === 'preflight' && hasUnresolvedUpgrade(currentPlan)) throw new Error('New preflight is paused until the last upgrade finishes or its saved result is verified. Check upgrade progress first.');
      if (assessmentNeedsTracking(currentPlan, kind) && !operationId) {
        throw new Error('An assessment is still pending or its outcome is unknown. Track its operation or investigate before resubmitting.');
      }
      if (operationId && operationId !== previous?.operationId) throw new Error('This operation does not match the saved assessment.');
      const at = new Date().toISOString();
      const correlationId = crypto.randomUUID();
      const retryingPreflight = kind === 'preflight' && !operationId ? untrackedPreflightAttempt(currentPlan) : undefined;
      if (retryingPreflight) {
        const client = await getRayfinClient();
        const session = client.auth.getSession();
        if (!session.isAuthenticated || !session.user) throw new Error('Sign in before retrying preflight.');
        nextEvents = [...nextEvents, { at, action: 'Preflight retry requested',
          detail: `Operator ${session.user.id} requested a new preflight. The previous attempt is retained below; its outcome was not resolved and no cancellation was verified.`,
          assessment: parseAssessmentEvidence({ correlationId: crypto.randomUUID(), phase: 'result', attempt: retryingPreflight }) }];
        working = { ...working, readinessRequestedAt: undefined };
      }
      const attempt: AssessmentAttempt = { kind, workspaceId: currentPlan.workspaceId.toLowerCase(), endpointId: currentPlan.endpointId.toLowerCase(),
        requestedAt: operationId && previous ? previous.requestedAt : at, observedAt: at, state: 'Unknown',
        httpStatus: null, requestId: null, operationId: operationId || null, retryAfterSeconds: null,
        message: `${kind === 'upgrade' ? 'Upgrade request' : 'API check'} prepared. No terminal result has been recorded.${kind === 'preflight' && !operationId
          ? ' If no operation reference is saved, preflight can be retried explicitly.' : ' Investigate an unresolved request before submitting again.'}` };
      working = applyAssessment(readiness ? { ...working, readinessRequestedAt: at } : working, { attempt, version: null, tables: null });
      nextEvents = [...nextEvents, { at, action: operationId ? 'Assessment progress requested' : kind === 'version' ? 'Version API check requested' : kind === 'upgrade' ? 'Upgrade API request prepared' : 'Preflight API assessment requested',
        detail: `${kind}; workspace ${attempt.workspaceId}; endpoint ${attempt.endpointId}${operationId ? `; GET operation ${operationId}` : ''}.`,
        assessment: parseAssessmentEvidence({ correlationId, phase: 'request', attempt }) }];
      const traced = retryingPreflight
        ? await saveMigration({ plan: working, events: nextEvents }, currentRecord, true)
        : await saveMigration({ plan: working, events: nextEvents }, currentRecord);
      setSelected(traced); setPlan(working); setEvents(nextEvents);
      setRecords(current => [traced, ...current.filter(record => record.id !== traced.id)]);
      setDirty(false); setActivityNote('');
      submitted = true;
      let result: AssessmentResult;
      try { result = await runMigrationAssessment(working, kind, operationId); }
      catch (cause) {
        result = { attempt: { ...attempt, observedAt: new Date().toISOString(), state: kind !== 'version' || operationId ? 'Unknown' : 'Failed',
          message: cause instanceof AssessmentServiceError ? cause.message
            : 'Assessment response validation failed. No usable Fabric result was confirmed. Check the Functions response contract and telemetry before retrying.' }, version: null, tables: null };
      }
      try { working = applyAssessment(working, result); }
      catch (cause) {
        result = { attempt: { ...result.attempt, state: 'Unmapped', message: `The API result could not be applied: ${message(cause)} Review the endpoint-wide API results before retrying.` },
          version: null, tables: null };
        working = applyAssessment(working, result);
      }
      if (readiness) working = { ...working, readinessRequestedAt: result.attempt.requestedAt };
      nextEvents = [...nextEvents, { at: result.attempt.observedAt, action: `${kind === 'version' ? 'Version check' : kind === 'upgrade' ? 'Upgrade API result' : 'Preflight assessment'}: ${result.attempt.state}`,
        detail: `${result.attempt.message}${result.attempt.httpStatus ? ` HTTP ${result.attempt.httpStatus}.` : ''}${result.attempt.requestId ? ` Request ${result.attempt.requestId}.` : ''}${result.attempt.operationId ? ` Operation ${result.attempt.operationId}.` : ''}`,
        assessment: parseAssessmentEvidence({ correlationId, phase: 'result', attempt: result.attempt,
          ...(result.attempt.state === 'Succeeded' && kind === 'version' && result.version ? { version: result.version } : {}) }) }];
      setPlan(working); setEvents(nextEvents); setDirty(true);
      const saved = await saveMigration({ plan: working, events: nextEvents }, traced);
      setSelected(saved); setRecords(current => [saved, ...current.filter(record => record.id !== saved.id)]); setDirty(false);
      setSaveState('saved');
      if (!target && page === 'detail' && detailTab === 'migration') {
        if (kind === 'upgrade' && working.upgradeResult && result.attempt.state === 'Succeeded') setStep(3);
        else if (kind === 'version' && postUpgradeVersionAttempt(working)) setStep(3);
        else if (working.readinessRequestedAt && Date.parse(result.attempt.requestedAt) >= Date.parse(working.readinessRequestedAt)) {
          if (kind === 'version') setStep(result.attempt.state === 'Succeeded' ? working.migrationStatusResult?.itemMigrationDirection ? 2 : 1 : 0);
          if (kind === 'preflight') setStep(canUpgrade(working) ? 2 : 1);
        }
      }
      return { ok: true, attempt: result.attempt };
    } catch (cause) {
      setSaveState('failed');
      const failure = submitted ? `The API attempt could not be fully applied or saved. Retained results are unsaved; the durable attempt may remain unresolved. ${message(cause)}`
        : `The API check was not submitted. ${message(cause)} Review inventory before retrying an uncertain first trace save.`;
      setError(failure);
      return { ok: false, stop: true, submitted, message: failure };
    } finally { writing.current = false; setBusy(false); }
  }
  const preflightPolling = useAssessmentPolling({
    attempt: plan.preflightAttempt,
    enabled: page === 'detail' && !workspaceOnly && Boolean(selected),
    blocked: busy || dirty || saveState === 'failed' || Boolean(removalTarget) || versionActive || hasUnresolvedUpgrade(plan),
    onPoll: async operationId => (await executeAssessment('preflight', operationId)).ok,
  });
  const upgradePolling = useAssessmentPolling({
    attempt: plan.upgradeAttempt,
    enabled: page === 'detail' && !workspaceOnly && Boolean(selected),
    blocked: busy || dirty || saveState === 'failed' || Boolean(removalTarget) || versionActive,
    onPoll: async operationId => (await executeAssessment('upgrade', operationId)).ok,
  });
  const workflowActive = page === 'detail' && detailTab === 'migration' && !workspaceOnly && Boolean(selected);
  const automationBlocked = busy || dirty || saveState === 'failed' || Boolean(removalTarget) || versionActive;
  const readRetryKey = postUpgradeVersionAttempt(plan) ? `upgrade/${plan.upgradeAttempt!.requestedAt}/${plan.upgradeAttempt!.observedAt}`
    : plan.readinessRequestedAt && plan.versionAttempt && Date.parse(plan.versionAttempt.requestedAt) >= Date.parse(plan.readinessRequestedAt)
      ? `readiness/${plan.readinessRequestedAt}` : undefined;
  const versionPolling = useAssessmentPolling({
    attempt: plan.versionAttempt, enabled: workflowActive, blocked: automationBlocked, readRetryKey,
    onPoll: async operationId => (await executeAssessment('version', operationId)).ok,
  });
  const automation = automaticAssessment(plan);
  const automaticKind = automation?.kind, automaticKey = automation?.key, automaticRetryAt = automation?.retryAt;
  const assessmentRunner = useRef(executeAssessment);
  useEffect(() => { assessmentRunner.current = executeAssessment; });
  useEffect(() => {
    if (!workflowActive || automationBlocked || !automaticKind || !automaticKey || automaticRetryAt === undefined) return;
    const timer = setTimeout(() => { void assessmentRunner.current(automaticKind); }, Math.max(0, automaticRetryAt - Date.now()));
    return () => clearTimeout(timer);
  }, [workflowActive, automationBlocked, automaticKind, automaticKey, automaticRetryAt]);
  const stepEvidence = [
    gates[0] ? `${plan.version} at last check` : undefined,
    plan.preflightAttempt?.state === 'Succeeded' && plan.preflightResult
      ? plan.preflightResult.evaluatedTableCount === 0 ? 'No tables evaluated'
        : `${plan.preflightResult.eligibleTableCount}/${plan.preflightResult.evaluatedTableCount} eligible${plan.upgradeAttempt && Date.parse(plan.preflightAt) <= Date.parse(plan.upgradeAttempt.requestedAt) ? ' · Before upgrade' : ''}`
      : undefined,
    confirmedUpgrade && plan.upgradeResult ? `${plan.upgradeResult.tableStatuses.length}/${plan.upgradeResult.tableStatuses.length} V2 results`
      : plan.upgradeAttempt?.state === 'Pending' ? 'In progress'
        : plan.upgradeResult && plan.upgradeAttempt?.state === 'Succeeded'
          ? metadataSyncMigrationOutcome(plan.upgradeResult.itemMigrationStatus) === 'PartiallySucceeded' ? 'Partial results received'
            : metadataSyncMigrationOutcome(plan.upgradeResult.itemMigrationStatus) === 'Failed' ? 'Failed' : 'Coverage unresolved'
          : plan.upgradeAttempt ? 'Outcome unresolved' : undefined,
    plan.upgradeAttempt || plan.operation !== 'Not submitted' ? migrationStatus(plan) : undefined,
  ];
  async function checkInventoryVersion(row: InventoryEndpoint, operationId = '', uncheckedOnly = false): Promise<VersionCheckOutcome> {
    if (busy || writing.current || saveState === 'failed') return { ok: false, stop: true, message: 'Another operation is active or a failed save requires review.' };
    writing.current = true; setBusy(true); setInventoryChecking(row.key); setError('');
    try {
      let document: MigrationDocument;
      if (row.record) {
        document = (await registeredDocument(row.record, row.item && row.endpoint
          ? { workspace: row.item.workspace, endpoint: row.endpoint } : undefined)).document;
      } else {
        if (!row.item || !row.endpoint) throw new Error('Collect item information before checking its version.');
        document = discoveredDocument(row.endpoint, row.item.workspace, row.observedAt);
      }
      if (document.plan.workspaceId.toLowerCase() !== row.workspaceId.toLowerCase()
        || document.plan.endpointId.toLowerCase() !== row.endpointId.toLowerCase()) {
        throw new Error('The stored evidence does not match this inventory endpoint. Review its identity before checking.');
      }
      if (uncheckedOnly && (document.plan.versionAttempt || document.plan.version !== 'Unknown' || document.plan.versionEvidence.trim())) {
        return { ok: false, stop: false, message: 'This endpoint now has a recorded version or check attempt. It was not resubmitted.' };
      }
      const previous = document.plan.versionAttempt;
      if (!operationId && previous?.state === 'Pending') {
        return { ok: false, stop: false, message: 'This endpoint has a pending version check. It was not resubmitted.' };
      }
      if (previous?.retryAfterSeconds && Date.parse(previous.observedAt) + previous.retryAfterSeconds * 1000 > Date.now()) {
        return { ok: false, stop: false, message: "Fabric's retry interval is still active. This endpoint was not submitted." };
      }
      writing.current = false;
      return await executeAssessment('version', operationId, { document, record: row.record });
    } catch (cause) {
      const failure = `Could not check this inventory endpoint. ${message(cause)}`;
      setError(failure);
      return { ok: false, stop: true, message: failure };
    } finally {
      writing.current = false; setBusy(false); setInventoryChecking(undefined);
    }
  }
  async function startVersionChecks(rows: InventoryEndpoint[], uncheckedOnly = true) {
    if (busy || writing.current || versionController.current || saveState === 'failed') {
      setError('Version checks were not started. Finish the active operation or resolve the failed save first.'); return;
    }
    const controller = new AbortController();
    versionController.current = controller; setVersionActive(true); setError('');
    try { await runVersionQueue(rows, row => checkInventoryVersion(row, '', uncheckedOnly), setVersionItems, controller.signal); }
    finally { versionController.current = undefined; setVersionActive(false); }
  }
  const textField = (label: string, key: keyof MigrationPlan, placeholder = '', multiline = false) => <Field label={label}>
    {multiline
      ? <textarea className={`${control} min-h-editor`} value={String(plan[key])} maxLength={4000} placeholder={placeholder} onChange={event => update({ [key]: event.target.value })} />
      : <input className={control} value={String(plan[key] ?? '')} disabled={Boolean(selected && ((key === 'workspaceId' && selected.workspaceId) || (key === 'endpointId' && selected.endpointId)))} maxLength={key === 'name' || key === 'workspaceName' ? 200 : 1000} placeholder={placeholder} onChange={event => update({ [key]: key === 'workspaceId' || key === 'endpointId' ? event.target.value.trim() : event.target.value })} />}
  </Field>;

  return <ResourceInspectorProvider workspaces={discovery.snapshot?.workspaces ?? []} records={records} domains={discovery.snapshot?.domains}
    busy={busy || versionActive} onOpenWorkspace={selectWorkspace} onOpenHistory={record => void openRecord(record, 'history')}
    onSourceRun={id => void showDiscoveryRun(id)}>
  <div className="app-inspection-frame min-h-full text-300 leading-300">
    <div>
      <header aria-label="Application header" className="flex flex-wrap items-center justify-between gap-300 border-b border-rail-active bg-rail bg-rail-sheen px-400 py-300 text-rail-foreground md:px-600">
        <div className="flex min-w-0 flex-wrap items-center gap-200">
          <button aria-label="MD SyncLens overview" onClick={() => navigate('inventory')} className="inline-flex min-h-control items-center gap-300 rounded-lg px-200 font-heading text-400 font-semibold hover:bg-rail-active focus-visible:outline-rail-accent"><span className="flex h-control w-control items-center justify-center rounded-xl border border-rail-accent/40 bg-rail-active text-rail-accent"><Layers3 aria-hidden="true" className="icon-size-300" /></span><span>MD <span className="text-rail-accent">SyncLens</span></span></button>
          <nav aria-label="Main navigation" className="flex flex-wrap items-center gap-100">
            {[
              { id: 'inventory', label: 'Migration overview', text: 'Migration overview', icon: Database },
              { id: 'discovery', label: 'Discovery', text: 'Discovery', icon: Radar },
              { id: 'guide', label: 'Migration guide', text: 'Migration guide', icon: BookOpen },
            ].map(item => <button key={item.id} aria-label={item.label} onClick={() => navigate(item.id)}
              aria-current={(page === 'guide' ? item.id === 'guide' : page === 'discovery' ? item.id === 'discovery' : item.id === 'inventory') ? 'page' : undefined}
              className={`inline-flex min-h-control items-center gap-200 rounded-lg border-b-2 px-300 py-200 text-200 font-medium transition-colors focus-visible:outline-rail-accent ${(page === 'guide' ? item.id === 'guide' : page === 'discovery' ? item.id === 'discovery' : item.id === 'inventory') ? 'border-rail-accent bg-rail-active text-rail-foreground' : 'border-transparent text-rail-muted hover:bg-rail-active hover:text-rail-foreground'}`}>
              <item.icon aria-hidden="true" className="icon-size-200" /><span className="sm:hidden">{item.id === 'guide' ? 'Guide' : item.id === 'discovery' ? 'Discovery' : 'Overview'}</span><span className="hidden sm:inline">{item.text}</span>
            </button>)}
          </nav>
        </div>
        <div className="ml-auto flex items-center gap-200"><AppearanceSettings />
          <details open={helpOpen} className="relative" onKeyDown={event => { if (event.key === 'Escape') { setHelpOpen(false); event.currentTarget.querySelector('summary')?.focus(); } }}>
            <summary ref={helpTrigger} aria-label="Migration help" title="Help & support" onClick={event => { event.preventDefault(); supportCopyRequest.current += 1; setSupportCopy({ state: 'idle' }); setHelpOpen(current => !current); }} className="inline-flex min-h-control cursor-pointer list-none items-center rounded-lg px-200 text-rail-muted hover:bg-rail-active hover:text-rail-foreground focus-visible:outline-2 focus-visible:outline-rail-accent [&::-webkit-details-marker]:hidden"><CircleHelp aria-hidden="true" className="icon-size-200" /></summary>
            <div role="region" aria-label="MD SyncLens Help" className={`${helpOpen ? 'help-popover-enter ' : ''}absolute right-0 top-full z-30 mt-100 max-h-[60dvh] w-80 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-xl border border-border bg-popover bg-popover-sheen p-400 text-foreground shadow-elevated`}>
              <div className="flex items-center justify-between gap-200"><h2 className="font-semibold">MD SyncLens Help</h2><button aria-label="Close migration help" className="inline-flex min-h-control items-center rounded-lg px-200 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring" onClick={event => { setHelpOpen(false); event.currentTarget.closest('details')?.querySelector('summary')?.focus(); }}><X aria-hidden="true" className="icon-size-200" /></button></div>
              <nav aria-label="Help resources" className="mt-200 space-y-100 text-200">
                <a aria-label="Open migration documentation" className="flex min-h-control items-center justify-between gap-200 rounded-lg py-200 font-medium text-primary hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring" href={guideResources[1].url} target="_blank" rel="noreferrer">Migration playbook<ArrowUpRight aria-hidden="true" className="icon-size-100 shrink-0" /></a>
                <details>
                  <summary className="min-h-control cursor-pointer rounded-lg py-200 font-medium text-primary hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring">Permissions & API prerequisites</summary>
                  <div className="space-y-200 rounded-lg bg-background p-300 text-metadata-foreground">
                    <p>Access, scopes, and API availability vary by operation and target environment. Check each API reference; signing in alone does not establish access.</p>
                    <a className="flex min-h-control items-center justify-between gap-200 rounded-lg font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring" href="https://learn.microsoft.com/fabric/security/permission-model" target="_blank" rel="noreferrer">Workspace & item permissions<ArrowUpRight aria-hidden="true" className="icon-size-100 shrink-0" /></a>
                    <a className="flex min-h-control items-center justify-between gap-200 rounded-lg font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring" href="https://learn.microsoft.com/rest/api/fabric/articles/scopes" target="_blank" rel="noreferrer">API scopes & reference requirements<ArrowUpRight aria-hidden="true" className="icon-size-100 shrink-0" /></a>
                  </div>
                </details>
              </nav>
              <section aria-label="About MD SyncLens" className="mt-400 border-t border-border pt-300 text-200">
                <dl>
                  <div className="flex flex-wrap items-center justify-between gap-200"><dt className="font-medium">App release</dt><dd className="font-medium text-metadata-foreground">{appRelease.version}</dd></div>
                </dl>
                <details className="mt-200"><summary className="min-h-control cursor-pointer rounded-lg py-200 font-medium text-primary focus-visible:outline-2 focus-visible:outline-ring">Release notes</summary>
                  <ul className="list-disc space-y-200 pl-400 text-metadata-foreground">{appRelease.notes.map(note => <li key={note}>{note}</li>)}</ul>
                </details>
                <details className="mt-100"><summary className="min-h-control cursor-pointer rounded-lg py-200 font-medium text-primary focus-visible:outline-2 focus-visible:outline-ring">Technical build details</summary>
                  <dl className="space-y-200 rounded-lg bg-background p-300 text-metadata-foreground">
                    <div><dt className="font-medium text-foreground">Release date (UTC)</dt><dd>{appRelease.releasedAt}</dd></div>
                    <div><dt className="font-medium text-foreground">Build ID</dt><dd className="break-all">{appRelease.buildId}</dd></div>
                    <div><dt className="font-medium text-foreground">Built at (UTC)</dt><dd className="break-all">{appRelease.builtAt}</dd></div>
                  </dl>
                </details>
                <div className="mt-300 border-t border-border pt-300">
                  <button className={`inline-flex min-h-control w-full items-center justify-center gap-200 rounded-lg border border-border bg-background px-300 py-200 font-medium transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring motion-reduce:transition-none disabled:opacity-50 ${supportCopy.state === 'copied' ? 'text-success' : 'text-primary'}`} disabled={supportCopy.state === 'copying'} onClick={async () => {
                    const request = ++supportCopyRequest.current;
                    setSupportCopy({ state: 'copying' });
                    try {
                      await navigator.clipboard.writeText(supportDetails());
                      if (request === supportCopyRequest.current) setSupportCopy({ state: 'copied' });
                    } catch {
                      if (request === supportCopyRequest.current) setSupportCopy({ state: 'failed' });
                    }
                  }}>{supportCopy.state === 'copied' ? <Check aria-hidden="true" className="workflow-status-content icon-size-200" /> : <Copy aria-hidden="true" className="icon-size-200" />}{supportCopy.state === 'copied' ? 'Copied' : supportCopy.state === 'copying' ? 'Copying support details...' : 'Copy support details'}</button>
                  <p className="mt-200 text-metadata-foreground">Copies release and build details only. No customer identifiers or credentials.</p>
                  {supportCopy.state === 'copied' && <p role="status" className="sr-only">Support details copied.</p>}
                  {supportCopy.state === 'failed' && <p role="alert" className="mt-200 text-destructive">Could not copy support details. Check browser clipboard permissions and retry, or expand Technical build details to copy manually.</p>}
                </div>
              </section>
            </div>
          </details>
        </div>
      </header>
      {identityNoticeOpen && <section aria-label="API identity and shared data" className="flex items-start gap-200 border-b border-border bg-warning-background px-400 py-300 text-200 text-foreground md:px-600">
        <ShieldCheck aria-hidden="true" className="icon-size-200 shrink-0 text-warning" />
        <p className="flex-1"><strong>Fabric API calls run as the app owner, not you.</strong> Discovery, checks, and upgrades use the owner's permissions. All signed-in app users share inventory, migration evidence, and edit/delete access. Coordinate changes before starting an upgrade.</p>
        <button type="button" aria-label="Dismiss API identity notice" title="Dismiss notice" className="inline-flex min-h-control w-control shrink-0 items-center justify-center self-center rounded-lg hover:bg-muted" onClick={() => setIdentityNoticeOpen(false)}><X aria-hidden="true" className="icon-size-200" /></button>
      </section>}
      <main className={`mx-auto ${page === 'guide' ? 'max-w-guide' : page === 'detail' ? 'max-w-detail' : 'max-w-content'} ${page === 'inventory' ? 'inventory-layout' : ''} space-y-600 p-400 md:p-800 xl:p-hero-gutter`}>
        <header aria-label={page === 'detail' ? 'Selected item header' : 'Page header'} className="flex flex-wrap items-center justify-between gap-400 border-b border-border pb-500">
          <div className={`min-w-0 flex-1 ${page === 'inventory' || page === 'detail' || page === 'discovery' ? 'basis-[360px]' : ''}`}>
            {page === 'detail' && <nav aria-label="Item breadcrumb" className="mb-100 flex min-w-0 items-center gap-200 text-200 text-muted-foreground"><button aria-label="Back to overview" className="min-h-control shrink-0 rounded-lg text-primary hover:underline" disabled={busy} onClick={() => void navigate('inventory')}>Migration overview</button><span aria-hidden="true">/</span><span className="truncate">{workspaceOnly ? 'Workspace' : itemContext?.workspace.displayName || 'SQL endpoint'}</span></nav>}
            {page === 'register' && <button className="mb-300 inline-flex min-h-control items-center gap-200 rounded-lg text-primary hover:bg-accent" disabled={busy} onClick={() => void navigate('inventory')}><ArrowLeft className="icon-size-200" />Back to overview</button>}
            <div className="flex min-w-0 items-center gap-200"><h1 ref={heading} tabIndex={-1} className="break-words text-600 font-semibold leading-600 tracking-tight md:text-hero-800 md:leading-hero-800">{page === 'guide' ? 'Migration guide' : page === 'discovery' ? 'Discovery' : page === 'inventory' ? 'Migration overview' : page === 'register' ? workspaceOnly ? 'Add existing workspace' : 'Add existing SQL endpoint' : displayName}</h1>{page === 'inventory' && <MigrationCountsHelp />}</div>
            {page === 'inventory' && <p className="mt-200 max-w-prose text-300 text-muted-foreground">Know your endpoints. Review readiness. Keep the evidence.</p>}
            {page === 'discovery' && <p className="mt-200 max-w-prose text-300 text-muted-foreground">Explore saved inventory, resolve findings, and inspect scan evidence.</p>}
            {page === 'detail' && <div className="mt-200 flex flex-wrap items-center gap-200 text-200 text-muted-foreground">
              {(!workspaceOnly || workspaceSummary) && <span>{workspaceOnly ? workspaceSummary : 'SQL analytics endpoint'}</span>}
              <ModeBadge record={selected ?? { mode: plan.mode || 'manual' }} />
            </div>}
            {page === 'guide' && <p className="mt-200 text-muted-foreground">Prepare, assess, upgrade, and validate SQL endpoints.</p>}</div>
          {page === 'detail' && detailTab !== 'overview' && detailTab !== 'migration' && <div className="flex flex-wrap items-center gap-300">
            {!workspaceOnly && <><EndpointStatus plan={plan} unsaved={dirty || saveState === 'failed'} />
              <AssessmentAction plan={plan} kind="version" busy={busy}
                blocked={saveState === 'failed'} saving={saveState === 'saving'} onRun={(kind, operationId) => {
                  setDetailTab('migration'); setStep(kind === 'version' ? 0 : 1); void executeAssessment(kind, operationId);
                }} />
            </>}
          </div>}
          {page === 'detail' && <button className="inline-flex min-h-control items-center gap-200 rounded-lg px-300 py-200 text-200 font-medium text-muted-foreground enabled:hover:bg-muted enabled:hover:text-destructive focus-visible:text-destructive focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50" disabled={removalBlocked}
            title="Remove saved app inventory and migration evidence. Fabric resources are not deleted."
            onClick={() => requestRemoval({ kind: workspaceOnly ? 'workspace' : 'endpoint', name: displayName,
              workspaceId: plan.workspaceId, endpointId: plan.endpointId, recordId: selected?.id })}>
            <Trash2 aria-hidden="true" className="icon-size-200" />Remove
          </button>}
          {page === 'inventory' && <OverviewActions review={review} busy={busy || versionActive}
            onDiscovery={() => void navigate('discovery')} onAdd={startNew} />}
          {page === 'discovery' && <div className="flex flex-wrap gap-200">
            {discovery.running ? <button className={`${button} col-span-2`} onClick={discovery.stop} disabled={Boolean(discovery.progress?.completedAt)}><Square className="icon-size-200" />{discovery.progress?.completedAt ? 'Saving discovery...' : 'Stop scan'}</button>
              : <button className="inline-flex min-h-control items-center gap-200 rounded-xl bg-primary px-400 py-200 font-semibold text-primary-foreground hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50" disabled={busy || discovery.loading} onClick={() => void discovery.enqueue().catch(cause => setError(`Could not queue discovery. ${message(cause)}`))}><Radar aria-hidden="true" className="icon-size-200" />Rediscover environment</button>}
          </div>}
        </header>
        {error && <div role="alert" className="flex items-start justify-between gap-400 rounded-xl border border-destructive/30 bg-destructive/5 p-400 text-destructive"><p>{error}</p>{saveState !== 'failed' && <button className="shrink-0 underline" onClick={() => void refresh()}>Retry inventory</button>}</div>}
        {notice && <div role="status" className="rounded-xl border border-primary/20 bg-accent p-400 text-accent-foreground">{notice}</div>}
        {review.error && <p role="alert" className="rounded-xl border border-warning/30 bg-warning-background p-300 text-200 text-warning">{review.error}<button className="ml-200 min-h-control rounded-lg text-primary hover:underline" onClick={review.refresh}>Retry finding review state</button></p>}

        {page === 'guide' ? <MigrationGuide target={guideTarget} endpointName={!workspaceOnly && isGuid(plan.workspaceId) && isGuid(plan.endpointId) ? displayName : undefined}
          onAssessment={() => void openEndpointAssessment()} onChooseEndpoint={() => void navigate('inventory')} /> : <>
          <div hidden={page !== 'inventory'} className="min-w-0 space-y-300"><VersionCheckBatch active={versionActive} items={versionItems} onCancel={() => versionController.current?.abort()} /><EndpointInventory discovery={discovery} evidenceLoading={loading} active={page === 'inventory'} onDiscovery={() => void navigate('discovery')} records={records} busy={busy || versionActive} checking={inventoryChecking} onCheckVersion={(row, operationId) => void checkInventoryVersion(row, operationId)} onCheckVersions={(rows, uncheckedOnly) => void startVersionChecks(rows, uncheckedOnly)} onSelect={selectDiscovered} onWorkspace={selectWorkspace} onOpen={record => void openRecord(record)}
            onRemove={requestRemoval} removalBlocked={removalBlocked || loading} /></div>
          {page === 'discovery' && <DiscoveryPage discovery={discovery} review={review} records={records} focus={discoveryFocus} onWorkspace={selectWorkspace} onRecord={record => void openRecord(record)} onRun={id => void showDiscoveryRun(id)} />}
          {page === 'inventory' && loading && <p role="status" className="text-muted-foreground">Loading saved inventory...</p>}
          {page === 'detail' && <>
            <div role="tablist" aria-label="Selected item sections" className="flex flex-wrap gap-200 border-b border-border">
              {detailTabs.map((tab, index) => <button key={tab.id} id={`item-${tab.id}-tab`} role="tab" aria-selected={detailTab === tab.id} aria-controls="item-detail-panel"
                tabIndex={detailTab === tab.id ? 0 : -1} onClick={() => setDetailTab(tab.id)}
                onKeyDown={event => {
                  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
                  event.preventDefault();
                  const next = event.key === 'Home' ? 0 : event.key === 'End' ? detailTabs.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + detailTabs.length) % detailTabs.length;
                  setDetailTab(detailTabs[next].id);
                  event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(`#item-${detailTabs[next].id}-tab`)?.focus();
                }}
                className={`min-h-control border-b-2 px-400 py-300 font-medium focus-visible:outline-2 focus-visible:outline-ring ${detailTab === tab.id ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>{tab.label}</button>)}
            </div>
            {detailTab === 'overview' && <div id="item-detail-panel" role="tabpanel" aria-labelledby="item-overview-tab">
              {!workspaceOnly && <OverviewAssessment plan={plan} busy={busy} unsaved={dirty || saveState === 'failed'} blocked={saveState === 'failed'} saving={saveState === 'saving'}
                onRun={(kind, operationId) => void executeAssessment(kind, operationId)}
                onReview={() => { setDetailTab('migration'); setStep(plan.upgradeResult ? 3 : 0); }} />}
              <ItemOverview key={plan.workspaceId || selected?.id} plan={plan} record={selected} records={records} discovery={discovery} checking={inventoryChecking} onCheckVersion={(row, operationId) => void checkInventoryVersion(row, operationId)} item={itemContext} busy={busy} onDiscoveryRun={id => void showDiscoveryRun(id)} onRecord={record => void openRecord(record)}
                onRemove={requestRemoval} removalBlocked={removalBlocked}
                onWorkspace={() => { if (itemContext) selectWorkspace(itemContext); }}
                onEndpoint={endpoint => { if (itemContext) selectDiscovered(endpoint, itemContext.workspace, itemContext.observation?.lastSeenAt || discovery.snapshot?.startedAt || ''); }} />
            </div>}
            {detailTab === 'history' && <section id="item-detail-panel" role="tabpanel" aria-labelledby="item-history-tab" className={`${card} p-500`}>
              <h2 className="text-400 font-semibold">History for {displayName}</h2><p className="mt-200 text-200 text-muted-foreground">This item's user-recorded evidence, not an immutable platform audit log.               Discovery run history is available on the Discovery page.</p>
              <MigrationHistory events={events} context={{ name: displayName, kind: workspaceOnly ? 'workspace' : 'endpoint',
                workspaceId: plan.workspaceId, endpointId: plan.endpointId }} />
            </section>}
          </>}
          {editing && (page === 'register' || (page === 'detail' && (details || detailTab === 'migration'))) && <section ref={editor} id="item-detail-panel" role={page === 'detail' ? 'tabpanel' : undefined} aria-labelledby={page === 'detail' ? `item-${detailTab}-tab` : undefined} className={card}>
            {!workspaceOnly && !details && <div className="z-20 rounded-t-2xl bg-card lg:sticky lg:top-0 lg:shadow-sm">
              <MigrationContext key={`${plan.workspaceId}/${plan.endpointId}`} workspaceName={workflowWorkspaceName} workspaceId={plan.workspaceId} endpointName={workflowEndpointName} endpointId={plan.endpointId} />
              <nav aria-label="Migration steps" className="grid grid-cols-2 border-b border-border bg-card lg:grid-cols-4">{steps.map((item, index) => <button key={item.title} onClick={() => setStep(index)} aria-current={step === index ? 'step' : undefined} className={`flex items-start gap-200 border-b-2 p-300 text-left motion-safe:transition-colors motion-safe:duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring md:gap-300 md:p-400 ${step === index ? 'border-primary bg-accent/50' : 'border-transparent hover:bg-muted'}`}><span className={`flex h-800 w-800 shrink-0 items-center justify-center rounded-lg font-numeric text-200 font-semibold ${gates[index] ? 'bg-accent text-accent-foreground' : step === index ? 'bg-primary text-primary-foreground' : 'border border-border bg-muted/40 text-muted-foreground'}`}>{gates[index] ? <Check aria-label="Evidence confirmed" className="icon-size-200" /> : index + 1}</span><span className="min-w-0 text-200 font-semibold">{item.title}{stepEvidence[index] && <span className="mt-100 block text-200 font-normal text-metadata-foreground">{stepEvidence[index]}</span>}</span></button>)}</nav>
            </div>}
            <fieldset disabled={busy} className="min-w-0 space-y-500 p-500 md:p-600"
              onBlur={event => { if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement) requestAutoSave(); }}
              onChange={event => { if (event.target instanceof HTMLSelectElement || (event.target instanceof HTMLInputElement && event.target.type === 'checkbox')) requestAutoSave(); }}>
              <div key={details ? 'details' : step} className={details ? 'space-y-500' : 'workflow-step-body min-w-0 space-y-400'}>
              {!details && <header aria-label="Current migration step" className="rounded-xl border border-border bg-card p-400">
                <h3 className="text-500 font-semibold">{steps[step].title}</h3>
                <p className="mt-200 max-w-prose text-200 text-muted-foreground">{[
                  'Establish the recorded endpoint version before choosing the next operation.',
                  'Reconcile table coverage and address blockers before reviewing an upgrade.',
                  'Review the target, safeguards, and saved operation state before confirming.',
                  'Review version verification and every expected table outcome. Freshness and consumer acceptance are separate.',
                ][step]}</p>
              </header>}
              {((plan.workspaceId && !isGuid(plan.workspaceId)) || (plan.endpointId && !isGuid(plan.endpointId))) && <p role="alert" className="rounded-lg bg-warning-background p-300 text-200 text-warning">An entered ID is not a valid GUID. Use the Fabric item ID, or leave the ID blank to register by name only.</p>}
              {details && <>
                  {page !== 'register' && <Field label="Item type"><select className={control} disabled={Boolean(selected)} value={plan.kind ?? 'endpoint'} onChange={event => {
                    if (!canDiscard()) return;
                    setPlan({ ...initialPlan, kind: event.target.value === 'workspace' ? 'workspace' : 'endpoint', tables: [] });
                    setEvents([]); markDirty();
                  }}><option value="endpoint">SQL endpoint</option><option value="workspace">Workspace</option></select></Field>}
                  <div className="grid gap-400 md:grid-cols-2">{textField(workspaceOnly ? 'Workspace name' : 'Endpoint name', 'name', 'Enter a name, or leave blank if using an ID')}{textField(workspaceOnly ? 'Workspace ID' : 'SQL analytics endpoint ID', workspaceOnly ? 'workspaceId' : 'endpointId', 'Enter an ID, or leave blank if using a name')}</div>
                  {page === 'register' && !workspaceOnly && textField('Workspace ID', 'workspaceId', 'Parent workspace; can be resolved by discovery')}
                  <p className="text-200 text-muted-foreground">{page === 'register' ? 'Enter a name or ID. Changes save automatically when you leave a field, or use the button below.' : 'Changes save automatically. Metadata collection does not change Fabric items.'}</p>
                {page !== 'register' && <details className="rounded-xl border border-border p-400"><summary className="cursor-pointer font-medium">Optional details</summary><div className="mt-500 space-y-400">
                <div className="grid gap-400 md:grid-cols-2">{textField('Migration owner', 'owner', 'Responsible owner')}{!workspaceOnly && <>{textField('Workspace ID', 'workspaceId', 'Parent workspace; can be added later')}{textField('Workspace name', 'workspaceName', 'Optional display name')}{textField('Maintenance window (include timezone)', 'maintenanceWindow', 'Start, end, and timezone')}{textField('Freshness target', 'freshnessTarget', 'Agreed visibility target')}{textField('Concurrent writers / ingestion jobs', 'writers', 'List jobs or explicitly record none')}{textField('Reports, queries, and applications', 'consumers', 'Required consumers and acceptance owners')}{textField('Observation period ends (ISO UTC)', 'observationEnd', '2026-11-20T16:00:00Z')}{textField('Recovery procedure / reference', 'recovery', 'Reviewed recovery procedure; downgrade requires Support')}</>}</div>
                {!workspaceOnly && <p className="text-200 text-muted-foreground">Migration targets the entire SQL endpoint. Table inventory and upgrade outcomes will come from the API; no customer-entered table list is required.</p>}
                <Field label="Change note for the next saved revision"><input className={control} value={activityNote} maxLength={1000} onChange={event => { setActivityNote(event.target.value); markDirty(); }} placeholder="Optional context for this registration" /></Field>
                </div></details>}
              </>}
              {!details && (step === 0 || step === 1) && <MigrationAssessment key={`${plan.workspaceId}/${plan.endpointId}/${step}`} plan={plan} kind={step === 0 ? 'version' : 'preflight'} busy={busy} blocked={saveState === 'failed'} saving={saveState === 'saving'}
                polling={step === 0 ? versionPolling : preflightPolling}
                onRemediation={id => void showRemediation(id)}
                onUpgrade={() => setStep(2)}
                onPreflight={() => setStep(1)} onResults={() => setStep(3)} onValidate={() => setStep(3)}
                actionLabel={step === 0 && !plan.upgradeResult ? plan.versionAttempt ? 'Recheck readiness' : 'Check readiness' : undefined}
                onRun={(kind, operationId) => void executeAssessment(kind, operationId, undefined, kind === 'version' && !operationId && !plan.upgradeResult)} />}
              {!details && step >= 2 && <MigrationExecution key={`${plan.workspaceId}/${plan.endpointId}/${step}`} plan={plan} stage={step === 2 ? 'upgrade' : 'results'}
                busy={busy} blocked={saveState === 'failed' || dirty} saving={saveState === 'saving'}
                polling={upgradePolling}
                versionPolling={versionPolling}
                automaticVersionCheck={workflowActive && !automationBlocked && automaticKind === 'version'}
                onRecordValidation={recordValidation}
                onRun={(kind, operationId) => void executeAssessment(kind, operationId)}
                onPreflight={() => setStep(1)}
                onVersion={() => setStep(0)}
                onUpgrade={() => setStep(2)}
                onResults={() => setStep(3)} />}
              </div>
            </fieldset>
            {page === 'register' && <div className="flex flex-wrap items-center justify-between gap-400 rounded-b-2xl border-t border-border bg-background p-500">
              <div className="min-w-0 flex-1 basis-64">
                <div role="status" aria-label="Registration status" className={`flex items-center gap-200 text-300 font-semibold ${saveState === 'failed' ? 'text-destructive' : registrationSaved ? 'text-success' : 'text-foreground'}`}>
                  {busy ? <LoaderCircle aria-hidden="true" className="icon-size-200 animate-spin motion-reduce:animate-none" /> : registrationSaved ? <Check aria-hidden="true" className="icon-size-200" /> : null}
                  {saveState === 'failed' ? 'Not saved - review the error above' : saveState === 'saving' ? 'Saving registration...' : registrationSaved ? `${workspaceOnly ? 'Workspace' : 'SQL endpoint'} added` : dirty ? selected ? 'Changes not saved yet' : 'Ready to add' : `Enter a ${workspaceOnly ? 'workspace' : 'SQL endpoint'} name or ID`}
                </div>
                {registrationSaved && <p className="mt-100 text-200 text-metadata-foreground">
                  {registrationDiscovery === 'failed' ? 'Metadata collection could not start. Your registration is saved.'
                    : registrationRun ? `Metadata discovery: ${registrationRun.status}.`
                    : registrationDiscovery === 'queueing' ? 'Queuing metadata discovery...'
                    : registrationDiscovery === 'queued' ? 'Metadata discovery queued.'
                    : 'Registration saved. Metadata discovery has not been confirmed.'}
                </p>}
                <p id="registration-next-step" className="mt-100 text-200 text-metadata-foreground">{registrationDestination === 'workspace' ? "Next: review this workspace's SQL endpoints."
                  : registrationDestination === 'migration' ? "Next: check the SQL endpoint's sync version. No check runs until you start it."
                  : 'Next: review metadata discovery to find SQL endpoints and resolve item details.'}</p>
              </div>
              <button className="inline-flex min-h-control items-center justify-center gap-200 rounded-xl bg-primary px-400 py-200 text-300 font-semibold text-primary-foreground hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50"
                aria-describedby="registration-next-step" disabled={busy || !canRegister(plan) || saveState === 'failed'} onClick={() => void continueRegistration()}>
                {busy ? 'Saving...' : !registrationSaved ? selected ? 'Save and continue' : `Add ${workspaceOnly ? 'workspace' : 'SQL endpoint'}` : registrationDestination === 'workspace' ? 'View SQL endpoints' : registrationDestination === 'migration' ? 'Continue to version check' : 'View discovery progress'}
                <ArrowRight aria-hidden="true" className="icon-size-200 shrink-0" />
              </button>
            </div>}
            {page !== 'register' && (details || saveState === 'saving' || saveState === 'failed') && <div role="status" aria-label="Automatic saving" className="flex items-center gap-200 px-400 pb-400 text-200 text-muted-foreground">
              {saveState === 'saving' ? <LoaderCircle className="icon-size-100 animate-spin" /> : !dirty && (selected || saveState === 'saved') ? <Check className="icon-size-100" /> : null}
              {saveState === 'saving' ? 'Saving...' : saveState === 'failed' ? 'Not saved - review the error above' : dirty ? 'Unsaved changes' : selected || saveState === 'saved' ? 'Saved' : 'Changes save automatically on blur'}
            </div>}
          </section>}
        </>}
      </main>
      {removalTarget && <RemoveInventoryItem target={removalTarget} pending={removing} blocked={removalBlocked} error={removalError} fallbackFocus={heading}
        onCancel={() => { if (!removing) { setRemovalTarget(undefined); setRemovalError(''); } }} onConfirm={() => void confirmRemoval()} />}
        <footer aria-label="Application information" className={`mx-auto ${page === 'guide' ? 'max-w-6xl' : page === 'detail' ? 'max-w-[1280px]' : 'max-w-content'} flex flex-wrap items-center justify-between gap-300 px-400 pb-400 text-200 text-muted-foreground md:px-800 xl:px-hero-gutter`}>
          <p className="flex items-center gap-200"><ShieldCheck aria-hidden="true" className="icon-size-200 shrink-0" />Private, authenticated migration records.</p>
          <button className="min-h-control rounded-lg px-200 text-primary hover:bg-accent" onClick={() => {
            supportCopyRequest.current += 1; setSupportCopy({ state: 'idle' }); setHelpOpen(true);
            helpTrigger.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
            helpTrigger.current?.focus({ preventScroll: true });
          }}>MD SyncLens · Release {appRelease.version}</button>
          {page !== 'guide' && <button aria-label="Open Migration guide" className="inline-flex min-h-control items-center gap-200 rounded-lg text-primary" onClick={() => navigate('guide')}>Migration guide <ArrowRight aria-hidden="true" className="icon-size-100" /></button>}
        </footer>
    </div>
  </div></ResourceInspectorProvider>;
}

function message(cause: unknown) {
  return cause instanceof Error ? cause.message : 'Unexpected service failure.';
}

function EndpointStatus({ plan, preflight = false, unsaved = false }: { plan: MigrationPlan; preflight?: boolean; unsaved?: boolean }) {
  const status = endpointStatus(plan, preflight, unsaved);
  return <span role="status" aria-label="Endpoint migration status"><StatusPill status={status} /></span>;
}

function OverviewAssessment({ plan, busy, unsaved, blocked, saving, onRun, onReview }: {
  plan: MigrationPlan; busy: boolean; unsaved: boolean; blocked: boolean; saving: boolean;
  onRun(kind: AssessmentKind, operationId?: string): void; onReview(): void;
}) {
  const status = endpointStatus(plan, false, unsaved);
  const attempt = plan.versionAttempt;
  return <section aria-labelledby="overview-assessment-heading" className="surface-panel mb-400 rounded-2xl border border-border p-500 md:p-600">
    <header className="assessment-header">
      <div className="assessment-title-group"><h2 id="overview-assessment-heading" className="text-400 font-semibold">Metadata sync assessment</h2><EndpointStatus plan={plan} unsaved={unsaved} /></div>
      <AssessmentAction plan={plan} kind="version" busy={busy} blocked={blocked} saving={saving} onRun={onRun} />
    </header>
    <dl className="assessment-properties mt-400">
      <MetadataProperty label="Current version"><span className="font-semibold">{status.version || 'Not determined'}</span></MetadataProperty>
      <MetadataProperty label="Migration target"><span className="font-semibold">V2</span></MetadataProperty>
      <MetadataProperty label="Migration status"><span>{unsaved ? 'Evidence not saved' : migrationStatus(plan)}</span></MetadataProperty>
    </dl>
    <div className="mt-300 flex flex-wrap items-center justify-between gap-300">
      <p className="text-200 text-muted-foreground">{attempt ? <>Last check attempt: <RelativeTime value={attempt.requestedAt} /></> : 'No API version check has been recorded.'}</p>
      <button className="inline-flex min-h-control items-center gap-200 rounded-lg px-200 text-200 text-primary hover:bg-accent" onClick={onReview} disabled={busy}>View assessment details<ArrowRight aria-hidden="true" className="icon-size-100" /></button>
    </div>
    {attempt?.message && <details className="mt-100 text-200 text-muted-foreground"><summary className="min-h-control cursor-pointer rounded-lg py-200 focus-visible:outline-2 focus-visible:outline-ring">API response{attempt.httpStatus ? ` (HTTP ${attempt.httpStatus})` : ''}</summary><p role={['Unavailable', 'Failed', 'Unknown', 'Unmapped'].includes(attempt.state) ? 'alert' : 'status'} className="mt-100 break-words">{attempt.message}</p></details>}
    {!status.version && plan.version !== 'Unknown' && <p className="mt-200 text-200 text-muted-foreground">Recorded value: {plan.version}. It is not verified current API evidence.</p>}
  </section>;
}


