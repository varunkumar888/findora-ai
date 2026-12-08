import { Info } from 'lucide-react';
import type { ScoreComponent } from '@findora/shared';

export function ScoreComponentBreakdown({ components }: { components: ScoreComponent[] }) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs text-slate-400">
        <span>Signal Modality Weights</span>
        <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
          <Info className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
          Missing modalities redistribute weight
        </span>
      </div>

      <div className="space-y-2.5">
        {components.map((comp) => {
          const isMissing = comp.status === 'missing' || comp.score === null;
          const pct = isMissing ? 0 : Math.max(0, Math.min(100, comp.score ?? 0));
          const barColor = isMissing
            ? 'bg-slate-700'
            : pct >= 80
              ? 'bg-emerald-400'
              : pct >= 55
                ? 'bg-cyan-400'
                : 'bg-amber-400';

          return (
            <div
              key={comp.key}
              className="rounded-lg border border-slate-800/80 bg-[#090E1A] p-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-slate-200">{comp.label}</span>
                  <span className="font-mono-tabular rounded bg-slate-800/90 px-1.5 py-0.5 text-[10px] text-slate-400">
                    {isMissing
                      ? `Base ${Math.round(comp.baseWeight * 100)}% → Redistributed`
                      : `Weight ${Math.round(comp.effectiveWeight * 100)}%`}
                  </span>
                </div>
                <span
                  className={`font-mono-tabular font-semibold ${
                    isMissing ? 'text-amber-300' : 'text-slate-100'
                  }`}
                >
                  {isMissing ? 'MISSING' : `${pct} / 100`}
                </span>
              </div>

              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800/90">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${barColor}`}
                  style={{ width: isMissing ? '100%' : `${pct}%`, opacity: isMissing ? 0.25 : 1 }}
                />
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">{comp.rationale}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
