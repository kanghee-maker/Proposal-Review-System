'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
export default function LogoutButton() {
  const router = useRouter();
  const [error, setError] = useState('');
  return <div><button className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm" onClick={async () => {
    try {
      const response = await fetch('/api/auth/stage2', { method: 'DELETE' });
      if (!response.ok) throw new Error();
      router.replace('/'); router.refresh();
    } catch { setError('로그아웃에 실패했습니다. 다시 시도해 주세요.'); }
  }}>로그아웃</button>{error && <p role="alert" className="mt-2 text-sm text-rose-700">{error}</p>}</div>;
}
