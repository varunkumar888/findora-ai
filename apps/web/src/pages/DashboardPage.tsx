import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowUpRight,
  Bell,
  CheckCircle2,
  Cpu,
  FilePlus2,
  GitCompare,
  SearchCheck,
  ShieldCheck,
} from 'lucide-react';
import type {
  ExplainableCandidateMatch,
  PublicReportSummary,
  RealInvestigationDetail,
} from '@findora/shared';
import { AppShell } from '../components/layout/AppShell';
import { CampusZoneMap } from '../components/forensic/CampusZoneMap';
import { MatchIndexGauge } from '../components/forensic/MatchIndexGauge';
import {
  ConfidenceBadge,
  EmptyInvestigationState,
  ErrorNotice,
  PanelSkeleton,
  PrivacyShieldBadge,
} from '../components/ui/StateViews';
import { CAMPUS_ZONES } from '../data/demoInvestigations';
import { useAuth } from '../context/AuthContext';
import { apiRequest, fetchNotifications, markAllNotificationsReadApi } from '../lib/apiClient';

export function DashboardPage() {
  const [filterTab, setFilterTab] = useState<'all' | 'lost' | 'found'>('all');
  const [includeDemo, setIncludeDemo] = useState<boolean>(true);
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const notifQuery = useQuery({
    queryKey: ['notifications', user?.id],
    queryFn: () => fetchNotifications(),
    enabled: Boolean(user),
    retry: false,
  });

  const markAllMutation = useMutation({
    mutationFn: () => markAllNotificationsReadApi(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const notifications = notifQuery.data?.notifications ?? [];

  const reportsQuery = useQuery({
    queryKey: ['reports', filterTab, includeDemo],
    queryFn: () =>
      apiRequest<{ items: PublicReportSummary[] }>(
        `/api/reports?includeDemo=${includeDemo ? 'true' : 'false'}${
          filterTab !== 'all' ? `&type=${filterTab}` : ''
        }`,
      ),
    retry: 1,
  });

  const matchesQuery = useQuery({
    queryKey: ['dashboard-top-match', includeDemo],
    queryFn: () =>
      apiRequest<{ matches: ExplainableCandidateMatch[] }>(
        `/api/matches?includeDemo=${includeDemo ? 'true' : 'false'}`,
      ),
    retry: 1,
  });

  const invQuery = useQuery({
    queryKey: ['dashboard-latest-inv'],
    queryFn: () =>
      apiRequest<{ investigations: RealInvestigationDetail[] }>('/api/investigations'),
    retry: 1,
  });

  const liveMatch = matchesQuery.data?.matches[0] ?? null;
  const latestInv = (invQuery.data?.investigations ?? []).find((inv) =>
    includeDemo ? true : !inv.isDemo,
  ) ?? null;
  const fetchedReports = reportsQuery.data?.items ?? [];

  return (
    <AppShell>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="font-mono-tabular text-[11px] font-semibold tracking-wider uppercase text-cyan-300">
            Investigation Hub · Live Workbench
          </span>
          <h1 className="font-display mt-1 text-2xl font-bold text-slate-100 sm:text-3xl">
            Active Campus Investigations
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <label className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-[#0D1322] px-3 py-2 text-xs font-medium text-slate-300">
            <input
              type="checkbox"
              checked={includeDemo}
              onChange={(e) => setIncludeDemo(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-700 bg-[#090E1A] accent-cyan-400"
            />
            Include Demo Corpus
          </label>
          <Link
            to="/report/lost"
            className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-400 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-cyan-300"
          >
            <SearchCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Report Lost
          </Link>
          <Link
            to="/report/found"
            className="inline-flex items-center gap-1.5 rounded-lg border border-blue-400/35 bg-blue-500/12 px-3.5 py-2 text-xs font-semibold text-blue-200 transition hover:bg-blue-500/20"
          >
            <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
            Report Found
          </Link>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="min-w-0 space-y-6 lg:col-span-8">
          {matchesQuery.isLoading ? (
            <PanelSkeleton rows={2} />
          ) : matchesQuery.isError ? (
            <ErrorNotice
              title="Could not load candidate matches from API"
              message="Backend connection failed. Sample data is not substituted when API requests fail."
              onRetry={() => void matchesQuery.refetch()}
            />
          ) : !liveMatch ? (
            <EmptyInvestigationState
              title="No candidate matches available"
              description={
                includeDemo
                  ? 'Submit matching lost and found reports to trigger hybrid investigation matching.'
                  : 'No non-demo matches recorded yet. Submit reports or toggle Include Demo Corpus to view synthetic fixtures.'
              }
              actionLabel="Report Lost Item"
              onAction={() => navigate('/report/lost')}
            />
          ) : (
            <section
              aria-label="Priority Match Spotlight"
              className="rounded-2xl border border-cyan-400/25 bg-[#0D1322] p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-tabular text-xs font-semibold text-cyan-300">
                      TOP COMPUTED MATCH · {liveMatch.id}
                    </span>
                    <span
                      className={`font-mono-tabular rounded px-1.5 py-0.5 text-[10px] uppercase ${
                        liveMatch.isDemo
                          ? 'border border-amber-400/25 text-amber-300'
                          : 'border border-emerald-400/25 text-emerald-300'
                      }`}
                    >
                      {liveMatch.isDemo ? 'DEMO' : 'PERSISTED'}
                    </span>
                    <ConfidenceBadge level={liveMatch.confidenceLevel} />
                    <PrivacyShieldBadge label="Clues Protected" />
                  </div>
                  <h2 className="font-display mt-2 text-lg font-semibold text-slate-100">
                    {liveMatch.lostReport.title}
                  </h2>
                  <p className="mt-1 text-xs text-slate-400">
                    Matched against {liveMatch.foundReport.locationRedacted}
                  </p>
                </div>

                <MatchIndexGauge
                  score={liveMatch.rankingScore}
                  confidence={liveMatch.confidenceLevel}
                  size="lg"
                />
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-3">
                <Link
                  to="/matches"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/35 bg-cyan-500/12 px-3.5 py-2 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/20"
                >
                  <GitCompare className="h-3.5 w-3.5" aria-hidden="true" />
                  Compare Evidence Side-by-Side
                </Link>
                <Link
                  to="/workspace"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#131B2E] px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-600"
                >
                  <Cpu className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />
                  View 10-Stage Trace
                </Link>
                <Link
                  to="/verification"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/35 bg-emerald-500/12 px-3.5 py-2 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/20"
                >
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Proceed to Verification
                </Link>
              </div>
            </section>
          )}

            {/* Persisted Reports Ledger from SQLite API */}
            <section
              aria-label="Database Reports"
              className="rounded-2xl border border-slate-800/90 bg-[#0D1322] p-5"
            >
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-100">
                    Database Reports ({fetchedReports.length})
                  </h2>
                  <p className="text-xs text-slate-400">
                    Live records from <code className="text-cyan-300">GET /api/reports</code> (Demo fixtures &amp; persisted submissions clearly tagged)
                  </p>
                </div>

                <div className="inline-flex rounded-lg border border-slate-800 bg-[#090E1A] p-1 text-xs">
                  {(['all', 'lost', 'found'] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setFilterTab(tab)}
                      className={`rounded-md px-3 py-1 font-medium capitalize transition ${
                        filterTab === tab
                          ? 'bg-[#131B2E] text-cyan-300'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {tab}
                    </button>
                  ))}
                </div>
              </div>

              {reportsQuery.isLoading ? (
                <PanelSkeleton rows={3} />
              ) : reportsQuery.isError ? (
                <ErrorNotice
                  title="Could not load reports from API"
                  message="Start the Phase 3 backend (`npm run dev:api`) and retry."
                  onRetry={() => void reportsQuery.refetch()}
                />
              ) : fetchedReports.length === 0 ? (
                <EmptyInvestigationState
                  title="No reports found in this filter"
                  description="Create a new lost or found report to see persisted SQLite records here."
                />
              ) : (
                <div className="space-y-3">
                  {fetchedReports.map((report) => (
                    <div
                      key={report.id}
                      className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800/80 bg-[#090E1A] p-3.5 transition hover:border-slate-700"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3.5">
                        <div className="h-12 w-14 shrink-0 overflow-hidden rounded-lg border border-slate-800 bg-[#070B14]">
                          {report.images[0] ? (
                            <img
                              src={report.images[0].url}
                              alt={report.images[0].alt}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center font-mono-tabular text-[10px] text-slate-500">
                              NO IMG
                            </div>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`font-mono-tabular rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                                report.reportType === 'lost'
                                  ? 'bg-amber-500/15 text-amber-300'
                                  : 'bg-cyan-500/15 text-cyan-300'
                              }`}
                            >
                              {report.reportType}
                            </span>
                            <span
                              className={`font-mono-tabular rounded px-1.5 py-0.5 text-[10px] uppercase ${
                                report.isDemo
                                  ? 'border border-amber-400/25 text-amber-300'
                                  : 'border border-emerald-400/25 text-emerald-300'
                              }`}
                            >
                              {report.isDemo ? 'DEMO' : 'PERSISTED'}
                            </span>
                            <span className="font-mono-tabular text-[11px] text-slate-500">
                              {report.id}
                            </span>
                            <h3 className="truncate text-sm font-medium text-slate-100">
                              {report.title}
                            </h3>
                          </div>
                          <p className="mt-1 truncate text-xs text-slate-400">
                            {report.locationRedacted}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5">
                        <span className="font-mono-tabular rounded-md border border-slate-800 bg-[#0D1322] px-2 py-1 text-[11px] text-slate-300">
                          {report.status.replace('_', ' ')}
                        </span>
                        <Link
                          to="/matches"
                          aria-label={`Inspect matches for ${report.title}`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-800 text-slate-400 transition hover:border-cyan-400/40 hover:text-cyan-300"
                        >
                          <ArrowUpRight className="h-4 w-4" />
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <CampusZoneMap
              zones={CAMPUS_ZONES}
              lostZoneId={liveMatch?.lostReport.campusZoneId}
              foundZoneId={liveMatch?.foundReport.campusZoneId}
            />
          </div>

          <div className="min-w-0 space-y-6 lg:col-span-4">
            {invQuery.isLoading ? (
              <PanelSkeleton rows={3} />
            ) : invQuery.isError ? (
              <ErrorNotice
                title="Could not load latest pipeline run"
                message="API request failed."
                onRetry={() => void invQuery.refetch()}
              />
            ) : !latestInv ? (
              <EmptyInvestigationState
                title="No pipeline runs yet"
                description="Submit a report or enable demo corpus to inspect 10-stage pipeline traces."
              />
            ) : (
              <section
                aria-label="Recent Agent Runs"
                className="rounded-2xl border border-slate-800/90 bg-[#0D1322] p-5"
              >
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-sm font-semibold text-slate-100">
                    Latest Pipeline Run
                  </h2>
                  <span className="font-mono-tabular text-[11px] text-violet-300">
                    {latestInv.id}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-400">
                  Mode:{' '}
                  <span className="font-mono-tabular text-slate-300">
                    {latestInv.processingMode}
                  </span>{' '}
                  · {latestInv.totalDurationMs}ms · {latestInv.state.replace(/_/g, ' ')}
                </p>

                <div className="mt-4 space-y-2.5">
                  {latestInv.stages.map((st) => (
                    <div
                      key={st.id}
                      className="flex items-center justify-between rounded-lg border border-slate-800/80 bg-[#090E1A] px-3 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                        <span className="font-medium text-slate-200">{st.stageName}</span>
                      </div>
                      <span className="font-mono-tabular text-[11px] text-slate-400">
                        {st.durationMs}ms
                      </span>
                    </div>
                  ))}
                </div>

                <Link
                  to="/workspace"
                  className="mt-4 flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-[#131B2E] px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-cyan-400/40"
                >
                  Open Full Detective Console
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </section>
            )}

            <section
              aria-label="Recent Notifications"
              className="rounded-2xl border border-slate-800/90 bg-[#0D1322] p-5"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Bell className="h-4 w-4 text-cyan-300" aria-hidden="true" />
                  <h2 className="font-display text-sm font-semibold text-slate-100">
                    Notifications
                  </h2>
                </div>
                {user && notifications.some((n) => !n.isRead) ? (
                  <button
                    type="button"
                    onClick={() => markAllMutation.mutate()}
                    disabled={markAllMutation.isPending}
                    className="text-[11px] font-medium text-cyan-300 hover:text-cyan-200 disabled:opacity-50"
                  >
                    Mark all read
                  </button>
                ) : null}
              </div>

              {!user ? (
                <p className="mt-3 text-xs text-slate-400">
                  <Link to="/auth" className="text-cyan-300 underline hover:text-cyan-200">
                    Sign in
                  </Link>{' '}
                  to view persisted notifications from SQLite.
                </p>
              ) : notifications.length === 0 ? (
                <p className="mt-3 text-xs text-slate-400">No notifications recorded yet.</p>
              ) : (
                <div className="mt-3 space-y-2.5">
                  {notifications.slice(0, 3).map((item) => (
                    <div
                      key={item.id}
                      className={`rounded-lg border p-3 ${
                        !item.isRead
                          ? 'border-cyan-400/25 bg-cyan-500/8'
                          : 'border-slate-800/80 bg-[#090E1A]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-medium text-slate-100">{item.title}</p>
                        <span className="font-mono-tabular shrink-0 text-[10px] text-slate-500">
                          {item.isRead ? 'Read' : 'New'}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-slate-400">{item.body}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
    </AppShell>
  );
}
