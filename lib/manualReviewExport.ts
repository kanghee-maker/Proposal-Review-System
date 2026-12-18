import * as XLSX from 'xlsx';
import { manualCorpus } from './manualReviewCorpus';
import { getManualEvents, manualProposalId, manualSessionId } from './manualReviewStore';
import { CLASSIFICATIONS, OUTCOMES, ReviewEvent, ReviewRecord, stateFor, isManualSession, isAdditionalReviewTarget } from './manualReview';
import { manualAIReviews } from './manualReviewAI';
import { getStage0ReviewLinks } from './stage0ReviewLinks';
import type { EvaluationSession, Proposal } from './types';
import { proposalWithdrawal, WITHDRAWAL_LABEL } from './proposalWithdrawals';
const kst=(s:string)=>new Date(s).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'});
function source(r:ReviewRecord) {return `${r.sourceFile} / ${r.sourceSheet} / ${r.sourceRow}행 / 파일SHA256:${r.sourceHash}${r.bodySource?' / 본문출처:'+r.bodySource:''}${r.bodyHash?' / 본문SHA256:'+r.bodyHash:''}`;}
export function appendReviewSheets(wb:XLSX.WorkBook,events:ReviewEvent[],targets=manualCorpus.records.filter(isAdditionalReviewTarget)) {
  const summary=targets.map(r=>{const s=stateFor(events,r.id),d=s.reviewed?.decision;return {
    '게시판번호':r.number,'제안제목':r.title,'제안자':r.author,'대상제안본문':[r.background,r.body,r.effect].filter(Boolean).join('\n\n'),'검수상태':d?OUTCOMES[d.outcome]:r.number==='206'?'제안서 미첨부로 판정불가(보류)':'미검수',
    '중복분류':d?CLASSIFICATIONS[d.classification]:'','공통점':d?.common||'','차별점':d?.difference||'','검수근거':d?.reason||'',
    '연결한 비교제안':d?.referenceIds.map(id=>{const a=manualCorpus.records.find(x=>x.id===id)!;return `${a.year}/${a.number} ${a.title}`;}).join('\n')||'',
    '검수자(관리자입력)':d?.actor||'','검수일시(KST)':s.reviewed?kst(s.reviewed.at):'','0차전달':s.forwarded?(d?.outcome==='EXCLUDE'?'중복제안 조회용 공개':'평가 대상 전달 완료'):s.frozen?'전달 확인 필요':'미전달',
    '평가대상구분':proposalWithdrawal({id:manualProposalId(r.id),session_id:manualSessionId})?'심사 철회 · 평가 제외':d?.outcome==='EXCLUDE'?'중복제안 · 평가 제외':d?.outcome==='INELIGIBLE'||r.number==='206'?'판정불가 · 평가 제외':d?.outcome==='HOLD'?'부서 검토 대상(보류 의견 포함)':d?.outcome==='PASS'?'평가 대상':'미확정',
    ...(proposalWithdrawal({id:manualProposalId(r.id),session_id:manualSessionId}) ? { '행정처리_구분':WITHDRAWAL_LABEL,'행정처리_사유':proposalWithdrawal({id:manualProposalId(r.id),session_id:manualSessionId})!.reason,'행정처리_기록일시':proposalWithdrawal({id:manualProposalId(r.id),session_id:manualSessionId})!.recordedAt } : {}),
    '실행부서':d?.assignedDepartment||r.assignedDepartment||'','출처':source(r),'검수기준버전':s.reviewed?.ruleVersion||'','비교자료버전':manualCorpus.version,
    'AI사전검수(담당자확정전)':manualAIReviews[r.id]?CLASSIFICATIONS[manualAIReviews[r.id].classification]+' / '+OUTCOMES[manualAIReviews[r.id].outcome]+' 의견':'',
    'AI비교제안':manualAIReviews[r.id]?.referenceIds.map(id=>{const ref=manualCorpus.records.find(x=>x.id===id);return ref?`${ref.year}년 / ${ref.number} / ${ref.title}`:id;}).join('\n')||'',
    'AI공통점':manualAIReviews[r.id]?.common||'','AI차별점':manualAIReviews[r.id]?.difference||'','AI검토근거·확인사항':manualAIReviews[r.id]?.reason||'',
  };});
  const history=events.filter(e=>targets.some(r=>r.id===e.targetId)).sort((a,b)=>a.at.localeCompare(b.at)||a.revision-b.revision).map(e=>({
    '게시판번호':manualCorpus.records.find(r=>r.id===e.targetId)?.number||e.targetId,'기록ID':e.id,'이전기록ID':e.previousId||'','차수':e.revision,'처리':e.action,
    '작성자(관리자입력)':e.actor,'처리시각(KST)':kst(e.at),'분류':CLASSIFICATIONS[e.decision.classification],'검수결과':OUTCOMES[e.decision.outcome],
    '공통점':e.decision.common,'차별점':e.decision.difference,'판단근거':e.decision.reason,'실행부서':e.decision.assignedDepartment,
    '비교범위확인':e.decision.scopeConfirmed?'확인':'미확인','검색어·필터':e.decision.searches.join('\n'),'열람제안ID':e.decision.viewedIds.join('\n'),
    '근거제안ID':e.decision.referenceIds.join('\n'),'연결회차':e.sessionId||'','연결제안ID':e.proposalId||'','처리내용':e.message||'','기준버전':e.ruleVersion,'자료버전':e.corpusVersion,
  }));
  const refs=events.filter(e=>e.action==='REVIEW'&&targets.some(r=>r.id===e.targetId)).flatMap(e=>e.decision.referenceIds.map(id=>{const r=manualCorpus.records.find(x=>x.id===id)!;return {
    '대상게시판번호':manualCorpus.records.find(r=>r.id===e.targetId)?.number||e.targetId,'검수기록ID':e.id,'비교제안ID':r.id,'비교연도(원본표기)':r.year,'비교제안번호':r.number,'비교제목':r.title,'제안자':r.author,
    '비교본문':[r.background,r.body,r.effect].filter(Boolean).join('\n\n'),'출처':source(r),'출처확인사항':r.sourceWarning||'',
    '과거심사참고':r.evidence.map(x=>`${x.sheet} ${x.row}행: ${x.result}`).join('\n'),
  };}));
  for(const target of targets) for(const id of manualAIReviews[target.id]?.referenceIds||[]) {
    const r=manualCorpus.records.find(x=>x.id===id);if(!r) continue;
    refs.push({'대상게시판번호':target.number,'검수기록ID':'AI 사전검수 의견 · 담당자 확정 전','비교제안ID':r.id,'비교연도(원본표기)':r.year,'비교제안번호':r.number,'비교제목':r.title,'제안자':r.author,'비교본문':[r.background,r.body,r.effect].filter(Boolean).join('\n\n'),'출처':source(r),'출처확인사항':r.sourceWarning||'','과거심사참고':r.evidence.map(x=>`${x.sheet} ${x.row}행: ${x.result}`).join('\n')});
  }
  for(const [name,rows] of [['관리자_중복검수결과',summary],['관리자_전체검수이력',history],['관리자_비교근거',refs]] as const) {
    const sheet=rows.length?XLSX.utils.json_to_sheet(rows):XLSX.utils.aoa_to_sheet([['기록 없음']]);
    sheet['!cols']=Array.from({length:Math.max(1,Object.keys(rows[0]||{}).length)},()=>({wch:26}));
    if(rows.length) sheet['!autofilter']={ref:sheet['!ref']!};
    XLSX.utils.book_append_sheet(wb,sheet,name);
  }
}
export async function appendManualSheetsForSession(wb:XLSX.WorkBook,session:EvaluationSession,proposals:Proposal[]) {
  let ids=proposals.map(p=>p.id);
  if(!isManualSession(session.id)) {
    if(session.stage!=='STAGE_1') return;
    const links=await getStage0ReviewLinks(session.id);
    if(!links || !isManualSession(links.sourceSessionId)) return;
    ids=ids.map(id=>links.sourceProposalIds[id]);
  }
  const targets=manualCorpus.records.filter(r=>isAdditionalReviewTarget(r)&&ids.includes(manualProposalId(r.id)));
  appendReviewSheets(wb,await getManualEvents(),targets);
}
