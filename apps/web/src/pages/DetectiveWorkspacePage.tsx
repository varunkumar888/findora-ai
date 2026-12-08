import { useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  Ban,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  GitCompare,
  HelpCircle,
  History,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import type {
  InvestigationStageRecord,
  InvestigationState,
  RealInvestigationDetail,
} from '@findora/shared';
import { AppShell } from '../components/layout/AppShell';
import { CampusZoneMap } from '../components/forensic/CampusZoneMap';
import { EvidenceGraph } from '../components/forensic/EvidenceGraph';
import {
  EmptyInvestigationState,
  ErrorNotice,
  PanelSkeleton,
} from '../components/ui/StateViews';
import { useAuth } from '../context/AuthContext';
import { CAMPUS_ZONES } from '../data/demoInvestigations';
import { ApiClientError, apiRequest } from '../lib/apiClient';

const ACTIVE_ORCHESTRATION_STATES = new Set<InvestigationState>([
  'queued',
  'validating',
  'analyzing',
  'retrieving_candidates',
  'ranking',
  'assembling_evidence',
]);

function getStateBadgeClasses(state: InvestigationState): string {
  if (state === 'completed') {
    return 'border-emerald-400/30 bg-emerald-500/12 text-emerald-300';
  }
  if (state === 'completed_with_warnings') {
    return 'border-amber-400/35 bg-amber-500/12 text-amber-300';
  }
  if (state === 'failed') {
    return 'border-rose-400/35 bg-rose-500/12 text-rose-300';
  }
  if (state === 'cancelled') {
    return 'border-slate-600 bg-slate-800/80 text-slate-300';
  }
  return 'border-cyan-400/35 bg-cyan-500/12 text-cyan-200';
}

function getStageStatusClasses(status: InvestigationStageRecord['status']): string {
  switch (status) {
    case 'completed':
      return 'border-emerald-400/25 bg-emerald-500/10 text-emerald-300';
    case 'warning':
      return 'border-amber-400/30 bg-amber-500/10 text-amber-300';
    case 'running':
      return 'border-cyan-400/35 bg-cyan-500/12 text-cyan-200';
    case 'pending':
      return 'border-slate-700 bg-slate-900/80 text-slate-400';
    case 'skipped':
    case 'cancelled':
      return 'border-slate-700 bg-slate-800/70 text-slate-300';
    case 'failed':
      return 'border-rose-400/30 bg-rose-500/10 text-rose-300';
  }
}

function StageCard({ stage }: { stage: InvestigationStageRecord }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="rounded-xl border border-slate-800/90 bg-[#0D1322] p-4 transition hover:border-slate-700">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="font-mono-tabular flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-violet-400/30 bg-violet-500/12 text-xs font-semibold text-violet-300">
            {String(stage.stageOrder).padStart(2, '0')}
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-sm font-semibold text-slate-100">
                {stage.stageName}
              </h3>
              <span className="font-mono-tabular rounded border border-violet-400/20 bg-violet-500/10 px-1.5 py-0.5 text-[10px] text-violet-300">
                {stage.processingMode}
              </span>
              {stage.attemptNumber > 1 ? (
                <span className="font-mono-tabular rounded border border-amber-400/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-amber-300">
                  Attempt {stage.attemptNumber}
                </span>
              ) : null}
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-300">{stage.summary}</p>
            {stage.errorMessage ? (
              <p className="mt-1.5 rounded border border-rose-400/25 bg-rose-500/10 px-2 py-1 text-[11px] text-rose-200">
                <span className="font-mono-tabular font-semibold">{stage.errorCode ?? 'ERROR'}: </span>
                {stage.errorMessage}
              </p>
            ) : null}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="font-mono-tabular text-[11px] text-slate-400">{stage.durationMs}ms</span>
          <span
            className={`rounded-md border px-2 py-0.5 text-[10px] font-medium uppercase ${getStageStatusClasses(stage.status)}`}
          >
            {stage.status}
          </span>
        </div>
      </div>

      <div className="mt-3 flex justify-end border-t border-slate-800/80 pt-2">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="inline-flex items-center gap-1 text-[11px] font-medium text-cyan-300 hover:text-cyan-200"
        >
          {expanded ? (
            <>
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" /> Hide Stage Output
            </>
          ) : (
            <>
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" /> Inspect Stage Output
            </>
          )}
        </button>
      </div>

      {expanded ? (
        <pre className="font-mono-tabular mt-2 overflow-x-auto rounded-lg border border-slate-800 bg-[#070B14] p-3 text-[11px] leading-relaxed text-cyan-200">
          {JSON.stringify(stage.output, null, 2)}
        </pre>
      ) : null}
    </div>
  );
}

