'use client';

import React, { useEffect, useRef, useState } from 'react';
import { BarChart3, RefreshCw, X } from 'lucide-react';
import type { Stage1Progress } from '@/lib/stage1Progress';

const number = (value: number) => value.toLocaleString('ko-KR');
const percentage = (value: number | null) => value === null ? '—' : `${value.toLocaleString('ko-KR', { maximumFractionDigits: 1 })}%`;
function ProgressBar({ value, assigned }: { value: number | null; assigned: number }) {
  return <div className="flex items-center justify-end gap-2">{assigned > 0 && <span className="hidden h-1.5 w-12 shrink-0 rounded-full bg-slate-200 sm:block" aria-hidden="true"><span className="block h-full rounded-full bg-amber-500" style={{ width: `${value ?? 0}%` }} /></span>}<strong className="w-14 shrink-0 text-right tabular-nums text-slate-800">{percentage(value)}</strong></div>;
}
export default function Stage1ProgressDialog({ open, onClose, sessionId, previewData }: { open: boolean; onClose: () => void; sessionId: string; previewData?: Stage1Progress }) {
  const [data, setData] = useState<Stage1Progress | null>(null), [loading, setLoading] = useState(false), [error, setError] = useState(''), [refresh, setRefresh] = useState(0);
  const dialog = useRef<HTMLDivElement>(null), closeButton = useRef<HTMLButtonElement>(null), close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null, overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden'; closeButton.current?.focus();
    return () => { document.body.style.overflow = overflow; if (previous?.isConnected) previous.focus(); };
  }, [open]);
  useEffect(() => {
    if (!open || !sessionId) return;
    const request = new AbortController(); setData(null); setLoading(true); setError('');
    if (previewData) { setData(previewData); setLoading(false); return; }
    fetch(`/api/stage1-progress?session_id=${encodeURIComponent(sessionId)}`, { cache: 'no-store', signal: request.signal }).then(async response => {
      const result = await response.json();
      if (!response.ok || result.session?.id !== sessionId || !Array.isArray(result.judges) || !result.total) throw new Error(result.error || '진행현황을 불러오지 못했습니다.');
      return result as Stage1Progress;
    }).then(result => { if (!request.signal.aborted) setData(result); }).catch(err => { if (!request.signal.aborted) setError(err.message || '진행현황을 불러오지 못했습니다.'); }).finally(() => { if (!request.signal.aborted) setLoading(false); });
    return () => request.abort();
  }, [open, sessionId, refresh, previewData]);
  if (!open) return null;
  return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/40 p-3 sm:p-5" onMouseDown={event => { if (event.target === event.currentTarget) close.current(); }}>
    <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby="stage1-progress-title" className="flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-amber-200 bg-white text-[16px] shadow-2xl" onKeyDown={event => {
      if (event.key === 'Escape') { event.preventDefault(); close.current(); }
      if (event.key !== 'Tab') return;
      const items = Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], [tabindex="0"]') || []).filter(el => el.getClientRects().length), first = items[0], last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }}>
      <header className="flex shrink-0 items-start justify-between gap-3 border-b border-amber-100 bg-amber-50 px-5 py-4">
        <div><h2 id="stage1-progress-title" className="flex flex-wrap items-center gap-2 text-[21px] font-bold text-amber-950"><BarChart3 className="h-5 w-5" /><span>1차 제안심사 진행현황</span></h2><p className="mt-1 text-[14px] text-amber-900">{data?.session.title || '심사위원별 배정·제출 현황'}</p><p className="mt-1 text-[14px] text-slate-600">최종 제출 기준{data?.session.readOnly ? ' · 심사 종료 · 조회 전용' : ''}</p></div>
        <button ref={closeButton} type="button" aria-label="진행현황 닫기" onClick={onClose} className="rounded-lg p-2 text-slate-500 hover:bg-white hover:text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-700"><X className="h-5 w-5" /></button>
      </header>
      <div className="min-h-0 overflow-y-auto px-4 py-4 sm:px-5" aria-busy={loading}>
        {loading ? <p role="status" className="py-12 text-center text-slate-500">진행현황을 불러오는 중…</p> : error ? <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-rose-800">{error}</p> : data ? <>
          <div className="mb-4 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-slate-50 px-2 py-3"><p className="text-[14px] text-slate-500">상정 제안</p><strong className="text-[25px] text-slate-900">{number(data.total.proposals)}<span className="ml-1 text-[14px] font-normal">건</span></strong><p className="text-[13px] text-slate-500">심사위원 {number(data.total.judges)}명</p></div>
            <div className="rounded-xl bg-amber-50 px-2 py-3"><p className="text-[14px] text-amber-800">전체 평가 제출</p><strong className="text-[25px] text-amber-900">{number(data.total.submitted)}<span className="ml-1 text-[14px] font-normal">/ {number(data.total.required)}회</span></strong><p className="text-[13px] text-amber-800">미제출 {number(data.total.pending)}회</p></div>
            <div className="rounded-xl bg-sky-50 px-2 py-3"><p className="text-[14px] text-sky-700">전체 진행률</p><strong className="text-[25px] text-sky-800">{percentage(data.total.percent)}</strong><p className="text-[13px] text-sky-800">전원 제출 완료 {number(data.total.completedProposals)}건</p></div>
          </div>
          <p className="mb-4 text-center text-[14px] leading-6 text-slate-600">제안 {number(data.total.proposals)}건 × 심사위원 {number(data.total.judges)}명 = 전체 평가 <strong className="font-semibold text-slate-800">{number(data.total.required)}회</strong></p>
          <h3 className="mb-2 text-[16px] font-bold text-slate-800">심사위원별 진행현황</h3>
          <div className="overflow-x-auto rounded-xl border border-slate-200"><table className="w-full min-w-[680px] border-collapse text-[15px] leading-5"><caption className="sr-only">심사위원별 배정 및 최종 제출 건수</caption><thead className="bg-slate-50 text-slate-600"><tr><th scope="col" className="px-3 py-2 text-left font-semibold">심사위원</th>{['배정','최종 제출','미완료','진행률'].map(label => <th key={label} scope="col" className="whitespace-nowrap px-3 py-2 text-right font-semibold">{label}</th>)}</tr></thead><tbody>{data.judges.map(judge => <tr key={judge.id} className={`border-t border-slate-100 ${judge.id === data.currentJudgeId ? 'bg-amber-50' : ''}`}><th scope="row" className="whitespace-nowrap px-3 py-2 text-left font-medium text-slate-800"><span className="text-[13px] text-slate-500">[{judge.department}] </span>{judge.title}<span className="ml-1.5 text-[13px] text-slate-500">({judge.maskedName})</span>{judge.id === data.currentJudgeId && <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[12px] font-semibold text-amber-900">내 현황</span>}</th><td className="px-3 py-2 text-right tabular-nums">{number(judge.assigned)}</td><td className="px-3 py-2 text-right font-bold tabular-nums text-emerald-700">{number(judge.completed)}</td><td className="px-3 py-2 text-right tabular-nums text-amber-800">{number(judge.pending)}</td><td className="px-3 py-2"><ProgressBar value={judge.percent} assigned={judge.assigned} /></td></tr>)}</tbody><tfoot className="border-t-2 border-slate-200 bg-slate-50 font-bold"><tr><th scope="row" className="px-3 py-2 text-left">합계</th><td className="px-3 py-2 text-right tabular-nums">{number(data.total.required)}</td><td className="px-3 py-2 text-right tabular-nums text-emerald-700">{number(data.total.submitted)}</td><td className="px-3 py-2 text-right tabular-nums text-amber-800">{number(data.total.pending)}</td><td className="px-3 py-2"><ProgressBar value={data.total.percent} assigned={data.total.required} /></td></tr></tfoot></table></div>
          {!data.judges.length && <p className="mt-3 text-[15px] text-slate-600">등록된 심사위원이 없습니다.</p>}
        </> : null}
      </div>
      <footer className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-white px-5 py-3"><span className="text-[12px] text-slate-500">{data ? `${new Date(data.updatedAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', hour12: false })} 기준` : '현재 선택한 회차 기준'}</span><div className="flex gap-2"><button type="button" disabled={loading} onClick={() => setRefresh(value => value + 1)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-[14px] font-semibold text-slate-600 disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />새로고침</button><button type="button" onClick={onClose} className="rounded-lg bg-amber-700 px-5 py-2 text-[15px] font-bold text-white hover:bg-amber-800">평가함으로</button></div></footer>
    </div>
  </div>;
}
