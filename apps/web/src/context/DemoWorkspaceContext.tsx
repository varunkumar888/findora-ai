import { createContext, useContext, useState, type ReactNode } from 'react';
import type {
  AuditLogEntry,
  DemoUserSession,
  HandoverRecord,
  ModerationCase,
  NotificationItem,
  PublicReportSummary,
  ReportFoundInput,
  ReportLostInput,
  UserRole,
  VerificationSession,
} from '@findora/shared';
import { CAMPUS_ZONES, DEMO_REPORTS } from '../data/demoInvestigations';
import type { StagedImagePreview } from '../components/forms/ImageUploadDropzone';

const INITIAL_NOTIFICATIONS: NotificationItem[] = [
  {
    id: 'NOTIF-901',
    type: 'potential_match',
    title: 'High-Alignment Match Discovered (88/100)',
    body: 'Main Library 2F headphones match your lost Sony WH-1000XM5 profile.',
    linkPath: '/matches',
    isRead: false,
    createdAt: '2026-12-08T15:42:00+05:30',
    isDemo: true,
  },
  {
    id: 'NOTIF-902',
    type: 'verification_required',
    title: 'Ownership Verification Required',
    body: 'Answer 2 blind ownership questions for MAT-2026-901 without exposing private clues.',
    linkPath: '/verification',
    isRead: false,
    createdAt: '2026-12-08T15:42:15+05:30',
    isDemo: true,
  },
  {
    id: 'NOTIF-884',
    type: 'report_updated',
    title: 'Missing-Photo Modality Re-Normalized',
    body: 'INV-2026-0414 evaluated Hydro Flask match using semantic + zone signals (83/100).',
    linkPath: '/workspace',
    isRead: true,
    createdAt: '2026-12-08T12:24:00+05:30',
    isDemo: true,
  },
];

const INITIAL_VERIFICATIONS: VerificationSession[] = [
  {
    id: 'VER-901',
    candidateMatchId: 'MAT-2026-901',
    itemTitle: 'Sony WH-1000XM5 Matte Black Headphones',
    status: 'pending',
    attemptCount: 0,
    maxAttempts: 3,
    highValueRequiresModerator: false,
    questions: [
      {
        id: 'Q-901-1',
        hintCategory: 'Hardware / Serial',
        prompt: 'Provide the last 4 digits of your headphones serial number or paired Bluetooth device suffix.',
        expectedKeywordsDemo: ['7842'],
      },
      {
        id: 'Q-901-2',
        hintCategory: 'Hidden Accessory / Mark',
        prompt: 'Describe the small private mark inside the right earcup or the accessory packed inside your pouch.',
        expectedKeywordsDemo: ['star', 'silver', 'usb', 'braided'],
      },
    ],
    attempts: [],
  },
  {
    id: 'VER-884',
    candidateMatchId: 'MAT-2026-884',
    itemTitle: 'Slate-Blue Insulated Bottle (Robotics Decal)',
    status: 'in_progress',
    attemptCount: 1,
    maxAttempts: 3,
    highValueRequiresModerator: false,
    questions: [
      {
        id: 'Q-884-1',
        hintCategory: 'Underside Engraving',
        prompt: 'What initials or lab identifier are etched under the bottle cap?',
        expectedKeywordsDemo: ['mc', 'robo', '320'],
      },
    ],
    attempts: [
      {
        attemptNumber: 1,
        submittedAt: '2026-12-08T12:30:00+05:30',
        passed: false,
        evaluatorNotes: 'Partial response did not match etched cap identifier (2 attempts remaining).',
        answersPreview: { 'Q-884-1': 'Blue cap' },
      },
    ],
  },
];

const INITIAL_HANDOVERS: HandoverRecord[] = [
  {
    id: 'HND-901',
    candidateMatchId: 'MAT-2026-901',
    verificationSessionId: 'VER-901',
    itemTitle: 'Sony WH-1000XM5 Matte Black Headphones',
    campusSafeSpot: 'Main Library Ground Floor Security Counter',
    scheduledWindow: 'Today 17:00 – 17:30',
    status: 'awaiting_verification',
    ownerConfirmed: false,
    finderConfirmed: false,
    contactConsentGiven: false,
    updatedAt: '2026-12-08T15:43:00+05:30',
  },
];

