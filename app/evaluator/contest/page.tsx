'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { Sparkles, Layers, Check, Send, RotateCcw } from 'lucide-react';
import {
  Proposal,
  EvaluationSession,
  CommitteeScore,
  ContestGrade,
  CONTEST_GRADE_OPTIONS,
  DEFAULT_CONTEST_JUDGES,
  contestGradeToScore,
  scoreToContestGrade
} from '@/lib/types';
import GradeCriteria from './GradeCriteria';

type CriterionKey = 'creativity' | 'feasibility' | 'effectiveness' | 'dissemination';
type GradeSelection = Record<CriterionKey, ContestGrade | null>;

const CRITERIA: { key: CriterionKey; label: string }[] = [
  { key: 'creativity', label: '창의성' },
  { key: 'feasibility', label: '실현성' },
  { key: 'effectiveness', label: '효과성' },
  { key: 'dissemination', label: '전파성' }
];

const EMPTY_GRADES: GradeSelection = {
  creativity: null,
  feasibility: null,
  effectiveness: null,
  dissemination: null
};

function gradesFromScore(sc?: CommitteeScore): GradeSelection {
  if (!sc) return { ...EMPTY_GRADES };
  return {
    creativity: sc.creativity_grade ?? scoreToContestGrade(sc.creativity),
    feasibility: sc.feasibility_grade ?? scoreToContestGrade(sc.feasibility),
    effectiveness: sc.effectiveness_grade ?? scoreToContestGrade(sc.effectiveness),
    dissemination: sc.dissemination_grade ?? scoreToContestGrade(sc.dissemination)
  };
}

function calcTotal(g: GradeSelection): number {
  return (
    (g.creativity ? contestGradeToScore(g.creativity) : 0) +
    (g.feasibility ? contestGradeToScore(g.feasibility) : 0) +
    (g.effectiveness ? contestGradeToScore(g.effectiveness) : 0) +
    (g.dissemination ? contestGradeToScore(g.dissemination) : 0)
  );
}

function isSameGrades(a: GradeSelection, b: GradeSelection): boolean {
  return (
    a.creativity === b.creativity &&
    a.feasibility === b.feasibility &&
    a.effectiveness === b.effectiveness &&
    a.dissemination === b.dissemination
  );
}

