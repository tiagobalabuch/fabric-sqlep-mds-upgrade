import { Fragment, useDeferredValue, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, ArrowUpRight, ChevronDown, Cpu, Database, Ellipsis, FolderClosed, Globe2, LoaderCircle, Network, Radar, Search, Tag, Trash2, X } from 'lucide-react';
import type { FabricEndpoint, FabricTag, FabricWorkspace, MigrationRecord } from '@rayfin-app/shared';
import { discoveryError, type WorkspaceInventory } from '@/services/fabric-discovery';
import type { DiscoveryController } from '@/hooks/use-persistent-discovery';
import { endpointStatus, initialPlan, isGuid, v1Assessment, v1AssessmentLabels, type MigrationPlan, type V1Assessment } from '@/lib/migration';
import { inventoryEndpoints, inventoryIndex, inventoryMode, inventoryDomainLabel, matchesInventoryDomain, type InventoryEndpoint } from '@/lib/inventory';
import { loadMigration } from '@/services/migration-store';
import { InventoryFilter, InventoryPagination } from './InventoryNavigation';
import { discoveryOverview } from '@/lib/discovery-issues';
import { MigrationSummary, type MigrationCounts } from './MigrationSummary';
import { AssessmentAction } from './MigrationAssessment';
import { Identifier, MetadataProperty, RelativeTime, StatePill, StatusPill, type StatusTone } from './MetadataPresentation';
import type { InventoryRemovalTarget } from '@/services/discovery-store';
import { ResourceLink, type ResourceReference } from './ResourceInspector';

interface Props {
  records: MigrationRecord[];
  busy: boolean;
  checking?: string;
  onSelect(endpoint: FabricEndpoint, workspace: FabricWorkspace, observedAt: string): void;
  onOpen(record: MigrationRecord): void;
  onWorkspace?(item: WorkspaceInventory): void;
  onCheckVersion?(row: InventoryEndpoint, operationId?: string): void;
  onCheckVersions?(rows: InventoryEndpoint[], uncheckedOnly?: boolean): void;
  discovery: DiscoveryController;
  onDiscovery?(): void;
  workspaceView?: string;
  active?: boolean;
  evidenceLoading?: boolean;
  onRemove?(target: InventoryRemovalTarget): void;
  removalBlocked?: boolean;
}

type Tab = 'endpoints' | 'workspaces' | 'domains' | 'capacities';
type Evidence = {
  key: string;
  status: ReturnType<typeof endpointStatus>;
  checkedAt: string;
  attempt?: MigrationPlan['versionAttempt'];
  reasons: string[];
  error?: string;
  assessment: V1Assessment;
};
const input = 'min-h-control rounded-lg border border-border bg-card px-300 py-200 text-200';
const link = 'inline-flex min-h-control items-center gap-100 rounded-lg px-200 text-200 font-medium text-primary hover:bg-accent disabled:opacity-50';
const primaryAction = 'inline-flex min-h-control items-center justify-center gap-200 rounded-lg bg-primary px-300 py-200 text-200 font-semibold text-primary-foreground hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50';
const cell = 'px-400 py-300 text-left align-middle text-200';
const workspaceMenuItem = 'inline-flex min-h-control w-full items-center gap-200 rounded-lg px-200 py-200 text-left text-200 focus-visible:bg-muted focus-visible:outline-2 focus-visible:outline-ring disabled:text-muted-foreground';
const workspaceSummaryStates = {
  'upgrades failed': { tone: 'danger', priority: 0 },
  'checks failed': { tone: 'danger', priority: 1 },
  'check unavailable': { tone: 'warning', priority: 2 },
  'follow-up required': { tone: 'warning', priority: 3 },
  'in progress': { tone: 'info', priority: 4 },
  'upgrade required': { tone: 'warning', priority: 5 },
  'validation pending': { tone: 'info', priority: 6 },
  'not checked': { tone: 'neutral', priority: 7 },
  'migration complete': { tone: 'success', priority: 8 },
} satisfies Record<string, { tone: StatusTone; priority: number }>;
type WorkspaceSummaryState = keyof typeof workspaceSummaryStates;
const evidenceKey = (row: InventoryEndpoint) => `${row.record?.snapshotId}:${row.workspaceId}:${row.endpointId}`;
const inventoryEvidenceReads = new Set<Promise<void>>();
const statusOptions = [
  { id: 'v1', name: 'V1' }, { id: 'v2', name: 'V2' }, { id: 'verified', name: 'Migration complete' },
  { id: 'unconfirmed', name: 'Version not confirmed' }, { id: 'checking', name: 'Checking' },
  { id: 'unassessed', name: 'Not checked' }, { id: 'unavailable', name: 'Check unavailable' },
  { id: 'inconclusive', name: 'Unavailable / unverified' },
  { id: 'unverified', name: 'Check unverified' }, { id: 'followup', name: 'Migration follow-up' },
];
const groupTones = ['category-teal', 'category-blue', 'category-violet'];

