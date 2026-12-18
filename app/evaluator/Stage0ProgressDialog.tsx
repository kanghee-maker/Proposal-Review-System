'use client';

import React, { useEffect, useRef, useState } from 'react';
import { BarChart3, RefreshCw, X } from 'lucide-react';
import type { ProgressCounts, Stage0Progress } from '@/lib/stage0Progress';

const percentage = (value: number | null) => value === null ? '—' : `${value.toLocaleString('ko-KR', { maximumFractionDigits: 1 })}%`;

function CountCells({ row, compact = false }: { row: ProgressCounts; compact?: boolean }) {
  const spacing = compact ? 'px-3 py-1.5' : 'px-3 py-2.5';
  return <><td className={`${spacing} text-right tabular-nums`}>{row.assigned}</td><td className={`${spacing} text-right tabular-nums font-bold text-emerald-700`}>{row.completed}</td><td className={`${spacing} text-right tabular-nums text-amber-800`}>{row.pending}</td><td className={`${spacing} text-right tabular-nums text-slate-500`}><span className="whitespace-nowrap" title={`중복 ${row.readOnly - (row.withdrawn || 0)}건 · 심사 철회 ${row.withdrawn || 0}건`}>{row.readOnly || '—'}{Boolean(row.withdrawn) && <small className="ml-1 text-[12px]">(철회 {row.withdrawn})</small>}</span></td><td className={`${spacing} text-right`}><div className="flex items-center justify-end gap-2">{row.eligible > 0 && <span className="hidden sm:block h-1.5 w-12 shrink-0 rounded-full bg-slate-200" aria-hidden="true"><span className="block h-full rounded-full bg-emerald-500" style={{ width: `${row.percent ?? 0}%` }} /></span>}<strong className="w-14 shrink-0 text-right tabular-nums text-slate-800">{row.eligible > 0 ? percentage(row.percent) : '—'}</strong></div></td></>;
}

