'use client';

import { isLockedReviewSession, REVIEW_READ_ONLY_MESSAGE } from '@/lib/reviewLock';
import React, { useState, useEffect, useMemo, Suspense } from 'react';
import Link from 'next/link';
import { buildContestWorkbook, serializeContestWorkbook } from '@/lib/contestWorkbook';
import * as XLSX from 'xlsx';
import {
  Sparkles,
  CheckCircle,
  Edit,
  Eye,
  X,
  Search,
  Link2,
  DownloadCloud,
  RotateCcw,
  RefreshCw,
  Award
} from 'lucide-react';
import {
  Proposal,
  EvaluationSession,
  CommitteeScore,
  DEFAULT_CONTEST_JUDGES,
  scoreToContestGrade
} from '@/lib/types';

function gradeLabel(score?: number, grade?: string | null) {
  if (!score) return '-';
  const g = grade || scoreToContestGrade(score);
  return g ? `${g}(${score})` : `${score}`;
}

function AdminContestContent() {
  const [session, setSession] = useState<EvaluationSession | null>(null);
  const readOnly = isLockedReviewSession(session?.id);
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [scores, setScores] = useState<CommitteeScore[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // 상세 심사내역 모달
  const [detailProposal, setDetailProposal] = useState<Proposal | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  // 대표 제안 연결 / 직접 수정 모달
  const [assignSlot, setAssignSlot] = useState<Proposal | null>(null);
  const [assignMode, setAssignMode] = useState<'link' | 'edit'>('link');
  const [candidateProposals, setCandidateProposals] = useState<Proposal[]>([]);
  const [candidateSearch, setCandidateSearch] = useState('');
  const [candidatesLoading, setCandidatesLoading] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editOffice, setEditOffice] = useState('');
  const [editDept, setEditDept] = useState('');
  const [editBackground, setEditBackground] = useState('');
  const [editContent, setEditContent] = useState('');
  const [editEffect, setEditEffect] = useState('');

  const loadAll = async () => {
    setLoading(true);
    setError('');
    try {
      const sRes = await fetch(`/api/contest/session?_t=${Date.now()}`, { cache: 'no-store' });
      if (!sRes.ok) throw new Error('회차 로드 실패');
      const sList: EvaluationSession[] = await sRes.json();
      const current = sList[0] || null;
      setSession(current);
      if (!current) {
        setProposals([]);
        setScores([]);
        setLoading(false);
        return;
      }

      const [pRes, scRes] = await Promise.all([
        fetch(`/api/proposals?session_id=${encodeURIComponent(current.id)}&_t=${Date.now()}`, { cache: 'no-store' }),
        fetch(`/api/contest/scores?session_id=${encodeURIComponent(current.id)}&_t=${Date.now()}`, { cache: 'no-store' })
      ]);
      if (!pRes.ok || !scRes.ok) throw new Error('제안 또는 점수 로드 실패');
      const [pList, scList] = await Promise.all([pRes.json(), scRes.json()]);
      setProposals(Array.isArray(pList) ? [...pList].sort((a, b) => (a.seq_no || 0) - (b.seq_no || 0)) : []);
      setScores(Array.isArray(scList) ? scList : []);
    } catch (err) {
      console.error(err);
      setError('우수제안발표대회 데이터를 불러오지 못했습니다.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const judges = DEFAULT_CONTEST_JUDGES;

  const scoresByProposal = useMemo(() => {
    const map = new Map<string, Map<string, CommitteeScore>>();
    for (const sc of scores) {
      if (sc.is_draft) continue;
      const byJudge = map.get(sc.proposal_id) ?? new Map<string, CommitteeScore>();
      byJudge.set(sc.judge_name, sc);
      map.set(sc.proposal_id, byJudge);
    }
    return map;
  }, [scores]);

  const judgeProgress = useMemo(() => {
    const counts = new Map<string, Set<string>>();
    for (const sc of scores) {
      if (sc.is_draft) continue;
      const set = counts.get(sc.judge_name) ?? new Set<string>();
      set.add(sc.proposal_id);
      counts.set(sc.judge_name, set);
    }
    return counts;
  }, [scores]);

  // 평균 점수 기준 순위 계산
  const rankingMap = useMemo(() => {
    const list = proposals.map(p => {
      const byJudge = scoresByProposal.get(p.id);
      const vals = byJudge ? Array.from(byJudge.values()).map(s => s.total_score) : [];
      const avg = vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : -1;
      return { id: p.id, avg };
    });
    const sorted = [...list].filter(x => x.avg >= 0).sort((a, b) => b.avg - a.avg);
    const map = new Map<string, number>();
    sorted.forEach((item, idx) => {
      if (idx > 0 && sorted[idx - 1].avg === item.avg) {
        map.set(item.id, map.get(sorted[idx - 1].id)!);
      } else {
        map.set(item.id, idx + 1);
      }
    });
    return map;
  }, [proposals, scoresByProposal]);

  const openAssignModal = async (slot: Proposal) => {
    if (isLockedReviewSession(slot.session_id)) return;
    setAssignSlot(slot);
    setAssignMode('link');
    setCandidateSearch(slot.assigned_office || '');
    setEditTitle(slot.title || '');
    setEditOffice(slot.assigned_office || '');
    setEditDept(slot.assigned_department || '');
    setEditBackground(slot.background || '');
    setEditContent(slot.content || '');
    setEditEffect(slot.expected_effect || '');

    if (candidateProposals.length === 0) {
      setCandidatesLoading(true);
      try {
        const res = await fetch(`/api/proposals?_t=${Date.now()}`, { cache: 'no-store' });
        const all: Proposal[] = await res.json();
        const filtered = Array.isArray(all)
          ? all.filter(p => !String(p.session_id).startsWith('session-contest-'))
          : [];
        setCandidateProposals(filtered);
      } catch {
        setCandidateProposals([]);
      } finally {
        setCandidatesLoading(false);
      }
    }
  };

  const handleLinkCandidate = async (sourceProposalId: string) => {
    if (!assignSlot) return;
    setActionBusy(true);
    try {
      const res = await fetch('/api/contest/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'assign_source',
          contest_proposal_id: assignSlot.id,
          source_proposal_id: sourceProposalId
        })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setAssignSlot(null);
        await loadAll();
      } else {
        alert(data.error || '대표 제안 연결에 실패했습니다.');
      }
    } catch {
      alert('서버 통신 중 오류가 발생했습니다.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleSaveManualEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignSlot) return;
    setActionBusy(true);
    try {
      const res = await fetch('/api/contest/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_slot',
          proposal_id: assignSlot.id,
          title: editTitle,
          assigned_office: editOffice,
          assigned_department: editDept,
          background: editBackground,
          content: editContent,
          expected_effect: editEffect
        })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setAssignSlot(null);
        await loadAll();
      } else {
        alert(data.error || '수정에 실패했습니다.');
      }
    } catch {
      alert('서버 통신 중 오류가 발생했습니다.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleAdminScoreAction = async (proposalId: string, judgeName: string, action: 'unsubmit' | 'reset') => {
    if (readOnly) return;
    if (!session) return;
    const msg =
      action === 'reset'
        ? `[${judgeName}] 위원의 해당 제안 채점 내역을 완전히 삭제(초기화)하시겠습니까?`
        : `[${judgeName}] 위원의 제출 완료를 취소하고 임시저장 상태로 되돌리시겠습니까?`;
    if (!window.confirm(msg)) return;
    setActionBusy(true);
    try {
      const res = await fetch('/api/contest/scores', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          session_id: session.id,
          proposal_id: proposalId,
          judge_name: judgeName
        })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        await loadAll();
      } else {
        alert(data.error || '처리에 실패했습니다.');
      }
    } catch {
      alert('서버 통신 중 오류가 발생했습니다.');
    } finally {
      setActionBusy(false);
    }
  };

  const [exporting, setExporting] = useState(false);
  const handleExportExcel = async () => {
    if (!session || exporting) return;
    setExporting(true);
    try {
      const options = { cache: 'no-store' as const };
      const [pr, sr] = await Promise.all([
        fetch('/api/proposals?session_id=' + encodeURIComponent(session.id), options),
        fetch('/api/contest/scores?session_id=' + encodeURIComponent(session.id), options)
      ]);
      if (!pr.ok || !sr.ok) throw new Error('최신 심사자료 조회 실패');
      const [latestProposals, latestScores] = await Promise.all([pr.json(), sr.json()]);
      if (!Array.isArray(latestProposals) || !Array.isArray(latestScores)) throw new Error('잘못된 심사자료');
      const wb = buildContestWorkbook(latestProposals, latestScores, session.id);
      setProposals(latestProposals); setScores(latestScores);
      const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());
      const bytes = serializeContestWorkbook(wb);
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      const link = document.createElement('a'); link.href = url;
      link.download = '과천도시공사_우수제안발표대회_임원4인_심사결과_' + date + '.xlsx';
      link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { alert('최신 심사자료를 확인하지 못하여 다운로드하지 않았습니다. 다시 시도해 주세요.'); }
    finally { setExporting(false); }
  };

  const filteredCandidates = useMemo(() => {
    const q = candidateSearch.trim().toLowerCase();
    if (!q) return candidateProposals.slice(0, 40);
    return candidateProposals
      .filter(p =>
        (p.title || '').toLowerCase().includes(q) ||
        (p.assigned_office || '').toLowerCase().includes(q) ||
        (p.assigned_department || '').toLowerCase().includes(q) ||
        (p.proposer_office || '').toLowerCase().includes(q) ||
        (p.board_no || '').toLowerCase().includes(q)
      )
      .slice(0, 50);
  }, [candidateProposals, candidateSearch]);

  return (
    <div className="space-y-6">
      {readOnly && <p role="status" className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-base font-semibold text-blue-900">심사 종료 · 조회 전용 — {REVIEW_READ_ONLY_MESSAGE}</p>}
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-indigo-950 via-indigo-900 to-violet-900 text-white rounded-2xl p-6 shadow-md flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/30 border border-indigo-400/40 text-indigo-100 text-xs font-bold mb-2">
            <Sparkles className="w-3.5 h-3.5" />
            <span>번외 심사 · 9개 처 대표 우수제안 · 임원 4인 등급제</span>
          </div>
          <h2 className="text-2xl font-extrabold tracking-tight">
            {session?.title || '2026년 우수제안발표대회 심사 관리'}
          </h2>
          <p className="text-xs text-indigo-200 mt-1">
            각 처(9개 처·실·단) 대표 우수제안을 연결·수정하고, 4명 심사위원의 S(30)·A(25)·B(20)·C(15) 등급 채점 현황을 실시간 집계합니다.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadAll}
            className="px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold border border-white/20 flex items-center gap-1.5 transition"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>새로고침</span>
          </button>
          <Link
            href="/evaluator/contest"
            className="px-3.5 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold border border-white/25 flex items-center gap-1.5 transition"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>평가자 화면 미리보기</span>
          </Link>
          <button
            type="button"
            onClick={handleExportExcel}
            className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white text-xs font-bold shadow-lg flex items-center gap-1.5 transition"
          >
            <DownloadCloud className="w-4 h-4" />
            <span>{exporting ? '최신 점수 조회 중...' : '결과 엑셀 다운로드'}</span>
          </button>
        </div>
      </div>

      {/* 4 Judges Progress Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {judges.map((j) => {
          const doneCount = judgeProgress.get(j.name)?.size || 0;
          const pct = proposals.length > 0 ? Math.round((doneCount / proposals.length) * 100) : 0;
          return (
            <div key={j.id} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-md">
                  {j.dept}
                </span>
                <span className={`text-xs font-bold ${doneCount === proposals.length && proposals.length > 0 ? 'text-emerald-600' : 'text-slate-500'}`}>
                  {pct}%
                </span>
              </div>
              <div className="text-base font-extrabold text-slate-900 mb-1">{j.name}</div>
              <div className="text-xs text-slate-500 mb-2">
                제출 완료: <strong className="text-indigo-700">{doneCount}</strong> / {proposals.length}건
              </div>
              <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                <div className="h-full bg-indigo-600 rounded-full transition-all" style={{ width: `${pct}%` }} />
              </div>
            </div>
          );
        })}
      </div>

      {/* Proposals & Scores Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
          <div className="flex items-center gap-2">
            <Award className="w-4 h-4 text-indigo-600" />
            <h3 className="font-bold text-sm text-slate-900">각 처(9개) 대표 우수제안 심사 집계표</h3>
          </div>
          <span className="text-xs text-slate-500">
            창의성·실용성·효과성: <strong>S=30 · A=25 · B=20 · C=15점</strong> / 전파성: <strong>S=10 · A=8 · B=6 · C=4점</strong> (4개 항목 합계 만점 100점)
          </span>
        </div>

        {error ? (
          <div className="p-8 text-center text-sm text-rose-600">{error}</div>
        ) : loading ? (
          <div className="p-12 text-center text-xs text-slate-500">데이터를 불러오는 중...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-3 py-3 text-center w-12">순번</th>
                  <th className="px-3 py-3 text-center w-14">순위</th>
                  <th className="px-3 py-3 w-36">대표 처/실/단</th>
                  <th className="px-3 py-3 min-w-[240px]">제안 제목</th>
                  {judges.map(j => (
                    <th key={j.id} className="px-3 py-3 text-center whitespace-nowrap">{j.name}</th>
                  ))}
                  <th className="px-3 py-3 text-center whitespace-nowrap">진행</th>
                  <th className="px-3 py-3 text-center whitespace-nowrap">평균(100)</th>
                  <th className="px-3 py-3 text-center whitespace-nowrap">관리</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {proposals.map((p) => {
                  const byJudge = scoresByProposal.get(p.id);
                  const submitted = byJudge ? Array.from(byJudge.values()) : [];
                  const avg = submitted.length > 0
                    ? (submitted.reduce((s, v) => s + v.total_score, 0) / submitted.length).toFixed(1)
                    : '-';
                  const rank = rankingMap.get(p.id);

                  return (
                    <tr key={p.id} className="hover:bg-indigo-50/30 transition">
                      <td className="px-3 py-3 text-center font-mono text-slate-500">#{p.seq_no}</td>
                      <td className="px-3 py-3 text-center">
                        {rank ? (
                          <span className={`inline-flex items-center justify-center w-6 h-6 rounded-full font-extrabold text-xs ${
                            rank === 1 ? 'bg-amber-400 text-white' : rank === 2 ? 'bg-slate-400 text-white' : rank === 3 ? 'bg-orange-400 text-white' : 'bg-slate-100 text-slate-600'
                          }`}>
                            {rank}
                          </span>
                        ) : (
                          <span className="text-slate-300">-</span>
                        )}
                      </td>
                      <td className="px-3 py-3 font-bold text-indigo-800 whitespace-nowrap">
                        {p.assigned_office}
                      </td>
                      <td className="px-3 py-3 font-semibold text-slate-900">
                        <div className="line-clamp-2">{p.title}</div>
                      </td>
                      {judges.map(j => {
                        const sc = byJudge?.get(j.name);
                        return (
                          <td key={j.id} className="px-3 py-3 text-center whitespace-nowrap">
                            {sc ? (
                              <span className="inline-flex flex-col items-center">
                                <strong className="text-indigo-700 font-extrabold">{sc.total_score}점</strong>
                                <span className="text-[10px] text-slate-500">
                                  {scoreToContestGrade(sc.creativity) || '-'}·{scoreToContestGrade(sc.feasibility) || '-'}·{scoreToContestGrade(sc.effectiveness) || '-'}·{scoreToContestGrade(sc.dissemination, true) || '-'}
                                </span>
                              </span>
                            ) : (
                              <span className="text-slate-300">미제출</span>
                            )}
                          </td>
                        );
                      })}
                      <td className="px-3 py-3 text-center whitespace-nowrap">
                        <span className={`px-2 py-0.5 rounded-full font-bold ${
                          submitted.length === judges.length
                            ? 'bg-emerald-100 text-emerald-800'
                            : submitted.length > 0
                              ? 'bg-indigo-100 text-indigo-800'
                              : 'bg-slate-100 text-slate-500'
                        }`}>
                          {submitted.length}/{judges.length}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-center font-extrabold text-indigo-700 whitespace-nowrap">
                        {avg !== '-' ? `${avg}점` : '-'}
                      </td>
                      <td className="px-3 py-3 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={readOnly}
                            onClick={() => openAssignModal(p)}
                            className="px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 font-semibold inline-flex items-center gap-1 transition"
                          >
                            <Link2 className="w-3.5 h-3.5" />
                            <span>제안 연결/수정</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDetailProposal(p)}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold inline-flex items-center gap-1 transition"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>심사내역</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal 1: 심사내역 상세 & 개별 취소/초기화 */}
      {detailProposal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-indigo-50/70">
              <div>
                <span className="text-xs font-bold text-indigo-700">{detailProposal.assigned_office} 대표</span>
                <h3 className="text-base font-extrabold text-slate-900">{detailProposal.title}</h3>
              </div>
              <button type="button" onClick={() => setDetailProposal(null)} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-3">
              {judges.map((j) => {
                const sc = scoresByProposal.get(detailProposal.id)?.get(j.name);
                return (
                  <div key={j.id} className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <strong className="text-sm text-slate-900">{j.name}</strong>
                        <span className="text-slate-500">({j.dept})</span>
                        {sc ? (
                          <span className="px-2 py-0.5 rounded-full bg-indigo-600 text-white font-bold">
                            총점 {sc.total_score}점 / 100점
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-600 font-semibold">미제출</span>
                        )}
                      </div>
                      {sc && !readOnly && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => handleAdminScoreAction(detailProposal.id, j.name, 'unsubmit')}
                            className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-semibold"
                          >
                            제출 취소
                          </button>
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => handleAdminScoreAction(detailProposal.id, j.name, 'reset')}
                            className="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 font-semibold inline-flex items-center gap-1"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>초기화</span>
                          </button>
                        </div>
                      )}
                    </div>
                    {sc && (
                      <>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          <div className="bg-white rounded-lg p-2 border border-slate-200 text-center">
                            <span className="text-slate-400 block">창의성</span>
                            <strong className="text-indigo-700">{gradeLabel(sc.creativity, sc.creativity_grade)}</strong>
                          </div>
                          <div className="bg-white rounded-lg p-2 border border-slate-200 text-center">
                            <span className="text-slate-400 block">실용성</span>
                            <strong className="text-indigo-700">{gradeLabel(sc.feasibility, sc.feasibility_grade)}</strong>
                          </div>
                          <div className="bg-white rounded-lg p-2 border border-slate-200 text-center">
                            <span className="text-slate-400 block">효과성</span>
                            <strong className="text-indigo-700">{gradeLabel(sc.effectiveness, sc.effectiveness_grade)}</strong>
                          </div>
                          <div className="bg-white rounded-lg p-2 border border-slate-200 text-center">
                            <span className="text-slate-400 block">전파성</span>
                            <strong className="text-indigo-700">{gradeLabel(sc.dissemination, sc.dissemination_grade)}</strong>
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Modal 2: 대표 제안 연결 / 직접 수정 */}
      {assignSlot && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-indigo-50/70">
              <div>
                <span className="text-xs font-bold text-indigo-700">대표 슬롯 #{assignSlot.seq_no} · {assignSlot.assigned_office}</span>
                <h3 className="text-base font-extrabold text-slate-900">대표 우수제안 연결 또는 직접 수정</h3>
              </div>
              <button type="button" onClick={() => setAssignSlot(null)} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-6 pt-4 flex gap-2 border-b border-slate-200 pb-3">
              <button
                type="button"
                onClick={() => setAssignMode('link')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
                  assignMode === 'link' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                기존 0차·1차 제안에서 선택 연결
              </button>
              <button
                type="button"
                onClick={() => setAssignMode('edit')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
                  assignMode === 'edit' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                제목·내용 직접 수정
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex-1">
              {assignMode === 'link' ? (
                <div className="space-y-3">
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={candidateSearch}
                      onChange={(e) => setCandidateSearch(e.target.value)}
                      placeholder="제안 제목, 처/부서명, 게시판번호 검색..."
                      className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                  {candidatesLoading ? (
                    <div className="py-10 text-center text-xs text-slate-500">기존 제안 목록을 불러오는 중...</div>
                  ) : filteredCandidates.length === 0 ? (
                    <div className="py-10 text-center text-xs text-slate-400">검색 결과가 없습니다.</div>
                  ) : (
                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                      {filteredCandidates.map((cand) => (
                        <div key={cand.id} className="p-3 flex items-center justify-between gap-3 hover:bg-indigo-50/40 text-xs">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 mb-0.5">
                              <span className="font-mono bg-slate-100 px-1.5 py-0.5 rounded">#{cand.seq_no}</span>
                              {cand.board_no && <span className="font-mono">게시판 #{cand.board_no}</span>}
                              <span className="font-semibold text-indigo-700">{cand.assigned_office} {cand.assigned_department}</span>
                            </div>
                            <div className="font-bold text-slate-900 truncate">{cand.title}</div>
                          </div>
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => handleLinkCandidate(cand.id)}
                            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold shrink-0 transition disabled:opacity-50"
                          >
                            이 제안 연결
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <form onSubmit={handleSaveManualEdit} className="space-y-3 text-xs">
                  <div className="grid sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">대표 처/실/단</label>
                      <input
                        type="text"
                        value={editOffice}
                        onChange={(e) => setEditOffice(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">실행부서</label>
                      <input
                        type="text"
                        value={editDept}
                        onChange={(e) => setEditDept(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">제안 제목</label>
                    <input
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      required
                      className="w-full px-3 py-2 rounded-xl border border-slate-300"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">배경</label>
                    <textarea rows={3} value={editBackground} onChange={(e) => setEditBackground(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300" />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">추진내용</label>
                    <textarea rows={3} value={editContent} onChange={(e) => setEditContent(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300" />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">기대효과</label>
                    <textarea rows={3} value={editEffect} onChange={(e) => setEditEffect(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300" />
                  </div>
                  <div className="flex justify-end gap-2 pt-2">
                    <button type="button" onClick={() => setAssignSlot(null)} className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-semibold">취소</button>
                    <button type="submit" disabled={actionBusy} className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold flex items-center gap-1.5">
                      <CheckCircle className="w-4 h-4" />
                      <span>저장</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminContestPage() {
  return (
    <Suspense fallback={<div className="text-center py-20 text-slate-500 text-xs">페이지 로딩 중...</div>}>
      <AdminContestContent />
    </Suspense>
  );
}
