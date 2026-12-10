'use client';
import { LockKeyhole } from 'lucide-react';
import { REVIEW_READ_ONLY_MESSAGE } from '@/lib/reviewLock';

export default function ReadOnlyReviewDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/55 p-5">
    <section role="alertdialog" aria-modal="true" aria-labelledby="review-ended-title" aria-describedby="review-ended-description" className="w-full max-w-sm rounded-2xl border border-blue-200 bg-white p-5 text-center shadow-2xl">
      <span className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-blue-50 text-blue-700"><LockKeyhole aria-hidden="true" className="h-5 w-5" /></span>
      <p className="mb-2 text-xs font-bold text-blue-700">심사 종료 · 조회 전용</p>
      <h2 id="review-ended-title" className="text-lg font-bold text-slate-900">기존 심사 결과를 확인하실 수 있습니다</h2>
      <p id="review-ended-description" className="mt-3 text-sm leading-6 text-slate-700">{REVIEW_READ_ONLY_MESSAGE}</p>
      <p className="mt-3 rounded-xl bg-blue-50 px-3 py-2 text-xs leading-5 text-blue-900">제안 내용·첨부자료와 본인의 심사 결과는 계속 확인할 수 있습니다.</p>
      <button type="button" autoFocus onClick={onClose} className="mt-4 min-h-10 w-full rounded-xl bg-blue-700 px-4 py-2 text-sm font-bold text-white hover:bg-blue-800 focus:outline-none focus:ring-4 focus:ring-blue-200">확인 · 조회하기</button>
    </section>
  </div>;
}
