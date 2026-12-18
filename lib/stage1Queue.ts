import type { CommitteeScore, Proposal } from './types';

// Reorder the view only. Original review numbers and saved scores never change.
export function sortStage1ProposalQueue(proposals: Proposal[], scores: Map<string, CommitteeScore>): Proposal[] {
  return proposals.map((proposal, index) => ({ proposal, index })).sort((a, b) => {
    const completed = (p: Proposal) => Boolean(scores.get(p.id) && !scores.get(p.id)!.is_draft);
    const seq = (p: Proposal) => Number.isFinite(Number(p.seq_no)) ? Number(p.seq_no) : Infinity;
    return Number(completed(a.proposal)) - Number(completed(b.proposal)) ||
      seq(a.proposal) - seq(b.proposal) || a.index - b.index;
  }).map(item => item.proposal);
}
