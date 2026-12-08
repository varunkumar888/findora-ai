import { useState } from 'react';
import {
  Bell,
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Compass,
  Eye,
  FileSearch,
  Loader2,
  RotateCcw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { AgentName, AgentRunRecord } from '@findora/shared';

const AGENT_ICONS: Record<AgentName, typeof Eye> = {
  VisionDetective: Eye,
  SemanticDetective: FileSearch,
  ContextDetective: Compass,
  MatchIntelligenceAgent: Brain,
  OwnershipVerificationAgent: ShieldCheck,
  NotificationAgent: Bell,
};

export function AgentNodeCard({ run }: { run: AgentRunRecord }) {
  const [expanded, setExpanded] = useState(false);
  const Icon = AGENT_ICONS[run.agentName];

  const statusConfig = {
    completed: {
      icon: CheckCircle2,
      text: 'Completed',
      classes: 'border-emerald-400/25 bg-emerald-500/10 text-emerald-300',
    },
    running: {
      icon: Loader2,
      text: 'Running',
      classes: 'border-cyan-400/30 bg-cyan-500/12 text-cyan-300',
    },
    retrying: {
      icon: RotateCcw,
      text: `Retrying (#${run.attempt})`,
      classes: 'border-amber-400/30 bg-amber-500/12 text-amber-300',
    },
    failed: {
      icon: XCircle,
      text: 'Failed',
      classes: 'border-rose-400/30 bg-rose-500/12 text-rose-300',
    },
    queued: {
      icon: Loader2,
      text: 'Queued',
      classes: 'border-slate-600/40 bg-slate-700/20 text-slate-300',
    },
  }[run.status];

  const StatusIcon = statusConfig.icon;

  return (
    <div className="rounded-xl border border-slate-800/90 bg-[#0D1322] p-4 transition hover:border-slate-700">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-violet-400/25 bg-violet-500/10 text-violet-300">
            <Icon className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="font-display text-sm font-semibold text-slate-100">{run.agentName}</h4>
              <span className="font-mono-tabular rounded border border-violet-400/20 bg-violet-500/10 px-1.5 py-0.5 text-[10px] text-violet-300">
                {run.executionMode}
              </span>
            </div>
            <p className="text-xs text-slate-400">{run.roleTitle}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="font-mono-tabular text-[11px] text-slate-400">{run.durationMs}ms</span>
          <span
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium ${statusConfig.classes}`}
          >
            <StatusIcon
              className={`h-3 w-3 ${run.status === 'running' ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {statusConfig.text}
          </span>
        </div>
      </div>

      <p className="mt-3 text-xs leading-relaxed text-slate-300">{run.summary}</p>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-2.5">
        <div className="flex flex-wrap gap-1.5">
          {run.inputsUsed.map((input) => (
            <span
              key={input}
              className="rounded border border-slate-800 bg-[#090E1A] px-2 py-0.5 text-[10px] text-slate-400"
            >
              {input}
            </span>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="inline-flex items-center gap-1 text-[11px] font-medium text-cyan-300 hover:text-cyan-200"
        >
          {expanded ? (
            <>
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" /> Hide Payload
            </>
          ) : (
            <>
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" /> Inspect JSON
            </>
          )}
        </button>
      </div>

      {expanded ? (
        <pre className="font-mono-tabular mt-3 overflow-x-auto rounded-lg border border-slate-800 bg-[#070B14] p-3 text-[11px] leading-relaxed text-cyan-200">
          {JSON.stringify(run.structuredOutput, null, 2)}
        </pre>
      ) : null}
    </div>
  );
}
