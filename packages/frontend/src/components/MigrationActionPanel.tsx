import type { ReactNode } from 'react';

export function MigrationActionPanel({ label, title, description, metadata, icon, compact = false, alert = false, info = false, success = false, children }: {
  label: string; title: string; description?: string; icon: ReactNode;
  metadata?: ReactNode; compact?: boolean; alert?: boolean; info?: boolean; success?: boolean; children?: ReactNode;
}) {
  return <section aria-label={label} className={`flex min-w-0 flex-col items-start gap-400 rounded-xl border border-l-4 ${alert ? 'border-warning/30 border-l-warning bg-warning-background/40' : success ? 'border-success/30 border-l-success bg-success-background/40' : info ? 'border-info/30 border-l-info bg-info-background/40' : 'border-border border-l-primary bg-background'} p-400 text-left md:p-500`}>
    <div key={title} role={alert ? 'alert' : 'status'} className="workflow-status-content flex max-w-prose items-start gap-300">
      {(!compact || success || alert) && <span aria-hidden="true" className={`shrink-0 ${alert ? 'text-warning' : success ? 'text-success' : 'text-primary'}`}>{icon}</span>}
      <div className="min-w-0">
      <h4 className="font-heading text-500 font-semibold leading-500">{title}</h4>
      {metadata && <div className="mt-200 text-200 text-muted-foreground">{metadata}</div>}
      {description && <p className="mt-200 text-200 text-muted-foreground">{description}</p>}
      </div>
    </div>
    {children}
  </section>;
}