const INITIAL_MODERATION_CASES: ModerationCase[] = [
  {
    id: 'MOD-101',
    targetType: 'verification',
    targetId: 'VER-408',
    title: 'High-Value MacBook Air M3 — 3 Failed Claim Attempts',
    reason: 'Claimant exhausted 3/3 verification attempts with contradictory serial guesses.',
    severity: 'high',
    status: 'open',
    createdAt: '2026-12-08T14:05:00+05:30',
  },
  {
    id: 'MOD-102',
    targetType: 'report',
    targetId: 'RPT-F-902',
    title: 'Potential Duplicate Audio Intake Check',
    reason: 'Auto-flagged for overlap check against RPT-F-901; ContextDetective ruled distinct.',
    severity: 'low',
    status: 'investigating',
    createdAt: '2026-12-08T14:50:00+05:30',
  },
];

const INITIAL_AUDIT_LOGS: AuditLogEntry[] = [
  {
    id: 'AUD-01',
    actorName: 'OwnershipVerificationAgent',
    actorRole: 'moderator',
    action: 'ESCALATE_LOCKED_SESSION',
    resourceType: 'verification_session',
    resourceId: 'VER-408',
    detail: 'Locked claim after 3 failed attempts and queued MOD-101.',
    createdAt: '2026-12-08T14:05:01+05:30',
  },
];

interface DemoWorkspaceContextValue {
  session: DemoUserSession | null;
  signInDemo: (email: string, role?: UserRole, fullName?: string, campusId?: string) => void;
  switchDemoRole: (role: UserRole) => void;
  signOutDemo: () => void;
  reports: PublicReportSummary[];
  addLostReport: (input: ReportLostInput, images: StagedImagePreview[]) => PublicReportSummary;
  addFoundReport: (input: ReportFoundInput, images: StagedImagePreview[]) => PublicReportSummary;
  notifications: NotificationItem[];
  unreadCount: number;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  verificationSessions: VerificationSession[];
  submitVerificationAttempt: (
    sessionId: string,
    answers: Record<string, string>,
  ) => { passed: boolean; status: VerificationSession['status']; notes: string };
  handovers: HandoverRecord[];
  scheduleHandover: (
    handoverId: string,
    campusSafeSpot: string,
    scheduledWindow: string,
    consentContactShare: boolean,
  ) => void;
  confirmRecoveryParty: (handoverId: string, party: 'owner' | 'finder') => void;
  fileHandoverDispute: (handoverId: string, reason: string) => void;
  moderationCases: ModerationCase[];
  resolveModerationCase: (
    caseId: string,
    nextStatus: ModerationCase['status'],
    notes: string,
  ) => void;
  auditLogs: AuditLogEntry[];
}

const DemoWorkspaceContext = createContext<DemoWorkspaceContextValue | null>(null);

