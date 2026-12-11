import React from 'react';
import type { Proposal } from '@/lib/types';

export function ManualReviewNotice({proposal}:{proposal:Proposal}) {
  const review=proposal.manual_review;if(!review)return null;
  const duplicate=review.outcome==='EXCLUDE',held=review.outcome==='HOLD';
  // Keep the complete saved rationale below; only its first paragraph is promoted to the summary.
  const summary=review.reason.split(/\r?\n/).find(line=>line.trim())?.replace(/^AI 사전검수 의견:\s*/,'') || '검수 상세 기록 확인';
  return <section aria-label="담당자 중복검수 근거" className={`rounded-xl border p-4 space-y-3 text-[16px] leading-relaxed ${duplicate?'border-red-300 bg-red-50 text-red-950':held?'border-amber-200 bg-amber-50 text-amber-950':'border-sky-200 bg-sky-50 text-sky-950'}`}>
    <div className="flex items-center justify-between gap-3 flex-wrap"><h3 className="font-bold text-[18px]">중복검수</h3><span className="rounded-full border border-current/20 bg-white/70 px-2.5 py-0.5 text-[14px] font-semibold">{duplicate?'중복 · 평가 제외':held?'부서 확인 필요':'검수 통과'}</span></div>
    {duplicate&&<p className="font-semibold">근거 조회만 가능 · 평가·저장·제출 불가</p>}
    {held&&<p className="font-semibold">중복 확정 아님 · 유사 여부를 확인해 부서평가 진행</p>}
    {review.references.length>0&&<div><strong className="text-[14px]">비교 제안</strong><ul className="mt-1 space-y-1.5">{review.references.map(r=><li key={r.id}><span className="mr-2 inline-block text-[14px] font-semibold opacity-75">{r.year}년 #{r.number}</span>{r.title}</li>)}</ul></div>}
    <p><strong>검수 의견: </strong>{summary}</p>
    <details className="border-t border-current/10 pt-2">
      <summary className="cursor-pointer text-[14px] font-semibold">검수 상세 기록</summary>
      <div className="mt-3 space-y-3 text-[15px]">
        <p><strong>공통점: </strong>{review.common||'기록 없음'}</p>
        {review.difference&&<p><strong>차이·추가 확인: </strong>{review.difference}</p>}
        <div><strong>판단 이유 원문</strong><p className="whitespace-pre-wrap mt-1">{review.reason}</p></div>
        {review.references.length>0&&<div><strong>비교 자료 출처</strong><ul className="mt-1 space-y-2">{review.references.map(r=><li key={r.id}><span className="font-semibold">{r.year}년 #{r.number} · {r.title}</span><span className="block">{r.source}</span>{r.sourceWarning&&<span className="block">자료 확인사항: {r.sourceWarning}</span>}</li>)}</ul></div>}
        <p className="text-[13px] opacity-75">검수자: {review.actor} · 기록 시각: {new Date(review.reviewed_at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})}</p>
      </div>
    </details>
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
