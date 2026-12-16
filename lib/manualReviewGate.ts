import { getManualVisibleIds, getManualEvents, manualProposalId } from './manualReviewStore';
import { manualCorpus } from './manualReviewCorpus';
import { isManualSession } from './manualReview';
import type { Proposal } from './types';
import { withManualAttachments } from './manualReviewAttachments';
export async function filterManualReleased(proposals:Proposal[]):Promise<Proposal[]> {
  const allowed=new Map<string,Set<string>>();
  for(const sid of Array.from(new Set(proposals.filter(p=>isManualSession(p.session_id)).map(p=>p.session_id)))) {
    allowed.set(sid,(await getManualVisibleIds(sid))||new Set());
  }
  return proposals.filter(p=>!isManualSession(p.session_id)||allowed.get(p.session_id)?.has(p.id));
}
export async function attachManualReviewDetails(proposals:Proposal[]):Promise<Proposal[]> {
  if(!proposals.some(p=>isManualSession(p.session_id)))return proposals;
  const published=new Map((await getManualEvents()).filter(e=>e.action==='FORWARDED'||e.action==='REOPENED').sort((a,b)=>a.revision-b.revision).map(e=>[e.proposalId,e]));
  return proposals.map(p=>{
    if(!isManualSession(p.session_id))return p;
    const event=published.get(p.id);if(!event || event.sessionId!==p.session_id || manualProposalId(event.targetId)!==p.id)return p;
    const d=event.decision,refs=d.referenceIds.map(id=>manualCorpus.records.find(r=>r.id===id)).filter((r):r is NonNullable<typeof r>=>Boolean(r));
    const targets=refs.map(r=>`${r.year}년 / ${r.number} / ${r.title}`).join('\n');
    return withManualAttachments({...p,is_duplicate:d.outcome==='EXCLUDE'?'중복':p.is_duplicate,
      review_result:d.outcome==='EXCLUDE'?'중복제안 · 평가 제외':d.outcome==='HOLD'?'유사·중복 여부 부서 검토 요청':'담당자 검수 통과',comparison_target:targets,review_basis:d.reason,
      manual_review:{classification:d.classification,outcome:d.outcome,common:d.common,difference:d.difference,reason:d.reason,actor:d.actor,reviewed_at:event.at,
        references:refs.map(r=>({id:r.id,year:r.year,number:r.number,title:r.title,source:`${r.sourceFile} / ${r.sourceSheet} / ${r.sourceRow}행`,sourceWarning:r.sourceWarning||''}))}});
  });
}