export function DemoWorkspaceProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<DemoUserSession | null>({
    id: 'USR-DEMO-1',
    fullName: 'Maya Chen',
    email: 'maya.chen@campus.edu',
    role: 'student',
    campusId: 'STU-2026-419',
    isSimulatedSession: true,
  });
  const [reports, setReports] = useState<PublicReportSummary[]>(DEMO_REPORTS);
  const [notifications, setNotifications] = useState<NotificationItem[]>(INITIAL_NOTIFICATIONS);
  const [verificationSessions, setVerificationSessions] =
    useState<VerificationSession[]>(INITIAL_VERIFICATIONS);
  const [handovers, setHandovers] = useState<HandoverRecord[]>(INITIAL_HANDOVERS);
  const [moderationCases, setModerationCases] =
    useState<ModerationCase[]>(INITIAL_MODERATION_CASES);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(INITIAL_AUDIT_LOGS);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const signInDemo = (
    email: string,
    role: UserRole = 'student',
    fullName = 'Maya Chen',
    campusId = 'STU-2026-419',
  ) => {
    setSession({
      id: `USR-${Date.now()}`,
      fullName,
      email,
      role,
      campusId,
      isSimulatedSession: true,
    });
  };

  const switchDemoRole = (role: UserRole) => {
    setSession((prev) =>
      prev
        ? {
            ...prev,
            role,
            fullName: role === 'moderator' ? 'Alex Rivera' : 'Maya Chen',
          }
        : {
            id: 'USR-DEMO-1',
            fullName: role === 'moderator' ? 'Alex Rivera' : 'Maya Chen',
            email: role === 'moderator' ? 'mod.safety@campus.edu' : 'maya.chen@campus.edu',
            role,
            campusId: role === 'moderator' ? 'MOD-04' : 'STU-2026-419',
            isSimulatedSession: true,
          },
    );
  };

  const signOutDemo = () => setSession(null);

  const addLostReport = (
    input: ReportLostInput,
    images: StagedImagePreview[],
  ): PublicReportSummary => {
    const zone = CAMPUS_ZONES.find((z) => z.id === input.campusZoneId);
    const id = `RPT-L-${Math.floor(500 + Math.random() * 400)}`;
    const created: PublicReportSummary = {
      id,
      reportType: 'lost',
      title: input.title,
      category: input.category,
      description: input.description,
      color: input.color,
      brand: input.brand ? input.brand : null,
      model: input.model ? input.model : null,
      distinguishingFeatures: input.distinguishingFeatures
        ? input.distinguishingFeatures
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : [],
      eventAt: input.eventAt,
      campusZoneId: input.campusZoneId,
      campusZoneName: zone?.name ?? input.campusZoneId,
      locationRedacted: `${zone?.name ?? input.campusZoneId} — ${input.locationDetail} (Private clues isolated)`,
      status: 'active',
      images: images.map((img, idx) => ({
        id: `IMG-${id}-${idx}`,
        url: img.previewUrl,
        alt: `Uploaded photo for ${input.title}`,
        dominantColors: ['#1E293B'],
        qualityScore: 0.9,
        phash: 'pending-backend-hash',
      })),
      hasPrivateClues: true,
      isDemo: true,
      createdAt: new Date().toISOString(),
    };
    setReports((prev) => [created, ...prev]);
    setNotifications((prev) => [
      {
        id: `NOTIF-${Date.now()}`,
        type: 'report_updated',
        title: `Demo Lost Report Staged (${id})`,
        body: `"${input.title}" added to in-memory session state. Backend matching activates in Phase 3+.`,
        linkPath: '/dashboard',
        isRead: false,
        createdAt: new Date().toISOString(),
        isDemo: true,
      },
      ...prev,
    ]);
    return created;
  };

  const addFoundReport = (
    input: ReportFoundInput,
    images: StagedImagePreview[],
  ): PublicReportSummary => {
    const zone = CAMPUS_ZONES.find((z) => z.id === input.campusZoneId);
    const id = `RPT-F-${Math.floor(500 + Math.random() * 400)}`;
    const custodyLabels: Record<ReportFoundInput['custodyStatus'], string> = {
      held_by_finder: 'With Finder (Verified Student)',
      library_security_desk: 'Main Library Security Desk',
      student_union_lost_found: 'Student Union Lost & Found',
      campus_safety_office: 'Campus Safety Office',
    };
    const created: PublicReportSummary = {
      id,
      reportType: 'found',
      title: input.title,
      category: input.category,
      description: input.description,
      color: input.color,
      brand: input.brand ? input.brand : null,
      model: null,
      distinguishingFeatures: [],
      eventAt: input.eventAt,
      campusZoneId: input.campusZoneId,
      campusZoneName: zone?.name ?? input.campusZoneId,
      locationRedacted: `${zone?.name ?? input.campusZoneId} — Public Intake`,
      custodyStatus: custodyLabels[input.custodyStatus],
      handoverPreference: input.handoverPreference,
      status: 'active',
      images: images.map((img, idx) => ({
        id: `IMG-${id}-${idx}`,
        url: img.previewUrl,
        alt: `Uploaded found photo for ${input.title}`,
        dominantColors: ['#1E293B'],
        qualityScore: 0.9,
        phash: 'pending-backend-hash',
      })),
      hasPrivateClues: false,
      isDemo: true,
      createdAt: new Date().toISOString(),
    };
    setReports((prev) => [created, ...prev]);
    return created;
  };

  const markNotificationRead = (id: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)),
    );
  };

  const markAllNotificationsRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  };

  const submitVerificationAttempt = (
    sessionId: string,
    answers: Record<string, string>,
  ): { passed: boolean; status: VerificationSession['status']; notes: string } => {
    const target = verificationSessions.find((s) => s.id === sessionId);
    if (!target) {
      return { passed: false, status: 'rejected', notes: 'Verification session not found.' };
    }
    if (target.attemptCount >= target.maxAttempts || target.status === 'escalated') {
      return {
        passed: false,
        status: 'escalated',
        notes: 'Maximum verification attempts exhausted. Escalated to Campus Moderator.',
      };
    }

    const allMatched = target.questions.every((q) => {
      const response = (answers[q.id] ?? '').toLowerCase();
      return q.expectedKeywordsDemo.some((kw) => response.includes(kw.toLowerCase()));
    });

    const nextAttemptNumber = target.attemptCount + 1;
    let nextStatus: VerificationSession['status'] = allMatched ? 'verified' : 'in_progress';
    let notes = allMatched
      ? 'Ownership signals matched isolated demo clues. Handover unlocked.'
      : `Verification mismatch (${target.maxAttempts - nextAttemptNumber} attempt(s) remaining).`;

    if (!allMatched && nextAttemptNumber >= target.maxAttempts) {
      nextStatus = 'escalated';
      notes = '3 failed attempts reached. Session locked and escalated to Campus Moderator.';
    }

    setVerificationSessions((prev) =>
      prev.map((s) =>
        s.id === sessionId
          ? {
              ...s,
              status: nextStatus,
              attemptCount: nextAttemptNumber,
              escalationReason:
                nextStatus === 'escalated'
                  ? 'Exceeded 3 verification attempts (anti-bruteforce lockout).'
                  : s.escalationReason,
              attempts: [
                ...s.attempts,
                {
                  attemptNumber: nextAttemptNumber,
                  submittedAt: new Date().toISOString(),
                  passed: allMatched,
                  evaluatorNotes: notes,
                  answersPreview: answers,
                },
              ],
            }
          : s,
      ),
    );

    if (allMatched) {
      setHandovers((prev) =>
        prev.map((h) =>
          h.verificationSessionId === sessionId
            ? { ...h, status: 'scheduled', updatedAt: new Date().toISOString() }
            : h,
        ),
      );
      setNotifications((prev) => [
        {
          id: `NOTIF-${Date.now()}`,
          type: 'verification_completed',
          title: `Verification Passed (${target.itemTitle})`,
          body: 'Ownership verified in demo simulation. You can now coordinate campus handover.',
          linkPath: '/recovery',
          isRead: false,
          createdAt: new Date().toISOString(),
          isDemo: true,
        },
        ...prev,
      ]);
    } else if (nextStatus === 'escalated') {
      setModerationCases((prev) => [
        {
          id: `MOD-${Date.now().toString().slice(-3)}`,
          targetType: 'verification',
          targetId: sessionId,
          title: `${target.itemTitle} — Verification Lockout`,
          reason: 'Claimant reached max 3/3 verification attempts.',
          severity: 'high',
          status: 'open',
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ]);
      setAuditLogs((prev) => [
        {
          id: `AUD-${Date.now().toString().slice(-3)}`,
          actorName: 'OwnershipVerificationAgent',
          actorRole: 'moderator',
          action: 'LOCK_AND_ESCALATE',
          resourceType: 'verification_session',
          resourceId: sessionId,
          detail: 'Auto-locked after 3 failed attempts.',
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ]);
    }

    return { passed: allMatched, status: nextStatus, notes };
  };

  const scheduleHandover = (
    handoverId: string,
    campusSafeSpot: string,
    scheduledWindow: string,
    consentContactShare: boolean,
  ) => {
    setHandovers((prev) =>
      prev.map((h) =>
        h.id === handoverId
          ? {
              ...h,
              campusSafeSpot,
              scheduledWindow,
              contactConsentGiven: consentContactShare,
              status: h.status === 'awaiting_verification' ? 'awaiting_verification' : 'scheduled',
              updatedAt: new Date().toISOString(),
            }
          : h,
      ),
    );
    setNotifications((prev) => [
      {
        id: `NOTIF-${Date.now()}`,
        type: 'handover_scheduled',
        title: 'Handover Window Updated',
        body: `Safe spot: ${campusSafeSpot} (${scheduledWindow}).`,
        linkPath: '/recovery',
        isRead: false,
        createdAt: new Date().toISOString(),
        isDemo: true,
      },
      ...prev,
    ]);
  };

  const confirmRecoveryParty = (handoverId: string, party: 'owner' | 'finder') => {
    setHandovers((prev) =>
      prev.map((h) => {
        if (h.id !== handoverId) return h;
        const ownerConfirmed = party === 'owner' ? true : h.ownerConfirmed;
        const finderConfirmed = party === 'finder' ? true : h.finderConfirmed;
        const completed = ownerConfirmed && finderConfirmed;
        return {
          ...h,
          ownerConfirmed,
          finderConfirmed,
          status: completed ? 'completed' : h.status,
          updatedAt: new Date().toISOString(),
        };
      }),
    );
  };

  const fileHandoverDispute = (handoverId: string, reason: string) => {
    setHandovers((prev) =>
      prev.map((h) =>
        h.id === handoverId
          ? { ...h, status: 'disputed', disputeNote: reason, updatedAt: new Date().toISOString() }
          : h,
      ),
    );
    setModerationCases((prev) => [
      {
        id: `MOD-${Date.now().toString().slice(-3)}`,
        targetType: 'handover',
        targetId: handoverId,
        title: `Handover Dispute (${handoverId})`,
        reason,
        severity: 'high',
        status: 'open',
        createdAt: new Date().toISOString(),
      },
      ...prev,
    ]);
  };

  const resolveModerationCase = (
    caseId: string,
    nextStatus: ModerationCase['status'],
    notes: string,
  ) => {
    if (session?.role !== 'moderator') return;
    setModerationCases((prev) =>
      prev.map((c) =>
        c.id === caseId ? { ...c, status: nextStatus, resolutionNotes: notes } : c,
      ),
    );
    setAuditLogs((prev) => [
      {
        id: `AUD-${Date.now().toString().slice(-4)}`,
        actorName: session.fullName,
        actorRole: 'moderator',
        action: `MODERATION_${nextStatus.toUpperCase()}`,
        resourceType: 'moderation_case',
        resourceId: caseId,
        detail: notes || `Updated case status to ${nextStatus}`,
        createdAt: new Date().toISOString(),
      },
      ...prev,
    ]);
  };

  return (
    <DemoWorkspaceContext.Provider
      value={{
        session,
        signInDemo,
        switchDemoRole,
        signOutDemo,
        reports,
        addLostReport,
        addFoundReport,
        notifications,
        unreadCount,
        markNotificationRead,
        markAllNotificationsRead,
        verificationSessions,
        submitVerificationAttempt,
        handovers,
        scheduleHandover,
        confirmRecoveryParty,
        fileHandoverDispute,
        moderationCases,
        resolveModerationCase,
        auditLogs,
      }}
    >
      {children}
    </DemoWorkspaceContext.Provider>
  );
}

export function useDemoWorkspace() {
  const ctx = useContext(DemoWorkspaceContext);
  if (!ctx) {
    throw new Error('useDemoWorkspace must be used inside DemoWorkspaceProvider');
  }
  return ctx;
}
