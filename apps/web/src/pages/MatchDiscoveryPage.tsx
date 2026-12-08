import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  CheckCircle2,
  Cpu,
  Filter,
  HelpCircle,
  MapPin,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { ConfidenceLevel, ExplainableCandidateMatch } from '@findora/shared';
import { AppShell } from '../components/layout/AppShell';
import { MatchIndexGauge } from '../components/forensic/MatchIndexGauge';
import { ScoreComponentBreakdown } from '../components/forensic/ScoreComponentBreakdown';
import {
  ConfidenceBadge,
  EmptyInvestigationState,
  ErrorNotice,
  PanelSkeleton,
  PrivacyShieldBadge,
} from '../components/ui/StateViews';
import { useAuth } from '../context/AuthContext';
import { ApiClientError, apiRequest, createVerificationSession } from '../lib/apiClient';

export function MatchDiscoveryPage() {
  const [confidenceFilter, setConfidenceFilter] = useState<'all' | ConfidenceLevel>('all');
  const [includeDemo, setIncludeDemo] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const verifyMutation = useMutation({
    mutationFn: (input: { lostReportId: string; foundReportId: string }) =>
      createVerificationSession(input),
    onSuccess: (res) => {
      setVerifyError(null);
      void queryClient.invalidateQueries({ queryKey: ['verifications'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      navigate(`/verification?session=${encodeURIComponent(res.sessionId)}`);
    },
    onError: (err) => {
      setVerifyError(
        err instanceof ApiClientError
          ? err.message
          : 'Sign in as the lost-item owner to start verification for this match.',
      );
    },
  });

  const matchesQuery = useQuery({
    queryKey: ['candidate-matches', confidenceFilter, includeDemo],
    queryFn: () =>
      apiRequest<{ matches: ExplainableCandidateMatch[] }>(
        `/api/matches?includeDemo=${includeDemo ? 'true' : 'false'}${
          confidenceFilter !== 'all' ? `&confidence=${confidenceFilter}` : ''
        }`,
      ),
    retry: 1,
  });

  const filteredMatches = useMemo(() => {
    const items = matchesQuery.data?.matches ?? [];
    const q = searchQuery.trim().toLowerCase();
    return items
      .filter((m) => {
        if (!q) return true;
        return (
          m.lostReport.title.toLowerCase().includes(q) ||
          m.foundReport.title.toLowerCase().includes(q) ||
          m.foundReport.campusZoneName.toLowerCase().includes(q) ||
          m.id.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.rankingScore - a.rankingScore);
  }, [matchesQuery.data?.matches, searchQuery]);

  const activeMatch =
    filteredMatches.find((m) => m.id === selectedMatchId) ?? filteredMatches[0] ?? null;

  return (
    <AppShell>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="font-mono-tabular text-[11px] font-semibold tracking-wider uppercase text-cyan-300">
            Explainable Hybrid Match Intelligence
          </span>
          <h1 className="font-display mt-1 text-2xl font-bold text-slate-100 sm:text-3xl">
            Candidate Match Discovery
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Computed from visual dHash/HSV histograms, lexical-distributional text similarity, attributes, and campus zone/time context. Ranking scores are NOT calibrated probabilities and NEVER prove ownership.
          </p>
        </div>

        <PrivacyShieldBadge label="Private Clues Excluded from Matching" />
      </div>

      {/* Filter & Search Bar */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800/90 bg-[#0D1322] p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <Filter className="h-4 w-4 text-slate-400" aria-hidden="true" />
          <span className="text-xs font-medium text-slate-300">Confidence:</span>
          {(['all', 'high', 'medium', 'low'] as const).map((level) => (
            <button
              key={level}
              type="button"
              onClick={() => setConfidenceFilter(level)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize transition ${
                confidenceFilter === level
                  ? 'border border-cyan-400/40 bg-cyan-500/15 text-cyan-200'
                  : 'border border-slate-800 bg-[#090E1A] text-slate-400 hover:text-slate-200'
              }`}
            >
              {level}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={includeDemo}
              onChange={(e) => setIncludeDemo(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-700 bg-[#090E1A] accent-cyan-400"
            />
            Include Demo Corpus
          </label>
          <label className="relative block w-full sm:w-64">
            <span className="sr-only">Filter candidate matches</span>
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter by item, zone, or ID..."
              className="w-full rounded-lg border border-slate-800 bg-[#090E1A] px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-400/50 focus:outline-none"
            />
          </label>
        </div>
      </div>

      {matchesQuery.isLoading ? (
        <PanelSkeleton rows={5} />
      ) : matchesQuery.isError ? (
        <ErrorNotice
          title="Unable to load computed matches"
          message="Ensure the Findora AI API server (`npm run dev:api`) is running."
          onRetry={() => void matchesQuery.refetch()}
        />
      ) : !activeMatch ? (
        <EmptyInvestigationState
          title="No candidate matches under current filters"
          description="Clear the confidence filter or submit matching lost/found reports to generate candidate pairs."
          actionLabel="Reset Filters"
          onAction={() => {
            setConfidenceFilter('all');
            setSearchQuery('');
          }}
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Candidate Selector Column (4 cols) */}
          <div className="min-w-0 space-y-3 lg:col-span-4">
            {filteredMatches.map((match) => {
              const selected = match.id === activeMatch.id;
              return (
                <button
                  key={match.id}
                  type="button"
                  onClick={() => setSelectedMatchId(match.id)}
                  className={`w-full rounded-xl border p-4 text-left transition ${
                    selected
                      ? 'border-cyan-400/45 bg-[#131B2E]'
                      : 'border-slate-800/90 bg-[#0D1322] hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-tabular text-[11px] text-cyan-300">
                          {match.id}
                        </span>
                        <span
                          className={`font-mono-tabular rounded px-1.5 py-0.5 text-[9px] uppercase ${
                            match.isDemo
                              ? 'border border-amber-400/25 text-amber-300'
                              : 'border border-emerald-400/25 text-emerald-300'
                          }`}
                        >
                          {match.isDemo ? 'DEMO' : 'PERSISTED'}
                        </span>
                      </div>
                      <h2 className="font-display mt-0.5 truncate text-sm font-semibold text-slate-100">
                        {match.lostReport.title}
                      </h2>
                      <p className="mt-0.5 truncate text-xs text-slate-400">
                        vs. {match.foundReport.title}
                      </p>
                    </div>
                    <MatchIndexGauge
                      score={match.rankingScore}
                      confidence={match.confidenceLevel}
                      size="sm"
                    />
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <ConfidenceBadge level={match.confidenceLevel} />
                    <span className="font-mono-tabular text-[11px] text-slate-400">
                      {match.foundReport.campusZoneName}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Forensic Side-by-Side Dossier (8 cols) */}
          <div className="min-w-0 space-y-6 lg:col-span-8">
            <section className="rounded-2xl border border-slate-800/90 bg-[#0D1322] p-5">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-tabular text-xs font-semibold text-cyan-300">
                      {activeMatch.id}
                    </span>
                    <ConfidenceBadge level={activeMatch.confidenceLevel} />
                    <span className="font-mono-tabular rounded border border-violet-400/25 bg-violet-500/10 px-2 py-0.5 text-[10px] text-violet-300">
                      {activeMatch.processingMode}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-300">{activeMatch.whyRankedHigh}</p>
                </div>

                <MatchIndexGauge
                  score={activeMatch.rankingScore}
                  confidence={activeMatch.confidenceLevel}
                  size="lg"
                />
              </div>

              {/* Explicit Human Verification Disclaimer */}
              <div className="mt-4 rounded-xl border border-amber-400/25 bg-amber-500/8 p-3.5 text-xs text-amber-100">
                <span className="font-semibold text-amber-300">Human Verification Boundary: </span>
                {activeMatch.needsHumanVerification}
              </div>

              {/* Side-by-Side Item Cards */}
              <div className="mt-5 grid gap-4 md:grid-cols-2">
                {[
                  { label: 'LOST ITEM REPORT', item: activeMatch.lostReport, accent: 'amber' },
                  { label: 'CANDIDATE FOUND ITEM', item: activeMatch.foundReport, accent: 'cyan' },
                ].map(({ label, item, accent }) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-slate-800 bg-[#090E1A] p-4"
                  >
                    <div className="mb-3 flex items-center justify-between">
                      <span
                        className={`font-mono-tabular text-[10px] font-semibold uppercase ${
                          accent === 'amber' ? 'text-amber-300' : 'text-cyan-300'
                        }`}
                      >
                        {label} · {item.id}
                      </span>
                      <span className="font-mono-tabular text-[10px] text-slate-400">
                        {new Date(item.eventAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>

                    <div className="aspect-[16/10] overflow-hidden rounded-lg border border-slate-800 bg-[#070B14]">
                      {item.images[0] ? (
                        <img
                          src={item.images[0].url}
                          alt={item.images[0].alt}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full flex-col items-center justify-center p-4 text-center">
                          <AlertCircle className="h-5 w-5 text-amber-300" aria-hidden="true" />
                          <p className="mt-1.5 text-xs font-medium text-slate-300">
                            No Photograph Uploaded
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            Visual modality weight dynamically redistributed
                          </p>
                        </div>
                      )}
                    </div>

                    <h3 className="font-display mt-3 text-sm font-semibold text-slate-100">
                      {item.title}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-slate-400">
                      {item.description}
                    </p>

                    <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]">
                      <span className="inline-flex items-center gap-1 rounded border border-slate-800 bg-[#0D1322] px-2 py-0.5 text-slate-300">
                        <MapPin className="h-3 w-3 text-cyan-400" aria-hidden="true" />
                        {item.campusZoneName}
                      </span>
                      <span className="rounded border border-slate-800 bg-[#0D1322] px-2 py-0.5 text-slate-300">
                        Color: {item.color}
                      </span>
                      <span className="rounded border border-slate-800 bg-[#0D1322] px-2 py-0.5 text-slate-300">
                        Brand: {item.brand ?? 'Unspecified'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-6">
                <ScoreComponentBreakdown components={activeMatch.scoreComponents} />
              </div>

              {/* Supporting / Conflicting / Missing Signal Ledger */}
              <div className="mt-6 grid gap-4 md:grid-cols-3">
                <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/6 p-3.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    Supporting ({activeMatch.supportingSignals.length})
                  </div>
                  <ul className="mt-2.5 space-y-2">
                    {activeMatch.supportingSignals.map((sig) => (
                      <li key={sig.id} className="text-[11px] text-slate-300">
                        <span className="font-medium text-emerald-200">{sig.label}:</span>{' '}
                        {sig.detail}
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-xl border border-rose-500/20 bg-rose-500/6 p-3.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-300">
                    <XCircle className="h-4 w-4" aria-hidden="true" />
                    Conflicting ({activeMatch.conflictingSignals.length})
                  </div>
                  {activeMatch.conflictingSignals.length === 0 ? (
                    <p className="mt-2.5 text-[11px] text-slate-400">
                      No direct attribute or timeline conflicts detected.
                    </p>
                  ) : (
                    <ul className="mt-2.5 space-y-2">
                      {activeMatch.conflictingSignals.map((sig) => (
                        <li key={sig.id} className="text-[11px] text-slate-300">
                          <span className="font-medium text-rose-200">{sig.label}:</span>{' '}
                          {sig.detail}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="rounded-xl border border-amber-500/20 bg-amber-500/6 p-3.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                    <HelpCircle className="h-4 w-4" aria-hidden="true" />
                    Missing Evidence ({activeMatch.missingEvidence.length})
                  </div>
                  {activeMatch.missingEvidence.length === 0 ? (
                    <p className="mt-2.5 text-[11px] text-slate-400">
                      All primary modalities supplied.
                    </p>
                  ) : (
                    <ul className="mt-2.5 space-y-2">
                      {activeMatch.missingEvidence.map((info) => (
                        <li key={info} className="text-[11px] text-slate-300">
                          {info}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              {verifyError ? (
                <div className="mt-4">
                  <ErrorNotice title="Cannot Start Ownership Verification" message={verifyError} />
                </div>
              ) : null}

              <div className="mt-5 flex flex-wrap items-center justify-end gap-3 border-t border-slate-800 pt-4">
                <Link
                  to="/workspace"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#131B2E] px-4 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-600"
                >
                  <Cpu className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />
                  Inspect 10-Stage Pipeline &amp; Graph
                </Link>
                {user ? (
                  <button
                    type="button"
                    disabled={verifyMutation.isPending}
                    onClick={() =>
                      verifyMutation.mutate({
                        lostReportId: activeMatch.lostReport.id,
                        foundReportId: activeMatch.foundReport.id,
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-400 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-cyan-300 disabled:opacity-60"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    {verifyMutation.isPending
                      ? 'Opening Challenge...'
                      : 'Proceed to Ownership Verification'}
                  </button>
                ) : (
                  <Link
                    to="/auth"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-400 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-cyan-300"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    Sign In to Verify Ownership
                  </Link>
                )}
              </div>
            </section>
          </div>
        </div>
      )}
    </AppShell>
  );
}
