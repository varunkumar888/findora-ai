import type { InvestigationState } from '@findora/shared';

export const VALID_STATE_TRANSITIONS: Record<InvestigationState, InvestigationState[]> = {
  queued: ['validating', 'cancelled', 'failed'],
  validating: ['analyzing', 'failed', 'cancelled'],
  analyzing: ['retrieving_candidates', 'completed_with_warnings', 'failed', 'cancelled'],
  retrieving_candidates: ['ranking', 'completed_with_warnings', 'failed', 'cancelled'],
  ranking: ['assembling_evidence', 'completed_with_warnings', 'failed', 'cancelled'],
  assembling_evidence: ['completed', 'completed_with_warnings', 'failed', 'cancelled'],
  completed: [],
  completed_with_warnings: [],
  failed: ['queued'], // Allowed only via explicit retry
  cancelled: [],
};

export const TERMINAL_STATES = new Set<InvestigationState>([
  'completed',
  'completed_with_warnings',
  'failed',
  'cancelled',
]);

export const ACTIVE_NON_TERMINAL_STATES = new Set<InvestigationState>([
  'queued',
  'validating',
  'analyzing',
  'retrieving_candidates',
  'ranking',
  'assembling_evidence',
]);

export class InvalidStateTransitionError extends Error {
  readonly from: InvestigationState;
  readonly to: InvestigationState;

  constructor(from: InvestigationState, to: InvestigationState) {
    super(`Invalid investigation state transition: ${from} -> ${to}`);
    this.name = 'InvalidStateTransitionError';
    this.from = from;
    this.to = to;
  }
}

export function canTransitionState(from: InvestigationState, to: InvestigationState): boolean {
  return VALID_STATE_TRANSITIONS[from]?.includes(to) ?? false;
}

export function assertValidStateTransition(from: InvestigationState, to: InvestigationState): void {
  if (!canTransitionState(from, to)) {
    throw new InvalidStateTransitionError(from, to);
  }
}