export function EndpointInventory({ records, busy, checking, onSelect, onOpen, onWorkspace, onCheckVersion, onCheckVersions, discovery, onDiscovery, workspaceView, active = true, evidenceLoading = false, onRemove, removalBlocked = false }: Props) {
  const layoutId = useId();
  const { snapshot, running, loading, progress, runs } = discovery;
  const [actionError, setActionError] = useState('');
  const [query, setQuery] = useState('');
  const [openFilter, setOpenFilter] = useState<string | null>(null);
  const [scope, setScope] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [assessmentFilter, setAssessmentFilter] = useState<V1Assessment | 'all'>('all');
  const [capacityFilter, setCapacityFilter] = useState('all');
  const [tagFilter, setTagFilter] = useState('all');
  const [domainFilter, setDomainFilter] = useState('all');
  const [grouped, setGrouped] = useState(!workspaceView);
  const [pageSize, setPageSize] = useState(25);
  const [sort, setSort] = useState('asc');
  const [collapsed, setCollapsed] = useState(new Set<string>());
  const [expandedEndpoints, setExpandedEndpoints] = useState(new Set<string>());
  const [page, setPage] = useState(0);
  const [tab, setTab] = useState<Tab>('endpoints');
  const [evidence, setEvidence] = useState(new Map<string, Evidence>());
  const evidenceCache = useRef(new Map<string, Evidence>());
  const reads = useRef(inventoryEvidenceReads);
  const [retry, setRetry] = useState(0);
  const [selection, setSelection] = useState<{ scope: string; keys: Set<string> }>({ scope: '', keys: new Set() });
  const [batchTargets, setBatchTargets] = useState<{ scope: string; rows: InventoryEndpoint[]; selected: boolean; selectionKey: string }>();
  const error = discovery.error || actionError;
  const workspaces = useMemo(() => snapshot?.workspaces ?? [], [snapshot]);
  const index = useMemo(() => inventoryIndex(workspaces, records, runs), [workspaces, records, runs]);
  const endpoints = useMemo(() => inventoryEndpoints(workspaces, index), [workspaces, index]);
  const workspaceRows = useMemo(() => [
    ...workspaces.map(item => ({ key: item.workspace.id, name: item.workspace.displayName, id: item.workspace.id,
      item, record: index.workspaceRecords.get(item.workspace.id),
      count: item.endpoints.length + (index.workspacePending.get(item.workspace.id)?.length ?? 0) })),
    ...index.standalone.filter(record => record.kind === 'workspace').map(record => ({
      key: `record:${record.id}`, name: record.name, id: record.workspaceId || '', record, item: undefined, count: 0,
    })),
  ], [workspaces, index]);
  const capacities = useMemo(() => {
    const groups = new Map<string, { id: string; name: string; item: WorkspaceInventory; count: number }>();
    for (const item of workspaces) {
      const id = item.workspace.capacityId;
      if (!id) continue;
      const existing = groups.get(id);
      if (existing) existing.count++;
      else groups.set(id, { id, name: item.capacity?.displayName || 'Capacity details unavailable', item, count: 1 });
    }
    return [...groups.values()];
  }, [workspaces]);
  const overview = useMemo(() => discoveryOverview(snapshot, runs), [snapshot, runs]);
  const domains = useMemo(() => [...new Map(workspaces.filter(item => item.workspace.domainId).map(item => [
    item.workspace.domainId!, { id: item.workspace.domainId!, name: item.domain && !item.domainError ? inventoryDomainLabel(item) : 'Domain name not resolved', item },
  ])).values()].map(domain => {
    const members = workspaces.filter(item => matchesInventoryDomain(item, domain.id));
    return { ...domain, workspaces: members.length, endpoints: members.reduce((count, item) => count + item.endpoints.length + (index.workspacePending.get(item.workspace.id)?.length ?? 0), 0) };
  }), [workspaces, index]);
  const tags = useMemo(() => [...new Map(workspaces.flatMap(item => item.workspace.tags ?? []).map(tag => [tag.id, tag.displayName])).entries()]
    .map(([id, name]) => ({ id, name })), [workspaces]);
  const workspaceOptions = useMemo(() => {
    const options = new Map<string, { id: string; name: string }>();
    for (const { id, name } of workspaceRows) {
      if (id && !options.has(id)) options.set(id, { id, name });
    }
    return [...options.values()];
  }, [workspaceRows]);
  const domainOptions = useMemo(() => {
    const domains = new Map<string, string>();
    for (const item of workspaces) {
      if (item.domainError) continue;
      const path = item.domainPath ?? (item.domain ? [item.domain] : []);
      for (let i = 0; i < path.length; i++) domains.set(path[i].id, path.slice(0, i + 1).map(domain => domain.displayName).join(' / '));
    }
    const unassigned = workspaces.filter(item => item.workspace.domainId === null).length;
    return [...(unassigned ? [{ id: 'unassigned', name: `No domain assigned (${unassigned})` }] : []),
      ...[...domains].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name))];
  }, [workspaces]);
  const needle = useDeferredValue(query.trim().toLowerCase());
  const matches = (values: (string | null | undefined)[]) => !needle || values.some(value => value?.toLowerCase().includes(needle));
  const preliminary = useMemo(() => endpoints.filter(row =>
    (!workspaceView || row.workspaceId === workspaceView)
    &&
    (scope === 'all' || row.workspaceId === scope)
    && (capacityFilter === 'all' || row.item?.workspace.capacityId === capacityFilter)
    && (tagFilter === 'all' || row.item?.workspace.tags?.some(tag => tag.id === tagFilter))
    && matchesInventoryDomain(row.item, domainFilter)
    && (!needle || [row.name, row.endpointId, row.workspaceName, row.workspaceId, row.item?.capacity?.displayName,
      row.item?.capacity?.region, row.item?.workspace.capacityRegion, ...(row.item?.workspace.tags?.map(tag => tag.displayName) ?? []),
      ...(row.endpoint?.tags?.map(tag => tag.displayName) ?? []), inventoryDomainLabel(row.item), row.item?.workspace.domainId,
      ...(row.item?.domainPath?.map(domain => domain.id) ?? [])].some(value => value?.toLowerCase().includes(needle)))),
  [endpoints, scope, capacityFilter, tagFilter, domainFilter, needle, workspaceView]);
  const ordered = useMemo(() => grouped || workspaceView ? [...preliminary].sort((a, b) =>
    (grouped ? a.workspaceName.localeCompare(b.workspaceName) : 0) || (sort === 'asc' ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name))) : preliminary, [preliminary, grouped, workspaceView, sort]);
  const filterEvidence = statusFilter !== 'all';
  const loadAllEvidence = !workspaceView || filterEvidence;
  const loadingPage = Math.min(page, Math.max(0, Math.ceil(ordered.length / pageSize) - 1));
  const candidates = useMemo(() => !active || workspaceView && tab !== 'endpoints' ? [] : [...new Map(
    (loadAllEvidence ? ordered : ordered.slice(loadingPage * pageSize, (loadingPage + 1) * pageSize))
      .filter(row => loadAllEvidence || !grouped || !collapsed.has(row.workspaceId))
      .flatMap(row => row.record ? [[row.record.id, row] as const] : [])).values()],
  [active, tab, loadAllEvidence, ordered, loadingPage, grouped, collapsed, pageSize, workspaceView]);
  useEffect(() => {
    let active = true;
    let next = 0;
    async function worker() {
      while (active && next < candidates.length) {
        while (reads.current.size >= 4) {
          await Promise.race(reads.current);
          if (!active) return;
        }
        const row = candidates[next++];
        const record = row.record;
        if (!record || evidenceCache.current.get(record.id)?.key === evidenceKey(row)) continue;
        const task = (async () => {
          let result: Evidence;
          try {
            const document = await loadMigration(record);
            if (document.plan.kind === 'workspace'
              || (document.plan.workspaceId && document.plan.workspaceId.toLowerCase() !== row.workspaceId.toLowerCase())
              || (document.plan.endpointId && document.plan.endpointId.toLowerCase() !== row.endpointId.toLowerCase())) {
              throw new Error('Saved evidence belongs to a different inventory scope. Review this registration before checking its version.');
            }
            result = { key: evidenceKey(row), status: endpointStatus(document.plan),
              checkedAt: document.plan.versionAttempt?.requestedAt || '', attempt: document.plan.versionAttempt,
              reasons: migrationReasons(document.plan), assessment: v1Assessment(document.plan) };
          } catch (cause) {
            result = { key: evidenceKey(row), checkedAt: '',
              status: { label: 'Evidence unavailable', version: null, verified: false, attention: true },
              reasons: ['Evidence unavailable'], assessment: 'inconclusive',
              error: `Could not load saved evidence. ${cause instanceof Error ? cause.message : 'Check the data service and retry.'}` };
          }
          if (active) {
            evidenceCache.current.set(record.id, result);
            setEvidence(new Map(evidenceCache.current));
          }
        })();
        reads.current.add(task);
        try { await task; } finally { reads.current.delete(task); }
      }
    }
    void Promise.all(Array.from({ length: Math.min(4, candidates.length) }, worker));
    return () => { active = false; };
  }, [candidates, retry]);
  const evidenceFor = (row: InventoryEndpoint) => row.record && evidence.get(row.record.id)?.key === evidenceKey(row)
    ? evidence.get(row.record.id) : undefined;
  function unconfirmedStatusFor(row: InventoryEndpoint) {
    if (!isGuid(row.workspaceId) || !isGuid(row.endpointId)) return undefined;
    const info = evidenceFor(row);
    if ((row.record && !info) || info?.status.version) return undefined;
    if (!row.record || info && !info.attempt && info.status.label === 'Not assessed') return 'unassessed';
    return info?.attempt?.state === 'Pending' ? 'checking' : 'inconclusive';
  }
  const summaryRows = ordered.filter(row => isGuid(row.workspaceId) && isGuid(row.endpointId));
  const counts: MigrationCounts = { total: summaryRows.length, v1: 0, v2: 0, unconfirmed: 0,
    unchecked: 0, inconclusive: 0, checking: 0, assessments: { ready: 0, blocked: 0, unassessed: 0, inconclusive: 0 } };
  const summaryPending = summaryRows.some(row => row.record && !evidenceFor(row));
  for (const row of summaryRows) {
    const info = evidenceFor(row);
    if (info?.status.version === 'V1') { counts.v1++; counts.assessments[info.assessment]++; }
    else if (info?.status.version === 'V2') counts.v2++;
    else {
      counts.unconfirmed++;
      if (unconfirmedStatusFor(row) === 'unassessed') counts.unchecked++;
      else if (unconfirmedStatusFor(row) === 'checking') counts.checking++;
      else counts.inconclusive++;
    }
  }
  function selectStatus(value: string) {
    setStatusFilter(value); setAssessmentFilter('all'); setTab('endpoints'); setPage(0);
  }
  const reasonsFor = (row: InventoryEndpoint) => [...new Set([
    ...(!row.workspaceId || !row.endpointId ? ['Identifiers not resolved'] : []),
    ...(row.record ? evidenceFor(row)?.reasons ?? [] : ['Version not checked']),
    ...(row.item?.capacityError ? ['Capacity unavailable'] : row.item?.workspace.capacityId && !row.item.capacity ? ['Capacity details unavailable'] : []),
    ...(row.item?.capacity?.state && row.item.capacity.state !== 'Active' ? [`Capacity state: ${row.item.capacity.state}`] : []),
    ...(row.item?.endpointError ? ['Inventory incomplete'] : []),
    ...(row.item?.domainError ? ['Domain metadata unavailable'] : []),
    ...(row.item?.observation?.notSeenInLatestFullScan ? ['Not observed in latest full scan'] : []),
  ])];
  const visibleEndpoints = ordered.filter(row => {
    if (statusFilter === 'all') return true;
    const info = evidenceFor(row);
    if (['unassessed', 'checking', 'inconclusive'].includes(statusFilter)) return unconfirmedStatusFor(row) === statusFilter;
    if (!row.record) return statusFilter === 'unconfirmed';
    if (!info) return false;
    if (assessmentFilter !== 'all') return info.status.version === 'V1' && info.assessment === assessmentFilter;
    if (statusFilter === 'unconfirmed') return info.status.version === null;
    if (statusFilter === 'verified') return info.status.verified;
    if (statusFilter === 'unavailable') return Boolean(info.error || /unavailable|check failed/i.test(info.status.label));
    if (statusFilter === 'unverified') return /not verified|not confirmed|unknown/i.test(info.status.label);
    if (statusFilter === 'followup') return !info.status.verified && (Boolean(info.status.version) || /migration in progress|migration failed|remediation|partial|investigate/i.test(info.status.label));
    return info.status.version === (statusFilter === 'v1' ? 'V1' : 'V2');
  });
  const visibleWorkspaces = workspaceRows.filter(row => (scope === 'all' || row.id === scope)
    && (capacityFilter === 'all' || row.item?.workspace.capacityId === capacityFilter)
    && (tagFilter === 'all' || row.item?.workspace.tags?.some(tag => tag.id === tagFilter))
    && matchesInventoryDomain(row.item, domainFilter)
    && matches([row.name, row.id, row.item?.capacity?.displayName, row.item?.capacity?.region, row.item?.workspace.capacityRegion,
      inventoryDomainLabel(row.item), row.item?.workspace.domainId]));
  const visibleCapacities = capacities.filter(row => (capacityFilter === 'all' || row.id === capacityFilter)
    && matches([row.name, row.id, row.item.capacity?.sku, row.item.capacity?.region, row.item.workspace.capacityRegion]));
  const visibleDomains = domains.filter(row => matches([row.name, row.id]));
  const total = tab === 'endpoints' ? visibleEndpoints.length : tab === 'workspaces' ? visibleWorkspaces.length
    : tab === 'capacities' ? visibleCapacities.length : visibleDomains.length;
  const currentPage = Math.min(page, Math.max(0, Math.ceil(total / pageSize) - 1));
  const pendingEvidence = candidates.filter(row => !evidenceFor(row)).length;
  const groupCounts = new Map<string, number>();
  const groupProgress = new Map<string, { states: Map<WorkspaceSummaryState, number>; unread: number }>();
  const groupOrigins = useMemo(() => {
    const origins = new Map<string, Set<string>>();
    for (const row of endpoints) {
      const modes = origins.get(row.workspaceId) ?? new Set<string>();
      modes.add(inventoryMode(row.record)); origins.set(row.workspaceId, modes);
    }
    return origins;
  }, [endpoints]);
  if (grouped) for (const row of visibleEndpoints) {
    groupCounts.set(row.workspaceId, (groupCounts.get(row.workspaceId) || 0) + 1);
    const summary = groupProgress.get(row.workspaceId) ?? { states: new Map<WorkspaceSummaryState, number>(), unread: 0 };
    const info = evidenceFor(row);
    if (row.record && !info) summary.unread++;
    else {
      const label = !info || info.status.label === 'Not assessed' ? 'not checked'
        : info.status.verified ? 'migration complete' : /Migration failed/i.test(info.status.label) ? 'upgrades failed'
          : /unavailable/i.test(info.status.label) ? 'check unavailable'
            : /checking|running|in progress/i.test(info.status.label) ? 'in progress'
              : info.reasons.some(reason => /failed/i.test(reason)) ? 'checks failed'
                : info.status.attention ? 'follow-up required' : info.status.version === 'V1' ? 'upgrade required' : 'validation pending';
      summary.states.set(label, (summary.states.get(label) ?? 0) + 1);
    }
    groupProgress.set(row.workspaceId, summary);
  }
  const tabs: { id: Tab; label: string; count: number }[] = [
    { id: 'endpoints', label: 'SQL endpoints', count: endpoints.length },
    { id: 'workspaces', label: 'Workspaces', count: workspaceRows.length },
    { id: 'domains', label: 'Domains', count: domains.length },
    { id: 'capacities', label: 'Capacities', count: capacities.length },
  ];
  const empty = !snapshot && !records.length && !running;
  const noConfirmedV1 = tab === 'endpoints' && statusFilter === 'v1' && assessmentFilter === 'all'
    && !loading && !evidenceLoading && !summaryPending && !error && !counts.v1 && counts.total > 0;
  const filtersActive = Boolean(query || scope !== 'all' || statusFilter !== 'all' || assessmentFilter !== 'all' || capacityFilter !== 'all' || tagFilter !== 'all' || domainFilter !== 'all');
  const batchScope = JSON.stringify([query, scope, statusFilter, assessmentFilter, capacityFilter, tagFilter, domainFilter]);
  const uncheckedEndpoints = visibleEndpoints.filter(row => isGuid(row.workspaceId) && isGuid(row.endpointId) && (!row.record
    || Boolean(evidenceFor(row) && !evidenceFor(row)?.error && !evidenceFor(row)?.attempt && evidenceFor(row)?.status.label === 'Not assessed')));
  const selectionScope = JSON.stringify([batchScope, tab, workspaceView, snapshot?.startedAt]);
  const selectableEndpoints = visibleEndpoints.filter(row => isGuid(row.workspaceId) && isGuid(row.endpointId)
    && (!row.record || Boolean(evidenceFor(row) && !evidenceFor(row)?.error && evidenceFor(row)?.attempt?.state !== 'Pending')));
  const selectedKeys = selection.scope === selectionScope ? selection.keys : new Set<string>();
  const selectedEndpoints = selectableEndpoints.filter(row => selectedKeys.has(row.key));
  const selectableKeys = new Set(selectableEndpoints.map(row => row.key));
  if (selection.scope !== selectionScope) {
    setSelection({ scope: selectionScope, keys: new Set() });
    setBatchTargets(undefined);
  } else if ([...selection.keys].some(key => !selectableKeys.has(key))) {
    setSelection({ scope: selectionScope, keys: new Set([...selection.keys].filter(key => selectableKeys.has(key))) });
    setBatchTargets(undefined);
  }
  const effectiveSelectedKeys = new Set(selectedEndpoints.map(row => row.key));
  const pageSelectable = visibleEndpoints.slice(currentPage * pageSize, (currentPage + 1) * pageSize).filter(row => selectableKeys.has(row.key));
  const selectionKey = JSON.stringify(selectedEndpoints.map(row => row.key).sort());
  const selectionDisabled = busy || loading || evidenceLoading || summaryPending || !onCheckVersions;
  function selectEndpoints(rows: InventoryEndpoint[], checked: boolean) {
    setSelection(current => {
      const keys = current.scope === selectionScope ? new Set(current.keys) : new Set<string>();
      for (const row of rows) if (checked) keys.add(row.key); else keys.delete(row.key);
      return { scope: selectionScope, keys };
    });
    setBatchTargets(undefined);
  }
  const resetFilters = () => { setQuery(''); setScope('all'); setStatusFilter('all'); setAssessmentFilter('all'); setCapacityFilter('all'); setTagFilter('all'); setDomainFilter('all'); setOpenFilter(null); setPage(0); };
  const inspectFilter = workspaceView ? undefined : (resource: ResourceReference) => {
    resetFilters();
    if (resource.kind === 'workspace') { setScope(resource.id); setTab('endpoints'); }
    else if (resource.kind === 'capacity') { setCapacityFilter(resource.id); setTab('workspaces'); }
    else { setDomainFilter(resource.id); setTab('workspaces'); }
  };
  function filterProps(label: string) {
    return { open: openFilter === label, onOpenChange: (open: boolean) => setOpenFilter(current => open ? label : current === label ? null : current) };
  }
  async function discover(record?: MigrationRecord) {
    setActionError(''); resetFilters();
    try { await discovery.enqueue(record); }
    catch (cause) { setActionError(cause instanceof Error ? cause.message : 'Could not queue discovery. Check the data service and retry.'); }
  }
  function selectTab(id: Tab) {
    setTab(id); setPage(0); setOpenFilter(null);
    if (id === 'domains') resetFilters();
  }
  function openEndpoint(row: InventoryEndpoint) {
    if (row.record) onOpen(row.record);
    else if (row.endpoint && row.item) onSelect(row.endpoint, row.item.workspace, row.observedAt || snapshot?.startedAt || '');
  }
  const openWorkspace = (item: WorkspaceInventory, record?: MigrationRecord) => record ? onOpen(record) : onWorkspace?.(item);
  const slice = <T,>(rows: T[]) => rows.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
  function removeButton(target: InventoryRemovalTarget, text?: string) {
    const disabledReason = removalBlocked ? 'Wait for discovery and active operations to finish.' : busy ? 'Wait for the current action to finish.' : '';
    return onRemove && <button className={`${text ? `${workspaceMenuItem} text-destructive` : 'inline-flex min-h-control min-w-control items-center justify-center gap-100 rounded-lg px-200 text-200 text-muted-foreground disabled:opacity-50'} enabled:hover:bg-destructive/10 enabled:hover:text-destructive focus-visible:bg-destructive/10 focus-visible:text-destructive focus-visible:outline-2 focus-visible:outline-ring`} aria-label={`Remove ${target.name} from MD SyncLens`}
      title={disabledReason || (text ? undefined : target.kind === 'workspace' ? 'Remove workspace from app' : 'Remove SQL endpoint from app')}
      disabled={Boolean(disabledReason)} onClick={() => onRemove(target)}><Trash2 aria-hidden="true" className="icon-size-200 shrink-0" />
      {text && <span className="min-w-0"><span className="block">{text}</span>{disabledReason && <span className="mt-100 block text-200 font-normal text-muted-foreground">{disabledReason}</span>}</span>}
    </button>;
  }
  const pageGroups = new Map<string, InventoryEndpoint[]>();
  if (grouped && tab === 'endpoints') for (const row of slice(visibleEndpoints)) {
    const rows = pageGroups.get(row.workspaceId);
    if (rows) rows.push(row); else pageGroups.set(row.workspaceId, [row]);
  }
  function endpointRow(row: InventoryEndpoint) {
    const info = evidenceFor(row);
    const label = info?.status.label === 'Not assessed' ? 'Version not checked' : info?.status.label || (row.record ? 'Loading evidence...' : 'Version not checked');
    const reasons = reasonsFor(row);
    const secondaryReasons = reasons.filter(reason => reason !== label && !label.endsWith(` - ${reason}`));
    const mixedOrigin = (groupOrigins.get(row.workspaceId)?.size ?? 0) > 1;
    const expanded = expandedEndpoints.has(row.key);
    const detailsId = `${layoutId}-endpoint-${row.key}`;
    return <Fragment key={row.key}><tr aria-label={`SQL endpoint ${row.name}`} aria-selected={onCheckVersions ? effectiveSelectedKeys.has(row.key) : undefined} className="endpoint-grid endpoint-row border-t border-border/60">
      <td className={`${cell} endpoint-name`}><div className={`flex items-center gap-200 ${grouped ? 'endpoint-child border-l border-border/70' : ''}`}>
        {onCheckVersions && <SelectionCheckbox label={`Select endpoint ${row.name} for version check`}
          checked={effectiveSelectedKeys.has(row.key)} disabled={selectionDisabled || !selectableKeys.has(row.key)}
          onChange={checked => selectEndpoints([row], checked)} />}
        <Database aria-hidden="true" className="icon-size-200 shrink-0 text-primary/80" /><div className="min-w-0"><div className="flex flex-wrap items-center gap-200"><button aria-label={`Review ${row.name}`} className="break-words text-300 font-medium text-left hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring" disabled={busy} onClick={() => openEndpoint(row)}>{row.name}</button>{(!grouped || mixedOrigin) && <ModeBadge record={row.record} />}
      </div></div></div></td>
      {!grouped && !workspaceView && <td className={`${cell} endpoint-workspace`}><span className="endpoint-field-label">Workspace</span><ResourceLink resource={{ kind: 'workspace', id: row.workspaceId, label: row.workspaceName }} onFilter={inspectFilter}>{row.workspaceName}</ResourceLink></td>}
      <td className={`${cell} endpoint-status`}><span className="endpoint-field-label">Sync status</span><StatusPill status={{ ...(info?.status ?? { version: null, verified: false, attention: false }), label }} failed={reasons.some(reason => /failed/i.test(reason))} />
        {secondaryReasons.length > 0 && <ul aria-label={`Attention reasons for ${row.name}`} className="mt-100 space-y-100 text-muted-foreground">{secondaryReasons.map(reason => <li key={reason}>{reason}</li>)}</ul>}
        {info?.error && <div role="alert" className="mt-100 max-w-copy text-warning">{info.error}<button className={link} onClick={() => { if (row.record) { evidenceCache.current.delete(row.record.id); setEvidence(new Map(evidenceCache.current)); setRetry(value => value + 1); } }}>Retry evidence</button></div>}
      </td>
      <td className={`${cell} endpoint-checked`}><span className="endpoint-field-label">Last checked</span>{info?.checkedAt ? <RelativeTime value={info.checkedAt} /> : info?.error ? 'Evidence unavailable' : row.record && !info ? 'Loading...' : 'Not checked'}</td>
      <td className={`${cell} endpoint-actions`}><div className="flex flex-nowrap items-center gap-100"><AssessmentAction plan={{ ...initialPlan, workspaceId: row.workspaceId, endpointId: row.endpointId, versionAttempt: info?.attempt }} kind="version" busy={busy} saving={checking !== row.key} inventory blocked={!onCheckVersion}
        onRun={(_, operationId) => onCheckVersion?.(row, operationId)} />
        <details className="endpoint-menu relative shrink-0" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false; }}
          onKeyDown={event => { if (event.key === 'Escape' && event.currentTarget.open) { event.preventDefault(); event.currentTarget.open = false; event.currentTarget.querySelector('summary')?.focus(); } }}>
          <summary aria-label={`Actions for endpoint ${row.name}`} className="inline-flex min-h-control min-w-control cursor-pointer list-none items-center justify-center rounded-lg px-200 text-muted-foreground hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden"><Ellipsis aria-hidden="true" className="icon-size-200" /></summary>
          <div className="workspace-menu absolute right-0 top-full z-20 flex flex-col rounded-xl border border-border bg-popover p-200-nudge shadow-lg" onClick={event => {
            const action = event.target instanceof Element ? event.target.closest('button, a') : null;
            if (action && !(action instanceof HTMLButtonElement && action.disabled)) { const menu = event.currentTarget.closest('details'); if (menu) { menu.open = false; menu.querySelector('summary')?.focus(); } }
          }}>
            <button className={`${workspaceMenuItem} enabled:hover:bg-muted`} disabled={busy} onClick={() => openEndpoint(row)}><Database aria-hidden="true" className="icon-size-200 shrink-0" />View endpoint details</button>
            {row.record && (!row.workspaceId || !row.endpointId) && <button className={`${workspaceMenuItem} enabled:hover:bg-muted`} disabled={busy || running} onClick={() => void discover(row.record)}><Radar aria-hidden="true" className="icon-size-200 shrink-0" />Collect info</button>}
            {onRemove && <div role="separator" className="my-100 border-t border-border" />}
            {removeButton({ kind: 'endpoint', name: row.name, workspaceId: row.workspaceId, endpointId: row.endpointId, recordId: row.record?.id }, 'Remove endpoint from app')}
          </div>
        </details>
        <InventoryDisclosure label={`endpoint ${row.name}`} expanded={expanded} controls={detailsId}
          onToggle={() => setExpandedEndpoints(current => { const next = new Set(current); if (next.has(row.key)) next.delete(row.key); else next.add(row.key); return next; })} />
        </div></td>
    </tr>
    {expanded && <tr className="endpoint-detail-row"><td colSpan={!grouped && !workspaceView ? 5 : 4} className="px-400 py-400">
      <section id={detailsId} aria-label={`Endpoint details for ${row.name}`} className="min-w-0 space-y-300 [overflow-wrap:anywhere]">
        <div className="flex flex-wrap items-center justify-between gap-200">
          <h3 className="text-300 font-semibold">Saved inventory &amp; evidence</h3>
          <button className={link} disabled={busy} onClick={() => openEndpoint(row)}>Open full endpoint details<ArrowRight aria-hidden="true" className="icon-size-200" /></button>
        </div>
        <dl className="grid min-w-0 gap-300 md:grid-cols-2">
          <div className="min-w-0"><dt className="text-200 text-muted-foreground">Workspace</dt><dd className="mt-100 text-300">{row.workspaceName}</dd></div>
          <div className="min-w-0"><dt className="text-200 text-muted-foreground">Recorded version check</dt><dd className="mt-100 text-300">{label}</dd></div>
          <div className="min-w-0"><dt className="text-200 text-muted-foreground">Workspace ID</dt><dd><Identifier value={row.workspaceId} label="Inline workspace ID" full /></dd></div>
          <div className="min-w-0"><dt className="text-200 text-muted-foreground">SQL endpoint ID</dt><dd><Identifier value={row.endpointId} label="Inline SQL endpoint ID" full /></dd></div>
        </dl>
        <p className="text-200 text-metadata-foreground">Saved observations, not live monitoring. Expanding this row runs no check or upgrade. V2 alone does not establish table-level completion.</p>
      </section>
    </td></tr>}
    </Fragment>;
  }
  const workspaceTotal = endpoints.filter(row => row.workspaceId === workspaceView).length;
  const scopedItem = workspaces.find(item => item.workspace.id === workspaceView);
  const versionChecksAction = onCheckVersions && <button className={primaryAction} disabled={selectionDisabled || !(selectedEndpoints.length || uncheckedEndpoints.length)}
    title={selectedEndpoints.length ? 'Review read-only checks for the selected endpoints, including previous checks. Active checks are excluded.'
      : 'Read-only version checks for matching unchecked endpoints across all pages. Unavailable and active checks are not retried.'}
    onClick={() => setBatchTargets({ scope: batchScope, rows: selectedEndpoints.length ? selectedEndpoints : uncheckedEndpoints, selected: Boolean(selectedEndpoints.length), selectionKey })}>
    {selectedEndpoints.length ? `Check selected versions (${selectedEndpoints.length})` : `Check unchecked versions (${summaryPending ? '—' : uncheckedEndpoints.length})`}
  </button>;
  return <section aria-label="Live endpoint discovery" className="min-w-0 space-y-500">
    {workspaceView && <header className="flex flex-wrap items-center gap-200">
      <h2 className="text-400 font-semibold">SQL endpoints</h2>
      <span role="status" aria-label="Workspace endpoint count" className="rounded-full bg-muted px-200 py-100 text-200 font-numeric text-metadata-foreground">{filterEvidence && pendingEvidence ? 'Calculating...' : total === workspaceTotal ? total.toLocaleString() : `${total.toLocaleString()} of ${workspaceTotal.toLocaleString()}`}</span>
      {scopedItem?.endpointState !== 'complete' && <StatePill tone="warning">Incomplete inventory</StatePill>}
    </header>}
    {!workspaceView && <MigrationSummary counts={counts} pending={loading || evidenceLoading || summaryPending} unavailable={Boolean(error && !snapshot)}
      scope={{ workspaces: new Set(summaryRows.map(row => row.workspaceId.toLowerCase())).size,
        capacities: new Set(summaryRows.map(row => row.item?.workspace.capacityId).filter(Boolean)).size }}
      status={statusFilter} assessment={assessmentFilter} incomplete={overview.incomplete}
      pendingLookups={ordered.length - summaryRows.length} onStatus={selectStatus}
      onAssessment={value => { setAssessmentFilter(value); setStatusFilter('v1'); setTab('endpoints'); setPage(0); }}
      onDiscovery={onDiscovery} />}
    {!workspaceView && summaryRows.some(row => evidenceFor(row)?.error) && <p role="alert" className="text-200 text-warning">Some saved checks could not be read. Version counts exclude unverified results.
      <button className={link} onClick={() => { for (const row of summaryRows) if (row.record && evidenceFor(row)?.error) evidenceCache.current.delete(row.record.id); setEvidence(new Map(evidenceCache.current)); setRetry(value => value + 1); }}>Retry saved checks</button>
    </p>}
    <div className="inventory-surface surface-panel min-w-0 rounded-2xl border border-border">
    {!workspaceView && <div role="tablist" aria-label="Migration overview sections" className="flex max-w-full gap-100 overflow-x-auto border-b border-border px-300 sm:flex-wrap sm:overflow-visible">
      {tabs.map((item, index) => <button key={item.id} id={`inventory-${item.id}-tab`} role="tab"
        aria-label={`${item.label} (${item.count})`} aria-selected={tab === item.id} aria-controls="inventory-panel" tabIndex={tab === item.id ? 0 : -1}
        onClick={() => selectTab(item.id)}
        onKeyDown={event => {
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
          event.preventDefault();
          const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1
            : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
          selectTab(tabs[next].id);
          event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(`#inventory-${tabs[next].id}-tab`)?.focus();
        }}         className={`inline-flex min-h-control shrink-0 items-center gap-200 border-b-2 px-300 py-200 text-200 font-medium focus-visible:outline-2 focus-visible:outline-ring ${tab === item.id ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>
        {item.label}<span className="rounded-full bg-muted px-200 py-100 font-numeric">{item.count.toLocaleString()}</span>
      </button>)}
    </div>}
    {loading && <p role="status" className="text-200 text-muted-foreground">Loading saved discovery inventory...</p>}
    {running && <p role="status" className="flex items-center gap-200 text-200 text-primary"><LoaderCircle className="icon-size-200 animate-spin motion-reduce:animate-none" />{progress?.completedAt ? 'Saving discovery and its trace.' : `Scanning ${progress?.scannedWorkspaces ?? 0} of ${progress?.totalWorkspaces ?? 0} workspaces. Saved inventory remains visible.`}</p>}
    {workspaceView && snapshot?.domainError && <div role="alert" className="rounded-xl border border-warning/25 bg-warning-background p-300 text-200 text-warning"><strong>Domain discovery unavailable</strong><p>{discoveryError(snapshot.domainError)}</p><p>Workspace and endpoint results remain available. Use Rediscover environment to retry domain enrichment.</p></div>}
    {error && <div role="alert" className="rounded-xl border border-warning/30 bg-warning-background p-300 text-200 text-warning"><strong>Discovery needs attention</strong><p>{error}</p>{snapshot && <p>Previously saved observations remain visible.</p>}<button className={link} onClick={() => void discovery.reload().catch(cause => setActionError(String(cause)))}>Reload saved discovery</button></div>}
    <div id={workspaceView ? undefined : 'inventory-panel'} role={workspaceView ? undefined : 'tabpanel'} aria-labelledby={workspaceView ? undefined : `inventory-${tab}-tab`} className="min-w-0 space-y-300">
        {!empty && <div role="group" aria-label="Inventory filters" className="flex flex-wrap items-center gap-200 px-400 pt-400">
          <label className="relative min-w-0 flex-1 basis-full"><Search aria-hidden="true" className="pointer-events-none absolute left-300 top-1/2 icon-size-200 -translate-y-1/2 text-muted-foreground" /><input aria-label="Search discovered inventory" placeholder={workspaceView ? 'Search endpoints or IDs...' : 'Search endpoints, workspaces, domains, or IDs...'} className={`${input} w-full pl-800 text-300`} value={query} onChange={event => { setQuery(event.target.value); setPage(0); }} /></label>
          {!workspaceView && tab !== 'domains' && tab !== 'capacities' && (domainOptions.length > 0 || domainFilter !== 'all') && <InventoryFilter {...filterProps('Domain')} label="Domain" allLabel="All" options={domainOptions} value={domainFilter} onChange={value => { setDomainFilter(value); setPage(0); }} />}
          {!workspaceView && tab !== 'domains' && tab !== 'capacities' && <InventoryFilter {...filterProps('Workspace')} label="Workspace" allLabel="All" options={workspaceOptions} value={scope} onChange={value => { setScope(value); setPage(0); }} />}
          {tab === 'endpoints' && <InventoryFilter {...filterProps('Status')} showIdentifiers={false} label="Status" allLabel="All" options={statusOptions} value={statusFilter} onChange={selectStatus} />}
          {workspaceView && <label className="flex items-center gap-200 text-200 text-metadata-foreground">Sort <select aria-label="Sort workspace endpoints" className={input} value={sort} onChange={event => { setSort(event.target.value); setPage(0); }}><option value="asc">Name A-Z</option><option value="desc">Name Z-A</option></select></label>}
          {!workspaceView && (tab === 'endpoints' || tab === 'workspaces' || tab === 'capacities') && <>
            <InventoryFilter {...filterProps('Capacity')} label="Capacity" allLabel="All" options={capacities} value={capacityFilter} onChange={value => { setCapacityFilter(value); setPage(0); }} />
            {tab !== 'capacities' && <InventoryFilter {...filterProps('Tag')} label="Tag" allLabel="All" options={tags} value={tagFilter} onChange={value => { setTagFilter(value); setPage(0); }} />}
          </>}
          {filtersActive && <button className={`${link} ml-auto`} onClick={resetFilters}>Reset filters</button>}
        </div>}
        {filtersActive && <div role="group" aria-label={tab === 'endpoints' ? 'Active endpoint filters' : 'Active inventory filters'} className="flex flex-wrap items-center gap-200 px-400">
          {[
            { label: 'Search', value: query, name: query, clear: () => setQuery('') },
            { label: 'Domain', value: domainFilter !== 'all' && !workspaceView && tab !== 'domains' && tab !== 'capacities' ? domainFilter : '', name: domainOptions.find(option => option.id === domainFilter)?.name ?? domainFilter, clear: () => setDomainFilter('all') },
            { label: 'Workspace', value: scope !== 'all' && !workspaceView && tab !== 'domains' && tab !== 'capacities' ? scope : '', name: workspaceOptions.find(option => option.id === scope)?.name ?? scope, clear: () => setScope('all') },
            { label: 'Capacity', value: capacityFilter !== 'all' && !workspaceView && tab !== 'domains' ? capacityFilter : '', name: capacities.find(option => option.id === capacityFilter)?.name ?? capacityFilter, clear: () => setCapacityFilter('all') },
            { label: 'Tag', value: tagFilter !== 'all' && !workspaceView && tab !== 'domains' && tab !== 'capacities' ? tagFilter : '', name: tags.find(option => option.id === tagFilter)?.name ?? tagFilter, clear: () => setTagFilter('all') },
          ].filter(item => item.value).map(item => <button key={item.label} aria-label={`Clear ${item.label.toLowerCase()} filter`} className={`${link} max-w-full border border-primary/25 bg-accent-wash`}
            onClick={() => { item.clear(); setPage(0); }}><span className="min-w-0 [overflow-wrap:anywhere]">{item.label}: {item.name}</span><X aria-hidden="true" className="icon-size-100 shrink-0" /></button>)}
          {tab === 'endpoints' && statusFilter !== 'all' && <button aria-label="Clear endpoint status filter" title="Clear the endpoint status and any preflight filter. Other scope filters are preserved."
            className={`${link} max-w-full border border-primary/20 bg-accent`} onClick={() => selectStatus('all')}>
            <span className="min-w-0 [overflow-wrap:anywhere]">Status: {statusOptions.find(option => option.id === statusFilter)?.name ?? statusFilter}</span><X aria-hidden="true" className="icon-size-100 shrink-0" />
          </button>}
          {tab === 'endpoints' && assessmentFilter !== 'all' && <button aria-label="Clear V1 preflight filter" className={`${link} max-w-full border border-primary/20 bg-accent`}
            onClick={() => { setAssessmentFilter('all'); setPage(0); }}>
            <span className="min-w-0 [overflow-wrap:anywhere]">Preflight: {v1AssessmentLabels[assessmentFilter]}</span><X aria-hidden="true" className="icon-size-100 shrink-0" />
          </button>}
        </div>}
        {!empty && <div className="flex flex-wrap items-center justify-between gap-300 px-400 py-200 text-200">
          <p role="status" className="text-metadata-foreground">{tab === 'endpoints' && filterEvidence && pendingEvidence ? 'Calculating matching statuses...' : `${total.toLocaleString()} of ${(tab === 'endpoints' ? endpoints.filter(row => !workspaceView || row.workspaceId === workspaceView).length : tab === 'workspaces' ? workspaceRows.length : tab === 'domains' ? domains.length : capacities.length).toLocaleString()} ${tab === 'endpoints' ? 'endpoints' : tab} match`}</p>
          {tab === 'endpoints' && <div className="flex min-w-0 max-w-full flex-wrap items-center justify-end gap-200 text-200">
            {!selectedEndpoints.length && versionChecksAction}
            {grouped && collapsed.size > 0 && <button className={link} onClick={() => setCollapsed(new Set())}>Expand all</button>}
            {grouped && [...pageGroups.keys()].some(id => !collapsed.has(id)) && <button className={link} onClick={() => setCollapsed(current => new Set([...current, ...pageGroups.keys()]))}>Collapse all</button>}
            <fieldset role="radiogroup" aria-label="Endpoint layout" className="inline-flex min-w-0 shrink-0 rounded-lg border border-border bg-card p-100-nudge">
              {[{ label: 'By workspace', value: true }, { label: 'Flat list', value: false }].map(option => <label key={option.label} className="relative cursor-pointer">
                <input type="radio" name={layoutId} checked={grouped === option.value} className="peer sr-only" onChange={() => { setGrouped(option.value); setPage(0); }} />
                <span className="inline-flex min-h-control items-center rounded-md px-300 text-200 text-muted-foreground hover:bg-muted peer-checked:bg-accent peer-checked:font-medium peer-checked:text-primary peer-focus-visible:outline-2 peer-focus-visible:-outline-offset-2 peer-focus-visible:outline-ring">{option.label}</span>
              </label>)}
            </fieldset>
          </div>}
          {batchTargets?.scope === batchScope && batchTargets.selectionKey === selectionKey
            && batchTargets.rows.every(target => (batchTargets.selected ? selectableEndpoints : uncheckedEndpoints).some(row => row.key === target.key))
            && tab === 'endpoints' && <section aria-label="Confirm scoped version checks" className="w-full rounded-xl border border-border bg-background p-300 text-200">
            <p className="font-medium">Check {batchTargets.rows.length} {batchTargets.selected ? 'selected' : 'unchecked'} endpoint{batchTargets.rows.length === 1 ? '' : 's'}{batchTargets.selected ? '' : ' in this filter scope'}, across all pages?</p>
            <p className="mt-100 text-metadata-foreground">Each read-only check is recorded separately. No preflight or upgrade is submitted. {batchTargets.selected ? 'Selected endpoints with prior results will be checked again; active checks and unread evidence are excluded.' : 'Unavailable and active checks are excluded.'}</p>
            <div className="mt-200 flex flex-wrap gap-200"><button className={primaryAction} disabled={selectionDisabled} onClick={() => {
              if (batchTargets.selected) onCheckVersions?.(batchTargets.rows, false);
              else onCheckVersions?.(batchTargets.rows);
              setBatchTargets(undefined); setSelection({ scope: selectionScope, keys: new Set() });
            }}>Start version checks</button><button className={link} disabled={busy} onClick={() => setBatchTargets(undefined)}>Cancel version checks</button></div>
          </section>}
        </div>}
        {!empty && tab === 'endpoints' && onCheckVersions && <div role="group" aria-label="Endpoint selection" className={`flex flex-wrap items-center gap-200 border-t border-border px-400 py-200 text-200 ${selectedEndpoints.length ? 'bg-accent/50' : 'bg-muted/20'}`}>
          <SelectionCheckbox label="Select eligible endpoints on this page" text={`This page (${pageSelectable.length})`} disabled={selectionDisabled || !pageSelectable.length}
            checked={pageSelectable.length > 0 && pageSelectable.every(row => selectedKeys.has(row.key))}
            mixed={pageSelectable.some(row => selectedKeys.has(row.key)) && !pageSelectable.every(row => selectedKeys.has(row.key))}
            onChange={checked => selectEndpoints(pageSelectable, checked)} />
          <span>{selectedEndpoints.length} selected across this filter scope</span>
          <button className={link} disabled={selectionDisabled || !selectableEndpoints.length} onClick={() => selectEndpoints(selectableEndpoints, true)}>Select all matching ({selectableEndpoints.length})</button>
          {selectedEndpoints.length > 0 && <button className={link} disabled={busy} onClick={() => selectEndpoints(selectableEndpoints, false)}>Clear selection</button>}
          <span className="text-metadata-foreground">Selection is for version checks only.</span>
          {selectedEndpoints.length > 0 && <div className="ml-auto">{versionChecksAction}</div>}
        </div>}
        {domainFilter !== 'all' && !['unassigned', 'unknown'].includes(domainFilter) && <p className="text-200 text-muted-foreground">Domain filter includes subdomains. Assignments reflect saved discovery observations.</p>}
        {tab === 'domains' && <p className="text-200 text-metadata-foreground">Only distinct domains assigned to inventoried workspaces are counted, not the entire domain catalog. Workspace and endpoint totals include subdomains.</p>}
        {tab === 'endpoints' && pendingEvidence > 0 && <p role="status" className="text-200 text-muted-foreground">Reading saved status: {candidates.length - pendingEvidence}/{candidates.length} tracked endpoints.{filterEvidence && ' Filtered results are incomplete until this finishes.'}</p>}
        {empty && tab === 'endpoints' ? <div className="flex flex-wrap items-center justify-between gap-400 rounded-xl border border-border bg-card p-500">
          <div><h2 className="text-400 font-semibold">No SQL endpoints yet</h2><p className="mt-100 text-200 text-muted-foreground">Run Discovery or add an existing item.</p></div>
          <button className="inline-flex min-h-control items-center gap-200 rounded-xl bg-primary px-400 py-200 font-semibold text-primary-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50" disabled={loading || (!onDiscovery && busy)} onClick={() => onDiscovery ? onDiscovery() : void discover()}><Radar aria-hidden="true" className="icon-size-200" />{onDiscovery ? 'Go to discovery' : 'Discover my Fabric environment'}<ArrowRight aria-hidden="true" className="icon-size-200" /></button>
        </div> : !total ? <div className="rounded-xl border border-border bg-card p-600 text-center text-200 text-muted-foreground"><p>{noConfirmedV1 ? 'No confirmed V1 endpoints' : tab === 'domains' ? 'No assigned domains match this view.' : tab === 'capacities' ? 'No capacity assignments match this view.' : tab === 'workspaces' ? 'No workspaces match these filters.' : pendingEvidence ? 'Loading matching endpoint statuses...' : 'No SQL endpoints match this view.'}</p>{noConfirmedV1
          ? <button className={link} onClick={() => selectStatus('all')}>Show all endpoints</button>
          : filtersActive && <button className={link} onClick={resetFilters}>Clear filters</button>}</div> : <>
          <div className={tab === 'endpoints' ? `endpoint-list ${workspaceView ? 'endpoint-scoped' : grouped ? 'endpoint-grouped' : 'endpoint-flat'} ${onCheckVersions ? 'endpoint-selectable' : ''} max-w-full border-t border-border bg-card` : 'max-w-full overflow-x-auto border-t border-border bg-card'} tabIndex={0} role="region" aria-label={`${tabs.find(item => item.id === tab)?.label} table`}>
            {tab === 'endpoints' && (grouped ? <div>
              <div aria-hidden="true" className="endpoint-grid endpoint-headings sticky top-0 z-10 border-b border-border bg-card">{['SQL endpoint', 'Sync status', 'Last checked', 'Actions'].map(header => <div key={header} title={header === 'Last checked' ? 'Latest version check attempt, including failed or unavailable requests.' : undefined} className="whitespace-nowrap px-400 py-300 text-200 font-semibold text-metadata-foreground">{header}</div>)}</div>
              {[...pageGroups.entries()].map(([workspaceId, rows], groupIndex) => {
              const row = rows[0];
              const summary = groupProgress.get(workspaceId)!;
              const mixedOrigin = (groupOrigins.get(workspaceId)?.size ?? 0) > 1;
              const count = groupCounts.get(workspaceId)!;
              const incomplete = Boolean(row.item && row.item.endpointState !== 'complete');
              const hasCapacity = Boolean(row.item?.capacity || row.item?.workspace.capacityId);
              const hasDomain = Boolean(row.item?.workspace.domainId);
              const detailsId = `${layoutId}-workspace-${workspaceId}`;
              return <article key={workspaceId} aria-label={`Workspace group ${row.workspaceName}`} className={`${groupTones[groupIndex % groupTones.length]} min-w-0 border-b border-border/70 bg-card last:border-b-0`}>
                <header className="workspace-header group-band border-b border-border/60 px-400 py-200">
                  <div className="workspace-info">
                  <div className="workspace-title flex min-w-0 items-center gap-200">
                  {onCheckVersions && <SelectionCheckbox label={`Select matching endpoints in workspace ${row.workspaceName} for version checks`}
                    disabled={selectionDisabled || !selectableEndpoints.some(endpoint => endpoint.workspaceId === workspaceId)}
                    checked={selectableEndpoints.some(endpoint => endpoint.workspaceId === workspaceId)
                      && selectableEndpoints.filter(endpoint => endpoint.workspaceId === workspaceId).every(endpoint => selectedKeys.has(endpoint.key))}
                    mixed={selectableEndpoints.filter(endpoint => endpoint.workspaceId === workspaceId).some(endpoint => selectedKeys.has(endpoint.key))
                      && !selectableEndpoints.filter(endpoint => endpoint.workspaceId === workspaceId).every(endpoint => selectedKeys.has(endpoint.key))}
                    onChange={checked => selectEndpoints(selectableEndpoints.filter(endpoint => endpoint.workspaceId === workspaceId), checked)} />}
                  <span className="workspace-icon inline-flex h-800 w-800 shrink-0 items-center justify-center rounded-lg"><FolderClosed aria-hidden="true" className="icon-size-200" /></span>
                  <div className="min-w-0 text-300">
                    <ResourceLink resource={{ kind: 'workspace', id: isGuid(workspaceId) ? workspaceId : '', label: row.workspaceName }} compact className="font-semibold" onFilter={inspectFilter}><span title={row.workspaceName} className="min-w-0 truncate">{row.workspaceName}</span></ResourceLink>
                    <span title={`Matching endpoints across all pages${incomplete ? '; + means inventory is incomplete' : ''}`} className="shrink-0 text-200 font-normal text-muted-foreground">
                      {count.toLocaleString()}{incomplete ? '+' : ''} {filtersActive ? 'matching ' : ''}{count === 1 && !incomplete ? 'endpoint' : 'endpoints'}
                    </span>
                  </div>
                  </div>
                  </div>
                  <div className="workspace-metadata text-200 text-muted-foreground">
                    {row.item && <CapacityDetails item={row.item} compact onFilter={inspectFilter} />}
                    {mixedOrigin && <span>Mixed origins</span>}
                    {!row.item && !mixedOrigin && <ModeBadge plain record={row.record} />}
                    {hasDomain && <span className="workspace-domain inline-flex items-center gap-200-nudge">
                      {hasCapacity && <span aria-hidden="true">·</span>}
                      <DomainBadge compact item={row.item} onFilter={inspectFilter} />
                    </span>}
                  </div>
                  <div className="workspace-summary text-200 text-muted-foreground" aria-label={`Migration summary for ${row.workspaceName}`}
                    title="Matching endpoints across all pages. These are endpoint check outcomes, not live synchronization monitoring. Unread evidence is not assessed.">
                    <span className="endpoint-field-label">Sync status</span>
                    <div className="flex flex-wrap items-center gap-200">
                      {[...summary.states].sort(([left], [right]) => workspaceSummaryStates[left].priority - workspaceSummaryStates[right].priority)
                        .map(([label, count]) => <StatePill key={label} compact tone={workspaceSummaryStates[label].tone}>
                          <span aria-hidden="true" className="h-100 w-100 shrink-0 rounded-full bg-current" />{count} {label}
                        </StatePill>)}
                      {summary.unread > 0 && <StatePill compact>{summary.unread} evidence unread</StatePill>}
                      {incomplete && <StatePill compact tone="warning">Inventory incomplete</StatePill>}
                    </div>
                  </div>
                  <div className="workspace-actions flex items-center gap-200">
                    <details className="relative" onBlur={event => {
                      if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
                    }} onKeyDown={event => {
                      if (event.key === 'Escape' && event.currentTarget.open) {
                        event.preventDefault(); event.currentTarget.open = false; event.currentTarget.querySelector('summary')?.focus();
                      }
                    }}>
                      <summary aria-label={`Actions for workspace ${row.workspaceName}`} title="Workspace actions" className="inline-flex min-h-control min-w-control cursor-pointer list-none items-center justify-center rounded-lg px-200 text-muted-foreground hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden"><Ellipsis aria-hidden="true" className="icon-size-200" /></summary>
                      <div className="workspace-menu absolute right-0 top-full z-20 flex flex-col rounded-xl border border-border bg-popover p-200-nudge shadow-lg" onClick={event => {
                        const action = event.target instanceof Element ? event.target.closest('button, a') : null;
                        if (action && !(action instanceof HTMLButtonElement && action.disabled)) {
                          const disclosure = event.currentTarget.closest('details');
                          if (disclosure) { disclosure.open = false; disclosure.querySelector('summary')?.focus(); }
                        }
                      }}>
                        <button className={`${workspaceMenuItem} enabled:hover:bg-muted`} aria-label={`View workspace ${row.workspaceName}`}
                          title={busy ? 'Wait for the current action to finish.' : !row.item ? 'Run Discovery to collect workspace details.' : undefined}
                          disabled={busy || !row.item} onClick={() => { if (row.item) openWorkspace(row.item, index.workspaceRecords.get(workspaceId)); }}>
                          <FolderClosed aria-hidden="true" className="icon-size-200 shrink-0" /><span>View workspace details</span>
                        </button>
                        {isGuid(workspaceId) && <a className={`${workspaceMenuItem} hover:bg-muted`} aria-label={`Open ${row.workspaceName} workspace in Fabric`} href={`https://app.fabric.microsoft.com/groups/${workspaceId}/list`} target="_blank" rel="noreferrer">
                          <Globe2 aria-hidden="true" className="icon-size-200 shrink-0" /><span className="flex-1">Open in Fabric</span><ArrowUpRight aria-hidden="true" className="icon-size-200 shrink-0" />
                        </a>}
                        {onRemove && <div role="separator" className="my-100 border-t border-border" />}
                        {removeButton({ kind: 'workspace', name: row.workspaceName, workspaceId, recordId: index.workspaceRecords.get(workspaceId)?.id }, 'Remove workspace from app')}
                      </div>
                    </details>
                    <InventoryDisclosure label={`workspace ${row.workspaceName}`} expanded={!collapsed.has(workspaceId)} controls={detailsId}
                      onToggle={() => setCollapsed(current => { const next = new Set(current); if (next.has(workspaceId)) next.delete(workspaceId); else next.add(workspaceId); return next; })} />
                  </div>
                </header>
                {!collapsed.has(workspaceId) && <div id={detailsId} className="max-w-full" role="region" aria-label={`${row.workspaceName} endpoints`}>
                  <Table grouped endpoint label={`SQL endpoints in ${row.workspaceName}`} headers={['SQL endpoint', 'Sync status', 'Last checked', 'Actions']}>{rows.map(endpointRow)}</Table>
                </div>}
              </article>;
            })}</div> : <Table endpoint label="SQL endpoints" headers={['SQL endpoint', ...(!workspaceView ? ['Workspace'] : []), 'Sync status', 'Last checked', 'Actions']}>{slice(visibleEndpoints).map(endpointRow)}</Table>)}
            {tab === 'workspaces' && <Table label="Workspaces" headers={['Workspace', 'Domain', 'SQL endpoints', 'Capacity', 'Region', 'State', 'Actions']}>
              {slice(visibleWorkspaces).map((row, rowIndex) => <tr key={row.key} aria-label={`Workspace ${row.name}`} className={`${groupTones[rowIndex % groupTones.length]} workspace-row border-t border-border`}>
                <td className={cell}><div className="flex items-center gap-300"><span className="workspace-icon inline-flex h-800 w-800 shrink-0 items-center justify-center rounded-lg"><FolderClosed aria-hidden="true" className="icon-size-200" /></span><div className="min-w-0"><ResourceLink resource={{ kind: 'workspace', id: row.id || row.key, label: row.name }} className="font-semibold" onFilter={inspectFilter}>{row.name}</ResourceLink><ModeBadge record={row.record} /></div></div></td><td className={cell}><DomainBadge item={row.item} onFilter={inspectFilter} /></td><td className={cell}>{row.count}{row.item && row.item.endpointState !== 'complete' ? '+' : ''}</td>
                <td className={cell}>{row.item?.workspace.capacityId ? <ResourceLink resource={{ kind: 'capacity', id: row.item.workspace.capacityId, label: row.item.capacity?.displayName || 'Assigned capacity' }} onFilter={inspectFilter}>{row.item.capacity?.displayName || 'Assigned capacity'}</ResourceLink> : 'Not returned'}</td><td className={cell}>{row.item?.capacity?.region || row.item?.workspace.capacityRegion || 'Not returned'}</td><td className={cell}>{row.item ? <CapacityState item={row.item} /> : row.record ? index.latestRuns.get(row.record.id)?.status || 'Not collected' : 'Not collected'}</td>
                <td className={cell}><button className={link} aria-label={`Review ${row.name}`} disabled={busy} onClick={() => row.record ? onOpen(row.record) : row.item && onWorkspace?.(row.item)}>Open<ArrowUpRight className="icon-size-100" /></button>{row.record && <button className={link} disabled={busy || running} onClick={() => void discover(row.record)}>Collect info</button>}
                  {removeButton({ kind: 'workspace', name: row.name, workspaceId: row.id, recordId: row.record?.id })}</td>
              </tr>)}
            </Table>}
            {tab === 'capacities' && <Table label="Capacities" headers={['Capacity', 'SKU', 'Region', 'State', 'Workspaces']}>
              {slice(visibleCapacities).map(row => <tr key={row.id} className="border-t border-border"><td className={cell}><ResourceLink resource={{ kind: 'capacity', id: row.id, label: row.name }} className="font-semibold" onFilter={inspectFilter}>{row.name}</ResourceLink></td><td className={cell}>{row.item.capacity?.sku || 'Not returned'}</td><td className={cell}>{row.item.capacity?.region || row.item.workspace.capacityRegion || 'Not returned'}</td><td className={cell}><CapacityState item={row.item} /></td><td className={cell}><button className={link} onClick={() => { setCapacityFilter(row.id); setTab('workspaces'); setPage(0); }}>{row.count} workspaces</button></td></tr>)}
            </Table>}
            {tab === 'domains' && <Table label="Assigned domains" headers={['Domain', 'Workspaces (incl. subdomains)', 'SQL endpoints (incl. subdomains)', 'Actions']}>
              {slice(visibleDomains).map(row => <tr key={row.id} className="border-t border-border"><td className={cell}><ResourceLink resource={{ kind: 'domain', id: row.id, label: row.name }} className="font-semibold" onFilter={inspectFilter}>{row.name}</ResourceLink>{row.item.domainError && <p className="text-warning">Lookup unavailable</p>}</td><td className={cell}>{row.workspaces}</td><td className={cell}>{row.endpoints}</td><td className={cell}><button className={link} onClick={() => { setQuery(''); setDomainFilter(row.id); setTab('workspaces'); setPage(0); }}>View workspaces</button><button className={link} onClick={() => { setQuery(''); setDomainFilter(row.id); setTab('endpoints'); setPage(0); }}>View endpoints</button></td></tr>)}
            </Table>}
          </div>
          {total > 25 && <InventoryPagination label={workspaceView ? 'Workspace endpoints' : tabs.find(item => item.id === tab)?.label || 'Items'} total={total} page={currentPage} pageSize={pageSize} onChange={setPage}
            onPageSize={size => { setPageSize(size); setPage(0); }} />}
      </>}
    </div>
    </div>
    {!workspaceView && <p className="text-200 text-muted-foreground">Discovery uses the Fabric app owner's access. Inventory and migration evidence are shared by all signed-in app users.</p>}
  </section>;
}

