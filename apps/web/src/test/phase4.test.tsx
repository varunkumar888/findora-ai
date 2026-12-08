import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import type { ExplainableCandidateMatch, RealInvestigationDetail } from '@findora/shared';
import { AuthProvider } from '../context/AuthContext';
import { DemoWorkspaceProvider } from '../context/DemoWorkspaceContext';
import { MatchDiscoveryPage } from '../pages/MatchDiscoveryPage';
import { DetectiveWorkspacePage } from '../pages/DetectiveWorkspacePage';

const MOCK_MATCH: ExplainableCandidateMatch = {
  id: 'MAT-REAL-01',
  investigationId: 'INV-REAL-01',
  lostReport: {
    id: 'RPT-L-1',
    reportType: 'lost',
    title: 'Sony WH-1000XM5 Matte Black Headphones',
    category: 'audio',
    description: 'Left in Engineering Quad with cyan compass sticker.',
    color: 'Matte Black',
    brand: 'Sony',
    model: 'WH-1000XM5',
    distinguishingFeatures: ['Cyan compass decal'],
    eventAt: '2026-12-08T14:15:00+05:30',
    campusZoneId: 'eng-quad',
    campusZoneName: 'Engineering Quad',
    locationRedacted: 'Engineering Quad — Commons',
    status: 'active',
    images: [],
    hasPrivateClues: true,
    isDemo: false,
    createdAt: '2026-12-08T14:30:00+05:30',
  },
  foundReport: {
    id: 'RPT-F-1',
    reportType: 'found',
    title: 'Black Wireless Headphones',
    category: 'audio',
    description: 'Found at Main Library reading room with blue compass sticker.',
    color: 'Black',
    brand: null,
    model: null,
    distinguishingFeatures: ['Blue compass sticker'],
    eventAt: '2026-12-08T15:10:00+05:30',
    campusZoneId: 'main-lib',
    campusZoneName: 'Main Library',
    locationRedacted: 'Main Library — 2F',
    custodyStatus: 'Library Desk',
    handoverPreference: 'Library Security Counter',
    status: 'active',
    images: [],
    hasPrivateClues: false,
    isDemo: false,
    createdAt: '2026-12-08T15:15:00+05:30',
  },
  rankingScore: 81,
  confidenceLevel: 'high',
  scoreComponents: [
    {
      key: 'visual',
      label: 'Visual Similarity',
      baseWeight: 0.3,
      effectiveWeight: 0,
      score: null,
      status: 'missing',
      rationale: 'No photo uploaded; weight redistributed.',
    },
    {
      key: 'semantic',
      label: 'Description Similarity',
      baseWeight: 0.25,
      effectiveWeight: 0.36,
      score: 79,
      status: 'present',
      rationale: 'Shared compass sticker cue.',
    },
  ],
  matchingAttributes: ['Color alignment (black ≈ black)', 'Distinctive marks: compass, sticker'],
  supportingSignals: [
    {
      id: 'S1',
      agent: 'SemanticDetective',
      polarity: 'supporting',
      label: 'Compass Sticker',
      detail: 'Shared compass decal cue.',
      weightImpact: '+attribute',
    },
  ],
  conflictingSignals: [],
  missingEvidence: ['One or both reports lack a decoded photograph; visual weight redistributed.'],
  whyRankedHigh: 'Scored 81/100 (deterministic-local) based on shared compass sticker and 6m walk.',
  needsHumanVerification:
    'Match score measures feature similarity only—it does NOT prove ownership.',
  recommendedAction: 'Initiate blind ownership verification.',
  verificationStatus: 'pending',
  processingMode: 'deterministic-local',
  isDemo: false,
  updatedAt: '2026-12-08T15:20:00+05:30',
};

