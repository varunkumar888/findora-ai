import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import type { RealInvestigationDetail } from '@findora/shared';
import { AuthProvider } from '../context/AuthContext';
import { DemoWorkspaceProvider } from '../context/DemoWorkspaceContext';
import { DetectiveWorkspacePage } from '../pages/DetectiveWorkspacePage';

const USER_SESSION = {
  id: 'USR-DEMO-STUDENT',
  fullName: 'Maya Chen',
  email: 'student@campus.edu',
  role: 'student',
  campusId: 'STU-4821',
};

const WARNING_INV: RealInvestigationDetail = {
  id: 'INV-WARN-01',
  subjectReportId: 'RPT-DEMO-L419',
  subjectTitle: 'Sony WH-1000XM5 Matte Black Headphones',
  subjectType: 'lost',
  state: 'completed_with_warnings',
  status: 'completed_with_warnings',
  currentStage: 'investigation_completion',
  idempotencyKey: 'idem-warn-01',
  processingMode: 'deterministic-local',
  retryCount: 1,
  maxRetries: 2,
  cancelRequested: false,
  warnings: ['Visual analysis skipped corrupt image buffer; weight redistributed to text/context.'],
  errorCode: null,
  errorMessage: null,
  totalDurationMs: 42,
  summary: 'Completed with warnings after 1 transient retry.',
  unresolvedQuestions: ['Missing valid visual descriptor on 1 photo.'],
  stages: [
    {
      id: 'STG-W-1',
      stageOrder: 1,
      stageKey: 'request_received',
      stageName: 'Request Received',
      status: 'completed',
      processingMode: 'deterministic-local',
      attemptNumber: 1,
      durationMs: 2,
      summary: 'Accepted investigation run.',
      output: { ok: true },
    },
    {
      id: 'STG-W-3',
      stageOrder: 3,
      stageKey: 'visual_analysis',
      stageName: 'Visual Analysis',
      status: 'warning',
      processingMode: 'deterministic-local',
      attemptNumber: 2,
      durationMs: 24,
      summary: 'Image decode fallback triggered.',
      output: { warningCount: 1 },
    },
  ],
  retryHistory: [
    {
      id: 'RTRY-1',
      stageKey: 'visual_analysis',
      attemptNumber: 1,
      delayMs: 45,
      errorCode: 'TEMP_STORAGE_READ',
      errorMessage: 'Transient local storage read error.',
      createdAt: '2026-12-08T15:00:00Z',
    },
  ],
  candidateMatches: [],
  evidenceGraph: {
    nodes: [{ id: 'REP-L419', kind: 'lost_report', label: 'Sony WH-1000XM5' }],
    edges: [],
  },
  timeline: [
    {
      id: 'TL-1',
      timestamp: '2026-12-08T15:00:00Z',
      actor: 'Orchestrator (deterministic-local)',
      title: 'State: completed with warnings (42ms)',
      detail: 'Completed with warnings.',
      kind: 'analysis',
    },
  ],
  isDemo: true,
  createdAt: '2026-12-08T15:00:00Z',
  startedAt: '2026-12-08T15:00:00Z',
  completedAt: '2026-12-08T15:00:01Z',
};

const FAILED_INV: RealInvestigationDetail = {
  ...WARNING_INV,
  id: 'INV-FAIL-01',
  subjectTitle: 'Failed Investigation Target',
  state: 'failed',
  status: 'failed',
  currentStage: 'candidate_retrieval',
  warnings: [],
  errorCode: 'DB_TRANSIENT',
  errorMessage: 'Candidate store locked during retry exhaustion.',
  completedAt: null,
};

const ACTIVE_INV: RealInvestigationDetail = {
  ...WARNING_INV,
  id: 'INV-ACT-01',
  subjectTitle: 'Running Active Pipeline',
  state: 'analyzing',
  status: 'analyzing',
  currentStage: 'description_analysis',
  warnings: [],
  errorCode: null,
  errorMessage: null,
  completedAt: null,
};

