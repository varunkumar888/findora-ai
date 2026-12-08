import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { loginSchema, reportLostSchema, signupSchema } from '@findora/shared';
import { AuthProvider } from '../context/AuthContext';
import { DemoWorkspaceProvider } from '../context/DemoWorkspaceContext';
import { ReportLostPage } from '../pages/ReportLostPage';
import { ReportFoundPage } from '../pages/ReportFoundPage';
import { VerificationCenterPage } from '../pages/VerificationCenterPage';
import { NotificationsPage } from '../pages/NotificationsPage';
import { AuthPage } from '../pages/AuthPage';
import { RecoveryPage } from '../pages/RecoveryPage';
import { ModeratorPage } from '../pages/ModeratorPage';

function renderWithProviders(ui: React.ReactElement, initialPath = '/') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <AuthProvider>
        <DemoWorkspaceProvider>
          <MemoryRouter initialEntries={[initialPath]}>{ui}</MemoryRouter>
        </DemoWorkspaceProvider>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/auth/me')) {
        return new Response(JSON.stringify({ error: { code: 'UNAUTHORIZED', message: 'No session' } }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/api/auth/csrf')) {
        return new Response(JSON.stringify({ csrfToken: 'test-csrf-token' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/api/reports/lost') && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            report: {
              id: 'RPT-L-TEST01',
              reportType: 'lost',
              title: 'Silver MacBook Air',
              category: 'electronics',
              description: '13-inch silver aluminum laptop with a small blue star sticker near the trackpad.',
              color: 'Silver',
              brand: null,
              model: null,
              distinguishingFeatures: [],
              eventAt: '2026-12-08T14:00',
              campusZoneId: 'eng-quad',
              campusZoneName: 'Engineering Quad',
              locationRedacted: 'Engineering Quad — Engineering Atrium',
              status: 'active',
              images: [],
              hasPrivateClues: true,
              isDemo: false,
              createdAt: new Date().toISOString(),
            },
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/images') && init?.method === 'POST') {
        return new Response(
          JSON.stringify({ image: { id: 'IMG-TEST-1', url: '/api/images/IMG-TEST-1' } }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Not found' } }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Shared Zod Validation Schemas', () => {
  it('rejects short passwords on login and mismatched passwords on signup', () => {
    expect(loginSchema.safeParse({ email: 'a@b.edu', password: '123' }).success).toBe(false);
    const mismatch = signupSchema.safeParse({
      fullName: 'Maya Chen',
      email: 'maya@campus.edu',
      campusId: 'STU-419',
      password: 'Password123',
      confirmPassword: 'Password999',
    });
    expect(mismatch.success).toBe(false);
  });

  it('requires privacy acknowledgment on lost report submission', () => {
    const res = reportLostSchema.safeParse({
      title: 'Sony Headphones',
      category: 'audio',
      color: 'Black',
      brand: 'Sony',
      model: 'XM5',
      description: 'Matte black wireless over-ear headphones with compass decal.',
      distinguishingFeatures: 'Compass sticker',
      campusZoneId: 'eng-quad',
      locationDetail: '3F Study Commons',
      eventAt: '2026-12-08T14:00',
      privateCluePrompt: 'Last 4 digits of serial number',
      privateClueAnswer: '7842',
      contactPreference: 'in_app_only',
      privacyAck: false,
    });
    expect(res.success).toBe(false);
  });
});

describe('ReportLostPage Multi-Step Form & API Persistence', () => {
  it('blocks advancing on empty Step 1 and completes full 3-step API submission', async () => {
    const user = userEvent.setup();
    renderWithProviders(<ReportLostPage />, '/report/lost');

    await user.click(screen.getByRole('button', { name: /Continue/i }));
    expect(await screen.findByText(/Item name must be at least 4 characters/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Item Name/i), 'Silver MacBook Air');
    await user.type(screen.getByLabelText(/Primary Color/i), 'Silver');
    await user.type(
      screen.getByLabelText(/Public Visual Description/i),
      '13-inch silver aluminum laptop with a small blue star sticker near the trackpad.',
    );

    await user.click(screen.getByRole('button', { name: /Continue/i }));
    expect(await screen.findByLabelText(/Campus Zone/i)).toBeInTheDocument();

    const fileInput = screen.getByLabelText(/Reference Item Photographs/i);
    const pngFile = new File(['pngbytes'], 'laptop.png', { type: 'image/png' });
    await user.upload(fileInput, pngFile);
    expect(await screen.findByText('laptop.png')).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Building \/ Area Context/i), 'Engineering Atrium');
    await user.click(screen.getByRole('button', { name: /Continue/i }));

    expect(await screen.findByLabelText(/Private Clue Prompt/i)).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Private Clue Prompt/i), 'What is the lockscreen wallpaper?');
    await user.type(screen.getByLabelText(/Secret Ownership Answer/i), 'Aurora Borealis');
    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: /Submit Lost Report/i }));

    expect(await screen.findByText(/Persisted to Database/i)).toBeInTheDocument();
    expect(screen.getByText('Silver MacBook Air')).toBeInTheDocument();
  });
});

