import { ArrowRight } from 'lucide-react';
import type { ReactNode } from 'react';

export function MigrationNextAction({ description, label, onContinue, disabled = false, secondaryAction }: {
  description?: string; label?: string; onContinue?(): void; disabled?: boolean; secondaryAction?: ReactNode;
}) {
  return <section aria-label="Next migration action" className="flex w-full min-w-0 flex-col items-start gap-300 border-t border-border pt-400 text-left">
    {(description || label || secondaryAction) && <h5 className="text-200 font-semibold uppercase tracking-wide text-metadata-foreground">Next action</h5>}
    {description && <p className="max-w-prose text-200 text-muted-foreground">{description}</p>}
    <div role="group" aria-label="Step actions" className="flex flex-wrap items-center gap-300">
    {label && onContinue && <button className="inline-flex min-h-control items-center justify-center gap-200 rounded-xl bg-primary px-400 py-200 text-200 font-semibold text-primary-foreground hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
      disabled={disabled} onClick={onContinue}>{label}<ArrowRight aria-hidden="true" className="icon-size-200 shrink-0" /></button>}
    {secondaryAction}
    </div>
  </section>;
}
