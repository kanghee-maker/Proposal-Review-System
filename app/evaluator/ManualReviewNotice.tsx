import React from 'react';
import type { Proposal } from '@/lib/types';

export function ManualReviewNotice({proposal}:{proposal:Proposal}) {
  const review=proposal.manual_review;if(!review)return null;
  const duplicate=review.outcome==='EXCLUDE',held=review.outcome==='HOLD';
  return <section aria-label="담당자 중복검수 근거" className={`rounded-xl border p-4 space-y-3 text-[16px] leading-relaxed ${duplicate?'border-red-300 bg-red-50 text-red-950':'border-sky-200 bg-sky-50 text-sky-950'}`}>
    <h3 className="font-bold text-[19px]">{duplicate?'중복제안 · 평가 제외':held?'유사·중복 여부 부서 검토 요청':'담당자 중복검수 기록'}</h3>
    {duplicate&&<p className="font-semibold">제안 내용과 비교 근거는 조회할 수 있습니다. 평가 입력·수정·임시저장·제출은 할 수 없습니다.</p>}
    {held&&<p className="font-semibold">중복으로 확정한 건이 아닙니다. 아래 유사 제안과 검수 의견을 참고해 0차 부서평가를 진행하고 수용 여부·검토의견을 작성해 주세요.</p>}
    <div><strong>비교 제안</strong><ul className="list-disc pl-5 mt-1 space-y-2">{review.references.map(r=><li key={r.id}><span className="font-semibold">{r.year}년 / {r.number}</span><br/>{r.title}<small className="block text-[13px] opacity-75">출처: {r.source}</small>{r.sourceWarning&&<small className="block text-[13px]">자료 확인사항: {r.sourceWarning}</small>}</li>)}</ul></div>
    <p><strong>공통점: </strong>{review.common||'기록 없음'}</p>
    {review.difference&&<p><strong>차이·추가 확인: </strong>{review.difference}</p>}
    <div><strong>판단 이유</strong><p className="whitespace-pre-wrap mt-1">{review.reason}</p></div>
    <small className="block text-[13px] opacity-75">검수자: {review.actor} · 기록 시각: {new Date(review.reviewed_at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})}</small>
  </section>;
}

export function DuplicateReadOnlyPanel() {
  return <section aria-label="중복제안 조회 전용" className="min-w-0 xl:col-span-5 rounded-2xl border-2 border-red-200 bg-white p-5 space-y-5 self-start">
    <span className="inline-block rounded-full bg-red-100 px-3 py-1 font-bold text-red-900">중복제안 · 조회 전용</span>
    <h3 className="text-xl font-bold text-slate-900">부서 평가 대상에서 제외</h3>
    <p className="text-[17px] leading-relaxed text-slate-700">관리자 중복검수에서 중복제안으로 분류한 건입니다. 제안 원문과 비교 제안, 판단 이유를 확인해 주세요.</p>
    <div className="rounded-xl bg-slate-100 p-4 text-[16px] font-semibold text-slate-700">평가 입력 · 수정 · 임시저장 · 최종 제출 불가</div>
    <p className="text-[15px] text-slate-600">판정에 대한 확인이 필요하면 총괄 관리자에게 문의해 주세요.</p>
  </section>;
}