function renderWorkspace() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <AuthProvider>
        <DemoWorkspaceProvider>
          <MemoryRouter>
            <DetectiveWorkspacePage />
          </MemoryRouter>
        </DemoWorkspaceProvider>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.unstubAllGlobals();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Phase 5 DetectiveWorkspacePage Orchestration UI', () => {
  it('renders completed_with_warnings state badge, warning banner, stage attempt badge, and retry history', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url.includes('/api/auth/me')) {
          return new Response(JSON.stringify({ user: USER_SESSION }), { status: 200 });
        }
        if (url.includes('/api/investigations')) {
          return new Response(JSON.stringify({ investigations: [WARNING_INV] }), { status: 200 });
        }
        return new Response(JSON.stringify({ csrfToken: 'csrf-123' }), { status: 200 });
      }),
    );

    renderWorkspace();
    expect(await screen.findByTestId('investigation-state-badge')).toHaveTextContent(
      /completed with warnings/i,
    );
    expect(
      screen.getByText(/Visual analysis skipped corrupt image buffer/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/Attempt 2/i)).toBeInTheDocument();
    expect(screen.getByText(/TEMP_STORAGE_READ/i)).toBeInTheDocument();
  });

  it('allows authenticated user to retry a failed investigation via POST /api/investigations/:id/retry', async () => {
    const user = userEvent.setup();
    let currentInv = FAILED_INV;
    const retryCalls: string[] = [];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url.includes('/api/auth/me')) {
          return new Response(JSON.stringify({ user: USER_SESSION }), { status: 200 });
        }
        if (url.includes('/api/auth/csrf')) {
          return new Response(JSON.stringify({ csrfToken: 'csrf-123' }), { status: 200 });
        }
        if (url.includes('/api/investigations/INV-FAIL-01/retry') && init?.method === 'POST') {
          retryCalls.push(url);
          currentInv = {
            ...FAILED_INV,
            state: 'completed',
            status: 'completed',
            currentStage: 'investigation_completion',
            errorCode: null,
            errorMessage: null,
          };
          return new Response(JSON.stringify(currentInv), { status: 200 });
        }
        if (url.includes('/api/investigations')) {
          return new Response(JSON.stringify({ investigations: [currentInv] }), { status: 200 });
        }
        return new Response('{}', { status: 404 });
      }),
    );

    renderWorkspace();
    expect(await screen.findByText(/DB_TRANSIENT:/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Retry Failed Run/i }));

    await waitFor(() => {
      expect(retryCalls.length).toBe(1);
    });
    expect(await screen.findByTestId('investigation-state-badge')).toHaveTextContent(/^completed$/i);
  });

  it('allows authenticated user to cancel an active running investigation via POST /api/investigations/:id/cancel', async () => {
    const user = userEvent.setup();
    let currentInv = ACTIVE_INV;
    const cancelCalls: string[] = [];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (url.includes('/api/auth/me')) {
          return new Response(JSON.stringify({ user: USER_SESSION }), { status: 200 });
        }
        if (url.includes('/api/auth/csrf')) {
          return new Response(JSON.stringify({ csrfToken: 'csrf-123' }), { status: 200 });
        }
        if (url.includes('/api/investigations/INV-ACT-01/cancel') && init?.method === 'POST') {
          cancelCalls.push(url);
          currentInv = {
            ...ACTIVE_INV,
            state: 'cancelled',
            status: 'cancelled',
            cancelRequested: true,
          };
          return new Response(JSON.stringify(currentInv), { status: 200 });
        }
        if (url.includes('/api/investigations')) {
          return new Response(JSON.stringify({ investigations: [currentInv] }), { status: 200 });
        }
        return new Response('{}', { status: 404 });
      }),
    );

    renderWorkspace();
    const cancelBtn = await screen.findByRole('button', { name: /Cancel Run/i });
    await user.click(cancelBtn);

    await waitFor(() => {
      expect(cancelCalls.length).toBe(1);
    });
    expect(await screen.findByTestId('investigation-state-badge')).toHaveTextContent(/^cancelled$/i);
  });
});