function InventoryDisclosure({ label, expanded, controls, onToggle }: { label: string; expanded: boolean; controls: string; onToggle(): void }) {
  const action = `${expanded ? 'Collapse' : 'Expand'} ${label}`;
  return <button aria-label={action} title={action} aria-expanded={expanded} aria-controls={controls} className="inventory-disclosure" onClick={onToggle}>
    <ChevronDown aria-hidden="true" className={`icon-size-300 transition-transform motion-reduce:transition-none ${expanded ? '' : '-rotate-90'}`} />
  </button>;
}

function SelectionCheckbox({ label, text, checked, mixed = false, disabled, onChange }: {
  label: string; text?: string; checked: boolean; mixed?: boolean; disabled: boolean; onChange(checked: boolean): void;
}) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (input.current) input.current.indeterminate = mixed; }, [mixed]);
  return <label className="inline-flex min-h-control shrink-0 cursor-pointer items-center justify-center gap-200 rounded-md px-100 has-disabled:cursor-not-allowed has-focus-visible:outline-2 has-focus-visible:outline-ring">
    <input ref={input} type="checkbox" aria-label={label} aria-checked={mixed ? 'mixed' : checked} checked={checked} disabled={disabled}
      className="icon-size-200 accent-primary disabled:opacity-50" onChange={event => onChange(event.target.checked)} />
    {text && <span>{text}</span>}
  </label>;
}