describe('ReportFoundPage Validation', () => {
  it('enforces sensitive contents acknowledgment before submission', async () => {
    const user = userEvent.setup();
    renderWithProviders(<ReportFoundPage />, '/report/found');

    await user.type(screen.getByLabelText(/Item Summary Title/i), 'Black Leather Wallet');
    await user.type(screen.getByLabelText(/Visible Color/i), 'Black');
    await user.type(
      screen.getByLabelText(/Outer Visual Description/i),
      'Found black bifold wallet on the main library stairwell landing.',
    );
    await user.click(screen.getByRole('button', { name: /Submit Found Report/i }));

    expect(
      await screen.findByText(/Confirm you have omitted private wallet\/ID\/device contents/i),
    ).toBeInTheDocument();
  });
});

const TEST_STUDENT_USER = {
  id: 'USR-TEST-STU',
  fullName: 'Maya Chen',
  email: 'maya.chen@campus.edu',
  role: 'student',
  campusId: 'STU-2026-419',
};

function stubAuthenticatedWorkflowFetch(mode: 'verify' | 'notifications' | 'recovery') {
  let attemptCount = 0;
  let status = 'pending';
  const attempts: Array<{ attemptNumber: number; passed: boolean; evaluatorNotes: string; submittedAt: string }> = [];

  let notifs = [
    {
      id: 'N1',
      type: 'potential_match',
      title: 'High Match Alert',
      body: 'Match found.',
      linkPath: '/matches',
      isRead: false,
      relatedReportId: 'RPT-L1',
      createdAt: '2026-12-08T10:00:00Z',
      isDemo: true,
    },
    {
      id: 'N2',
      type: 'verification_required',
      title: 'Verification Ready',
      body: 'Answer challenge.',
      linkPath: '/verification',
      isRead: false,
      relatedReportId: 'RPT-L1',
      createdAt: '2026-12-08T10:05:00Z',
      isDemo: true,
    },
  ];

  let handoverStatus = 'awaiting_verification';
  let disputeReason: string | undefined;

  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/auth/me')) {
        return new Response(JSON.stringify({ user: TEST_STUDENT_USER, csrfToken: 'test-csrf' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/api/auth/csrf')) {
        return new Response(JSON.stringify({ csrfToken: 'test-csrf' }), { status: 200 });
      }
      if (mode === 'notifications') {
        if (url.includes('/api/notifications/read-all') && init?.method === 'POST') {
          notifs = notifs.map((n) => ({ ...n, isRead: true }));
          return new Response(JSON.stringify({ ok: true }), { status: 200 });
        }
        if (url.includes('/api/notifications')) {
          return new Response(
            JSON.stringify({
              notifications: notifs,
              unreadCount: notifs.filter((n) => !n.isRead).length,
            }),
            { status: 200 },
          );
        }
      }
      if (mode === 'verify') {
        if (url.includes('/api/verifications/VER-TEST-1/attempts') && init?.method === 'POST') {
          const parsed = JSON.parse(String(init.body ?? '{}')) as { answers: Record<string, string> };
          const joined = Object.values(parsed.answers).join(' ');
          const passed = joined.includes('7842');
          attemptCount += 1;
          status = passed ? 'verified' : attemptCount >= 3 ? 'escalated' : 'in_progress';
          const notes = passed
            ? 'Ownership matched private clues.'
            : attemptCount >= 3
              ? '3 failed attempts reached. Escalated.'
              : 'Mismatch';
          attempts.push({ attemptNumber: attemptCount, passed, evaluatorNotes: notes, submittedAt: new Date().toISOString() });
          return new Response(
            JSON.stringify({ passed, status, attemptCount, maxAttempts: 3, notes }),
            { status: 200 },
          );
        }
        if (url.includes('/api/verifications')) {
          return new Response(
            JSON.stringify({
              sessions: [
                {
                  id: 'VER-TEST-1',
                  lostReportId: 'RPT-L1',
                  foundReportId: 'RPT-F1',
                  claimantId: TEST_STUDENT_USER.id,
                  lostOwnerId: TEST_STUDENT_USER.id,
                  foundOwnerId: 'USR-FINDER',
                  itemTitle: 'Sony WH-1000XM5 Headphones',
                  status,
                  attemptCount,
                  maxAttempts: 3,
                  questions: [
                    { id: 'Q1', prompt: 'Last 4 digits of serial number?', hintCategory: 'Private Ownership Proof' },
                    { id: 'Q2', prompt: 'Describe hidden mark inside pouch?', hintCategory: 'Private Ownership Proof' },
                  ],
                  attempts,
                  createdAt: '2026-12-08T10:00:00Z',
                  updatedAt: '2026-12-08T10:00:00Z',
                },
              ],
            }),
            { status: 200 },
          );
        }
      }
      if (mode === 'recovery') {
        if (url.includes('/api/handovers/HND-TEST-1/dispute') && init?.method === 'POST') {
          const parsed = JSON.parse(String(init.body ?? '{}')) as { reason: string };
          handoverStatus = 'disputed';
          disputeReason = parsed.reason;
          return new Response(JSON.stringify({ ok: true, moderationCaseId: 'MOD-1', status: 'disputed' }), { status: 201 });
        }
        if (url.includes('/api/handovers')) {
          return new Response(
            JSON.stringify({
              handovers: [
                {
                  id: 'HND-TEST-1',
                  verificationSessionId: 'VER-TEST-1',
                  verificationStatus: 'pending',
                  lostReportId: 'RPT-L1',
                  foundReportId: 'RPT-F1',
                  ownerId: TEST_STUDENT_USER.id,
                  finderId: 'USR-FINDER',
                  itemTitle: 'Sony Headphones',
                  campusSafeSpot: 'Main Library Counter',
                  scheduledWindow: 'Today 17:00',
                  status: handoverStatus,
                  ownerConfirmed: false,
                  finderConfirmed: false,
                  myConsentGiven: false,
                  mutualContactConsent: false,
                  counterpartyEmail: null,
                  disputeReason,
                  history: [],
                  updatedAt: '2026-12-08T10:00:00Z',
                },
              ],
            }),
            { status: 200 },
          );
        }
      }
      if (url.includes('/api/notifications')) {
        return new Response(JSON.stringify({ notifications: [], unreadCount: 0 }), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    }),
  );
}

describe('VerificationCenterPage Security Flows', () => {
  it('locks and escalates session after 3 failed attempts', async () => {
    stubAuthenticatedWorkflowFetch('verify');
    const user = userEvent.setup();
    renderWithProviders(<VerificationCenterPage />, '/verification');

    for (let i = 0; i < 3; i++) {
      const q1 = await screen.findByLabelText(/Prompt 1:/i);
      const q2 = screen.getByLabelText(/Prompt 2:/i);
      await user.clear(q1);
      await user.type(q1, 'wrong-guess');
      await user.clear(q2);
      await user.type(q2, 'also-wrong');
      await user.click(screen.getByRole('button', { name: /Submit Verification Attempt/i }));
    }

    expect(
      await screen.findByText(/Session Locked & Escalated to Campus Moderator/i),
    ).toBeInTheDocument();
  });

  it('verifies ownership when matching demo clues are provided', async () => {
    stubAuthenticatedWorkflowFetch('verify');
    const user = userEvent.setup();
    renderWithProviders(<VerificationCenterPage />, '/verification');

    await user.type(await screen.findByLabelText(/Prompt 1:/i), '7842');
    await user.type(screen.getByLabelText(/Prompt 2:/i), 'silver star');
    await user.click(screen.getByRole('button', { name: /Submit Verification Attempt/i }));

    expect(await screen.findByText(/Ownership Verified/i)).toBeInTheDocument();
  });
});

describe('NotificationsPage & ModeratorPage RBAC Flows', () => {
  it('marks all notifications read and filters unread alerts', async () => {
    stubAuthenticatedWorkflowFetch('notifications');
    const user = userEvent.setup();
    renderWithProviders(<NotificationsPage />, '/notifications');

    expect(await screen.findByRole('heading', { name: /Notifications \(2 Unread\)/i })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Mark All Read/i }));
    expect(await screen.findByRole('heading', { name: /Notifications \(0 Unread\)/i })).toBeInTheDocument();
  });

  it('blocks unauthenticated/non-moderator users on ModeratorPage without client role spoofing', async () => {
    renderWithProviders(<ModeratorPage />, '/moderator');

    await waitFor(() => {
      expect(screen.getByText(/Moderator Authorization Required/i)).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: /Simulate Moderator Session/i })).not.toBeInTheDocument();
  });
});

