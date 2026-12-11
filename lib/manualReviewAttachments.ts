import 'server-only';
import source from '../data/manual-review-attachments.json';
import type { Proposal, ProposalAttachment } from './types';
const attachments=source.attachments as Record<string,ProposalAttachment[]>;
export function withManualAttachments(proposal:Proposal):Proposal {
  const extra=attachments[proposal.id];if(!extra)return proposal;
  return {...proposal,attachments:Array.from(new Map([...(proposal.attachments||[]),...extra].map(a=>[a.id,a])).values())};
}
export const manualSourceFiles=source.files;
