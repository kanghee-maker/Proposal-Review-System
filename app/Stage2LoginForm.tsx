'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { KeyRound, X } from 'lucide-react';
import { STAGE2_REVIEWERS } from '@/lib/stage2Reviewers';

export default function Stage2LoginForm() {
  const router = useRouter();
  const [office, setOffice] = useState<string>(STAGE2_REVIEWERS[0].office);
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  async function login(event: FormEvent) {
    event.preventDefault();
    setLoading(true); setError('');
    try {
      const response = await fetch('/api/auth/stage2', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ office, password }) });
      const data = await response.json();
      if (!response.ok || !data.success) { setError(data.message || '로그인을 확인해 주세요.'); return; }
      setPassword('');
      router.push('/stage2'); router.refresh();
    } catch { setError('연결을 확인하고 다시 시도해 주세요.'); }
    finally { setLoading(false); }
  }
  return <>
    <form onSubmit={event => { event.preventDefault(); setPassword(''); setError(''); setOpen(true); }} className="mt-auto grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
      <label className="sr-only" htmlFor="stage2-login-select">2차 심사 처·실·단장 선택</label>
      <select id="stage2-login-select" value={office} onChange={event => setOffice(event.target.value)} className="min-h-11 min-w-0 w-full rounded-xl border border-cyan-300 bg-white px-3 py-2.5 text-sm font-medium text-cyan-900 focus:outline-none focus:ring-2 focus:ring-cyan-500">
        {STAGE2_REVIEWERS.map(reviewer => <option key={reviewer.id} value={reviewer.office}>{reviewer.title}</option>)}
      </select>
      <button type="submit" className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-cyan-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-cyan-700">
        <KeyRound className="h-4 w-4" /><span>평가함 입장</span>
      </button>
    </form>
    {open && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="stage2-auth-title" className="relative w-full max-w-md rounded-2xl border-2 border-cyan-300 bg-white p-6 text-slate-800 shadow-2xl">
        <button type="button" onClick={() => { setOpen(false); setPassword(''); }} aria-label="닫기" className="absolute right-4 top-4 text-slate-400"><X className="h-5 w-5" /></button>
        <h3 id="stage2-auth-title" className="mb-2 pr-6 text-lg font-bold">{office}장 2차 심사 로그인</h3>
        <p className="mb-4 text-sm text-slate-600">관리자가 발급한 2차 전용 비밀번호를 입력해 주세요.</p>
        <form onSubmit={login} className="space-y-4">
          <label className="block text-sm font-semibold">비밀번호
            <input type="password" inputMode="numeric" pattern="[0-9]{4}" minLength={4} maxLength={4} required autoFocus autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} className="mt-2 w-full rounded-xl border border-cyan-300 px-4 py-3 text-lg" />
          </label>
          {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
          <button type="submit" disabled={loading} className="w-full rounded-xl bg-cyan-600 py-3 font-semibold text-white disabled:opacity-50">{loading ? '확인 중...' : '평가함 입장'}</button>
        </form>
      </div>
    </div>}
  </>;
}
