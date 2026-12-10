'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { Sparkles, Layers, Check, Send, RotateCcw, FileText, X, Building2, AlertCircle, Paperclip, Download } from 'lucide-react';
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
import { isLockedReviewSession, REVIEW_READ_ONLY_MESSAGE } from '@/lib/reviewLock';
import GradeCriteria from './GradeCriteria';
import { selectContestSource } from '@/lib/contestPresentations';
import styles from './ContestScorecard.module.css';

type CriterionKey = 'creativity' | 'feasibility' | 'effectiveness' | 'dissemination';
type GradeSelection = Record<CriterionKey, ContestGrade | null>;

const CRITERIA: { key: CriterionKey; label: string }[] = [
  { key: 'creativity', label: '창의성' },
  { key: 'feasibility', label: '실용성' },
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
    dissemination: sc.dissemination_grade ?? scoreToContestGrade(sc.dissemination, true)
  };
}

function calcTotal(g: GradeSelection): number {
  return (
    (g.creativity ? contestGradeToScore(g.creativity) : 0) +
    (g.feasibility ? contestGradeToScore(g.feasibility) : 0) +
    (g.effectiveness ? contestGradeToScore(g.effectiveness) : 0) +
    (g.dissemination ? contestGradeToScore(g.dissemination, true) : 0)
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
  const readOnly = isLockedReviewSession(selectedSessionId);
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [savedScoresMap, setSavedScoresMap] = useState<Map<string, CommitteeScore>>(new Map());
  const [draftGradesMap, setDraftGradesMap] = useState<Record<string, GradeSelection>>({});
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState('');
  const [savingId, setSavingId] = useState<string>('');
  const [bulkSubmitting, setBulkSubmitting] = useState<boolean>(false);
  const [toastMsg, setToastMsg] = useState<string>('');
  const [submitError, setSubmitError] = useState('');
  const lastSubmitError = React.useRef('');
  const [detailModalProposal, setDetailModalProposal] = useState<Proposal | null>(null);

  useEffect(() => {
    if (!detailModalProposal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDetailModalProposal(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [detailModalProposal]);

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
    if (readOnly) return;
    setDraftGradesMap(prev => ({
      ...prev,
      [proposalId]: {
        ...(prev[proposalId] || { ...EMPTY_GRADES }),
        [key]: grade
      }
    }));
  };

  const submitSingleProposal = async (proposal: Proposal, silent = false): Promise<boolean> => {
    if (readOnly) return false;
    lastSubmitError.current = '';
    setSubmitError('');
    if (!selectedSessionId || !judgeName) return false;
    const g = draftGradesMap[proposal.id] || EMPTY_GRADES;
    if (!g.creativity || !g.feasibility || !g.effectiveness || !g.dissemination) {
      if (!silent) {
        alert(`[${proposal.title}]\n미선택 항목: ${CRITERIA.filter(c => !g[c.key]).map(c => c.label).join(', ')}\n네 항목을 모두 선택해야 제출할 수 있습니다.`);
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
        dissemination: contestGradeToScore(g.dissemination, true),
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
        const message = [401, 403, 409].includes(res.status)
          ? `${data.error || '로그인 정보를 확인해 주세요.'} 새 탭에서 ${judgeName} 계정으로 다시 로그인한 뒤 이 화면으로 돌아와 제출해 주세요. 이 화면은 새로고침하지 마세요.`
          : (data.error || '채점 저장에 실패했습니다. 입력 내용은 유지됩니다.');
        lastSubmitError.current = message;
        setSubmitError(message);
        if (!silent) alert(message);
        return false;
      }
    } catch {
      lastSubmitError.current = '서버 통신 중 오류가 발생했습니다. 입력 내용은 유지됩니다. 다시 제출해 주세요.';
      setSubmitError(lastSubmitError.current);
      if (!silent) alert(lastSubmitError.current);
      return false;
    } finally {
      setSavingId('');
    }
  };

  const handleResetScore = async (proposal: Proposal) => {
    if (readOnly) return;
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
  const readyToSubmitList = readOnly ? [] : proposals.filter(p => {
    const g = draftGradesMap[p.id] || EMPTY_GRADES;
    const allChosen = Boolean(g.creativity && g.feasibility && g.effectiveness && g.dissemination);
    if (!allChosen) return false;
    const saved = savedScoresMap.get(p.id);
    if (!saved || saved.is_draft) return true;
    return !isSameGrades(g, gradesFromScore(saved));
  });

  const handleBulkSubmit = async () => {
    if (readyToSubmitList.length === 0) return;
    const missing = proposals.flatMap(p => {
      const g = draftGradesMap[p.id] || EMPTY_GRADES;
      const labels = CRITERIA.filter(c => !g[c.key]).map(c => c.label);
      return labels.length ? [`${p.seq_no}번 ${p.assigned_office}: ${labels.join(', ')}`] : [];
    });
    if (missing.length && !window.confirm(`아직 선택하지 않은 심사항목이 있습니다.\n\n${missing.join('\n')}\n\n완료된 ${readyToSubmitList.length}건만 먼저 제출하시겠습니까?\n미완료 발표는 제출되지 않습니다.`)) return;
    setBulkSubmitting(true);
    let successCount = 0;
    let failureMessage = '';
    for (const prop of readyToSubmitList) {
      const ok = await submitSingleProposal(prop, true);
      if (ok) successCount++;
      else { failureMessage = lastSubmitError.current || '채점 저장을 확인하지 못했습니다.'; break; }
    }
    setBulkSubmitting(false);
    if (failureMessage) {
      const message = `${readyToSubmitList.length}건 중 ${successCount}건 저장 완료. 나머지는 제출되지 않았거나 저장 확인이 필요합니다.\n${failureMessage}`;
      setSubmitError(message);
      alert(message);
    }
    if (successCount > 0) {
      showToast(`총 ${successCount}건의 채점이 일괄 저장되었습니다!`);
    }
  };

  return (
    <div className="space-y-5">
      {submitError && <div role="alert" className="sticky top-20 z-40 rounded-xl border-2 border-red-400 bg-red-50 p-5 text-lg font-bold text-red-900 whitespace-pre-wrap">{submitError}</div>}
      {/* Toast */}
      {toastMsg && (
        <div className="fixed bottom-6 right-6 z-50 bg-indigo-950 text-white text-lg font-bold px-4 py-3 rounded-xl shadow-xl border border-indigo-700 flex items-center gap-2">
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
          <h2 className="text-2xl font-bold text-slate-900">
            2026년 우수제안발표대회 심사 결과 (9개 처·실·단)
          </h2>
          <p className="text-base text-slate-700 mt-2">
            {readOnly ? REVIEW_READ_ONLY_MESSAGE : '4개 항목의 등급을 선택하고 채점 제출 버튼을 눌러 주세요.'}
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
                className="px-3.5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold shadow-md shadow-indigo-600/25 flex items-center gap-1.5 transition disabled:opacity-50"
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
        <span className="text-lg font-bold text-slate-800">각 처·실·단 대표 우수제안 심사 결과</span>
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
                className={`rounded-2xl border-2 p-4 sm:p-5 shadow-sm transition flex flex-col gap-4 ${
                  isSubmitted && !isDirty
                    ? 'bg-indigo-50/35 border-indigo-300'
                    : isDirty
                      ? 'bg-amber-50/30 border-amber-300'
                      : 'bg-white border-slate-200 hover:border-indigo-300'
                }`}
              >
                {/* Left: Office Badge & Proposal Title */}
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-1.5 text-base">
                    <span className="font-mono font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                      #{p.seq_no}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-md bg-indigo-100 text-indigo-800 border border-indigo-200 font-bold">
                      {p.assigned_office || p.proposer_office || '미지정'}
                    </span>
                    {isSubmitted && !isDirty && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-base inline-flex items-center gap-0.5">
                        <Check className="w-3 h-3" />
                        제출완료
                      </span>
                    )}
                    {isDirty && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold text-base">
                        수정됨
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-xl sm:text-2xl font-extrabold text-slate-900 leading-snug break-words">
                      {p.title}
                    </h3>
                    {p.contest_presenter_name && <p className="w-full text-lg text-slate-700">발표자: {p.contest_presenter_rank} {p.contest_presenter_name}</p>}
                    <button
                      type="button"
                      onClick={() => setDetailModalProposal(p)}
                      className="min-h-12 shrink-0 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-300 text-base font-bold transition"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>제안 내용 보기</span>
                    </button>
                  </div>
                </div>

                {/* Middle-Right: 4 Criteria Inline S / A / B / C Selectors */}
                <div className={styles.criteriaRow}>
                  {CRITERIA.map((crit) => {
                    const currentGrade = g[crit.key];
                    return (
                      <div
                        key={crit.key}
                        className={`${styles.criterion} ${styles[crit.key]}`}
                      >
                        <div className={styles.criterionTitle}>
                          {crit.label} ({crit.key === 'dissemination' ? 10 : 30}점)
                        </div>
                        <div className={styles.grades}>
                          {CONTEST_GRADE_OPTIONS.map((base) => {
                            const opt = { ...base, score: contestGradeToScore(base.grade, crit.key === 'dissemination') };
                            const active = currentGrade === opt.grade;
                            return (
                              <button
                                key={opt.grade}
                                type="button"
                                disabled={isBusy || readOnly}
                                aria-pressed={active}
                                aria-label={`${crit.label} ${opt.grade}등급 ${opt.score}점`}
                                onClick={() => handleSelectGrade(p.id, crit.key, opt.grade)}
                                title={`${crit.label} ${opt.grade}등급 (${opt.score}점)`}
                                className={`${styles.grade} ${active ? styles.active : ''}`}
                              >
                                <span className={styles.letter}>{opt.grade}</span>
                                <span className={styles.points}>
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
                {!readOnly && !allSelected && (
                  <p role="status" aria-live="polite" className="rounded-xl border-2 border-red-300 bg-red-50 px-4 py-3 text-lg font-bold text-red-800">
                    미선택: {CRITERIA.filter(c => !g[c.key]).map(c => c.label).join(' · ')}
                    <span className="block mt-1 text-base">네 항목을 모두 선택해야 채점 제출이 가능합니다. ({selectedCount}/4 선택)</span>
                  </p>
                )}
                <div className={styles.totalRow}>
                  <div className={styles.total}>
                    <span className={styles.totalLabel}>
                      최종 총점 ({selectedCount}/4)
                    </span>
                    <div className={styles.totalNumber}>
                      <strong className={allSelected ? 'text-slate-900' : 'text-slate-500'}>
                        {totalScore}
                      </strong>
                      <span>/ 100점</span>
                    </div>
                  </div>

                  <div className={styles.actions}>
                    <button
                      type="button"
                      disabled={readOnly || isBusy || !allSelected || (isSubmitted && !isDirty)}
                      onClick={() => submitSingleProposal(p)}
                      className={`${styles.submit} transition whitespace-nowrap ${
                        isSubmitted && !isDirty
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default'
                          : isDirty
                            ? 'bg-amber-600 hover:bg-amber-500 text-white shadow-sm'
                            : allSelected
                              ? 'bg-blue-700 hover:bg-blue-800 text-white shadow-sm'
                              : 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed'
                      }`}
                    >
                      {readOnly ? (<span>조회 전용</span>) : isBusy ? (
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

                    {!readOnly && (selectedCount > 0 || isSubmitted) && (
                      <button
                        type="button"
                        disabled={isBusy || readOnly}
                        onClick={() => handleResetScore(p)}
                        className={`${styles.reset} hover:text-rose-700 hover:bg-rose-50`}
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
        <div className="sticky bottom-4 z-30 bg-slate-900/95 backdrop-blur text-white rounded-2xl px-5 py-3.5 shadow-2xl border border-indigo-700 flex flex-wrap items-center justify-between gap-3">
          <div className="text-base">
            <strong className="text-amber-300">{readyToSubmitList.length}건</strong>의 채점이 선택 완료되었습니다. 한 번에 모두 제출할 수 있습니다.
          </div>
          <button
            type="button"
            disabled={bulkSubmitting}
            onClick={handleBulkSubmit}
            className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs sm:text-sm shadow-lg flex items-center gap-1.5 transition disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
            <span>{bulkSubmitting ? '일괄 제출 중...' : `${readyToSubmitList.length}건 일괄 제출하기`}</span>
          </button>
        </div>
      )}

      {/* Read-Only Proposal Detail Popup Modal */}
      {detailModalProposal && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          onClick={() => setDetailModalProposal(null)}
        >
          <div
            className="bg-white rounded-2xl border-2 border-indigo-200 shadow-2xl w-full max-w-3xl max-h-[85vh] flex flex-col overflow-hidden text-slate-800"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-5 sm:px-6 py-4 border-b border-slate-200 bg-indigo-50/70 flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="font-mono font-bold text-slate-600 bg-white border border-slate-200 px-2 py-0.5 rounded">
                    대표 #{detailModalProposal.seq_no}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-indigo-600 text-white font-bold">
                    {detailModalProposal.assigned_office || detailModalProposal.proposer_office}
                  </span>
                  {detailModalProposal.board_no && (
                    <span className="font-mono text-slate-600 bg-white border border-slate-200 px-2 py-0.5 rounded">
                      {detailModalProposal.board_no.startsWith('대표-')
                        ? detailModalProposal.board_no
                        : `게시판 #${detailModalProposal.board_no}`}
                    </span>
                  )}
                  {detailModalProposal.category && detailModalProposal.category !== detailModalProposal.assigned_office && (
                    <span className="px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200 font-semibold">
                      분야: {detailModalProposal.category}
                    </span>
                  )}
                </div>
                <h3 className="text-base sm:text-lg font-extrabold text-slate-900 leading-snug break-words">
                  {detailModalProposal.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailModalProposal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-white/80 transition shrink-0"
                aria-label="닫기"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body (Read-only details) */}
            <div className="p-5 sm:p-6 overflow-y-auto space-y-4 text-base flex-1">
              {detailModalProposal.contest_sources && (
                <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-4 space-y-3">
                  <p className="text-sm font-bold">발표자: {detailModalProposal.contest_presenter_rank} {detailModalProposal.contest_presenter_name}</p>
                  <p>연결된 원본 제안 · 제안자와 발표자는 다를 수 있습니다.</p>
                  <div className="flex flex-wrap gap-2">
                    {detailModalProposal.contest_sources.map(source => (
                      <button type="button" key={source.id}
                        onClick={() => setDetailModalProposal(selectContestSource(detailModalProposal, source))}
                        aria-pressed={detailModalProposal.contest_selected_source_id === source.id}
                        className={`rounded-lg border px-3 py-2 text-left ${detailModalProposal.contest_selected_source_id === source.id ? 'bg-indigo-700 text-white' : 'bg-white text-indigo-800'}`}>
                        게시판 #{source.board_no} · {source.title} (제안자: {source.proposer_name})
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {/* 메타 정보 */}
              <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-200/80 grid sm:grid-cols-3 gap-3">
                <div>
                  <span className="text-slate-400 block mb-0.5">제안자 소속</span>
                  <strong className="text-slate-800 font-semibold">
                    {detailModalProposal.proposer_division} &gt; {detailModalProposal.proposer_office}
                    {detailModalProposal.proposer_department && detailModalProposal.proposer_department !== detailModalProposal.proposer_office
                      ? ` ${detailModalProposal.proposer_department}`
                      : ''}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-400 block mb-0.5">실행(소관) 부서</span>
                  <strong className="text-indigo-700 font-bold">
                    {detailModalProposal.assigned_office}
                    {detailModalProposal.assigned_department && detailModalProposal.assigned_department !== detailModalProposal.assigned_office
                      ? ` (${detailModalProposal.assigned_department})`
                      : ''}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-400 block mb-0.5">접수 일시</span>
                  <span className="text-slate-700 font-mono">{detailModalProposal.submitted_at || '-'}</span>
                </div>
              </div>

              {/* 0차 부서검토 의견 */}
              {detailModalProposal.stage0_opinion && (
                <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3.5 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-sky-900 flex items-center gap-1.5">
                      <Building2 className="w-4 h-4 text-sky-600" />
                      <span>0차 부서평가 검토 의견{detailModalProposal.stage0_dept && ` (${detailModalProposal.stage0_dept})`}</span>
                    </span>
                    {detailModalProposal.stage0_result && (
                      <span className="px-2 py-0.5 rounded-full bg-sky-600 text-white font-bold text-[11px]">
                        {detailModalProposal.stage0_result === 'Yes'
                          ? '채택'
                          : detailModalProposal.stage0_result === 'No'
                            ? '불채택'
                            : detailModalProposal.stage0_result}
                      </span>
                    )}
                  </div>
                  <div className="bg-white p-3 rounded-lg border border-sky-100 text-slate-700 leading-relaxed whitespace-pre-wrap">
                    {detailModalProposal.stage0_opinion}
                  </div>
                </div>
              )}

              {/* 중복/유사 검토 안내 */}
              {(detailModalProposal.is_duplicate === '중복' || detailModalProposal.review_result) && (
                <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 space-y-1">
                  <strong className="font-bold flex items-center gap-1.5 text-red-800">
                    <AlertCircle className="w-4 h-4" />
                    기존 제안 중복·유사 여부 검토 안내 {detailModalProposal.review_result ? `(${detailModalProposal.review_result})` : ''}
                  </strong>
                  {detailModalProposal.duplicate_title && (
                    <p>중복 제안 이력: <strong>{detailModalProposal.duplicate_title}</strong></p>
                  )}
                  {detailModalProposal.comparison_target && (
                    <p>비교 대상 제안: <strong>{detailModalProposal.comparison_target}</strong></p>
                  )}
                  {detailModalProposal.review_basis && (
                    <p className="text-red-800/90">판단 근거: {detailModalProposal.review_basis}</p>
                  )}
                </div>
              )}

              {/* 제안서 본문 상세 내용 */}
              <div className="space-y-2">
                <h4 className="font-bold text-slate-800 text-xs sm:text-sm flex items-center gap-1.5">
                  <FileText className="w-4 h-4 text-indigo-600" />
                  <span>제안서 본문 상세 내용</span>
                </h4>

                {detailModalProposal.background || detailModalProposal.content || detailModalProposal.expected_effect ? (
                  <div className="border border-slate-200 rounded-xl overflow-hidden bg-white divide-y divide-slate-200">
                    {detailModalProposal.background && (
                      <div className="grid sm:grid-cols-12">
                        <div className="sm:col-span-2 bg-slate-50 px-3.5 py-3 font-bold text-slate-700 sm:border-r border-slate-200">
                          배 경
                        </div>
                        <div className="sm:col-span-10 p-3.5 text-slate-800 whitespace-pre-wrap leading-relaxed">
                          {detailModalProposal.background}
                        </div>
                      </div>
                    )}
                    {detailModalProposal.content && (
                      <div className="grid sm:grid-cols-12">
                        <div className="sm:col-span-2 bg-slate-50 px-3.5 py-3 font-bold text-slate-700 sm:border-r border-slate-200">
                          추진내용
                        </div>
                        <div className="sm:col-span-10 p-3.5 text-slate-800 whitespace-pre-wrap leading-relaxed">
                          {detailModalProposal.content}
                        </div>
                      </div>
                    )}
                    {detailModalProposal.expected_effect && (
                      <div className="grid sm:grid-cols-12">
                        <div className="sm:col-span-2 bg-slate-50 px-3.5 py-3 font-bold text-slate-700 sm:border-r border-slate-200">
                          기대효과
                        </div>
                        <div className="sm:col-span-10 p-3.5 text-slate-800 whitespace-pre-wrap leading-relaxed">
                          {detailModalProposal.expected_effect}
                        </div>
                      </div>
                    )}
                    {detailModalProposal.attachment_note && (
                      <div className="grid sm:grid-cols-12">
                        <div className="sm:col-span-2 bg-slate-50 px-3.5 py-3 font-bold text-slate-700 sm:border-r border-slate-200">
                          첨부 안내
                        </div>
                        <div className="sm:col-span-10 p-3.5 text-slate-600 whitespace-pre-wrap leading-relaxed">
                          {detailModalProposal.attachment_note}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="bg-slate-50 rounded-xl p-4 border border-slate-200 text-slate-600 leading-relaxed">
                    등록된 세부 본문 내용이 없습니다.
                  </div>
                )}
              </div>

              {/* 추가 시트 데이터 */}
              {detailModalProposal.extra_sheets && detailModalProposal.extra_sheets.length > 0 && (
                <div className="space-y-2.5">
                  {detailModalProposal.extra_sheets.map((sheet, sIdx) => (
                    <div key={sIdx} className="border border-slate-200 rounded-xl overflow-hidden bg-white">
                      <div className="bg-slate-100 px-3.5 py-2 border-b border-slate-200 font-bold text-slate-800">
                        [추가 시트] {sheet.sheetName}
                      </div>
                      <div className="overflow-x-auto max-h-64">
                        <table className="w-full text-xs border-collapse">
                          <tbody className="divide-y divide-slate-100">
                            {sheet.rows.map((row, rIdx) => (
                              <tr key={rIdx} className={rIdx === 0 ? 'bg-slate-50 font-semibold text-slate-800' : 'text-slate-700'}>
                                {row.map((cell, cIdx) => (
                                  <td key={cIdx} className="px-3 py-2 border-r border-slate-100 last:border-r-0 whitespace-pre-wrap align-top">
                                    {cell}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* 첨부파일 */}
              {(detailModalProposal.attachments || []).length > 0 && (
                <div className="space-y-2">
                  <h4 className="font-bold text-slate-800 flex items-center gap-1.5">
                    <Paperclip className="w-4 h-4 text-indigo-600" />
                    <span>첨부파일 ({(detailModalProposal.attachments || []).length}건)</span>
                  </h4>
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden bg-white">
                    {(detailModalProposal.attachments || []).map((att) => (
                      <div key={att.id} className="p-3 flex items-center justify-between gap-2 hover:bg-slate-50">
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                          <span className="font-medium text-slate-800 truncate">{att.name}</span>
                        </div>
                        <a
                          href={att.static_url || `/api/proposals/attachments?id=${encodeURIComponent(att.id)}&download=1`}
                          download={att.name}
                          className="px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 font-semibold inline-flex items-center gap-1 shrink-0 transition"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>다운로드</span>
                        </a>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-5 sm:px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-500">
                ※ 등급 채점은 팝업을 닫고 목록 화면에서 바로 진행해 주세요.
              </span>
              <button
                type="button"
                onClick={() => setDetailModalProposal(null)}
                className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs transition"
              >
                닫기
              </button>
            </div>
          </div>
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
