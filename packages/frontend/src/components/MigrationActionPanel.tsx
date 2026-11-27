import type { ReactNode } from 'react';

export function MigrationActionPanel({ label, title, description, metadata, icon, compact = false, alert = false, info = false, success = false, children }: {
  label: string; title: string; description?: string; icon: ReactNode;
  metadata?: ReactNode; compact?: boolean; alert?: boolean; info?: boolean; success?: boolean; children?: ReactNode;
}) {
  return <section aria-label={label} className={`flex min-w-0 flex-col items-start gap-300 rounded-2xl border ${alert ? 'border-warning/30 bg-warning-background/40' : success ? 'border-success/30 bg-success-background/40' : info ? 'border-info/30 bg-info-background/40' : 'border-border bg-background'} p-400 text-left`}>
    <div key={title} role={alert ? 'alert' : 'status'} className="workflow-status-content flex max-w-prose items-start gap-300">
      {(!compact || success || alert) && <span aria-hidden="true" className={`shrink-0 ${alert ? 'text-warning' : success ? 'text-success' : 'text-primary'}`}>{icon}</span>}
      <div className="min-w-0">
      <h4 className="text-400 font-semibold">{title}</h4>
      {metadata && <div className="mt-200 text-200 text-muted-foreground">{metadata}</div>}
      {description && <p className="mt-200 text-200 text-muted-foreground">{description}</p>}
      </div>
    </div>
    {children}
  </section>;
}
