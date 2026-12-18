'use client';

import React, { useState, useEffect } from 'react';
import ReadOnlyReviewDialog from '@/app/ReadOnlyReviewDialog';
import { isLockedReviewSession, REVIEW_READ_ONLY_MESSAGE } from '@/lib/reviewLock';
import { RecordingContext } from '@/app/RecordingContext';
import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import { Building2, User, LogOut, CheckCircle, FileText, ExternalLink, Award, Sparkles } from 'lucide-react';

export default function EvaluatorLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const isStage1 = pathname?.startsWith('/evaluator/stage1');
  const isContest = pathname?.startsWith('/evaluator/contest');

  const [deptName, setDeptName] = useState<string>('');
  const [userName, setUserName] = useState<string>('');
  const [authorized, setAuthorized] = useState<boolean>(false);
  const [recording, setRecording] = useState(false);
  const [readOnlyRound, setReadOnlyRound] = useState(false);
  const [readOnlyNoticeOpen, setReadOnlyNoticeOpen] = useState(false);
  const [authIssue, setAuthIssue] = useState<'sign-in' | 'connection' | null>(null);
  const [authAttempt, setAuthAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setAuthorized(false);
    setAuthIssue(null);
    fetch('/api/auth/department', { cache: 'no-store', signal: controller.signal })
      .then(async response => {
        if (controller.signal.aborted) return;
        if (response.status === 401 || response.status === 403) {
          setAuthIssue('sign-in');
          return;
        }
        if (!response.ok) {
          setAuthIssue('connection');
          return;
        }
        const access = await response.json();
        if (controller.signal.aborted) return;
        setRecording(access.role === 'recording');
        if (access.role === 'recording' && !isContest && access.stage === (isStage1 ? 'STAGE_1' : 'STAGE_0')) {
          setDeptName(access.subject);
          setUserName('녹화용 시연');
          localStorage.setItem('gcuc_dept_name', access.subject);
        } else if (access.role === 'admin') {
          setDeptName('총괄 관리자 (미리보기)');
          setUserName('조회 전용 모드');
        } else if (access.role === 'department' && !isStage1 && !isContest) {
          setDeptName(access.department);
          setUserName(`${access.department} 평가자`);
          localStorage.setItem('gcuc_dept_name', access.department);
        } else if (access.role === 'judge' && isStage1) {
          setDeptName(access.judge);
          setUserName(localStorage.getItem('gcuc_user_name') || access.judge);
          localStorage.setItem('gcuc_dept_name', access.judge);
        } else if (access.role === 'contest_judge' && isContest) {
          setDeptName(access.judge);
          setUserName(localStorage.getItem('gcuc_user_name') || access.judge);
          localStorage.setItem('gcuc_dept_name', access.judge);
        } else {
          setAuthIssue('sign-in');
          return;
        }
        setAuthorized(true);
      })
      .catch(() => { if (!controller.signal.aborted) setAuthIssue('connection'); });
    return () => controller.abort();
  }, [isStage1, isContest, authAttempt]);

  useEffect(() => {
    if (!authorized) return;
    const controller = new AbortController();
    setReadOnlyRound(false);
    fetch('/api/sessions', { cache: 'no-store', signal: controller.signal })
      .then(async response => { if (!response.ok) throw new Error(); return response.json(); })
      .then(list => {
        if (controller.signal.aborted || !Array.isArray(list)) return;
        const stage = isContest ? 'CONTEST' : isStage1 ? 'STAGE_1' : 'STAGE_0';
        const rounds = list.filter(session => (session.stage || 'STAGE_0') === stage);
        const locked = rounds.length > 0 && rounds.every(session => isLockedReviewSession(session.id));
        setReadOnlyRound(locked);
        if (locked) {
          let acknowledged = false;
          try { acknowledged = sessionStorage.getItem('gcuc_review_read_only_ack') === '1'; } catch {}
          if (!acknowledged) setReadOnlyNoticeOpen(true);
        }
      }).catch(() => {});
    return () => controller.abort();
  }, [authorized, isStage1, isContest]);

  const handleLogout = async () => {
    const response = await fetch('/api/auth/department', { method: 'DELETE' }).catch(() => null);
    if (!response?.ok) {
      alert('로그아웃에 실패했습니다. 다시 시도해 주세요.');
      return;
    }
    setAuthorized(false);
    localStorage.removeItem('gcuc_admin_auth');
    if (typeof window !== 'undefined') {
      localStorage.removeItem('gcuc_user_role');
      localStorage.removeItem('gcuc_evaluator_stage');
      localStorage.removeItem('gcuc_dept_name');
      localStorage.removeItem('gcuc_judge_dept');
      localStorage.removeItem('gcuc_user_name');
      if (deptName) {
        localStorage.removeItem(`gcuc_dept_auth_${deptName}`);
      }
    }
    router.push('/');
  };

  if (!authorized) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center text-slate-800">
        <div className="text-center">
          {authIssue === 'sign-in' ? (
            <>
              <p role="alert" className="text-sm">심사 화면을 이용하려면 다시 로그인해 주세요.</p>
              <Link href="/" className="mt-3 inline-block rounded-lg bg-slate-800 px-4 py-2 text-sm font-semibold text-white">로그인 화면으로</Link>
            </>
          ) : authIssue === 'connection' ? (
            <>
              <p role="alert" className="text-sm">접속 상태를 확인하지 못했습니다.</p>
              <button type="button" onClick={() => setAuthAttempt(attempt => attempt + 1)}
                className="mt-3 rounded-lg bg-slate-800 px-4 py-2 text-sm font-semibold text-white">다시 시도</button>
            </>
          ) : (
            <>
              <div className={`w-8 h-8 border-2 ${isContest ? 'border-indigo-600' : isStage1 ? 'border-amber-600' : 'border-[#169268]'} border-t-transparent rounded-full animate-spin mx-auto mb-3`} />
              <p className="text-xs text-slate-500 font-medium">인증 확인 중...</p>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f8fafc] flex flex-col text-slate-800">
      {/* 1. GCUC Top Utility Bar (#383a41) */}
      <div className="bg-[#383a41] text-xs text-slate-300 py-1 px-4 sm:px-6 border-b border-[#25262b]">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-2 text-[15px]">
            <span className="bg-[#25262b] text-white px-2 py-0.5 rounded font-bold">GCUC</span>
            <span>
              과천도시공사 제안 평가 시스템 • {isContest ? '우수제안발표대회 심사 (번외)' : isStage1 ? '제안심사 (1차 평가)' : '부서 평가(0차 평가)'}
            </span>
          </div>
          <div className="flex items-center gap-3 text-[15px] text-slate-400">
            <span>2026년 혁신 제안 심사</span>
            <span className="text-slate-600">|</span>
            <a href="https://www.gcuc.or.kr" target="_blank" rel="noreferrer" className="hover:text-white transition flex items-center gap-0.5">
              <span>공사 대표사이트</span>
              <ExternalLink className="w-2.5 h-2.5" />
            </a>
          </div>
        </div>
      </div>

      {/* 2. Main Header (Clean White with GCUC Identity) */}
      <header className="bg-white text-slate-800 shadow-sm border-b border-slate-200 sticky top-0 z-40">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5 sm:gap-3 hover:opacity-90 transition" title="메인 포털(초기 화면)로 이동">
            <div className="flex items-center justify-center">
              <img src="/images/logo.png" alt="과천도시공사 로고" className="h-7 sm:h-8 w-auto object-contain cursor-pointer" />
            </div>
            <div>
              <h1 className="font-extrabold text-base sm:text-lg leading-tight tracking-tight text-slate-900 line-clamp-1">
                제안 평가 시스템{' '}
                {isContest ? (
                  <span className="text-indigo-600">우수제안발표대회</span>
                ) : isStage1 ? (
                  <span className="text-amber-600">1차 제안심사</span>
                ) : (
                  <span className="text-[#169268]">부서 심사</span>
                )}
              </h1>
              <p className={`text-[14px] sm:text-[15px] font-semibold tracking-wide ${isContest ? 'text-indigo-700' : isStage1 ? 'text-amber-700' : 'text-[#169268]'}`}>
                {isContest ? '우수제안발표대회 심사위원 전용 (4인)' : isStage1 ? '1차 제안심사위원회 전용' : '부서 평가(0차 평가) 전용'}
              </p>
            </div>
          </Link>

          <div className="flex items-center gap-2 sm:gap-4 text-xs">
            <div className={`px-3 py-1.5 rounded-xl border flex items-center gap-1.5 sm:gap-2 shadow-sm ${
              isContest ? 'bg-indigo-50/70 border-indigo-200' : isStage1 ? 'bg-amber-50/70 border-amber-200' : 'bg-slate-50 border-slate-200'
            }`}>
              {isContest ? (
                <Sparkles className="w-4 h-4 text-indigo-600 flex-shrink-0" />
              ) : isStage1 ? (
                <Award className="w-4 h-4 text-amber-600 flex-shrink-0" />
              ) : (
                <Building2 className="w-4 h-4 text-[#169268] flex-shrink-0" />
              )}
              <strong className="text-slate-900 text-xs font-bold truncate max-w-[120px] sm:max-w-none">{deptName}</strong>
              <span className="text-slate-300 hidden sm:inline">|</span>
              <span className="text-slate-600 hidden sm:inline">{userName}</span>
            </div>

            <button
              onClick={handleLogout}
              className="flex items-center gap-1 text-slate-600 hover:text-rose-600 bg-slate-50 hover:bg-rose-50 px-3 py-1.5 rounded-lg border border-slate-200 transition font-medium"
              title="로그아웃"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">로그아웃</span>
            </button>
          </div>
        </div>
      </header>

      {/* 3. Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-3 sm:px-6 py-4 sm:py-8">
        {readOnlyRound && <p role="status" className="mb-4 rounded-xl border border-blue-200 bg-blue-50 p-4 text-base font-semibold text-blue-900">심사 종료 · 조회 전용 — {REVIEW_READ_ONLY_MESSAGE}</p>}
        {recording && <p role="status" className="mb-4 rounded-xl border border-violet-200 bg-violet-50 p-3 text-sm font-semibold text-violet-900">녹화 모드 · 입력과 버튼 조작은 시연용이며 실제 점수·의견·제출·이관 기록은 저장되지 않습니다.</p>}
        <RecordingContext.Provider value={recording}>{children}</RecordingContext.Provider>
      </main>

      <ReadOnlyReviewDialog open={readOnlyNoticeOpen} onClose={() => {
        setReadOnlyNoticeOpen(false);
        try { sessionStorage.setItem('gcuc_review_read_only_ack', '1'); } catch {}
        window.dispatchEvent(new Event('gcuc_review_read_only_acknowledged'));
      }} />
      {/* 4. GCUC Official Style Footer */}
      <footer className="w-full mt-auto">
        {/* Footer Bottom Address (#25262b) */}
        <div className="bg-[#25262b] text-[#afafaf] py-5 px-6 text-xs leading-relaxed">
          <div className="max-w-6xl mx-auto flex flex-col md:flex-row items-center justify-between gap-4 text-center md:text-left">
            <div>
              <p className="text-xs">
                (우 13807) 경기도 과천시 통영로 5 과천도시공사 / 5, Tongyeong-ro, Gwacheon-si, Gyeonggi-do, Korea
              </p>
              <p className="text-xs text-slate-400 mt-1">
                TEL : 02-500-1192
              </p>
              <p className="text-[15px] text-slate-500 mt-1.5 font-mono">
                Copyright © Gwacheon City Urban Corporation (GCUC) All rights reserved.
              </p>
            </div>
            <div className="text-right hidden md:block">
              <span className="inline-block px-3 py-1.5 rounded-lg bg-[#383a41] text-slate-300 text-xs border border-slate-700">
                시민과 함께 미래를 여는 혁신 공기업
              </span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
