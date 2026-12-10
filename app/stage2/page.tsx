import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getStage2Access } from '@/lib/accessSession';
import { STAGE2_REVIEWERS } from '@/lib/stage2Reviewers';
import LogoutButton from './LogoutButton';

export const dynamic = 'force-dynamic';
export default function Stage2Page() {
  const access = getStage2Access();
  const reviewer = STAGE2_REVIEWERS.find(candidate => candidate.office === access?.office);
  if (!access || !reviewer) redirect('/');
  return <main className="mx-auto max-w-5xl space-y-6 px-5 py-8 text-slate-900">
    <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-cyan-200 bg-cyan-50 p-6">
      <div><p className="text-sm font-semibold text-cyan-800">과천도시공사 제안 평가 시스템</p><h1 className="mt-1 text-2xl font-bold">2차 제안심사 평가함</h1><p className="mt-2 text-lg">{reviewer.title}</p></div><LogoutButton />
    </header>
    <section className="rounded-2xl border border-slate-200 bg-white p-8">
      <h2 className="text-xl font-bold">2차 심사 준비 중</h2>
      <p className="mt-3 text-lg leading-8 text-slate-600">2차 심사 대상과 평가 기준을 설정한 뒤 심사를 진행합니다.</p>
      <p className="mt-2 text-base text-slate-600">문의: 총무행정부 1192</p>
    </section>
    <Link href="/" className="inline-block text-sm font-semibold text-cyan-800">첫 화면으로</Link>
  </main>;
}
