import type { EvidenceGraphData, EvidenceGraphNode } from '@findora/shared';

const NODE_COLORS: Record<
  EvidenceGraphNode['kind'],
  { bg: string; border: string; text: string; tag: string }
> = {
  lost_report: {
    bg: 'bg-amber-500/12',
    border: 'border-amber-400/35',
    text: 'text-amber-200',
    tag: 'LOST',
  },
  found_report: {
    bg: 'bg-cyan-500/12',
    border: 'border-cyan-400/35',
    text: 'text-cyan-200',
    tag: 'FOUND',
  },
  attribute: {
    bg: 'bg-emerald-500/10',
    border: 'border-emerald-400/30',
    text: 'text-emerald-200',
    tag: 'ATTR',
  },
  context: {
    bg: 'bg-rose-500/10',
    border: 'border-rose-400/30',
    text: 'text-rose-200',
    tag: 'CONTEXT',
  },
  match: {
    bg: 'bg-violet-500/14',
    border: 'border-violet-400/40',
    text: 'text-violet-200',
    tag: 'MATCH',
  },
  verification: {
    bg: 'bg-slate-800/80',
    border: 'border-slate-600/60',
    text: 'text-slate-200',
    tag: 'GATE',
  },
};

export function EvidenceGraph({ graph }: { graph: EvidenceGraphData }) {
  const lostNodes = graph.nodes.filter((n) => n.kind === 'lost_report');
  const signalNodes = graph.nodes.filter((n) => n.kind === 'attribute' || n.kind === 'context');
  const matchNodes = graph.nodes.filter((n) => n.kind === 'match');
  const foundNodes = graph.nodes.filter((n) => n.kind === 'found_report');
  const verNodes = graph.nodes.filter((n) => n.kind === 'verification');

  const columns: Array<{ title: string; nodes: EvidenceGraphNode[] }> = [
    { title: 'Subject & Candidates', nodes: [...lostNodes, ...foundNodes] },
    { title: 'Extracted Evidence', nodes: signalNodes },
    { title: 'Match Ranking', nodes: matchNodes },
    { title: 'Human Gate', nodes: verNodes },
  ];

  return (
    <section
      aria-label="Evidence Relationship Graph"
      className="rounded-2xl border border-slate-800/90 bg-[#0D1322] p-5"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-sm font-semibold text-slate-100">
            Evidence Relationship Graph
          </h2>
          <p className="text-[11px] text-slate-400">
            Derived directly from SQLite reports, extracted attributes, conflicts, and verification gates ({graph.nodes.length} nodes · {graph.edges.length} edges)
          </p>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {columns.map((col) => (
          <div
            key={col.title}
            className="rounded-xl border border-slate-800/80 bg-[#090E1A] p-3"
          >
            <p className="mb-2.5 font-mono-tabular text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              {col.title}
            </p>
            {col.nodes.length === 0 ? (
              <p className="text-[11px] text-slate-500">None recorded yet.</p>
            ) : (
              <div className="space-y-2">
                {col.nodes.map((node) => {
                  const style = NODE_COLORS[node.kind];
                  return (
                    <div
                      key={node.id}
                      className={`rounded-lg border p-2.5 text-xs ${style.bg} ${style.border}`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className={`font-mono-tabular text-[9px] font-bold uppercase ${style.text}`}>
                          {style.tag}
                        </span>
                        {node.polarity && node.polarity !== 'neutral' ? (
                          <span
                            className={`font-mono-tabular text-[9px] uppercase ${
                              node.polarity === 'supporting'
                                ? 'text-emerald-300'
                                : 'text-rose-300'
                            }`}
                          >
                            {node.polarity}
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-1 font-medium text-slate-100 leading-snug">{node.label}</p>
                      {node.sublabel ? (
                        <p className="mt-0.5 text-[10px] text-slate-400">{node.sublabel}</p>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Explicit Relationship Edge Ledger */}
      {graph.edges.length > 0 ? (
        <div className="mt-4 flex flex-wrap gap-1.5 border-t border-slate-800/80 pt-3">
          {graph.edges.slice(0, 10).map((edge) => {
            const sourceLabel = graph.nodes.find((n) => n.id === edge.source)?.label ?? edge.source;
            const targetLabel = graph.nodes.find((n) => n.id === edge.target)?.label ?? edge.target;
            return (
              <span
                key={edge.id}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] ${
                  edge.polarity === 'supporting'
                    ? 'border-emerald-500/25 bg-emerald-500/8 text-emerald-200'
                    : edge.polarity === 'conflicting'
                      ? 'border-rose-500/25 bg-rose-500/8 text-rose-200'
                      : 'border-slate-800 bg-[#090E1A] text-slate-300'
                }`}
              >
                <span className="max-w-[110px] truncate">{sourceLabel}</span>
                <span className="font-mono-tabular text-slate-400">—[{edge.label}]→</span>
                <span className="max-w-[110px] truncate">{targetLabel}</span>
              </span>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}
