import { NextResponse } from 'next/server';
import { getAccess, accessDenied } from '@/lib/accessSession';
import { manualCorpus } from '@/lib/manualReviewCorpus';
import { appendManualEvent, getManualEvents, forwardManualTarget, reopenManualTarget } from '@/lib/manualReviewStore';
import { stateFor, validateDecision, isAdditionalReviewTarget, canPublishDecision, canForwardTarget } from '@/lib/manualReview';
import { manualAIReviews } from '@/lib/manualReviewAI';
import { appendReviewSheets } from '@/lib/manualReviewExport';
import organization from '@/data/organization_2026.json';
import * as XLSX from 'xlsx';
export const dynamic='force-dynamic';
export async function GET(req:Request) {
  const access=getAccess();if(access?.role!=='admin') return accessDenied(access);
  try {
    const params=new URL(req.url).searchParams;
    if(params.get('catalog')==='1') return NextResponse.json({corpus:manualCorpus,departments:organization.departments,aiReviews:manualAIReviews},{headers:{'Cache-Control':'private, no-store'}});
    const events=await getManualEvents();
    if(params.get('export')==='1') {
      const wb=XLSX.utils.book_new();appendReviewSheets(wb,events);
      return new Response(XLSX.write(wb,{type:'buffer',bookType:'xlsx',compression:true}),{headers:{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Disposition':'attachment; filename="Additional_Manual_Review.xlsx"','Cache-Control':'private, no-store'}});
    }
    const cutoff=params.get('cutoff')||new Date().toISOString(),cursor=params.get('cursor')||'';
    if(!Number.isFinite(Date.parse(cutoff)))return NextResponse.json({error:'검수 조회 기준 시각 오류'},{status:400});
    const eligible=events.filter(e=>e.id>cursor&&e.at<=cutoff).sort((a,b)=>a.id.localeCompare(b.id));
    const page=eligible.slice(0,50);
    return NextResponse.json({events:page,hasMore:eligible.length>page.length,cursor:page[page.length-1]?.id||cursor,cutoff},{headers:{'Cache-Control':'private, no-store'}});
  } catch(e:any) {return NextResponse.json({error:e.message},{status:503});}
}
export async function POST(req:Request) {
  const access=getAccess();if(access?.role!=='admin') return accessDenied(access);
  try {
    const body=await req.json();
    const target=manualCorpus.records.find(r=>isAdditionalReviewTarget(r)&&r.id===body.targetId);
    if(!target || body.corpusVersion!==manualCorpus.version || !Number.isInteger(body.expectedRevision) || body.expectedRevision<0) return NextResponse.json({error:'대상 제안 또는 자료 버전이 맞지 않습니다. 새로고침해 주세요.'},{status:400});
    if(body.action==='REOPEN') {
      const event=await reopenManualTarget(target.id,body.expectedRevision,body.reason);
      return NextResponse.json({event});
    }
    if(body.action==='FORWARD') {
      const state=stateFor(await getManualEvents(),target.id);
      if(!state.reviewed || !canForwardTarget(target,state.reviewed.decision)) return NextResponse.json({error:'통과·부서 검토 보류·중복제안 기록을 먼저 저장해 주세요. 206번 판정불가 건은 배부하지 않습니다.'},{status:409});
      const error=validateDecision(state.reviewed.decision,target,manualCorpus);
      if(error) return NextResponse.json({error},{status:400});
      const event=await forwardManualTarget(target.id,body.expectedRevision);
      return NextResponse.json({event});
    }
    if(body.action!=='REVIEW') return NextResponse.json({error:'지원하지 않는 처리입니다.'},{status:400});
    const error=validateDecision(body.decision,target,manualCorpus);
    if(error) return NextResponse.json({error},{status:400});
    if(canPublishDecision(body.decision)&&!organization.departments.some(d=>d.name===body.decision.assignedDepartment)) return NextResponse.json({error:'0차 담당 실행부서를 선택해 주세요.'},{status:400});
    const event=await appendManualEvent(target.id,body.expectedRevision,'REVIEW',body.decision);
    return NextResponse.json({event});
  } catch(e:any) {return NextResponse.json({error:e.message||'검수 처리 실패'},{status:409});}
}
