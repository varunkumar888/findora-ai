import { AlertTriangle, FlaskConical, Inbox, RefreshCw, ShieldCheck } from 'lucide-react';
import type { ConfidenceLevel } from '@findora/shared';

export function DemoModeBanner({
  context = 'Phase 1 UX Prototype — Interactive Demo Replay',
}: {
  context?: string;
}) {
  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-400/25 bg-amber-500/8 px-3.5 py-2 text-xs text-amber-200"
    >
      <div className="flex items-center gap-2">
        <FlaskConical className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
        <span className="font-mono-tabular font-medium tracking-wide uppercase text-amber-300">
          Demo Mode
        </span>
        <span className="text-slate-300">{context}</span>
      </div>
      <span className="text-[11px] text-slate-400">
        Synthetic campus dataset · No calibrated probability claims
      </span>
    </div>
  );
}

export function ConfidenceBadge({ level }: { level: ConfidenceLevel }) {
  const styles: Record<ConfidenceLevel, string> = {
    high: 'border-emerald-400/30 bg-emerald-500/12 text-emerald-300',
    medium: 'border-cyan-400/30 bg-cyan-500/12 text-cyan-300',
    low: 'border-slate-500/35 bg-slate-500/12 text-slate-300',
  };
  const labels: Record<ConfidenceLevel, string> = {
    high: 'High Evidence Alignment',
    medium: 'Medium Alignment',
    low: 'Low Alignment',
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium ${styles[level]}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          level === 'high' ? 'bg-emerald-400' : level === 'medium' ? 'bg-cyan-400' : 'bg-slate-400'
        }`}
        aria-hidden="true"
      />
      {labels[level]}
    </span>
  );
}

export function PrivacyShieldBadge({ label = 'Private Clues Isolated' }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md border border-cyan-400/25 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-medium text-cyan-200">
      <ShieldCheck className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
      {label}
    </span>
  );
}

export function PanelSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div
      className="animate-pulse space-y-3 rounded-xl border border-slate-800/80 bg-[#0D1322] p-5"
      aria-busy="true"
      aria-label="Loading investigative evidence"
    >
      <div className="flex items-center justify-between">
        <div className="h-4 w-40 rounded bg-slate-800" />
        <div className="h-5 w-20 rounded bg-slate-800" />
      </div>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="space-y-2 rounded-lg border border-slate-800/60 bg-[#090E1A] p-3">
          <div className="h-3.5 w-3/4 rounded bg-slate-800" />
          <div className="h-3 w-1/2 rounded bg-slate-800/80" />
        </div>
      ))}
    </div>
  );
}

export function EmptyInvestigationState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-700/70 bg-[#0D1322]/60 px-6 py-12 text-center">
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-lg border border-slate-700 bg-[#131B2E] text-slate-400">
        <Inbox className="h-5 w-5" aria-hidden="true" />
      </div>
      <h3 className="font-display text-base font-semibold text-slate-100">{title}</h3>
      <p className="mt-1.5 max-w-md text-sm text-slate-400">{description}</p>
      {actionLabel && onAction ? (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 inline-flex items-center gap-2 rounded-lg border border-cyan-400/35 bg-cyan-500/12 px-4 py-2 text-xs font-medium text-cyan-200 transition hover:bg-cyan-500/20"
        >
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
}

export function ErrorNotice({
  title = 'Unable to complete action',
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-200"
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
        <div>
          <p className="font-medium text-rose-100">{title}</p>
          <p className="mt-0.5 text-xs text-rose-200/85">{message}</p>
        </div>
      </div>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 rounded-md border border-rose-400/35 bg-rose-500/15 px-3 py-1.5 text-xs font-medium text-rose-100 transition hover:bg-rose-500/25"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Retry
        </button>
      ) : null}
    </div>
  );
}