function Table({ label, headers, children, grouped = false, endpoint = false }: { label: string; headers: string[]; children: ReactNode; grouped?: boolean; endpoint?: boolean }) {
  return <table role="table" aria-label={label} className={`w-full border-collapse ${endpoint ? 'endpoint-table' : 'min-w-[760px]'}`}>
    <thead className={grouped ? 'sr-only' : endpoint ? 'endpoint-headings bg-muted/50' : 'bg-muted/50'}><tr className={endpoint ? 'endpoint-grid' : undefined} aria-label={`${label} column headings`}>{headers.map(header => <th key={header} scope="col" title={header === 'Last checked' ? 'Latest version check attempt, including failed or unavailable requests.' : undefined} className={`${cell} font-semibold text-metadata-foreground`}>{header}</th>)}</tr></thead><tbody>{children}</tbody>
  </table>;
}
function migrationReasons(plan: MigrationPlan) {
  const status = endpointStatus(plan);
  if (status.verified) return [];
  const reasons: string[] = [];
  if (!status.version) reasons.push(status.label === 'Not assessed' ? 'Version not checked' : status.label);
  else if (!status.verified) reasons.push(status.version === 'V1' ? 'Upgrade required' : 'Table outcomes not confirmed');
  if (status.attention && !reasons.includes(status.label)) reasons.push(status.label);
  if (plan.tables.some(table => table.readiness === 'fail')) reasons.push('Preflight blockers');
  if (plan.preflightAttempt && plan.preflightAttempt.state !== 'Succeeded') {
    const state = plan.preflightAttempt.state;
    reasons.push(state === 'Pending' ? 'Preflight in progress' : state === 'Unknown' ? 'Preflight outcome unknown'
      : state === 'Unavailable' ? 'Preflight API unavailable' : state === 'Failed' ? 'Preflight check failed' : 'Preflight results not verified');
  }
  return [...new Set(reasons)];
}
function capacityState(item: WorkspaceInventory) {
  return item.capacity ? item.capacity.state || 'Not returned' : item.workspace.capacityId ? 'Capacity details unavailable' : 'Not applicable';
}
function capacityStateDescription(item: WorkspaceInventory) {
  return !item.capacity && item.workspace.capacityId
    ? `Capacity metadata was not returned by discovery. This does not establish whether the capacity is active or paused.${item.capacityError ? ` ${discoveryError(item.capacityError)}` : ''}`
    : `Capacity state: ${capacityState(item)}`;
}
export function TagList({ tags }: { tags: FabricTag[] | null }) {
  if (!tags) return <span className="text-200 text-muted-foreground">Tags not returned</span>;
  if (!tags.length) return <span className="text-200 text-muted-foreground">No tags</span>;
  return <div className="flex flex-wrap gap-100">{tags.map(tag => <span key={tag.id} title={tag.id} className="inline-flex items-center gap-100 rounded-md border border-primary/15 bg-accent/60 px-200 py-100 text-200 text-primary"><Tag className="icon-size-100" />{tag.displayName}</span>)}</div>;
}
export function CapacityState({ item, compact = false }: { item: WorkspaceInventory; compact?: boolean }) {
  const state = capacityState(item);
  return <StatePill compact={compact} title={capacityStateDescription(item)} tone={state === 'Active' ? 'success' : ['Capacity details unavailable', 'Unavailable', 'Paused', 'Inactive'].includes(state) ? 'warning' : 'neutral'}>{state}</StatePill>;
}
export function CapacityDetails({ item, compact = false, onFilter }: { item: WorkspaceInventory; compact?: boolean; onFilter?(resource: ResourceReference): void }) {
  const capacity = item.capacity;
  const name = capacity?.displayName ?? (item.workspace.capacityId ? 'Assigned capacity' : 'Not reported');
  const region = capacity?.region || item.workspace.capacityRegion;
  const state = capacityState(item);
  const parts = [name, capacity?.sku, region].filter((part): part is string => Boolean(part));
  const description = parts.join(' · ');
  if (compact) return capacity || item.workspace.capacityId ? <span className="workspace-capacity inline-flex min-w-0 items-center gap-200-nudge text-200 text-muted-foreground">
    <ResourceLink resource={{ kind: 'capacity', id: item.workspace.capacityId || capacity?.id || '', label: name }} compact onFilter={onFilter}><span title={description} className="min-w-0 truncate">{name}{capacity?.sku ? ` · ${capacity.sku}` : ''}</span></ResourceLink>
    {state !== 'Active' && <><span aria-hidden="true">·</span><span tabIndex={0} title={capacityStateDescription(item)}
      className={`min-w-0 truncate rounded focus-visible:outline-2 focus-visible:outline-ring ${state === 'Active' ? 'font-medium text-success' : ['Capacity details unavailable', 'Unavailable', 'Paused', 'Inactive'].includes(state) ? 'font-medium text-warning' : ''}`}>{state}</span>
    </>}
  </span> : null;
  return <div><dl className="metadata-properties">
    <MetadataProperty label="Capacity"><span className="inline-flex min-h-control max-w-full flex-wrap items-center gap-200"><Cpu aria-hidden="true" className="icon-size-200 shrink-0 text-muted-foreground" /><ResourceLink resource={{ kind: 'capacity', id: item.workspace.capacityId || capacity?.id || '', label: name }} onFilter={onFilter}>{name}</ResourceLink>{capacity && <StatePill compact tone="info">{capacity.sku}</StatePill>}{(capacity || item.workspace.capacityId) && <CapacityState compact item={item} />}</span>
    </MetadataProperty>
    {item.workspace.capacityId && <MetadataProperty label="Capacity ID"><Identifier full label="capacity ID" value={item.workspace.capacityId} /></MetadataProperty>}
    {region && <MetadataProperty label="Region"><span className="inline-flex min-h-control items-center gap-200"><Globe2 aria-hidden="true" className="icon-size-200 shrink-0 text-muted-foreground" />{region}</span></MetadataProperty>}
  </dl>{item.capacityError && <p role="alert" className="mt-300 break-words text-200 text-warning">{discoveryError(item.capacityError)}</p>}
  </div>;
}
export function ModeBadge({ record, plain = false }: { record?: Pick<MigrationRecord, 'mode'>; plain?: boolean }) {
  const manual = inventoryMode(record) === 'manual';
  return <span tabIndex={0} title={manual ? 'Added manually to this app. Metadata can still come from discovery. Migration readiness is assessed separately.' : 'Added through discovery. Migration readiness is assessed separately.'}
    className={`inline-flex text-200 font-normal text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring ${plain ? 'rounded' : 'rounded-full bg-muted px-200 py-100'}`}>{manual ? 'Added manually' : 'Discovered'}</span>;
}
export function DomainBadge({ item, compact = false, onFilter }: { item?: WorkspaceInventory; compact?: boolean; onFilter?(resource: ResourceReference): void }) {
  if (!item?.workspace.domainId) return null;
  const label = item.domainError ? 'Domain lookup unavailable' : item.domain ? inventoryDomainLabel(item) : 'Domain name not resolved';
  return <ResourceLink resource={{ kind: 'domain', id: item.workspace.domainId, label }} compact={compact} onFilter={onFilter} className="gap-100 text-200">
    {compact ? <>Domain: <span className="min-w-0 truncate">{label}</span></> : <>
    <Network aria-hidden="true" className="icon-size-100 shrink-0" /><span className="truncate">{label}</span>
    </>}
  </ResourceLink>;
}
