import saved from '../data/proposal-withdrawals.json';
import type { Proposal } from './types';

export const WITHDRAWAL_LABEL = '심사 철회';
export const WITHDRAWAL_READ_ONLY_MESSAGE = '제안자 요청에 따른 심사 철회로 평가대상에서 제외되었습니다. 제안 내용과 처리 사유만 조회할 수 있습니다.';
export interface ProposalWithdrawal {
  id: string; sessionId: string; proposalId: string; boardNo: string;
  reason: string; recordedAt: string; actor: string;
}
// Administrative records are separate from original proposals and evaluation records.
const records = saved.withdrawals as ProposalWithdrawal[];
export function proposalWithdrawal(proposal: Pick<Proposal, 'id' | 'session_id'>): ProposalWithdrawal | undefined {
  return records.find(record => record.proposalId === proposal.id && record.sessionId === proposal.session_id);
}
export const isProposalWithdrawn = (proposal: Pick<Proposal, 'id' | 'session_id'>) => Boolean(proposalWithdrawal(proposal));
export const isDuplicateReviewExcluded = (proposal: Proposal) => proposal.session_id?.startsWith('session-manual-additional-') && (proposal.is_duplicate === '중복' || proposal.manual_review?.outcome === 'EXCLUDE');
export const isStage0EvaluationExcluded = (proposal: Proposal) => isProposalWithdrawn(proposal) || Boolean(isDuplicateReviewExcluded(proposal));
export function applyProposalWithdrawal<T extends Proposal>(proposal: T): T {
  const withdrawal = proposalWithdrawal(proposal);
  return withdrawal ? { ...proposal, status: WITHDRAWAL_LABEL, review_read_only: true, withdrawal } : proposal;
}
