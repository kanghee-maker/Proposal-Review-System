import 'server-only';
import { supabase } from './supabaseClient';
import { ReviewEvent, stateFor, isManualSession, isAdditionalReviewTarget, isDuplicateDecision, canPublishDecision, canForwardTarget, MANUAL_RULE_VERSION, ReviewDecision } from './manualReview';
import { manualCorpus } from './manualReviewCorpus';
import organization from '../data/organization_2026.json';
import criteria from '../data/default_evaluation_criteria.json';
import { createHash } from 'node:crypto';
const PREFIX='manual_review_event_v1_';
export const manualSessionId=`session-manual-additional-${manualCorpus.version}`;
export const manualProposalId=(targetId:string)=>`${manualSessionId}-${targetId}`;
export async function getManualEvents(): Promise<ReviewEvent[]> {
  const result:ReviewEvent[]=[];
  for(let offset=0;;offset+=500) {
    const {data,error}=await supabase.from('organization_charts').select('id,description').like('id',PREFIX+'%').order('id').range(offset,offset+499);
    if(error) throw new Error('검수 이력을 불러오지 못했습니다. 미검수 상태로 대신 처리하지 않습니다.');
    for(const row of data||[]) {
      const event=JSON.parse(row.description) as ReviewEvent;
      if(row.id!==event.id || !event.targetId || !Number.isInteger(event.revision)) throw new Error('검수 이력 형식 확인이 필요합니다.');
      if(event.corpusVersion===manualCorpus.version) result.push(event);
    }
    if(!data || data.length<500) break;
  }
  for(const id of Array.from(new Set(result.map(e=>e.targetId)))) {
    const history=stateFor(result,id).history;
    history.forEach((e,i)=>{if(e.revision!==i+1 || e.previousId!==(i?history[i-1].id:null)) throw new Error('검수 이력 연결 확인이 필요합니다.');});
  }
  return result;
}
// Immutable insert + deterministic revision key: concurrent edits cannot replace one another.
export async function appendManualEvent(targetId:string, expectedRevision:number, action:ReviewEvent['action'], decision:ReviewDecision, extra:Partial<ReviewEvent>={}):Promise<ReviewEvent> {
  if(!manualCorpus.records.some(r=>isAdditionalReviewTarget(r)&&r.id===targetId)) throw new Error('추가 접수분만 담당자 검수가 가능합니다. 기존 심사 완료 제안은 비교자료로만 사용합니다.');
  const events=await getManualEvents();const state=stateFor(events,targetId);
  if((state.latest?.revision||0)!==expectedRevision) throw new Error('다른 창에서 검수 기록이 변경되었습니다. 새로고침 후 확인해 주세요.');
  if(action==='REVIEW' && state.frozen) throw new Error('0차 전달을 시작한 검수는 변경할 수 없습니다. 이력은 그대로 보존됩니다.');
  const key=createHash('sha256').update(manualCorpus.version+'|'+targetId).digest('hex').slice(0,24);
  const event:ReviewEvent={...extra,id:PREFIX+key+'_'+String(expectedRevision+1).padStart(6,'0'),targetId,revision:expectedRevision+1,previousId:state.latest?.id||null,at:new Date().toISOString(),actor:decision.actor.trim(),action,corpusVersion:manualCorpus.version,ruleVersion:MANUAL_RULE_VERSION,decision};
  const {data,error}=await supabase.from('organization_charts').insert({id:event.id,name:'MANUAL_DUPLICATE_REVIEW_EVENT',version:'1',description:JSON.stringify(event),updated_at:event.at}).select('id');
  if(error || data?.[0]?.id!==event.id) throw new Error('검수 기록 저장에 실패했거나 다른 창에서 먼저 저장했습니다. 새로고침 후 확인해 주세요.');
  return event;
}
export async function getManualReleasedIds(sessionId:string):Promise<Set<string>|null> {
  if(!isManualSession(sessionId)) return null;
  return new Set((await getManualEvents()).filter(e=>e.action==='FORWARDED'&&e.sessionId===sessionId&&['PASS','HOLD'].includes(e.decision.outcome)&&manualCorpus.records.some(r=>r.id===e.targetId&&canForwardTarget(r,e.decision))).map(e=>e.proposalId!));
}
// Visibility is wider than grading: confirmed duplicates can be published for reference only.
export async function getManualVisibleIds(sessionId:string):Promise<Set<string>|null> {
  if(!isManualSession(sessionId)) return null;
  return new Set((await getManualEvents()).filter(e=>e.action==='FORWARDED'&&e.sessionId===sessionId&&manualCorpus.records.some(r=>r.id===e.targetId&&canForwardTarget(r,e.decision))).map(e=>e.proposalId!));
}
export async function forwardManualTarget(targetId:string,expectedRevision:number):Promise<ReviewEvent> {
  let events=await getManualEvents();let state=stateFor(events,targetId);
  if(state.forwarded) return state.latest!;
  if((state.latest?.revision||0)!==expectedRevision) throw new Error('최신 검수 기록을 다시 확인해 주세요.');
  const decision=state.reviewed?.decision;
  if(!canPublishDecision(decision)) throw new Error('통과·부서 검토 보류·중복제안 기록을 저장한 뒤 공개할 수 있습니다. 판정불가 건은 배부하지 않습니다.');
  const publishedDecision=decision!;
  const target=manualCorpus.records.find(r=>isAdditionalReviewTarget(r)&&r.id===targetId);
  if(!target || !canForwardTarget(target,publishedDecision)) throw new Error('제안서 미첨부·판정불가 건은 평가 대상에 배부할 수 없습니다.');
  const dept=organization.departments.find(d=>d.name===publishedDecision.assignedDepartment);
  if(!target || !dept) throw new Error('검수 대상 또는 담당 실행부서를 확인해 주세요.');
  const proposalId=manualProposalId(targetId);
  if(!state.frozen) await appendManualEvent(targetId,expectedRevision,'FORWARD_REQUESTED',publishedDecision,{sessionId:manualSessionId,proposalId});
  // Failed requests are resumable. The intent freezes the verdict before any DB writes.
  try {
    const session={id:manualSessionId,title:'2026년 추가 접수 제안 (0차 부서평가)',year:'2026',description:'156번 이후 추가 접수 전용. 통과·보류 건은 부서심사, 중복제안은 조회 전용. 제안서 없는 206번은 평가 제외. 기존 회차와 분리.',status:'ACTIVE',created_at:new Date().toISOString(),proposals_count:0,criteria};
    const sr=await supabase.from('evaluation_sessions').upsert(session,{onConflict:'id',ignoreDuplicates:true});
    if(sr.error) throw new Error('추가 접수 전용 회차 생성 실패');
    const row={id:proposalId,session_id:manualSessionId,seq_no:Number(target.number),board_no:target.number,proposer_name:target.author,proposer_rank:target.rank,proposer_division:'',proposer_office:target.department.split(' ')[0],proposer_department:target.department.split(' ').slice(1).join(' '),proposer_raw_dept:target.department,proposal_type:target.type,category:target.category,assigned_division:dept.division,assigned_office:dept.office,assigned_department:dept.department,assigned_raw_dept:dept.name,submitted_at:target.date,title:target.title,content:[target.background&&'[배경]\n'+target.background,'[추진내용]\n'+target.body,target.effect&&'[기대효과]\n'+target.effect].filter(Boolean).join('\n\n'),is_duplicate:isDuplicateDecision(publishedDecision)?'중복':'검수 통과',duplicate_title:publishedDecision.referenceIds.map(id=>{const r=manualCorpus.records.find(r=>r.id===id);return r?`${r.year}년 / ${r.number} / ${r.title}`:id;}).join(' / '),status:'미평가'};
    const pr=await supabase.from('proposals').upsert(row,{onConflict:'id',ignoreDuplicates:true});
    if(pr.error) throw new Error('추가 접수 제안 전달 실패');
    const check=await supabase.from('proposals').select('id,session_id,board_no,proposer_name,title,assigned_department').eq('id',proposalId).single();
    if(check.error || Object.entries({id:proposalId,session_id:manualSessionId,board_no:target.number,proposer_name:target.author,title:target.title,assigned_department:dept.department}).some(([k,v])=>String(check.data?.[k])!==String(v))) throw new Error('전달된 제안의 저장 확인 실패');
    const count=await supabase.from('proposals').select('id',{count:'exact',head:true}).eq('session_id',manualSessionId);
    if(count.error) throw new Error('추가 회차 건수 확인 실패');
    const updated=await supabase.from('evaluation_sessions').update({proposals_count:count.count||0}).eq('id',manualSessionId).select('id');
    if(updated.error || updated.data?.[0]?.id!==manualSessionId) throw new Error('추가 회차 건수 저장 확인 실패');
    events=await getManualEvents();state=stateFor(events,targetId);
    if(state.forwarded) return state.latest!;
    return await appendManualEvent(targetId,state.latest!.revision,'FORWARDED',publishedDecision,{sessionId:manualSessionId,proposalId,message:isDuplicateDecision(publishedDecision)?'중복제안 조회용 공개 · 평가·수정·제출 불가':publishedDecision.outcome==='HOLD'?'유사·중복 검토 의견 보존 · 0차 부서심사 요청':'저장 확인 완료 · 0차 평가 대상 공개'});
  } catch(error) {
    events=await getManualEvents();state=stateFor(events,targetId);
    if(!state.forwarded) await appendManualEvent(targetId,state.latest!.revision,'FORWARD_FAILED',publishedDecision,{sessionId:manualSessionId,proposalId,message:'전달 확인 실패 · 0차 비공개 유지. 동일 요청 재시도 가능'});
    throw error;
  }
}
