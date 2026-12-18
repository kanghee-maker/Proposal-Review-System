'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Shield, Users, CheckCircle, Award, ChevronRight, KeyRound, Lock, AlertCircle, X, Check, Building2, ExternalLink, ArrowRight, Sparkles } from 'lucide-react';
import { Department, EvaluationSession, DEFAULT_STAGE1_JUDGES, DEFAULT_CONTEST_JUDGES } from '@/lib/types';
import { canReviewSession } from '@/lib/reviewAccess';
import ReviewRoadmap from './ReviewRoadmap';
import Stage2LoginForm from './Stage2LoginForm';
import Stage1HolidayBadge from './Stage1HolidayBadge';
import HolidayLightCurtain from './HolidayLightCurtain';
import HolidaySnowfall, { HolidaySnowBank } from './HolidaySnowfall';
import HolidayWinterTown from './HolidayWinterTown';

export default function Home() {
  const router = useRouter();
  const [departments, setDepartments] = useState<Department[]>([]);
  const [selectedDept, setSelectedDept] = useState<string>('');
  const [selectedJudge, setSelectedJudge] = useState<string>(DEFAULT_STAGE1_JUDGES[0]?.name || '박종용');
  const [selectedContestJudge, setSelectedContestJudge] = useState<string>(DEFAULT_CONTEST_JUDGES[0]?.name || '사장');
  const [reviewSessions, setReviewSessions] = useState<EvaluationSession[] | null>(null);
  const stage1Active = reviewSessions?.some(session => session.stage === 'STAGE_1' && canReviewSession(session));
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/sessions', { cache: 'no-store', signal: controller.signal })
      .then(response => { if (!response.ok) throw new Error('회차 조회 실패'); return response.json(); })
      .then(data => { if (!controller.signal.aborted && Array.isArray(data)) setReviewSessions(data); })
      .catch(() => { /* Status display never blocks sign-in. */ });
    return () => controller.abort();
  }, []);

  // Modals state
  const [adminDestination, setAdminDestination] = useState('/admin');
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [adminPassword, setAdminPassword] = useState('');
  const [adminError, setAdminError] = useState('');
  const [adminLoading, setAdminLoading] = useState(false);

  const [deptLoginModalOpen, setDeptLoginModalOpen] = useState(false);
  const [deptPassword, setDeptPassword] = useState('');
  const [deptError, setDeptError] = useState('');
  const [deptLoading, setDeptLoading] = useState(false);

  const [stage1LoginModalOpen, setStage1LoginModalOpen] = useState(false);
  const [stage1Password, setStage1Password] = useState('');
  const [stage1Error, setStage1Error] = useState('');
  const [stage1Loading, setStage1Loading] = useState(false);

  const [contestLoginModalOpen, setContestLoginModalOpen] = useState(false);
  const [contestPassword, setContestPassword] = useState('');
  const [contestError, setContestError] = useState('');
  const [contestLoading, setContestLoading] = useState(false);

  useEffect(() => {
    fetch('/api/organization')
      .then(res => res.json())
      .then(data => {
        if (data.departments) {
          setDepartments(data.departments);
          if (data.departments.length > 0) {
            setSelectedDept(data.departments[0].department);
          }
        }
      })
      .catch(err => console.error(err));
  }, []);

  // 1. 관리자 모드 진입 요청 (모달 띄우기)
  const openAdminModal = () => {
    setAdminDestination('/admin');
    setAdminPassword('');
    setAdminError('');
    setAdminModalOpen(true);
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminPassword) {
      setAdminError('비밀번호를 입력해주세요.');
      return;
    }

    setAdminLoading(true);
    setAdminError('');

    try {
      const res = await fetch('/api/auth/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: adminPassword })
      });
      const data = await res.json();

      if (data.success) {
        try { sessionStorage.removeItem('gcuc_review_read_only_ack'); } catch {}
        if (typeof window !== 'undefined') {
          localStorage.setItem('gcuc_user_role', 'ADMIN');
          localStorage.setItem('gcuc_admin_auth', 'true');
          localStorage.removeItem('gcuc_dept_name');
          localStorage.setItem('gcuc_user_name', '총괄 관리자');
        }
        setAdminModalOpen(false);
        router.push(adminDestination);
      } else {
        setAdminError(data.message || '관리자 비밀번호가 일치하지 않습니다.');
      }
    } catch (err: any) {
      setAdminError('인증 통신 오류가 발생했습니다.');
    } finally {
      setAdminLoading(false);
    }
  };

  // 2. 추가제안 부서평가 로그인
  const handleEvaluatorCheck = (e: React.FormEvent) => {
    e.preventDefault();
    setDeptPassword('');
    setDeptError('');
    setDeptLoginModalOpen(true);
  };

  // 0차 부서 로그인 제출
  const handleDeptLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deptPassword) {
      setDeptError('비밀번호를 입력해주세요.');
      return;
    }

    setDeptLoading(true);
    setDeptError('');

    try {
      const res = await fetch('/api/auth/department', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          stage: 'STAGE_0',
          dept: selectedDept,
          password: deptPassword,
          action: 'login'
        })
      });
      const data = await res.json();

      if (data.success) {
        try { sessionStorage.removeItem('gcuc_review_read_only_ack'); } catch {}
        if (data.isTestMode) {
          alert(`[관리자 스페셜 인증]\n${selectedDept} 평가함에 관리자 권한으로 입장합니다.`);
        }
        const name = `${selectedDept} 평가자`;
        if (typeof window !== 'undefined') {
          localStorage.setItem('gcuc_user_role', 'EVALUATOR');
          localStorage.setItem('gcuc_evaluator_stage', 'STAGE_0');
          localStorage.removeItem('gcuc_admin_auth');
          localStorage.setItem('gcuc_dept_name', selectedDept);
          localStorage.setItem(`gcuc_dept_auth_${selectedDept}`, 'true');
          localStorage.setItem('gcuc_user_name', name);
          try { sessionStorage.setItem('gcuc_stage0_progress_login', crypto.randomUUID()); } catch {}
        }
        setDeptLoginModalOpen(false);
        router.push(`/evaluator?dept=${encodeURIComponent(selectedDept)}`);
      } else {
        setDeptError(data.message || '비밀번호가 일치하지 않습니다.');
      }
    } catch (err) {
      setDeptError('인증 통신 오류가 발생했습니다.');
    } finally {
      setDeptLoading(false);
    }
  };

  // 3. 1차 제안심사 평가함 진입 요청
  const handleStage1EvaluatorCheck = (e: React.FormEvent) => {
    e.preventDefault();
    setStage1Password('');
    setStage1Error('');
    setStage1LoginModalOpen(true);
  };

  const selectedJudgeInfo = DEFAULT_STAGE1_JUDGES.find(j => j.name === selectedJudge) || DEFAULT_STAGE1_JUDGES[0];

  // 1차 제안심사 로그인 제출
  const handleStage1LoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stage1Password) {
      setStage1Error('비밀번호를 입력해주세요.');
      return;
    }

    setStage1Loading(true);
    setStage1Error('');

    try {
      const res = await fetch('/api/auth/department', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          stage: 'STAGE_1',
          dept: selectedJudgeInfo.name,
          password: stage1Password,
          action: 'login'
        })
      });
      const data = await res.json();

      if (data.success) {
        try { sessionStorage.removeItem('gcuc_review_read_only_ack'); } catch {}
        if (data.isTestMode) {
          alert(`[관리자 스페셜 인증]\n[${selectedJudgeInfo.dept}] ${selectedJudgeInfo.title} (${selectedJudgeInfo.name}) 1차 심사함에 관리자 권한으로 입장합니다.`);
        }
        const displayTitle = `[${selectedJudgeInfo.dept}] ${selectedJudgeInfo.title} (${selectedJudgeInfo.name})`;
        if (typeof window !== 'undefined') {
          localStorage.setItem('gcuc_user_role', 'EVALUATOR');
          localStorage.setItem('gcuc_evaluator_stage', 'STAGE_1');
          try { sessionStorage.setItem('gcuc_stage1_progress_login', crypto.randomUUID()); } catch {}
          localStorage.removeItem('gcuc_admin_auth');
          localStorage.setItem('gcuc_dept_name', selectedJudgeInfo.name);
          localStorage.setItem('gcuc_judge_dept', selectedJudgeInfo.dept);
          localStorage.setItem(`gcuc_dept_auth_${selectedJudgeInfo.name}`, 'true');
          localStorage.setItem('gcuc_user_name', displayTitle);
        }
        setStage1LoginModalOpen(false);
        router.push(`/evaluator/stage1?judge=${encodeURIComponent(selectedJudgeInfo.name)}`);
      } else {
        setStage1Error(data.message || '비밀번호가 일치하지 않습니다.');
      }
    } catch (err) {
      setStage1Error('인증 통신 오류가 발생했습니다.');
    } finally {
      setStage1Loading(false);
    }
  };

  // 4. 우수제안 발표대회 심사 (번외) 진입 요청
  const handleContestEvaluatorCheck = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedContestJudge) {
      alert('우수제안 발표대회 심사위원을 선택해 주세요.');
      return;
    }
    setContestPassword('');
    setContestError('');
    setContestLoginModalOpen(true);
  };

  const selectedContestJudgeInfo =
    DEFAULT_CONTEST_JUDGES.find(j => j.name === selectedContestJudge) || DEFAULT_CONTEST_JUDGES[0];

  const handleContestLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contestPassword) {
      setContestError('비밀번호를 입력해주세요.');
      return;
    }

    setContestLoading(true);
    setContestError('');

    try {
      const res = await fetch('/api/auth/contest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          judge: selectedContestJudgeInfo.name,
          password: contestPassword
        })
      });
      const data = await res.json();

      if (data.success) {
        try { sessionStorage.removeItem('gcuc_review_read_only_ack'); } catch {}
        if (data.isTestMode) {
          alert(`[관리자 스페셜 인증]\n${selectedContestJudgeInfo.name} 우수제안 발표대회 심사함에 관리자 권한으로 입장합니다.`);
        }
        const displayTitle = `[${selectedContestJudgeInfo.dept}] ${selectedContestJudgeInfo.name}`;
        if (typeof window !== 'undefined') {
          localStorage.setItem('gcuc_user_role', 'EVALUATOR');
          localStorage.setItem('gcuc_evaluator_stage', 'CONTEST');
          localStorage.removeItem('gcuc_admin_auth');
          localStorage.setItem('gcuc_dept_name', selectedContestJudgeInfo.name);
          localStorage.setItem('gcuc_judge_dept', selectedContestJudgeInfo.dept);
          localStorage.setItem(`gcuc_dept_auth_${selectedContestJudgeInfo.name}`, 'true');
          localStorage.setItem('gcuc_user_name', displayTitle);
        }
        setContestLoginModalOpen(false);
        router.push(`/evaluator/contest?judge=${encodeURIComponent(selectedContestJudgeInfo.name)}`);
      } else {
        setContestError(data.message || '비밀번호가 일치하지 않습니다.');
      }
    } catch {
      setContestError('인증 통신 오류가 발생했습니다.');
    } finally {
      setContestLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-white text-slate-800 flex flex-col justify-between">
      <HolidaySnowfall />
      {/* 1. GCUC Top Utility Bar (#383a41) */}
      <div className="bg-[#383a41] text-xs text-slate-300 py-1.5 px-6 border-b border-[#25262b]">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="bg-[#25262b] text-white px-2 py-0.5 rounded text-[15px] font-semibold">GCUC</span>
            <span className="hidden sm:inline text-slate-300 text-[15px]">과천도시공사 제안 평가 관리 포털</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[15px] text-slate-300">
            <span>2026년 혁신 제안 심사 플랫폼</span>
            <span className="text-slate-500">|</span>
            <a href="https://www.gcuc.or.kr" target="_blank" rel="noreferrer" className="hover:text-white transition">공사 홈페이지</a>
          </div>
        </div>
      </div>

      {/* 2. Main Header (Clean White with GCUC Identity) */}
      <header className="border-b border-slate-200 bg-white/95 backdrop-blur sticky top-0 z-40 px-6 py-3.5 shadow-sm">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <div className="shrink-0 flex items-center justify-center">
              <img src="/images/logo.png" alt="과천도시공사 로고" className="h-6 sm:h-8 w-auto object-contain" />
            </div>
            <div>
              <h1 className="font-extrabold text-lg sm:text-xl leading-tight tracking-tight text-slate-900">
                과천도시공사 <span className="text-[#1768d5]">제안 평가 시스템</span>
              </h1>
              <p className="hidden sm:block text-xs text-slate-500 font-medium tracking-wide">
                GWACHEON CITY URBAN CORPORATION PROPOSAL REVIEW PORTAL
              </p>
            </div>
          </div>

        </div>
      </header>

      <HolidayLightCurtain />

      {/* 3. Main Content (Clean White Background) */}
      <main className="max-w-6xl mx-auto w-full px-4 sm:px-6 py-8 sm:py-12 flex-1 flex flex-col justify-center">
        <div className="text-center mb-8">

          <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-slate-900 mb-3 text-balance">
            과천도시공사 <span className="text-[#1768d5]">제안 평가 시스템</span>
          </h2>

        </div>

        <ReviewRoadmap />

        {/* Compact login cards */}
        <div className="mx-auto grid w-full max-w-5xl gap-4 md:grid-cols-4">
          <section aria-labelledby="admin-login-title" className="relative flex flex-col rounded-2xl border border-blue-200 bg-blue-50/60 p-4 sm:p-5 md:col-span-2">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#1768d5]"><Shield className="h-5 w-5" /></span>
              <h3 id="admin-login-title" className="text-lg font-bold text-slate-900">총괄 관리자 로그인</h3>
            </div>
            <p className="mb-4 mt-2 text-sm leading-6 text-slate-600">제안 등록·부서 배정·심사 현황과 결과를 관리합니다.</p>
            <button type="button" onClick={openAdminModal} className="mt-auto flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#1768d5] px-3 py-2.5 text-sm font-semibold text-white transition hover:bg-[#1357b3]">
              <Lock className="h-4 w-4 shrink-0" /><span>관리자 모드로 입장 (비밀번호 입력)</span>
            </button>
          </section>

          <section aria-labelledby="department-login-title" className="relative flex flex-col rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 sm:p-5 md:col-span-2">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700"><Users className="h-5 w-5" /></span>
              <h3 id="department-login-title" className="text-lg font-bold text-emerald-900">0차 부서 평가자 로그인</h3>
            </div>
            <p className="mb-4 mt-2 text-sm leading-6 text-slate-600">배정된 제안의 수용 여부와 검토의견을 작성합니다.</p>
            <form onSubmit={handleEvaluatorCheck} className="mt-auto grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
              <label className="sr-only" htmlFor="department-login-select">담당 부서 선택</label>
              <select id="department-login-select" value={selectedDept} onChange={e => setSelectedDept(e.target.value)} className="min-h-11 min-w-0 w-full rounded-xl border border-emerald-300 bg-white px-3 py-2.5 text-sm text-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-500">
                {departments.map(dept => <option key={dept.code} value={dept.department}>[{dept.office}] {dept.department}</option>)}
              </select>
              <button type="submit" disabled={deptLoading} className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
                <KeyRound className="h-4 w-4" /><span>{deptLoading ? '확인 중...' : '평가함 입장'}</span>
              </button>
            </form>
          </section>

          <section aria-labelledby="stage1-login-title" className="relative flex flex-col rounded-2xl border border-amber-200 bg-amber-50/60 p-4 sm:p-5 md:col-span-2">
            {stage1Active && <Stage1HolidayBadge />}
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700"><Award className="h-5 w-5" /></span>
              <h3 id="stage1-login-title" className="text-lg font-bold text-slate-900">1차 제안심사 평가자 로그인</h3>
            </div>
            <p className="mb-4 mt-2 text-sm leading-6 text-slate-600">0차 검토를 통과한 제안의 점수와 심사의견을 작성합니다.</p>
            <form onSubmit={handleStage1EvaluatorCheck} className="mt-auto grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
              <label className="sr-only" htmlFor="stage1-login-select">1차 심사위원 선택</label>
              <select id="stage1-login-select" value={selectedJudge} onChange={e => setSelectedJudge(e.target.value)} className="min-h-11 min-w-0 w-full rounded-xl border border-amber-300 bg-white pl-2 pr-6 py-2.5 text-[16px] font-medium text-amber-900 focus:outline-none focus:ring-2 focus:ring-amber-500">
                {DEFAULT_STAGE1_JUDGES.map(judge => <option key={judge.id} value={judge.name}>[{judge.dept}] {judge.title}</option>)}
              </select>
              <button type="submit" aria-label="1차 평가함 입장" disabled={stage1Loading} className="flex min-h-11 items-center justify-center gap-1 rounded-xl bg-amber-600 px-2 py-2.5 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-50">
                <KeyRound className="h-4 w-4" /><span>{stage1Loading ? '확인 중...' : '평가함 입장'}</span>
              </button>
            </form>
          </section>

          <section aria-labelledby="stage2-login-title" className="relative flex flex-col rounded-2xl border border-cyan-200 bg-cyan-50/60 p-4 sm:p-5 md:col-span-2">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-cyan-100 text-cyan-700"><CheckCircle className="h-5 w-5" /></span>
              <h3 id="stage2-login-title" className="text-lg font-bold text-slate-900">2차 제안심사 평가자 로그인</h3>
            </div>
            <p className="mb-4 mt-2 text-sm leading-6 text-slate-600">1차 심사결과를 바탕으로 최종 심사합니다.</p>
            <Stage2LoginForm />
          </section>

          <section aria-labelledby="contest-login-title" className="relative flex flex-col rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4 sm:p-5 md:col-span-2 md:col-start-2">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700"><Sparkles className="h-5 w-5" /></span>
              <h3 id="contest-login-title" className="text-lg font-bold text-slate-900">우수제안 발표대회 심사 로그인</h3>
            </div>
            <p className="mb-4 mt-2 text-sm leading-6 text-slate-600">처·실·단 대표 제안을 항목별로 채점합니다.</p>
            <form onSubmit={handleContestEvaluatorCheck} className="mt-auto grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
              <label className="sr-only" htmlFor="contest-login-select">우수제안 발표대회 심사위원 선택</label>
              <select id="contest-login-select" value={selectedContestJudge} onChange={e => setSelectedContestJudge(e.target.value)} className="min-h-11 min-w-0 w-full rounded-xl border border-indigo-300 bg-white px-3 py-2.5 text-sm text-indigo-900 focus:outline-none focus:ring-2 focus:ring-indigo-500">
                {DEFAULT_CONTEST_JUDGES.map(judge => <option key={judge.id} value={judge.name}>{judge.name} ({judge.dept})</option>)}
              </select>
              <button type="submit" disabled={contestLoading} className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">
                <KeyRound className="h-4 w-4" /><span>{contestLoading ? '확인 중...' : '심사함 입장'}</span>
              </button>
            </form>
          </section>
        </div>
      </main>

      {/* 4. GCUC Official Style Footer */}
      <footer className="w-full mt-auto">
        <HolidayWinterTown />
        {/* Footer Bottom Address (#25262b) */}
        <div className="bg-[#25262b] text-[#afafaf] py-5 px-6 text-xs leading-relaxed">
          <div className="max-w-6xl mx-auto flex flex-col md:flex-row items-center justify-between gap-4 text-center md:text-left">
            <div>
              <p className="text-xs">
                (우 13807) 경기도 과천시 통영로 5 과천도시공사 / 5, Tongyeong-ro, Gwacheon-si, Gyeonggi-do, Korea
              </p>
              <p className="text-xs text-slate-400 mt-1">
                TEL: 02-500-1192 (총무행정부)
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
        <HolidaySnowBank />
      </footer>

      {/* --- 모달 1: 관리자 비밀번호 입력 (Clean White Modal) --- */}
      {adminModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 w-full max-w-md rounded-2xl shadow-2xl p-6 relative text-slate-800">
            <button
              onClick={() => setAdminModalOpen(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 p-1 rounded-lg"
            >
              <X className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#1768d5] flex items-center justify-center">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900">총괄 관리자 비밀번호 확인</h3>
                <p className="text-xs text-slate-500">관리자 모드 접근을 위해 비밀번호를 입력해주세요.</p>
              </div>
            </div>

            <form onSubmit={handleAdminSubmit} className="space-y-4 mt-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  비밀번호 입력
                </label>
                <input
                  type="password"
                  autoFocus
                  placeholder="관리자 비밀번호를 입력하세요"
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 text-slate-900 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#1768d5]"
                />
              </div>

              {adminError && (
                <div className="flex items-center gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  <span>{adminError}</span>
                </div>
              )}

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAdminModalOpen(false)}
                  className="w-1/3 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 transition"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={adminLoading}
                  className="w-2/3 py-2.5 rounded-xl bg-[#1768d5] hover:bg-[#1357b3] text-xs font-semibold text-white shadow-lg shadow-blue-500/20 transition disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>{adminLoading ? '인증 확인 중...' : '관리자 입장'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deptLoginModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white border-2 border-emerald-300 w-full max-w-md rounded-2xl shadow-2xl p-6 relative text-slate-800">
            <button onClick={() => setDeptLoginModalOpen(false)} aria-label="닫기" className="absolute top-4 right-4 text-slate-400"><X className="w-5 h-5" /></button>
            <h3 className="text-lg font-bold mb-2">{selectedDept} 0차 부서평가 로그인</h3>
            <p className="text-sm text-slate-600 mb-4">선택한 부서의 비밀번호를 입력해 주세요.</p>
            <form onSubmit={handleDeptLoginSubmit} className="space-y-4">
              <label className="block text-sm font-semibold">평가자 비밀번호
                <input type="password" autoFocus value={deptPassword} onChange={e => setDeptPassword(e.target.value)} className="mt-2 w-full rounded-xl border border-emerald-300 px-4 py-3" autoComplete="current-password" />
              </label>
              {deptError && <p role="alert" className="text-sm text-rose-700">{deptError}</p>}
              <button type="submit" disabled={deptLoading} className="w-full rounded-xl bg-emerald-600 py-3 font-semibold text-white disabled:opacity-50">{deptLoading ? '확인 중...' : '평가함 입장'}</button>
            </form>
          </div>
        </div>
      )}

      {/* --- 모달 3: 1차 제안심사 평가자 비밀번호 로그인 (주황색 계열 모달) --- */}
      {stage1LoginModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white border-2 border-amber-300 w-full max-w-md rounded-2xl shadow-2xl p-6 relative text-slate-800">
            <button
              onClick={() => setStage1LoginModalOpen(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 p-1 rounded-lg"
            >
              <X className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center">
                <Award className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  [{selectedJudgeInfo.dept}] {selectedJudgeInfo.title} 위원 인증
                </h3>
                <p className="text-xs text-slate-500">심사위원 비밀번호를 입력해 주세요.</p>
              </div>
            </div>

            <form onSubmit={handleStage1LoginSubmit} className="space-y-4 mt-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  평가자 비밀번호
                </label>
                <input
                  type="password"
                  autoFocus
                  placeholder="비밀번호(4자리)를 입력하세요"
                  value={stage1Password}
                  onChange={(e) => setStage1Password(e.target.value)}
                  className="w-full bg-amber-50/30 border border-amber-300 text-slate-900 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              {stage1Error && (
                <div className="flex items-center gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  <span>{stage1Error}</span>
                </div>
              )}

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setStage1LoginModalOpen(false)}
                  className="w-1/3 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 transition"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={stage1Loading}
                  className="w-2/3 py-2.5 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-xs font-semibold text-white shadow-lg shadow-amber-600/20 transition disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>{stage1Loading ? '확인 중...' : '평가함 입장'}</span>
                </button>
              </div>

              <div className="mt-3 p-3 rounded-xl bg-amber-50/60 border border-amber-200 text-[15px] text-slate-600 leading-relaxed">
                추가제안 회차에서 심사할 수 있습니다. 기존 마감 회차는 조회만 가능합니다.
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --- 모달 4: 우수제안 발표대회 심사위원 비밀번호 로그인 (보라/인디고 계열 모달) --- */}
      {contestLoginModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white border-2 border-indigo-300 w-full max-w-md rounded-2xl shadow-2xl p-6 relative text-slate-800">
            <button
              onClick={() => setContestLoginModalOpen(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 p-1 rounded-lg"
            >
              <X className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-200 flex items-center justify-center">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  {selectedContestJudgeInfo.name} 심사위원 인증
                </h3>
                <p className="text-xs text-slate-500">우수제안 발표대회 심사함에 접근하려면 비밀번호를 입력해주세요.</p>
              </div>
            </div>

            <form onSubmit={handleContestLoginSubmit} className="space-y-4 mt-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  심사위원 비밀번호
                </label>
                <input
                  type="password"
                  autoFocus
                  placeholder="비밀번호(4자리)를 입력하세요"
                  value={contestPassword}
                  onChange={(e) => setContestPassword(e.target.value)}
                  className="w-full bg-indigo-50/30 border border-indigo-300 text-slate-900 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              {contestError && (
                <div className="flex items-center gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  <span>{contestError}</span>
                </div>
              )}

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setContestLoginModalOpen(false)}
                  className="w-1/3 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 transition"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={contestLoading}
                  className="w-2/3 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-xs font-semibold text-white shadow-lg shadow-indigo-600/20 transition disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>{contestLoading ? '확인 중...' : '우수제안 발표대회 심사함 입장'}</span>
                </button>
              </div>

              <div className="mt-3 p-3 rounded-xl bg-indigo-50/60 border border-indigo-200 text-[15px] text-slate-600 leading-relaxed">
                * <strong className="text-indigo-700 font-bold">관리자(총무행정부 우세림) - 1192(내선번호)</strong>가 발급한 심사위원 비밀번호를 입력해주세요. (관리자 비밀번호로도 미리보기 입장 가능)
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