export function DetectiveWorkspacePage() {
  const [selectedInvId, setSelectedInvId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const invQuery = useQuery({
    queryKey: ['investigations'],
    queryFn: () =>
      apiRequest<{ investigations: RealInvestigationDetail[] }>('/api/investigations'),
    retry: 1,
    refetchInterval: (query) => {
      const list = query.state.data?.investigations ?? [];
      return list.some((inv) => ACTIVE_ORCHESTRATION_STATES.has(inv.state)) ? 1200 : false;
    },
  });

  const invalidatePipelineQueries = () => {
    void queryClient.invalidateQueries({ queryKey: ['investigations'] });
    void queryClient.invalidateQueries({ queryKey: ['candidate-matches'] });
  };

  const rerunMutation = useMutation({
    mutationFn: (reportId: string) =>
      apiRequest<RealInvestigationDetail>('/api/investigations', {
        method: 'POST',
        body: JSON.stringify({ reportId, force: true, async: false }),
      }),
    onSuccess: (res) => {
      setActionError(null);
      setSelectedInvId(res.id);
      invalidatePipelineQueries();
    },
    onError: (err) => {
      setActionError(
        err instanceof ApiClientError
          ? err.message
          : 'Sign in as the report owner or moderator to re-run this investigation.',
      );
    },
  });

  const retryMutation = useMutation({
    mutationFn: (investigationId: string) =>
      apiRequest<RealInvestigationDetail>(`/api/investigations/${investigationId}/retry`, {
        method: 'POST',
        body: JSON.stringify({ async: false }),
      }),
    onSuccess: (res) => {
      setActionError(null);
      setSelectedInvId(res.id);
      invalidatePipelineQueries();
    },
    onError: (err) => {
      setActionError(
        err instanceof ApiClientError ? err.message : 'Unable to retry investigation.',
      );
    },
  });

  const cancelMutation = useMutation({
    mutationFn: (investigationId: string) =>
      apiRequest<RealInvestigationDetail>(`/api/investigations/${investigationId}/cancel`, {
        method: 'POST',
      }),
    onSuccess: (res) => {
      setActionError(null);
      setSelectedInvId(res.id);
      invalidatePipelineQueries();
    },
    onError: (err) => {
      setActionError(
        err instanceof ApiClientError ? err.message : 'Unable to cancel investigation.',
      );
    },
  });

  const investigations = invQuery.data?.investigations ?? [];
  const dossier =
    investigations.find((d) => d.id === selectedInvId) ?? investigations[0] ?? null;
  const topMatch = dossier?.candidateMatches[0] ?? null;
  const isDossierActive = dossier ? ACTIVE_ORCHESTRATION_STATES.has(dossier.state) : false;

  return (
    <AppShell>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="font-mono-tabular text-[11px] font-semibold tracking-wider uppercase text-violet-300">
            AI Detective Workspace · Stateful Orchestration Pipeline
          </span>
          <h1 className="font-display mt-1 text-2xl font-bold text-slate-100 sm:text-3xl">
            10-Stage Investigation Console
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Inspect persisted workflow states, stage transitions, bounded retries, warnings, Evidence Relationship Graph, and execution history.
          </p>
        </div>

        {dossier && user ? (
          <div className="flex flex-wrap items-center gap-2">
            {isDossierActive ? (
              <button
                type="button"
                disabled={cancelMutation.isPending || dossier.cancelRequested}
                onClick={() => cancelMutation.mutate(dossier.id)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/35 bg-rose-500/12 px-3.5 py-2 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/20 disabled:opacity-60"
              >
                <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                {dossier.cancelRequested ? 'Cancellation Requested' : 'Cancel Run'}
              </button>
            ) : null}

            {dossier.state === 'failed' ? (
              <button
                type="button"
                disabled={retryMutation.isPending}
                onClick={() => retryMutation.mutate(dossier.id)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/15 px-3.5 py-2 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/25 disabled:opacity-60"
              >
                <RotateCcw
                  className={`h-3.5 w-3.5 ${retryMutation.isPending ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                {retryMutation.isPending ? 'Retrying...' : 'Retry Failed Run'}
              </button>
            ) : null}

            <button
              type="button"
              disabled={rerunMutation.isPending}
              onClick={() => rerunMutation.mutate(dossier.subjectReportId)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-400 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-cyan-300 disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${rerunMutation.isPending ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {rerunMutation.isPending ? 'Running Pipeline...' : 'Re-Run Investigation'}
            </button>
          </div>
        ) : null}
      </div>

      {actionError ? (
        <div className="mb-4">
          <ErrorNotice title="Orchestration Action Blocked" message={actionError} />
        </div>
      ) : null}

      {invQuery.isLoading ? (
        <PanelSkeleton rows={5} />
      ) : invQuery.isError ? (
        <ErrorNotice
          title="Could not load investigations from API"
          message="Start the Findora AI API server (`npm run dev:api`) and retry."
          onRetry={() => void invQuery.refetch()}
        />
      ) : !dossier ? (
        <EmptyInvestigationState
          title="No persisted investigations yet"
          description="Submit a lost or found report to run the 10-stage orchestrated investigation pipeline."
        />
      ) : (
        <div className="space-y-6">
          {/* Investigation Selector & Stateful Status Strip */}
          <div className="rounded-2xl border border-slate-800/90 bg-[#0D1322] p-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-2">
                {investigations.slice(0, 8).map((inv) => (
                  <button
                    key={inv.id}
                    type="button"
                    onClick={() => {
                      setSelectedInvId(inv.id);
                      setActionError(null);
                    }}
                    className={`rounded-lg border px-3 py-2 text-left text-xs transition ${
                      inv.id === dossier.id
                        ? 'border-cyan-400/45 bg-cyan-500/12 text-cyan-100'
                        : 'border-slate-800 bg-[#090E1A] text-slate-400 hover:border-slate-700 hover:text-slate-200'
                    }`}
                  >
                    <span className="font-mono-tabular flex items-center gap-2 text-[10px] text-cyan-300">
                      <span>
                        {inv.id} · {inv.isDemo ? 'DEMO' : 'PERSISTED'}
                      </span>
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[9px] uppercase ${getStateBadgeClasses(inv.state)}`}
                      >
                        {inv.state.replace(/_/g, ' ')}
                      </span>
                    </span>
                    <span className="mt-0.5 block font-medium">{inv.subjectTitle}</span>
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span
                  data-testid="investigation-state-badge"
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono-tabular text-[11px] font-semibold uppercase ${getStateBadgeClasses(dossier.state)}`}
                >
                  {dossier.state.replace(/_/g, ' ')}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#090E1A] px-2.5 py-1 font-mono-tabular text-[11px] text-slate-300">
                  Stage: {dossier.currentStage.replace(/_/g, ' ')}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-md border border-violet-400/25 bg-violet-500/10 px-2.5 py-1 font-mono-tabular text-[11px] text-violet-300">
                  <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                  {dossier.processingMode}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-800 bg-[#090E1A] px-2.5 py-1 font-mono-tabular text-[11px] text-slate-300">
                  Retries: {dossier.retryCount}/{dossier.maxRetries}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-800 bg-[#090E1A] px-2.5 py-1 font-mono-tabular text-[11px] text-slate-300">
                  <Clock className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
                  {dossier.totalDurationMs}ms
                </span>
              </div>
            </div>

            {dossier.errorMessage ? (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-400/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
                <div className="flex items-start gap-2">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" aria-hidden="true" />
                  <div>
                    <span className="font-mono-tabular font-semibold">
                      {dossier.errorCode ?? 'ORCHESTRATION_FAILED'}:{' '}
                    </span>
                    <span>{dossier.errorMessage}</span>
                  </div>
                </div>
                {user && dossier.state === 'failed' ? (
                  <button
                    type="button"
                    disabled={retryMutation.isPending}
                    onClick={() => retryMutation.mutate(dossier.id)}
                    className="inline-flex items-center gap-1 rounded-md border border-rose-300/40 bg-rose-500/20 px-2.5 py-1 text-[11px] font-semibold text-rose-100 hover:bg-rose-500/30"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    Retry From Last Good Stage
                  </button>
                ) : null}
              </div>
            ) : null}

            {dossier.warnings.length > 0 ? (
              <div className="mt-3 rounded-xl border border-amber-400/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
                <div className="flex items-center gap-2 font-semibold text-amber-300">
                  <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                  Degraded / Partial Completion Warnings ({dossier.warnings.length})
                </div>
                <ul className="mt-1.5 list-disc space-y-1 pl-5 text-[11px] text-amber-100/90">
                  {dossier.warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            <p className="mt-4 border-t border-slate-800/80 pt-3 text-xs leading-relaxed text-slate-300">
              <span className="font-semibold text-slate-100">Pipeline Summary: </span>
              {dossier.summary}
            </p>
          </div>

          {/* Real Evidence Relationship Graph */}
          <EvidenceGraph graph={dossier.evidenceGraph} />

          {/* Main Two-Column Console */}
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="min-w-0 space-y-3.5 lg:col-span-7">
              <h2 className="font-display text-sm font-semibold tracking-wide uppercase text-slate-300">
                10-Stage Execution Ledger ({dossier.stages.length})
              </h2>
              {dossier.stages.map((stage) => (
                <StageCard key={stage.id} stage={stage} />
              ))}
            </div>

            <div className="min-w-0 space-y-6 lg:col-span-5">
              {/* Execution & Retry History */}
              <section className="rounded-2xl border border-slate-800/90 bg-[#0D1322] p-5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <History className="h-4 w-4 text-cyan-300" aria-hidden="true" />
                    <h2 className="font-display text-sm font-semibold text-slate-100">
                      Execution &amp; Retry History
                    </h2>
                  </div>
                  <span className="font-mono-tabular text-[11px] text-slate-400">
                    {dossier.retryHistory.length} retry events
                  </span>
                </div>

                <dl className="mt-3 grid grid-cols-2 gap-2 rounded-lg border border-slate-800 bg-[#090E1A] p-3 text-[11px]">
                  <div>
                    <dt className="text-slate-500">Started</dt>
                    <dd className="font-mono-tabular mt-0.5 text-slate-200">
                      {dossier.startedAt ?? dossier.createdAt}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Completed</dt>
                    <dd className="font-mono-tabular mt-0.5 text-slate-200">
                      {dossier.completedAt ?? 'In progress / unfinished'}
                    </dd>
                  </div>
                </dl>

                {dossier.retryHistory.length === 0 ? (
                  <p className="mt-3 text-xs text-slate-400">
                    No retry attempts recorded; executed stages completed without transient backoff.
                  </p>
                ) : (
                  <ul className="mt-3 space-y-2">
                    {dossier.retryHistory.map((rt) => (
                      <li
                        key={rt.id}
                        className="rounded-lg border border-amber-400/25 bg-amber-500/8 p-3 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono-tabular font-semibold text-amber-300">
                            {rt.stageKey} · Attempt {rt.attemptNumber}
                          </span>
                          <span className="font-mono-tabular text-[10px] text-slate-400">
                            backoff {rt.delayMs}ms
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-slate-300">
                          {rt.errorCode}: {rt.errorMessage}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* Investigation Timeline */}
              <section className="rounded-2xl border border-slate-800/90 bg-[#0D1322] p-5">
                <h2 className="font-display text-sm font-semibold text-slate-100">
                  Investigation Timeline
                </h2>
                <ol className="mt-4 space-y-4 border-l border-slate-800 pl-4">
                  {dossier.timeline.map((evt) => {
                    const dotColor =
                      evt.kind === 'match'
                        ? 'bg-emerald-400'
                        : evt.kind === 'analysis'
                          ? 'bg-violet-400'
                          : 'bg-cyan-400';
                    return (
                      <li key={evt.id} className="relative">
                        <span
                          className={`absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-[#0D1322] ${dotColor}`}
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono-tabular text-[11px] font-medium text-cyan-300">
                            {evt.actor}
                          </span>
                          <span className="font-mono-tabular text-[10px] text-slate-500">
                            {evt.timestamp}
                          </span>
                        </div>
                        <p className="mt-1 text-xs font-medium text-slate-100">{evt.title}</p>
                        <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400">
                          {evt.detail}
                        </p>
                      </li>
                    );
                  })}
                </ol>
              </section>

              {/* Unresolved Questions & Next Actions */}
              <section className="rounded-2xl border border-slate-800/90 bg-[#0D1322] p-5">
                <div className="flex items-center gap-2">
                  <HelpCircle className="h-4 w-4 text-amber-300" aria-hidden="true" />
                  <h2 className="font-display text-sm font-semibold text-slate-100">
                    Unresolved Evidence &amp; Verification Gate
                  </h2>
                </div>
                {dossier.unresolvedQuestions.length === 0 ? (
                  <p className="mt-3 text-xs text-slate-400">
                    No missing modality flags recorded for top candidate.
                  </p>
                ) : (
                  <ul className="mt-3 space-y-2.5">
                    {dossier.unresolvedQuestions.map((q) => (
                      <li
                        key={q}
                        className="flex items-start gap-2 rounded-lg border border-slate-800 bg-[#090E1A] p-3 text-xs text-slate-300"
                      >
                        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                        <span>{q}</span>
                      </li>
                    ))}
                  </ul>
                )}

                {topMatch ? (
                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-800 pt-3">
                    <span className="inline-flex items-center gap-1.5 text-xs text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Top Candidate: {topMatch.foundReport.id} ({topMatch.rankingScore}/100)
                    </span>
                    <Link
                      to="/matches"
                      className="inline-flex items-center gap-1 text-xs font-medium text-cyan-300 hover:text-cyan-200"
                    >
                      <GitCompare className="h-3.5 w-3.5" aria-hidden="true" />
                      Compare
                    </Link>
                  </div>
                ) : null}
              </section>

              {topMatch ? (
                <CampusZoneMap
                  zones={CAMPUS_ZONES}
                  lostZoneId={topMatch.lostReport.campusZoneId}
                  foundZoneId={topMatch.foundReport.campusZoneId}
                />
              ) : null}
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