describe('AuthPage & RecoveryPage Flows', () => {
  it('validates login fields and never fakes success on server 401 error', async () => {
    const user = userEvent.setup();
    renderWithProviders(<AuthPage />, '/auth');

    await user.click(screen.getByRole('button', { name: /^Sign In$/i }));
    expect(await screen.findByText(/Enter a valid email address/i)).toBeInTheDocument();
    expect(screen.getByText(/Password must be at least 8 characters/i)).toBeInTheDocument();

    // Test server rejection shows ErrorNotice rather than success
    await user.type(screen.getByLabelText(/Campus Email/i), 'bad@campus.edu');
    await user.type(screen.getByLabelText(/Password/i), 'WrongPassword123');
    await user.click(screen.getByRole('button', { name: /^Sign In$/i }));
    expect(await screen.findByText(/Authentication Failed/i)).toBeInTheDocument();
  });

  it('locks handover coordination until verification passes and supports dispute escalation', async () => {
    stubAuthenticatedWorkflowFetch('recovery');
    const user = userEvent.setup();
    renderWithProviders(<RecoveryPage />, '/recovery');

    expect(
      await screen.findByText(/Ownership Verification Required Before Handover/i),
    ).toBeInTheDocument();

    const disputeInput = screen.getByLabelText(/Dispute reason/i);
    await user.type(disputeInput, 'Wrong serial tag at counter');
    await user.click(screen.getByRole('button', { name: /Escalate Dispute/i }));
    expect(await screen.findByText(/Status: disputed/i)).toBeInTheDocument();
  });
});