function ContestEvaluatorDashboardContent() {
  const searchParams = useSearchParams();
  const [judgeName, setJudgeName] = useState<string>('');
  const [judgeDept, setJudgeDept] = useState<string>('');
  const [judgeTitle, setJudgeTitle] = useState<string>('심사위원');
  const [sessions, setSessions] = useState<EvaluationSession[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<string>('');
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [savedScoresMap, setSavedScoresMap] = useState<Map<string, CommitteeScore>>(new Map());
  const [draftGradesMap, setDraftGradesMap] = useState<Record<string, GradeSelection>>({});
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState('');
  const [savingId, setSavingId] = useState<string>('');
  const [bulkSubmitting, setBulkSubmitting] = useState<boolean>(false);
  const [toastMsg, setToastMsg] = useState<string>('');

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 2600);
  };

  // 1. 우수제안발표대회(CONTEST) 회차 로드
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
    setJudgeTitle(matched?.title || '심사위원');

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
          setSavedScoresMap(scoreMap);

          const initialGrades: Record<string, GradeSelection> = {};
          sorted.forEach(p => {
            initialGrades[p.id] = gradesFromScore(scoreMap.get(p.id));
          });
          setDraftGradesMap(initialGrades);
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

  const handleSelectGrade = (proposalId: string, key: CriterionKey, grade: ContestGrade) => {
    setDraftGradesMap(prev => ({
      ...prev,
      [proposalId]: {
        ...(prev[proposalId] || { ...EMPTY_GRADES }),
        [key]: grade
      }
    }));
  };

  const submitSingleProposal = async (proposal: Proposal, silent = false): Promise<boolean> => {
    if (!selectedSessionId || !judgeName) return false;
    const g = draftGradesMap[proposal.id] || EMPTY_GRADES;
    if (!g.creativity || !g.feasibility || !g.effectiveness || !g.dissemination) {
      if (!silent) {
        alert(`[${proposal.title}] 4개 항목(창의성·실현성·효과성·전파성) 모두 등급을 선택해 주세요.`);
      }
      return false;
    }

    setSavingId(proposal.id);
    try {
      const payload = {
        proposal_id: proposal.id,
        session_id: selectedSessionId,
        judge_name: judgeName,
        judge_dept: judgeDept,
        judge_title: judgeTitle,
        creativity: contestGradeToScore(g.creativity),
        feasibility: contestGradeToScore(g.feasibility),
        effectiveness: contestGradeToScore(g.effectiveness),
        dissemination: contestGradeToScore(g.dissemination),
        creativity_grade: g.creativity,
        feasibility_grade: g.feasibility,
        effectiveness_grade: g.effectiveness,
        dissemination_grade: g.dissemination,
        opinion: '-',
        is_draft: false
      };

      const res = await fetch('/api/contest/scores', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setSavedScoresMap(prev => {
          const next = new Map(prev);
          next.set(proposal.id, data.score);
          return next;
        });
        if (!silent) {
          showToast(`[${proposal.assigned_office}] 채점 저장 완료 (${data.score.total_score}점)`);
        }
        return true;
      } else {
        if (!silent) alert(data.error || '채점 저장에 실패했습니다.');
        return false;
      }
    } catch {
      if (!silent) alert('서버 통신 중 오류가 발생했습니다.');
      return false;
    } finally {
      setSavingId('');
    }
  };

  const handleResetScore = async (proposal: Proposal) => {
    const saved = savedScoresMap.get(proposal.id);
    if (!saved) {
      setDraftGradesMap(prev => ({ ...prev, [proposal.id]: { ...EMPTY_GRADES } }));
      return;
    }
    if (!window.confirm(`[${proposal.title}] 선택하신 등급을 초기화하시겠습니까?`)) {
      return;
    }
    setSavingId(proposal.id);
    try {
      const res = await fetch('/api/contest/scores', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reset',
          session_id: selectedSessionId,
          proposal_id: proposal.id,
          judge_name: judgeName
        })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setSavedScoresMap(prev => {
          const next = new Map(prev);
          next.delete(proposal.id);
          return next;
        });
        setDraftGradesMap(prev => ({ ...prev, [proposal.id]: { ...EMPTY_GRADES } }));
        showToast(`[${proposal.assigned_office}] 채점이 초기화되었습니다.`);
      } else {
        alert(data.error || '초기화에 실패했습니다.');
      }
    } catch {
      alert('서버 통신 중 오류가 발생했습니다.');
    } finally {
      setSavingId('');
    }
  };

  const completedCount = proposals.filter(p => {
    const sc = savedScoresMap.get(p.id);
    return Boolean(sc && !sc.is_draft);
  }).length;
  const pendingCount = proposals.length - completedCount;

  // 아직 미제출이거나 수정된 항목 중 4개 등급이 모두 선택된 제안 목록
  const readyToSubmitList = proposals.filter(p => {
    const g = draftGradesMap[p.id] || EMPTY_GRADES;
    const allChosen = Boolean(g.creativity && g.feasibility && g.effectiveness && g.dissemination);
    if (!allChosen) return false;
    const saved = savedScoresMap.get(p.id);
    if (!saved || saved.is_draft) return true;
    return !isSameGrades(g, gradesFromScore(saved));
  });

  const handleBulkSubmit = async () => {
    if (readyToSubmitList.length === 0) return;
    setBulkSubmitting(true);
    let successCount = 0;
    for (const prop of readyToSubmitList) {
      const ok = await submitSingleProposal(prop, true);
      if (ok) successCount++;
    }
    setBulkSubmitting(false);
    if (successCount > 0) {
      showToast(`총 ${successCount}건의 채점이 일괄 저장되었습니다!`);
    }
  };

  return (
    <div className="space-y-5">
      {/* Toast */}
      {toastMsg && (
        <div className="fixed bottom-6 right-6 z-50 bg-indigo-950 text-white text-xs font-bold px-4 py-3 rounded-xl shadow-xl border border-indigo-700 flex items-center gap-2">
          <Check className="w-4 h-4 text-emerald-400" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Banner (Indigo/Violet Theme) */}
      <div className="bg-indigo-50/80 rounded-2xl border-2 border-indigo-200 border-l-[6px] border-l-indigo-600 p-5 sm:p-6 shadow-sm flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-100 text-indigo-900 text-xs font-bold mb-2 border border-indigo-300">
            <Sparkles className="w-3.5 h-3.5 text-indigo-700" />
            <span>[{judgeDept}] {judgeName} • 우수제안발표대회 심사표</span>
          </div>
          <h2 className="text-xl font-bold text-slate-900">
            2026년 우수제안발표대회 실시간 채점표 (9개 처 대표)
          </h2>
          <p className="text-xs text-slate-600 mt-1">
            발표를 들으시면서 각 처 대표 제안 우측의 4개 항목 등급(S·A·B·C)을 바로 선택하고 <strong>저장</strong> 버튼을 눌러 채점을 완료해 주십시오.
          </p>
        </div>

        <div className="flex min-w-0 max-w-full flex-col items-start xl:items-end gap-2.5 text-xs">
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
              제출 완료: <strong className="font-bold">{loading || loadError ? '—' : `${completedCount}건`}</strong>
            </div>
            <div className="bg-white border border-slate-200 text-slate-600 rounded-xl px-3 py-2">
              미제출: <strong className="font-bold">{loading || loadError ? '—' : `${pendingCount}건`}</strong>
            </div>
            {readyToSubmitList.length > 0 && (
              <button
                type="button"
                disabled={bulkSubmitting}
                onClick={handleBulkSubmit}
                className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white font-bold shadow-md shadow-indigo-600/25 flex items-center gap-1.5 transition disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{bulkSubmitting ? '저장 중...' : `일괄 제출 (${readyToSubmitList.length}건)`}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      <GradeCriteria />

      {/* Section Heading */}
      <div className="flex items-center gap-3 px-1" aria-hidden="true">
        <span className="text-sm font-semibold text-slate-700">각 처 대표 우수제안 목록 (바로 등급 채점)</span>
        <div className="h-px flex-1 bg-slate-200" />
      </div>

      {/* Inline Grading List */}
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
            const g = draftGradesMap[p.id] || EMPTY_GRADES;
            const saved = savedScoresMap.get(p.id);
            const isSubmitted = Boolean(saved && !saved.is_draft);
            const isDirty = isSubmitted && !isSameGrades(g, gradesFromScore(saved));
            const selectedCount = Object.values(g).filter(Boolean).length;
            const allSelected = selectedCount === 4;
            const totalScore = calcTotal(g);
            const isBusy = savingId === p.id || bulkSubmitting;

            return (
              <div
                key={p.id}
                className={`rounded-2xl border-2 p-4 sm:p-5 shadow-sm transition flex flex-col lg:flex-row lg:items-center gap-4 ${
                  isSubmitted && !isDirty
                    ? 'bg-indigo-50/35 border-indigo-300'
                    : isDirty
                      ? 'bg-amber-50/30 border-amber-300'
                      : 'bg-white border-slate-200 hover:border-indigo-300'
                }`}
              >
                {/* Left: Office Badge & Proposal Title */}
                <div className="lg:w-[29%] min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="font-mono font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                      #{p.seq_no}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-md bg-indigo-100 text-indigo-800 border border-indigo-200 font-bold">
                      {p.assigned_office || p.proposer_office || '미지정'}
                    </span>
                    {isSubmitted && !isDirty && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[11px] inline-flex items-center gap-0.5">
                        <Check className="w-3 h-3" />
                        제출완료
                      </span>
                    )}
                    {isDirty && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold text-[11px]">
                        수정됨
                      </span>
                    )}
                  </div>
                  <h3 className="text-base font-extrabold text-slate-900 leading-snug break-words">
                    {p.title}
                  </h3>
                </div>

                {/* Middle-Right: 4 Criteria Inline S / A / B / C Selectors */}
                <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {CRITERIA.map((crit) => {
                    const currentGrade = g[crit.key];
                    return (
                      <div
                        key={crit.key}
                        className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border ${
                          currentGrade
                            ? 'bg-white border-indigo-200 shadow-2xs'
                            : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <span className="text-xs font-extrabold text-slate-800 whitespace-nowrap">
                          {crit.label}
                        </span>
                        <div className="flex items-center gap-1">
                          {CONTEST_GRADE_OPTIONS.map((opt) => {
                            const active = currentGrade === opt.grade;
                            return (
                              <button
                                key={opt.grade}
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleSelectGrade(p.id, crit.key, opt.grade)}
                                title={`${crit.label} ${opt.grade}등급 (${opt.score}점)`}
                                className={`w-9 h-9 rounded-lg border text-xs font-extrabold transition flex flex-col items-center justify-center leading-none ${
                                  active
                                    ? 'bg-indigo-600 border-indigo-700 text-white shadow-sm scale-[1.04]'
                                    : 'bg-white border-slate-200 text-slate-600 hover:border-indigo-400 hover:bg-indigo-50 hover:text-indigo-700'
                                }`}
                              >
                                <span className="text-[13px]">{opt.grade}</span>
                                <span className={`text-[9px] mt-0.5 font-semibold ${active ? 'text-indigo-100' : 'text-slate-400'}`}>
                                  {opt.score}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Far-Right: Total Score & Instant Submit / Reset */}
                <div className="lg:w-36 shrink-0 flex flex-row lg:flex-col items-center justify-between lg:justify-center gap-2 pt-2 lg:pt-0 border-t lg:border-t-0 lg:border-l border-slate-200/80 lg:pl-4">
                  <div className="text-left lg:text-center">
                    <span className="text-[11px] text-slate-400 font-semibold block">
                      최종 총점 ({selectedCount}/4)
                    </span>
                    <div className="flex items-baseline lg:justify-center gap-0.5">
                      <strong className={`text-2xl font-extrabold ${allSelected ? 'text-indigo-700' : 'text-slate-400'}`}>
                        {totalScore}
                      </strong>
                      <span className="text-xs font-bold text-slate-400">/ 120</span>
                    </div>
                  </div>

                  <div className="flex items-center lg:flex-col gap-1.5 lg:w-full">
                    <button
                      type="button"
                      disabled={isBusy || !allSelected || (isSubmitted && !isDirty)}
                      onClick={() => submitSingleProposal(p)}
                      className={`px-3.5 py-2 lg:w-full rounded-xl font-bold text-xs transition flex items-center justify-center gap-1 whitespace-nowrap ${
                        isSubmitted && !isDirty
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default'
                          : isDirty
                            ? 'bg-amber-600 hover:bg-amber-500 text-white shadow-sm'
                            : allSelected
                              ? 'bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white shadow-sm'
                              : 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed'
                      }`}
                    >
                      {isBusy ? (
                        <span>저장 중...</span>
                      ) : isSubmitted && !isDirty ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>제출 완료</span>
                        </>
                      ) : isDirty ? (
                        <>
                          <Send className="w-3.5 h-3.5" />
                          <span>수정 저장</span>
                        </>
                      ) : (
                        <>
                          <Send className="w-3.5 h-3.5" />
                          <span>채점 제출</span>
                        </>
                      )}
                    </button>

                    {(selectedCount > 0 || isSubmitted) && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleResetScore(p)}
                        className="px-2.5 py-1.5 lg:w-full rounded-lg text-[11px] font-semibold text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition inline-flex items-center justify-center gap-1"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>초기화</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Bottom Bulk Submit Bar */}
      {!loading && !loadError && readyToSubmitList.length > 0 && (
        <div className="sticky bottom-4 z-30 bg-indigo-950/95 backdrop-blur text-white rounded-2xl px-5 py-3.5 shadow-2xl border border-indigo-700 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs sm:text-sm">
            <strong className="text-amber-300">{readyToSubmitList.length}건</strong>의 채점이 선택 완료되었습니다. 한 번에 모두 제출할 수 있습니다.
          </div>
          <button
            type="button"
            disabled={bulkSubmitting}
            onClick={handleBulkSubmit}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-500 hover:from-indigo-400 hover:to-violet-400 text-white font-bold text-xs sm:text-sm shadow-lg flex items-center gap-1.5 transition disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
            <span>{bulkSubmitting ? '일괄 제출 중...' : `${readyToSubmitList.length}건 일괄 제출하기`}</span>
          </button>
        </div>
      )}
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
