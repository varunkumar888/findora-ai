import type { ConfidenceLevel } from '@findora/shared';

interface MatchIndexGaugeProps {
  score: number;
  confidence: ConfidenceLevel;
  size?: 'sm' | 'lg';
}

export function MatchIndexGauge({ score, confidence, size = 'lg' }: MatchIndexGaugeProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const radius = size === 'lg' ? 40 : 28;
  const stroke = size === 'lg' ? 6 : 5;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;
  const viewBoxSize = (radius + stroke) * 2;

  const strokeColor =
    confidence === 'high'
      ? '#10B981'
      : confidence === 'medium'
        ? '#22D3EE'
        : '#64748B';

  return (
    <div className="inline-flex items-center gap-3">
      <div className="relative flex items-center justify-center">
        <svg
          width={viewBoxSize}
          height={viewBoxSize}
          viewBox={`0 0 ${viewBoxSize} ${viewBoxSize}`}
          className="-rotate-90"
          role="img"
          aria-label={`Evidence-based match index ${clamped} out of 100`}
        >
          <circle
            cx={radius + stroke}
            cy={radius + stroke}
            r={radius}
            fill="none"
            stroke="rgba(148, 163, 184, 0.14)"
            strokeWidth={stroke}
          />
          <circle
            cx={radius + stroke}
            cy={radius + stroke}
            r={radius}
            fill="none"
            stroke={strokeColor}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            className="transition-all duration-500"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span
            className={`font-mono-tabular font-semibold text-slate-100 ${
              size === 'lg' ? 'text-xl' : 'text-sm'
            }`}
          >
            {clamped}
          </span>
          {size === 'lg' ? (
            <span className="font-mono-tabular text-[10px] text-slate-400">/ 100</span>
          ) : null}
        </div>
      </div>
      {size === 'lg' ? (
        <div className="text-xs">
          <p className="font-medium text-slate-200">Evidence Match Index</p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            Provisional heuristic index (not a calibrated probability)
          </p>
        </div>
      ) : null}
    </div>
  );
}