export default function Stage0ProgressDialog({ open, onClose, sessionId, department, previewData }: {
  open: boolean; onClose: () => void; sessionId: string; department: string; previewData?: Stage0Progress;
}) {
  const [data, setData] = useState<Stage0Progress | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const dialog = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const close = useRef(onClose); close.current = onClose;

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden'; closeButton.current?.focus();
    return () => { document.body.style.overflow = overflow; if (previous?.isConnected) previous.focus(); };
  }, [open]);

  useEffect(() => {
    if (!open || !sessionId) return;
    const request = new AbortController();
    setData(null); setLoading(true); setError('');
    if (previewData) { setData(previewData); setLoading(false); return; }
    fetch(`/api/stage0-progress?session_id=${encodeURIComponent(sessionId)}`, { cache: 'no-store', signal: request.signal })
      .then(async response => {
        const result = await response.json();
        if (!response.ok || result.session?.id !== sessionId || !Array.isArray(result.offices)) throw new Error(result.error || '진행현황을 불러오지 못했습니다.');
        return result as Stage0Progress;
      })
      .then(result => { if (!request.signal.aborted) setData(result); })
      .catch(err => { if (!request.signal.aborted) setError(err.message || '진행현황을 불러오지 못했습니다.'); })
      .finally(() => { if (!request.signal.aborted) setLoading(false); });
    return () => request.abort();
  }, [open, sessionId, refresh, previewData]);

  if (!open) return null;
  const receptionPeriod = sessionId.startsWith('session-manual-additional-20261211-') ? '(10.24.부터 11.30.까지 접수건)' : '';
  return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/40 p-3 sm:p-5" onMouseDown={event => { if (event.target === event.currentTarget) close.current(); }}>
    <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby="stage0-progress-title" className="flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-emerald-200 bg-white shadow-2xl text-[16px]" onKeyDown={event => {
      if (event.key === 'Escape') { event.preventDefault(); close.current(); }
      if (event.key !== 'Tab') return;
      const items = Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled), summary, a[href], [tabindex="0"]') || []).filter(el => el.getClientRects().length);
      const first = items[0], last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }}>
      <header className="flex shrink-0 items-start justify-between gap-3 border-b border-emerald-100 bg-emerald-50 px-5 py-4">
        <div><h2 id="stage0-progress-title" className="flex flex-wrap items-center gap-2 text-[21px] font-bold text-emerald-950"><BarChart3 className="h-5 w-5" /><span>0차 부서평가 진행현황</span>{receptionPeriod && <span className="text-[15px] font-semibold">{receptionPeriod}</span>}</h2><p className="mt-1 text-[14px] text-emerald-800">{data?.session.title || '부서별 배부·제출 현황'}</p></div>
        <button ref={closeButton} type="button" aria-label="진행현황 닫기" onClick={onClose} className="rounded-lg p-2 text-slate-500 hover:bg-white hover:text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-700"><X className="h-5 w-5" /></button>
      </header>
      {receptionPeriod && <div role="note" aria-label="평가기한" className="shrink-0 border-b border-amber-200 bg-amber-50 px-5 py-3"><p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[19px] font-bold leading-relaxed text-amber-950"><span className="rounded-md bg-amber-200 px-2.5 py-0.5 text-[15px] text-amber-900">평가기한</span><span>2026. 12. 17.(목)까지</span>{data?.additionalProposals && <span role="status" aria-label="추가 제안 안내" className="rounded-lg border border-sky-200 bg-sky-100 px-3 py-1 text-[15px] font-bold text-sky-900">추가제안 {data.additionalProposals.count}건 ({data.additionalProposals.boardNumbers.join('·')}번)</span>}</p></div>}
      <div className="min-h-0 overflow-y-auto px-4 py-4 sm:px-5" aria-busy={loading}>
        {loading ? <p role="status" className="py-12 text-center text-slate-500">진행현황을 불러오는 중…</p> : error ? <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-rose-800">{error}</p> : data ? <>
          <div className="mb-4 grid grid-cols-3 gap-2 text-center"><div className="rounded-xl bg-slate-50 px-2 py-3"><p className="text-[14px] text-slate-500">전체 배부</p><strong className="text-[25px] text-slate-900">{data.total.assigned}<span className="ml-1 text-[14px] font-normal">건</span></strong></div><div className="rounded-xl bg-emerald-50 px-2 py-3"><p className="text-[14px] text-emerald-700">제출 완료</p><strong className="text-[25px] text-emerald-800">{data.total.completed}<span className="ml-1 text-[14px] font-normal">건</span></strong></div><div className="rounded-xl bg-sky-50 px-2 py-3"><p className="text-[14px] text-sky-700">전체 진행률</p><strong className="text-[25px] text-sky-800">{percentage(data.total.percent)}</strong></div></div>
          <div className="overflow-x-auto rounded-xl border border-slate-200"><table className="w-full min-w-[590px] border-collapse text-[15px] leading-5"><caption className="sr-only">처·실·단별 0차 평가 배부 및 최종 제출 현황</caption><thead className="bg-slate-50 text-slate-600"><tr><th scope="col" className="px-3 py-1.5 text-left font-semibold">처·실·단</th>{['배부','완료','미완료','평가 제외','진행률'].map(text => <th key={text} scope="col" className="whitespace-nowrap px-3 py-1.5 text-right font-semibold">{text}</th>)}</tr></thead><tbody>{data.offices.map(office => {
            const mine = office.departments.some(row => row.department === department);
            return <tr key={office.office} className={`border-t border-slate-100 ${mine ? 'bg-emerald-50/60' : ''}`}><th scope="row" className="px-3 py-1.5 text-left font-medium text-slate-800">{office.office}{mine && <span className="ml-1.5 whitespace-nowrap rounded bg-emerald-100 px-1.5 py-0.5 text-[12px] font-semibold text-emerald-800">내 부서</span>}</th><CountCells row={office} compact /></tr>;
          })}</tbody><tfoot className="border-t-2 border-slate-200 bg-slate-50 font-bold"><tr><th scope="row" className="px-3 py-1.5 text-left">합계</th><CountCells row={data.total} compact /></tr></tfoot></table></div>
          <section aria-labelledby="stage0-department-progress-title" className="mt-3 border-t border-slate-100 pt-3"><h3 id="stage0-department-progress-title" className="text-[16px] font-bold text-slate-800">부별 상세현황</h3><div className="mt-2 overflow-x-auto rounded-xl border border-slate-200"><table className="w-full min-w-[590px] text-[14px]"><caption className="sr-only">실제 평가 담당 부서별 진행현황</caption><thead className="bg-slate-50"><tr><th scope="col" className="px-3 py-2 text-left">담당 부서</th>{['배부','완료','미완료','평가 제외','진행률'].map(text => <th key={text} scope="col" className="px-3 py-2 text-right whitespace-nowrap">{text}</th>)}</tr></thead><tbody>{data.offices.flatMap(office => office.departments.map(row => <tr key={`${office.office}:${row.department}`} className={`border-t border-slate-100 ${row.department === department ? 'bg-emerald-50' : ''}`}><th scope="row" className="whitespace-nowrap px-3 py-2 text-left font-medium"><span className="mr-1.5 text-[12px] text-slate-500">{office.office} ·</span>{row.department}</th><CountCells row={row} /></tr>))}</tbody></table></div></section>
        </> : null}
      </div>
      <footer className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-white px-5 py-3"><span className="text-[12px] text-slate-500">{data ? `${new Date(data.updatedAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', hour12: false })} 기준` : '현재 선택한 회차 기준'}</span><div className="flex gap-2"><button type="button" disabled={loading} onClick={() => setRefresh(value => value + 1)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-[14px] font-semibold text-slate-600 disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />새로고침</button><button type="button" onClick={onClose} className="rounded-lg bg-emerald-700 px-5 py-2 text-[15px] font-bold text-white hover:bg-emerald-800">평가함으로</button></div></footer>
    </div>
  </div>;
}
