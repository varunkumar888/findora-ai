import type { CampusZone } from '@findora/shared';

interface CampusZoneMapProps {
  zones: CampusZone[];
  lostZoneId?: string;
  foundZoneId?: string;
}

export function CampusZoneMap({ zones, lostZoneId, foundZoneId }: CampusZoneMapProps) {
  const zoneById = new Map(zones.map((z) => [z.id, z]));
  const renderedEdges = new Set<string>();

  return (
    <div className="rounded-xl border border-slate-800/90 bg-[#090E1A] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="font-display text-xs font-semibold tracking-wide uppercase text-slate-200">
            Campus Spatial Adjacency Graph
          </h4>
          <p className="text-[11px] text-slate-400">
            Deterministic walking-time edges used by ContextDetective
          </p>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-amber-400" /> Lost Zone
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-cyan-400" /> Found Zone
          </span>
        </div>
      </div>

      <svg
        viewBox="12 16 78 68"
        className="h-52 w-full rounded-lg border border-slate-800/70 bg-[#070B14]"
        role="img"
        aria-label="Campus zone adjacency graph showing walking times between campus buildings"
      >
        {/* Adjacency edges */}
        {zones.flatMap((zone) =>
          zone.adjacentZones.map((edge) => {
            const target = zoneById.get(edge.zoneId);
            if (!target) return null;
            const edgeKey = [zone.id, target.id].sort().join('--');
            if (renderedEdges.has(edgeKey)) return null;
            renderedEdges.add(edgeKey);

            const isHighlighted =
              (zone.id === lostZoneId && target.id === foundZoneId) ||
              (zone.id === foundZoneId && target.id === lostZoneId);

            const midX = (zone.x + target.x) / 2;
            const midY = (zone.y + target.y) / 2;

            return (
              <g key={edgeKey}>
                <line
                  x1={zone.x}
                  y1={zone.y}
                  x2={target.x}
                  y2={target.y}
                  stroke={isHighlighted ? '#22D3EE' : 'rgba(148,163,184,0.22)'}
                  strokeWidth={isHighlighted ? 0.9 : 0.45}
                  strokeDasharray={isHighlighted ? undefined : '1.5 1.5'}
                />
                <rect
                  x={midX - 4.2}
                  y={midY - 2.4}
                  width={8.4}
                  height={4.8}
                  rx={1.2}
                  fill="#0D1322"
                  stroke={isHighlighted ? '#22D3EE' : 'rgba(148,163,184,0.2)'}
                  strokeWidth={0.3}
                />
                <text
                  x={midX}
                  y={midY + 0.9}
                  textAnchor="middle"
                  fontSize="2.7"
                  fill={isHighlighted ? '#67E8F9' : '#94A3B8'}
                  fontFamily="JetBrains Mono, monospace"
                >
                  {edge.walkMinutes}m
                </text>
              </g>
            );
          }),
        )}

        {/* Campus zone nodes */}
        {zones.map((zone) => {
          const isLost = zone.id === lostZoneId;
          const isFound = zone.id === foundZoneId;
          const fill = isLost ? '#F59E0B' : isFound ? '#22D3EE' : '#1E293B';
          const stroke = isLost ? '#FDE68A' : isFound ? '#A5F3FC' : '#475569';
          return (
            <g key={zone.id}>
              {(isLost || isFound) && (
                <circle
                  cx={zone.x}
                  cy={zone.y}
                  r={5.4}
                  fill="none"
                  stroke={fill}
                  strokeOpacity={0.35}
                  strokeWidth={0.6}
                />
              )}
              <circle
                cx={zone.x}
                cy={zone.y}
                r={3.2}
                fill={fill}
                stroke={stroke}
                strokeWidth={0.5}
              />
              <text
                x={zone.x}
                y={zone.y + 7.2}
                textAnchor="middle"
                fontSize="3.1"
                fontWeight="600"
                fill={isLost || isFound ? '#F1F5F9' : '#94A3B8'}
                fontFamily="Inter, sans-serif"
              >
                {zone.shortCode}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
