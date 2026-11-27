import { useEffect, useState, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';
import type { endpointStatus } from '@/lib/migration';

export type StatusTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

function statusTone(status: ReturnType<typeof endpointStatus>, failed = false): StatusTone | 'version' {
  if (/failed/i.test(status.label)) return 'danger';
  if (/unavailable|unknown|not verified|not confirmed|not saved|partial|remediation|investigate/i.test(status.label)) return 'warning';
  if (/running|checking|in progress|loading/i.test(status.label)) return 'info';
  if (status.verified) return 'success';
  if (failed) return 'danger';
  if (status.attention) return 'warning';
  if (status.version === 'V1') return 'warning';
  return status.version === 'V2' ? 'version' : 'neutral';
}

const tones: Record<StatusTone | 'version', string> = {
  neutral: 'bg-muted text-muted-foreground border-border',
  info: 'bg-info-background text-info border-info/20',
  version: 'bg-accent text-primary border-primary/20',
  success: 'bg-success-background text-success border-success/20',
  warning: 'bg-warning-background text-warning border-warning/20',
  danger: 'bg-destructive/10 text-destructive border-destructive/20',
};

export function StatePill({ children, tone = 'neutral', title, compact = false }: {
  children: ReactNode; tone?: StatusTone | 'version'; title?: string; compact?: boolean;
}) {
  return <span title={title} className={`inline-flex max-w-full items-center gap-100 rounded-full border px-200 ${compact ? 'py-0 leading-200' : 'py-100'} text-200 font-medium ${tones[tone]}`}>{children}</span>;
}

export function MetadataProperty({ label, children }: { label: ReactNode; children: ReactNode }) {
  return <div className="metadata-property"><dt>{label}</dt><dd>{children}</dd></div>;
}

export function StatusPill({ status, failed = false }: {
  status: ReturnType<typeof endpointStatus>; failed?: boolean;
}) {
  return <StatePill tone={statusTone(status, failed)}><span aria-hidden="true" className="h-100 w-100 shrink-0 rounded-full bg-current" />{status.label}</StatePill>;
}

export function Identifier({ value, label, full = false }: { value: string; label: string; full?: boolean }) {
  const [feedback, setFeedback] = useState({ value: '', copied: false, error: '' });
  const copied = feedback.value === value && feedback.copied;
  const error = feedback.value === value ? feedback.error : '';
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setFeedback(current => ({ ...current, copied: false })), 1500);
    return () => clearTimeout(timer);
  }, [copied, feedback]);
  return <span className="inline-flex max-w-full flex-col items-start gap-100"><span className="inline-flex max-w-full items-center gap-100">
    <span title={value} className={full ? 'min-w-0 font-monospace text-200 text-metadata-foreground [overflow-wrap:anywhere]' : 'rounded-md bg-muted px-200 py-100 font-monospace text-200 text-muted-foreground'}>{!full && value.length > 16 ? `${value.slice(0, 8)}...${value.slice(-4)}` : value}</span>
    <button aria-label={`Copy ${label} ${value}`} title={copied ? 'Copied' : `Copy ${label}`} className={`relative inline-flex min-h-control shrink-0 items-center rounded-lg px-200 hover:bg-accent ${copied ? 'text-success' : 'text-muted-foreground hover:text-primary'}`} onClick={async () => {
      setFeedback({ value, copied: false, error: '' });
      try { await navigator.clipboard.writeText(value); setFeedback({ value, copied: true, error: '' }); }
      catch { setFeedback({ value, copied: false, error: `Could not copy ${label}. Check browser clipboard permissions and retry.` }); }
    }}>{copied ? <Check aria-hidden="true" className="icon-size-200" /> : <Copy aria-hidden="true" className="icon-size-200" />}
      {copied && <span role="status" aria-label={`${label} copied`} className="pointer-events-none absolute bottom-full right-0 mb-100 rounded-md border border-success/30 bg-success-background px-200 py-100 text-200 text-success">Copied</span>}
    </button></span>
    {error && <span role="alert" className="text-200 text-warning">{error}</span>}
  </span>;
}

export function RelativeTime({ value, empty = 'Not recorded', metric = false }: { value?: string; empty?: string; metric?: boolean }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  if (!value) return <span className="text-muted-foreground">{empty}</span>;
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return <span role="alert" className="text-warning">Invalid timestamp</span>;
  const delta = (timestamp - now) / 1000;
  const units: [Intl.RelativeTimeFormatUnit, number][] = [['year', 31_536_000], ['month', 2_592_000], ['day', 86_400], ['hour', 3_600], ['minute', 60]];
  const unit = units.find(([, seconds]) => Math.abs(delta) >= seconds);
  const relative = unit ? new Intl.RelativeTimeFormat(undefined, { numeric: 'auto', style: metric ? 'short' : 'long' }).format(Math.round(delta / unit[1]), unit[0]) : 'Just now';
  const exact = new Date(timestamp).toISOString();
  return <time dateTime={value} title={exact} tabIndex={0} aria-label={`${relative}; ${exact} UTC`} className={metric ? 'block rounded font-numeric text-400 font-semibold text-foreground' : 'rounded text-200 text-metadata-foreground'}>{relative}</time>;
}