const MOCK_INV: RealInvestigationDetail = {
  id: 'INV-REAL-01',
  subjectReportId: 'RPT-L-1',
  subjectTitle: 'Sony WH-1000XM5 Matte Black Headphones',
  subjectType: 'lost',
  state: 'completed',
  status: 'completed',
  currentStage: 'investigation_completion',
  idempotencyKey: 'test:inv-real-01',
  processingMode: 'deterministic-local',
  retryCount: 0,
  maxRetries: 2,
  cancelRequested: false,
  warnings: [],
  errorCode: null,
  errorMessage: null,
  totalDurationMs: 14,
  summary: 'Analyzed 1 compatible candidate in 14ms (deterministic-local).',
  unresolvedQuestions: ['Missing photo on one report.'],
  stages: [
    {
      id: 'STG-1',
      stageOrder: 1,
      stageKey: 'request_received',
      stageName: 'Request Received',
      status: 'completed',
      processingMode: 'deterministic-local',
      attemptNumber: 1,
      durationMs: 2,
      summary: 'Loaded lost report (private clues isolated).',
      output: { privateCluesAccessed: false },
    },
    {
      id: 'STG-2',
      stageOrder: 10,
      stageKey: 'investigation_completion',
      stageName: 'Investigation Completion',
      status: 'completed',
      processingMode: 'deterministic-local',
      attemptNumber: 1,
      durationMs: 1,
      summary: 'Human blind verification required.',
      output: { aiCanApproveOwnership: false },
    },
  ],
  retryHistory: [],
  candidateMatches: [MOCK_MATCH],
  evidenceGraph: {
    nodes: [
      { id: 'REP-RPT-L-1', kind: 'lost_report', label: 'Sony WH-1000XM5' },
      { id: 'MAT-MAT-REAL-01', kind: 'match', label: 'Match 81/100' },
      { id: 'VER-MAT-REAL-01', kind: 'verification', label: 'Verification: pending' },
    ],
    edges: [
      { id: 'E1', source: 'REP-RPT-L-1', target: 'MAT-MAT-REAL-01', label: 'subject', polarity: 'neutral' },
    ],
  },
  timeline: [
    {
      id: 'TL-1',
      timestamp: '2026-12-08T14:15:00+05:30',
      actor: 'Campus Event',
      title: 'Item Reported Lost',
      detail: 'Engineering Quad',
      kind: 'intake',
    },
  ],
  isDemo: false,
  createdAt: '2026-12-08T15:20:00+05:30',
};

function renderPage(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <AuthProvider>
        <DemoWorkspaceProvider>
          <MemoryRouter>{ui}</MemoryRouter>
        </DemoWorkspaceProvider>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/matches')) {
        return new Response(JSON.stringify({ matches: [MOCK_MATCH] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/api/investigations')) {
        return new Response(JSON.stringify({ investigations: [MOCK_INV] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ error: { code: 'UNAUTHORIZED', message: 'No session' } }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Phase 4 Live MatchDiscoveryPage & DetectiveWorkspacePage', () => {
  it('renders explainable match breakdown, missing-weight redistribution, and ownership disclaimer', async () => {
    renderPage(<MatchDiscoveryPage />);
    expect(await screen.findByText(/Human Verification Boundary/i)).toBeInTheDocument();
    expect(screen.getByText(/does NOT prove ownership/i)).toBeInTheDocument();
    expect(screen.getAllByText(/81/)[0]).toBeInTheDocument();
    expect(screen.getAllByText(/deterministic-local/i)[0]).toBeInTheDocument();
  });

  it('renders 10-stage pipeline output inspection and Evidence Relationship Graph', async () => {
    const user = userEvent.setup();
    renderPage(<DetectiveWorkspacePage />);
    expect(await screen.findByText(/Evidence Relationship Graph/i)).toBeInTheDocument();
    expect(screen.getByText('Request Received')).toBeInTheDocument();

    await user.click(screen.getAllByRole('button', { name: /Inspect Stage Output/i })[0]!);
    expect(await screen.findByText(/"privateCluesAccessed": false/i)).toBeInTheDocument();
  });
});
