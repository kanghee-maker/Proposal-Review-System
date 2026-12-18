'use client';
import type { Proposal } from '@/lib/types';
import { proposalWithdrawal, WITHDRAWAL_LABEL, WITHDRAWAL_READ_ONLY_MESSAGE } from '@/lib/proposalWithdrawals';

export default function WithdrawalNotice({ proposal }: { proposal: Proposal }) {
  const record = proposalWithdrawal(proposal);
  if (!record) return null;
  return <section role="status" className="min-w-0 xl:col-span-5 rounded-2xl border border-slate-300 bg-slate-50 p-5 sm:p-6 text-slate-700">
    <h3 className="text-lg font-bold text-slate-900">{WITHDRAWAL_LABEL} · 조회 전용</h3>
    <p className="mt-3 text-[15px] leading-relaxed">{record.reason}</p>
    <p className="mt-3 text-[14px] leading-relaxed">{WITHDRAWAL_READ_ONLY_MESSAGE}</p>
    <p className="mt-4 text-[12px] text-slate-500">기록일시: {new Date(record.recordedAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}</p>
  </section>;
}
