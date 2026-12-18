import type { EvaluationSession, Proposal } from './types';
import { isLockedReviewSession } from '@/lib/reviewLock';
import { isProposalWithdrawn, isDuplicateReviewExcluded } from './proposalWithdrawals';
export { isStage0EvaluationExcluded } from './proposalWithdrawals';

// 2026년 기존 심사는 전역 마감으로 보호해 왔다. 추가접수 재개 후에도
// 과거 ACTIVE 표기가 남은 회차를 다시 열지 않고, 새 회차만 실제 심사를 허용한다.
export const ADDITIONAL_REVIEW_START = '2026-12-10T00:00:00+09:00';
export const isAdditionalDuplicateProposal = isDuplicateReviewExcluded;

export function canReviewSession(session: EvaluationSession | undefined): boolean {
  if (!session || isLockedReviewSession(session.id) || session.status !== 'ACTIVE' || session.stage === 'CONTEST') return false;
  const created = Date.parse(session.created_at);
  return Number.isFinite(created) && created >= Date.parse(ADDITIONAL_REVIEW_START);
}

export function canReviewProposal(session: EvaluationSession | undefined, proposal: Proposal): boolean {
  return !isProposalWithdrawn(proposal) && !isAdditionalDuplicateProposal(proposal) && proposal.session_id === session?.id && canReviewSession(session) &&
    !(session?.stage === 'STAGE_1' && proposal.stage1_is_closed);
}

export function isAssignedDepartment(proposal: Proposal, department: string): boolean {
  return Boolean(department) && proposal.assigned_department === department;
}

export function sortReviewSessions(sessions: EvaluationSession[]): EvaluationSession[] {
  return [...sessions].sort((a, b) => Number(canReviewSession(b)) - Number(canReviewSession(a)) ||
    (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0));
}
