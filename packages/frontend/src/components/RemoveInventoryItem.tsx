import { useEffect, useRef, type RefObject } from 'react';
import { LoaderCircle, Trash2 } from 'lucide-react';
import type { InventoryRemovalTarget } from '@/services/discovery-store';

export function RemoveInventoryItem({ target, pending, blocked, error, onCancel, onConfirm, fallbackFocus }: {
  target: InventoryRemovalTarget; pending: boolean; blocked: boolean; error: string;
  onCancel(): void; onConfirm(): void; fallbackFocus?: RefObject<HTMLElement | null>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const previous = document.activeElement;
    const fallback = fallbackFocus?.current;
    const element = dialog.current;
    element?.showModal();
    cancel.current?.focus();
    return () => {
      element?.close();
      if (previous instanceof HTMLElement && previous.isConnected && !previous.matches(':disabled')) previous.focus();
      else if (fallback?.isConnected) fallback.focus();
    };
  }, [fallbackFocus]);
  return <dialog ref={dialog} aria-labelledby="remove-item-title" aria-describedby="remove-item-description"
    aria-busy={pending}
    onCancel={event => { event.preventDefault(); if (!pending) onCancel(); }}
    className="inventory-removal-dialog m-auto rounded-2xl border border-border bg-card p-500 text-foreground shadow-lg backdrop:bg-rail/60">
    <h2 id="remove-item-title" className="text-400 font-semibold">Remove {target.kind === 'workspace' ? 'workspace' : 'SQL endpoint'} from MD SyncLens?</h2>
    <p className="mt-300 break-words font-semibold">{target.name}</p>
    <div id="remove-item-description" className="mt-300 space-y-200 text-200 text-metadata-foreground">
      <p>This removes the item from your saved app inventory and permanently deletes its migration records and evidence.{target.kind === 'workspace' && ' Associated SQL endpoint records in this workspace are also removed.'} Export any evidence you need first.</p>
      <p className="font-semibold text-foreground">The actual Fabric {target.kind === 'workspace' ? 'workspace and SQL endpoints are' : 'SQL endpoint is'} not deleted or changed.</p>
      <p>Discovery history is retained. A future discovery can add the item back, without its deleted migration evidence.</p>
    </div>
    {blocked && !pending && <p className="mt-300 text-200 text-warning">Wait for discovery and active operations to finish before removing this item.</p>}
    {error && <p role="alert" className="mt-300 break-words text-200 text-destructive">{error}</p>}
    <span role="status" className="sr-only">{pending ? 'Removing saved app data.' : ''}</span>
    <div className="mt-500 flex flex-wrap justify-end gap-200">
      <button ref={cancel} disabled={pending} className="min-h-control rounded-lg border border-border px-300 py-200 text-200 font-medium hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50" onClick={onCancel}>Cancel</button>
      <button disabled={pending || blocked} className="inline-flex min-h-control items-center gap-200 rounded-lg bg-destructive px-300 py-200 text-200 font-semibold text-destructive-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50" onClick={onConfirm}>
        {pending ? <LoaderCircle aria-hidden="true" className="icon-size-200 animate-spin motion-reduce:animate-none" /> : <Trash2 aria-hidden="true" className="icon-size-200" />}
        {pending ? 'Removing...' : 'Remove from MD SyncLens'}
      </button>
    </div>
  </dialog>;
}
