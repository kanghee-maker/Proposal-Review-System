'use client';

import React, { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Sparkles, ChevronRight, Layers } from 'lucide-react';
import {
  Proposal,
  EvaluationSession,
  CommitteeScore,
  DEFAULT_CONTEST_JUDGES,
  scoreToContestGrade
} from '@/lib/types';
import GradeCriteria from './GradeCriteria';

function formatGradeBadge(label: string, score: number, grade?: string | null) {
  const g = grade || scoreToContestGrade(score);
  return g ? `${label} ${g}(${score}점)` : `${label} 미선택`;
}

function ContestEvaluatorDashboardContent() {
  const searchParams = useSearchParams();
  const [judgeName, setJudgeName] = useState<string>('');
  const [judgeDept, setJudgeDept] = useState<string>('');
  const [sessions, setSessions] = useState<EvaluationSession[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<string>('');
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [myScoresMap, setMyScoresMap] = useState<Map<string, CommitteeScore>>(new Map());
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState('');
  const [unsubmittingId, setUnsubmittingId] = useState<string>('');
  const [resettingId, setResettingId] = useState<string>('');

  // 1. 우수제안발표대회(CONTEST) 회차 로드 (없으면 자동 생성 보장)
  useEffect(() => {
    fetch(`/api/contest/session?_t=${Date.now()}`, { cache: 'no-store' })
      .then(res => {
        if (!res.ok) throw new Error('심사 회차 조회 실패');
        return res.json();
      })
      .then((sessionList: EvaluationSession[]) => {
        const contestSessions = Array.isArray(sessionList) ? sessionList : [];
        setSessions(contestSessions);

        if (contestSessions.length === 0) {
          setSelectedSessionId('');
          setProposals([]);
          setLoading(false);
          return;
        }

        const urlSessionId = searchParams.get('session_id');
        let initialId = urlSessionId || '';

        if (!initialId && typeof window !== 'undefined') {
          initialId = localStorage.getItem('gcuc_active_contest_session_id') || '';
        }

        if (!initialId || !contestSessions.some(s => s.id === initialId)) {
          initialId = contestSessions[0]?.id || '';
        }

        setSelectedSessionId(initialId);
        if (initialId && typeof window !== 'undefined') {
          localStorage.setItem('gcuc_active_contest_session_id', initialId);
        }
      })
      .catch(err => {
        console.error(err);
        setLoadError('우수제안발표대회 심사 회차를 불러오지 못했습니다.');
        setLoading(false);
      });
  }, [searchParams]);

  // 2. 심사위원 정보 및 발표대회 대상 제안 / 내 채점 내역 로드
  useEffect(() => {
    const controller = new AbortController();
    let jName = searchParams.get('judge') || '';
    if (!jName && typeof window !== 'undefined') {
      jName = localStorage.getItem('gcuc_dept_name') || DEFAULT_CONTEST_JUDGES[0]?.name || '사장';
    }
    const matched = DEFAULT_CONTEST_JUDGES.find(j => j.name === jName);
    setJudgeName(jName);
    setJudgeDept(matched ? matched.dept : (typeof window !== 'undefined' ? localStorage.getItem('gcuc_judge_dept') || '' : ''));

    if (jName && selectedSessionId) {
      setLoading(true);
      setLoadError('');
      const requestOptions = { cache: 'no-store' as const, signal: controller.signal };
      Promise.all([
        fetch(`/api/proposals?session_id=${encodeURIComponent(selectedSessionId)}`, requestOptions),
        fetch(`/api/contest/scores?session_id=${encodeURIComponent(selectedSessionId)}&include_draft=1`, requestOptions)
      ])
        .then(async ([proposalsResponse, scoresResponse]) => {
          if (!proposalsResponse.ok || !scoresResponse.ok) throw new Error('제안 또는 점수 조회 실패');
          const [pList, sList] = await Promise.all([proposalsResponse.json(), scoresResponse.json()]);
          if (controller.signal.aborted) return;
          const sorted = Array.isArray(pList) ? [...pList].sort((a, b) => (a.seq_no || 0) - (b.seq_no || 0)) : [];
          setProposals(sorted);
          const scoreMap = new Map<string, CommitteeScore>();
          if (Array.isArray(sList)) {
            sList.forEach((sc: CommitteeScore) => {
              if (sc.judge_name === jName) {
                const prev = scoreMap.get(sc.proposal_id);
                if (!prev || (!sc.is_draft && prev.is_draft) || Date.parse(sc.submitted_at || '') >= Date.parse(prev.submitted_at || '')) {
                  scoreMap.set(sc.proposal_id, sc);
                }
              }
            });
          }
          setMyScoresMap(scoreMap);
          setLoading(false);
        })
        .catch(err => {
          if (controller.signal.aborted) return;
          console.error(err);
          setLoadError('발표대회 대상 제안 또는 채점 내역을 불러오지 못했습니다.');
          setLoading(false);
        });
    } else {
      setLoading(false);
    }
    return () => controller.abort();
  }, [searchParams, selectedSessionId]);

  const completedCount = proposals.filter(p => {
    const sc = myScoresMap.get(p.id);
    return Boolean(sc && !sc.is_draft);
  }).length;
  const draftCount = proposals.filter(p => {
    const sc = myScoresMap.get(p.id);
    return Boolean(sc && sc.is_draft);
  }).length;
  const pendingCount = proposals.length - completedCount;

  const handleCancelSubmission = async (proposalId: string) => {
    if (!selectedSessionId || !proposalId) return;
    if (!window.confirm('제출 완료 상태를 취소하고 임시저장(작성중) 상태로 되돌리시겠습니까?\n(선택하신 등급과 의견은 그대로 유지됩니다.)')) {
      return;
    }
    setUnsubmittingId(proposalId);
    try {
      const res = await fetch('/api/contest/scores', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'unsubmit',
          session_id: selectedSessionId,
          proposal_id: proposalId,
          judge_name: judgeName
        })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setMyScoresMap(prev => {
          const next = new Map(prev);
          const existing = next.get(proposalId);
          if (existing) {
            next.set(proposalId, { ...existing, is_draft: true });
          }
          return next;
        });
      } else {
        alert(data.error || '제출 취소 처리에 실패했습니다.');
      }
    } catch {
      alert('서버 통신 중 오류가 발생했습니다.');
    } finally {
      setUnsubmittingId('');
    }
  };

  const handleResetScore = async (proposalId: string) => {
    if (!selectedSessionId || !proposalId) return;
    if (!window.confirm('해당 제안에 선택하신 등급과 검토 의견을 모두 삭제하고 최초 상태(미채점)로 초기화하시겠습니까?')) {
      return;
    }
    setResettingId(proposalId);
    try {
      const res = await fetch('/api/contest/scores', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reset',
          session_id: selectedSessionId,
          proposal_id: proposalId,
          judge_name: judgeName
        })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setMyScoresMap(prev => {
          const next = new Map(prev);
          next.delete(proposalId);
          return next;
        });
      } else {
        alert(data.error || '내용 초기화 처리에 실패했습니다.');
      }
    } catch {
      alert('서버 통신 중 오류가 발생했습니다.');
    } finally {
      setResettingId('');
    }
  };

  return (
    <div className="space-y-6">
      {/* Banner (Indigo/Violet Theme) */}
      <div className="bg-indigo-50/80 rounded-2xl border-2 border-indigo-200 border-l-[6px] border-l-indigo-600 p-5 sm:p-6 shadow-sm flex flex-col xl:flex-row xl:items-center justify-between gap-5">
        <div className="min-w-0 flex-1">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-100 text-indigo-900 text-xs font-bold mb-2 border border-indigo-300">
            <Sparkles className="w-3.5 h-3.5 text-indigo-700" />
            <span>[{judgeDept}] {judgeName} • 우수제안발표대회 심사함</span>
          </div>
          <h2 className="text-xl font-bold text-slate-900">
            2026년 우수제안발표대회 심사 대상 목록 (9개 처 대표)
          </h2>
          <p className="text-xs text-slate-600 mt-1">
            각 처(9개 처·실·단)에서 대표로 선정된 우수제안 내용을 확인하시고, 창의성·실현성·효과성·전파성 항목별 등급(S·A·B·C)을 선택해 주십시오.
          </p>
        </div>

        <div className="flex min-w-0 max-w-full flex-col items-start gap-3 text-xs">
          {sessions.length > 1 && (
            <div className="flex items-center gap-1.5 bg-white border border-indigo-300 rounded-xl px-3 py-1.5">
              <Layers className="w-3.5 h-3.5 text-indigo-600" />
              <select
                value={selectedSessionId}
                onChange={(e) => {
                  const sId = e.target.value;
                  setSelectedSessionId(sId);
                  if (typeof window !== 'undefined') {
                    localStorage.setItem('gcuc_active_contest_session_id', sId);
                  }
                }}
                className="min-w-0 max-w-full bg-transparent font-bold text-slate-800 text-xs focus:outline-none cursor-pointer"
              >
                {sessions.map(s => (
                  <option key={s.id} value={s.id}>
                    [{s.year}년] {s.title}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 whitespace-nowrap">
            <div className="bg-white border border-slate-200 rounded-xl px-3 py-2">
              발표 대상: <strong className="text-slate-900 font-bold">{loading || loadError ? '—' : `${proposals.length}건`}</strong>
            </div>
            <div className="bg-indigo-100 border border-indigo-300 text-indigo-900 rounded-xl px-3 py-2">
              채점 완료: <strong className="font-bold">{loading || loadError ? '—' : `${completedCount}건`}</strong>
            </div>
            {draftCount > 0 && (
              <div className="bg-sky-50 border border-sky-200 text-sky-800 rounded-xl px-3 py-2">
                임시저장(작성중): <strong className="font-bold">{loading || loadError ? '—' : `${draftCount}건`}</strong>
              </div>
            )}
            <div className="bg-white border border-slate-200 text-slate-600 rounded-xl px-3 py-2">
              미제출: <strong className="font-bold">{loading || loadError ? '—' : `${pendingCount}건`}</strong>
            </div>
          </div>
        </div>
      </div>

      <GradeCriteria />

      {/* Proposals List */}
      <div className="flex items-center gap-3 px-1" aria-hidden="true">
        <span className="text-sm font-semibold text-slate-700">각 처 대표 우수제안 목록</span>
        <div className="h-px flex-1 bg-slate-200" />
      </div>

      <div className="space-y-3">
        {loadError ? (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            {loadError}{' '}
            <button type="button" className="font-semibold underline" onClick={() => window.location.reload()}>다시 불러오기</button>
          </div>
        ) : loading ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-500 text-xs">
            우수제안발표대회 목록을 불러오는 중...
          </div>
        ) : proposals.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-500 text-xs">
            등록된 우수제안발표대회 대상 제안이 없습니다.
          </div>
        ) : (
          proposals.map((p) => {
            const myScore = myScoresMap.get(p.id);
            const isCompleted = Boolean(myScore && !myScore.is_draft);
            const isDraft = Boolean(myScore && myScore.is_draft);

            return (
              <div
                key={p.id}
                className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm hover:border-indigo-400 hover:shadow-md transition flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-2 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                      #{p.seq_no}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-md bg-indigo-50 text-indigo-800 border border-indigo-200 font-bold">
                      대표 처: {p.assigned_office || p.proposer_office || '미지정'}
                    </span>
                    {p.assigned_department && p.assigned_department !== p.assigned_office && (
                      <span className="text-slate-500">
                        실행부서: <strong className="text-slate-700">{p.assigned_department}</strong>
                      </span>
                    )}
                    {p.board_no && (
                      <span className="font-mono text-slate-500 bg-slate-50 border border-slate-200 px-2 py-0.5 rounded">
                        {p.board_no.startsWith('대표-') ? p.board_no : `게시판 #${p.board_no}`}
                      </span>
                    )}
                  </div>

                  <h3 className="text-base font-bold text-slate-900 leading-snug">
                    {p.title}
                  </h3>

                  {p.stage0_opinion && (
                    <div className="text-xs bg-slate-50 p-2.5 rounded-xl border border-slate-200/80 text-slate-600">
                      <span className="font-bold text-sky-700 mr-2">
                        0차 부서검토{p.stage0_dept && ` · ${p.stage0_dept}`}
                      </span>
                      <span className="line-clamp-1">{p.stage0_opinion}</span>
                    </div>
                  )}

                  {myScore && (
                    <div className={`text-xs p-2.5 rounded-xl border flex flex-wrap items-center gap-2.5 ${
                      isCompleted
                        ? 'bg-indigo-50/80 border-indigo-200'
                        : 'bg-sky-50/80 border-sky-200'
                    }`}>
                      <span className={`px-2 py-0.5 rounded-md text-white font-bold ${
                        isCompleted ? 'bg-indigo-600' : 'bg-sky-600'
                      }`}>
                        {isCompleted
                          ? `✓ 내 채점 총점: ${myScore.total_score}점 / 120점 (제출완료)`
                          : `임시저장(작성중): ${myScore.total_score}점`}
                      </span>
                      <span className={isCompleted ? 'text-indigo-900 font-medium' : 'text-sky-900 font-medium'}>
                        ({formatGradeBadge('창의성', myScore.creativity, myScore.creativity_grade)} /{' '}
                        {formatGradeBadge('실현성', myScore.feasibility, myScore.feasibility_grade)} /{' '}
                        {formatGradeBadge('효과성', myScore.effectiveness, myScore.effectiveness_grade)} /{' '}
                        {formatGradeBadge('전파성', myScore.dissemination, myScore.dissemination_grade)})
                      </span>
                      {myScore.opinion && myScore.opinion !== '-' && (
                        <span className="text-slate-700 whitespace-pre-wrap break-words leading-relaxed">
                          &ldquo;{myScore.opinion}&rdquo;
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 flex-shrink-0 self-end md:self-center">
                  {isCompleted && (
                    <button
                      type="button"
                      disabled={unsubmittingId === p.id || resettingId === p.id}
                      onClick={() => handleCancelSubmission(p.id)}
                      className="px-3.5 py-2.5 rounded-xl font-semibold text-xs bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 transition disabled:opacity-50"
                    >
                      {unsubmittingId === p.id ? '취소 중...' : '제출 취소'}
                    </button>
                  )}
                  {(isCompleted || isDraft) && (
                    <button
                      type="button"
                      disabled={unsubmittingId === p.id || resettingId === p.id}
                      onClick={() => handleResetScore(p.id)}
                      className="px-3.5 py-2.5 rounded-xl font-semibold text-xs bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 transition disabled:opacity-50"
                    >
                      {resettingId === p.id ? '초기화 중...' : '내용 초기화'}
                    </button>
                  )}
                  <Link
                    href={`/evaluator/contest/${p.id}?${new URLSearchParams({ judge: judgeName, session_id: selectedSessionId })}`}
                    className={`px-4 py-2.5 rounded-xl font-semibold text-xs transition flex items-center gap-1.5 shadow-sm ${
                      isCompleted
                        ? 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                        : isDraft
                          ? 'bg-sky-600 hover:bg-sky-500 text-white shadow-sky-600/20'
                          : 'bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white shadow-indigo-600/20'
                    }`}
                  >
                    <span>
                      {isCompleted
                        ? '채점내용 수정'
                        : isDraft
                          ? '임시저장 이어서 채점'
                          : '발표대회 심사 채점하기'}
                    </span>
                    <ChevronRight className="w-4 h-4" />
                  </Link>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

export default function ContestEvaluatorDashboardPage() {
  return (
    <Suspense fallback={<div className="text-center py-20 text-slate-500 text-xs">페이지 로딩 중...</div>}>
      <ContestEvaluatorDashboardContent />
    </Suspense>
  );
}
