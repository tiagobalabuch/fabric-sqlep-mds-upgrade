import { ArrowRight } from 'lucide-react';

export function MigrationNextAction({ description, label, onContinue, disabled = false }: {
  description: string; label?: string; onContinue?(): void; disabled?: boolean;
}) {
  return <section aria-label="Next migration action" className="flex min-w-0 flex-wrap items-center justify-between gap-300 rounded-xl border border-primary/20 bg-accent p-400">
    <div className="min-w-0 flex-1 basis-64"><h4 className="text-200 font-semibold text-primary">Next step</h4><p className="mt-100 text-200 text-accent-foreground">{description}</p></div>
    {label && onContinue && <button className="inline-flex min-h-control items-center justify-center gap-200 rounded-xl bg-primary px-400 py-200 text-200 font-semibold text-primary-foreground hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
      disabled={disabled} onClick={onContinue}>{label}<ArrowRight aria-hidden="true" className="icon-size-200 shrink-0" /></button>}
  </section>;
}
