'use client';

import React, { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useParams, useSearchParams } from 'next/navigation';
import { ArrowLeft, Sparkles, Send, AlertCircle, FileText, Check, Paperclip, Download, Building2 } from 'lucide-react';
import {
  Proposal,
  CommitteeScore,
  ContestGrade,
  CONTEST_GRADE_OPTIONS,
  DEFAULT_CONTEST_JUDGES,
  contestGradeToScore,
  scoreToContestGrade
} from '@/lib/types';
import GradeCriteria from '../GradeCriteria';

interface CriterionConfig {
  key: 'creativity' | 'feasibility' | 'effectiveness' | 'dissemination';
  number: number;
  label: string;
  desc: string;
}

const CRITERIA_LIST: CriterionConfig[] = [
  { key: 'creativity', number: 1, label: '창의성', desc: '독창성 및 기존 관행 개선 정도' },
  { key: 'feasibility', number: 2, label: '실현성', desc: '기술적·행정적 실행 가능성 및 예산 적정성' },
  { key: 'effectiveness', number: 3, label: '효과성', desc: '예산 절감, 업무 능률 및 시민 만족도 증진 효과' },
  { key: 'dissemination', number: 4, label: '전파성', desc: '타 부서 또는 전사적 확산 가능성 및 파급 효과' }
];

function ContestEvaluateProposalContent() {
  const router = useRouter();
  const params = useParams();
  const searchParams = useSearchParams();
  const proposalId = params.id as string;

  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [judgeName, setJudgeName] = useState<string>('');
  const [judgeDept, setJudgeDept] = useState<string>('');
  const [judgeTitle, setJudgeTitle] = useState<string>('심사위원');
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState('');

  // 등급 선택 상태 (S=30, A=25, B=20, C=15)
  const [grades, setGrades] = useState<Record<CriterionConfig['key'], ContestGrade | null>>({
    creativity: null,
    feasibility: null,
    effectiveness: null,
    dissemination: null
  });
  const [opinion, setOpinion] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [saveToast, setSaveToast] = useState<string>('');
  const [isSubmitted, setIsSubmitted] = useState<boolean>(false);

  const creativityScore = grades.creativity ? contestGradeToScore(grades.creativity) : 0;
  const feasibilityScore = grades.feasibility ? contestGradeToScore(grades.feasibility) : 0;
  const effectivenessScore = grades.effectiveness ? contestGradeToScore(grades.effectiveness) : 0;
  const disseminationScore = grades.dissemination ? contestGradeToScore(grades.dissemination) : 0;
  const totalScore = creativityScore + feasibilityScore + effectivenessScore + disseminationScore;
  const selectedCount = Object.values(grades).filter(Boolean).length;
  const allSelected = selectedCount === 4;

  const sessionId = proposal?.session_id || searchParams.get('session_id') || '';
  const returnParams = new URLSearchParams({ judge: judgeName });
  if (sessionId) returnParams.set('session_id', sessionId);
  const returnLink = `/evaluator/contest?${returnParams}`;

  useEffect(() => {
    let jName = searchParams.get('judge') || '';
    if (!jName && typeof window !== 'undefined') {
      jName = localStorage.getItem('gcuc_dept_name') || DEFAULT_CONTEST_JUDGES[0]?.name || '사장';
    }
    const matched = DEFAULT_CONTEST_JUDGES.find(j => j.name === jName);
    setJudgeName(jName);
    setJudgeDept(matched?.dept || (typeof window !== 'undefined' ? localStorage.getItem('gcuc_judge_dept') || '' : ''));
    setJudgeTitle(matched?.title || '심사위원');

    const controller = new AbortController();
    setLoading(true);
    setLoadError('');
    setProposal(null);
    const requestOptions = { cache: 'no-store' as const, signal: controller.signal };

    fetch(`/api/proposals?id=${encodeURIComponent(proposalId)}`, requestOptions)
      .then(async response => {
        if (!response.ok) throw new Error('제안 자료를 불러오지 못했습니다.');
        const prop: Proposal | null = await response.json();
        if (!prop) return [null, []] as const;
        const query = new URLSearchParams({ session_id: prop.session_id, proposal_id: proposalId, include_draft: '1' });
        const scoresResponse = await fetch(`/api/contest/scores?${query}`, requestOptions);
        if (!scoresResponse.ok) throw new Error('기존 심사 점수를 불러오지 못했습니다.');
        const scoreList: CommitteeScore[] = await scoresResponse.json();
        return [prop, scoreList] as const;
      })
      .then(([prop, scoreList]) => {
        if (controller.signal.aborted) return;
        setProposal(prop || null);
        if (prop && Array.isArray(scoreList) && jName) {
          const finalScore = scoreList.find((s: CommitteeScore) => s.judge_name === jName && !s.is_draft);
          const draft = scoreList.find((s: CommitteeScore) => s.judge_name === jName && s.is_draft);
          const existing =
            draft && (!finalScore || Date.parse(draft.submitted_at || '') > Date.parse(finalScore.submitted_at || ''))
              ? draft
              : finalScore;

          setIsSubmitted(Boolean(finalScore));
          setGrades({
            creativity: existing?.creativity_grade ?? scoreToContestGrade(existing?.creativity),
            feasibility: existing?.feasibility_grade ?? scoreToContestGrade(existing?.feasibility),
            effectiveness: existing?.effectiveness_grade ?? scoreToContestGrade(existing?.effectiveness),
            dissemination: existing?.dissemination_grade ?? scoreToContestGrade(existing?.dissemination)
          });
          setOpinion(existing?.opinion && existing.opinion !== '-' ? existing.opinion : '');
        }
        setLoading(false);
      })
      .catch(err => {
        if (controller.signal.aborted) return;
        console.error(err);
        setLoadError('제안 또는 저장된 심사 점수를 불러오지 못했습니다. 다시 시도해 주세요.');
        setLoading(false);
      });
    return () => controller.abort();
  }, [proposalId, searchParams]);

  const handleSelectGrade = (key: CriterionConfig['key'], grade: ContestGrade) => {
    setGrades(prev => ({ ...prev, [key]: grade }));
  };

  const handleSaveScore = async (isFinal: boolean) => {
    if (!proposal || !judgeName) return;
    if (isFinal && !allSelected) {
      alert('4개 평가 항목(창의성·실현성·효과성·전파성) 모두 등급(S·A·B·C)을 선택해 주세요.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        proposal_id: proposal.id,
        session_id: proposal.session_id,
        judge_name: judgeName,
        judge_dept: judgeDept,
        judge_title: judgeTitle,
        creativity: creativityScore,
        feasibility: feasibilityScore,
        effectiveness: effectivenessScore,
        dissemination: disseminationScore,
        creativity_grade: grades.creativity,
        feasibility_grade: grades.feasibility,
        effectiveness_grade: grades.effectiveness,
        dissemination_grade: grades.dissemination,
        opinion: opinion.trim() || '-',
        is_draft: !isFinal
      };

      const res = await fetch('/api/contest/scores', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();

      if (res.ok && data.success) {
        if (isFinal) {
          setIsSubmitted(true);
          alert(`[${data.score.judge_name}] 우수제안발표대회 채점 결과(총점 ${data.score.total_score}점 / 120점)가 최종 제출되었습니다!`);
          router.push(returnLink);
        } else {
          setIsSubmitted(false);
          setSaveToast('임시저장 완료되었습니다.');
          setTimeout(() => setSaveToast(''), 2500);
        }
      } else {
        alert(data.error || '채점 저장 중 오류가 발생했습니다.');
      }
    } catch {
      alert('서버 통신 중 오류가 발생했습니다.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelSubmission = async () => {
    if (!proposal || !judgeName) return;
    if (!window.confirm('제출 완료 상태를 취소하고 임시저장(작성중) 상태로 되돌리시겠습니까?\n(선택하신 등급과 검토 의견은 그대로 유지됩니다.)')) {
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/contest/scores', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'unsubmit',
          proposal_id: proposal.id,
          session_id: proposal.session_id,
          judge_name: judgeName
        })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setIsSubmitted(false);
        setSaveToast('제출이 취소되어 임시저장 상태로 전환되었습니다.');
        setTimeout(() => setSaveToast(''), 3000);
      } else {
        alert(data.error || '제출 취소 중 오류가 발생했습니다.');
      }
    } catch {
      alert('서버 통신 중 오류가 발생했습니다.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetScore = async () => {
    if (!proposal || !judgeName) return;
    if (!window.confirm('선택하신 등급과 검토 의견을 모두 삭제하고 최초 상태(미채점)로 초기화하시겠습니까?')) {
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/contest/scores', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reset',
          proposal_id: proposal.id,
          session_id: proposal.session_id,
          judge_name: judgeName
        })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setIsSubmitted(false);
        setGrades({ creativity: null, feasibility: null, effectiveness: null, dissemination: null });
        setOpinion('');
        setSaveToast('내용이 최초 상태(미채점)로 초기화되었습니다.');
        setTimeout(() => setSaveToast(''), 3000);
      } else {
        alert(data.error || '내용 초기화 중 오류가 발생했습니다.');
      }
    } catch {
      alert('서버 통신 중 오류가 발생했습니다.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <div className="text-center py-20 text-slate-500 text-sm">제안 및 심사 정보를 불러오는 중...</div>;
  }

  if (!proposal) {
    return (
      <div className="bg-white rounded-2xl p-8 text-center border border-slate-200">
        <p className="text-sm text-slate-600 mb-4">{loadError || '해당 제안을 찾을 수 없습니다.'}</p>
        <Link href={returnLink} className="text-xs text-indigo-600 font-semibold underline">
          우수제안발표대회 목록으로 돌아가기
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href={returnLink}
          className="inline-flex items-center gap-1.5 text-xs text-slate-600 hover:text-slate-900 bg-white border border-slate-200 px-3.5 py-2 rounded-xl transition shadow-sm font-semibold"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>우수제안발표대회 대상 목록으로 돌아가기</span>
        </Link>

        {saveToast && (
          <span className="text-xs text-indigo-800 bg-indigo-50 border border-indigo-200 px-3 py-1.5 rounded-xl font-semibold flex items-center gap-1 animate-pulse">
            <Check className="w-3.5 h-3.5" />
            {saveToast}
          </span>
        )}
      </div>

      {/* Main 2-Column Grid (Same structure as Stage 1) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-6">
        {/* Left Column: 제안 원문 상세 (7 cols) */}
        <div className="min-w-0 break-words xl:col-span-7 bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 shadow-sm space-y-4 sm:space-y-5">
          <div className="border-b border-slate-100 pb-3 sm:pb-4">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 text-[15px] sm:text-xs mb-2">
              <span className="bg-slate-100 text-slate-600 font-mono font-bold px-2 py-0.5 rounded">
                대표 #{proposal.seq_no}
              </span>
              <span className="bg-indigo-50 text-indigo-800 border border-indigo-200 px-2.5 py-0.5 rounded-full font-bold">
                대표 처: {proposal.assigned_office || proposal.proposer_office}
              </span>
              {proposal.board_no && (
                <span className="bg-slate-100 text-slate-600 px-2 py-0.5 rounded font-mono">
                  {proposal.board_no.startsWith('대표-') ? proposal.board_no : `게시판 #${proposal.board_no}`}
                </span>
              )}
              {proposal.category && proposal.category !== proposal.assigned_office && (
                <span className="bg-sky-50 text-sky-700 px-2 py-0.5 rounded-full font-semibold">
                  분야: {proposal.category}
                </span>
              )}
            </div>

            <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 leading-snug">
              {proposal.title}
            </h2>
          </div>

          {proposal.stage0_opinion && (
            <div className="rounded-xl border-2 border-sky-200 bg-sky-50/60 p-4 text-xs space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-sky-900 flex items-center gap-1.5">
                  <Building2 className="w-4 h-4 text-sky-600" />
                  <span>0차 부서평가 검토 의견{proposal.stage0_dept && ` (${proposal.stage0_dept})`}</span>
                </span>
                {proposal.stage0_result && (
                  <span className="px-2.5 py-0.5 rounded-full bg-sky-600 text-white font-bold">
                    {proposal.stage0_result === 'Yes' ? '채택' : proposal.stage0_result === 'No' ? '불채택' : proposal.stage0_result}
                  </span>
                )}
              </div>
              <div className="bg-white p-3 rounded-lg border border-sky-100 text-slate-700 leading-relaxed whitespace-pre-wrap">
                {proposal.stage0_opinion}
              </div>
            </div>
          )}

          {/* 메타 카드 */}
          <div className="bg-slate-50 rounded-xl p-4 border border-slate-100 grid sm:grid-cols-2 gap-3 text-xs">
            <div>
              <span className="text-slate-400 block mb-0.5">제안자 소속</span>
              <strong className="text-slate-800 font-medium">
                {proposal.proposer_division} &gt; {proposal.proposer_office} {proposal.proposer_department !== proposal.proposer_office ? proposal.proposer_department : ''}
              </strong>
            </div>
            <div>
              <span className="text-slate-400 block mb-0.5">접수 일시</span>
              <span className="text-slate-700 font-mono">{proposal.submitted_at || '-'}</span>
            </div>
            <div>
              <span className="text-slate-400 block mb-0.5">대표 처 / 실행 부서</span>
              <span className="text-indigo-700 font-bold">
                {proposal.assigned_office} {proposal.assigned_department && proposal.assigned_department !== proposal.assigned_office ? `(${proposal.assigned_department})` : ''}
              </span>
            </div>
          </div>

          {/* 중복/유사 제안 검토 알림 */}
          {(proposal.is_duplicate === '중복' || proposal.review_result) && (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 space-y-1.5">
              <strong className="font-bold flex items-center gap-1.5 text-red-800">
                <AlertCircle className="w-4 h-4" />
                기존 제안 중복·유사 여부 검토 안내 {proposal.review_result ? `(${proposal.review_result})` : ''}
              </strong>
              {proposal.duplicate_title && (
                <p className="text-[15px] leading-relaxed">중복 제안 이력: <strong>{proposal.duplicate_title}</strong></p>
              )}
              {proposal.comparison_target && (
                <p className="text-[15px] leading-relaxed">비교 대상 제안: <strong>{proposal.comparison_target}</strong></p>
              )}
              {proposal.review_basis && (
                <p className="text-[15px] leading-relaxed text-red-800/90">판단 근거: {proposal.review_basis}</p>
              )}
            </div>
          )}

          {/* 제안서 상세 내용 */}
          <div className="space-y-3 pt-2">
            <h4 className="font-bold text-slate-800 text-xs sm:text-sm flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-indigo-600" />
              <span>제안서 본문 상세 내용</span>
            </h4>

            {proposal.background || proposal.content || proposal.expected_effect ? (
              <div className="border border-slate-200 rounded-xl overflow-hidden bg-white divide-y divide-slate-200 text-xs">
                {proposal.background && (
                  <div className="grid sm:grid-cols-12">
                    <div className="sm:col-span-2 bg-slate-50 px-3.5 py-3 font-bold text-slate-700 flex items-start sm:border-r border-slate-200">
                      배 경
                    </div>
                    <div className="sm:col-span-10 p-3.5 text-slate-800 whitespace-pre-wrap leading-relaxed">
                      {proposal.background}
                    </div>
                  </div>
                )}
                {proposal.content && (
                  <div className="grid sm:grid-cols-12">
                    <div className="sm:col-span-2 bg-slate-50 px-3.5 py-3 font-bold text-slate-700 flex items-start sm:border-r border-slate-200">
                      추진내용
                    </div>
                    <div className="sm:col-span-10 p-3.5 text-slate-800 whitespace-pre-wrap leading-relaxed">
                      {proposal.content}
                    </div>
                  </div>
                )}
                {proposal.expected_effect && (
                  <div className="grid sm:grid-cols-12">
                    <div className="sm:col-span-2 bg-slate-50 px-3.5 py-3 font-bold text-slate-700 flex items-start sm:border-r border-slate-200">
                      기대효과
                    </div>
                    <div className="sm:col-span-10 p-3.5 text-slate-800 whitespace-pre-wrap leading-relaxed">
                      {proposal.expected_effect}
                    </div>
                  </div>
                )}
                {proposal.attachment_note && (
                  <div className="grid sm:grid-cols-12">
                    <div className="sm:col-span-2 bg-slate-50 px-3.5 py-3 font-bold text-slate-700 flex items-start sm:border-r border-slate-200">
                      첨부 자료 안내
                    </div>
                    <div className="sm:col-span-10 p-3.5 text-slate-600 whitespace-pre-wrap leading-relaxed">
                      {proposal.attachment_note}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="bg-slate-50 rounded-xl p-4 border border-slate-100 text-xs text-slate-700 leading-relaxed">
                {proposal.title}
              </div>
            )}

            {proposal.extra_sheets && proposal.extra_sheets.length > 0 && (
              <div className="space-y-3 pt-2">
                {proposal.extra_sheets.map((sheet, sIdx) => (
                  <div key={sIdx} className="border border-slate-200 rounded-xl overflow-hidden bg-white">
                    <div className="bg-slate-100 px-3.5 py-2 border-b border-slate-200 font-bold text-xs text-slate-800">
                      <span>[추가 시트] {sheet.sheetName}</span>
                    </div>
                    <div className="overflow-x-auto max-h-80">
                      <table className="w-full text-[15px] border-collapse">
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
          </div>

          {/* 첨부파일 섹션 */}
          <div className="space-y-2 pt-2">
            <h4 className="font-bold text-slate-800 text-xs flex items-center gap-1.5">
              <Paperclip className="w-4 h-4 text-indigo-600" />
              <span>제안서 첨부파일 ({(proposal.attachments || []).length}건)</span>
            </h4>
            {(proposal.attachments || []).length === 0 ? (
              <div className="bg-slate-50 rounded-xl p-3 border border-slate-100 text-xs text-slate-400">
                등록된 첨부파일이 없습니다.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden bg-white">
                {(proposal.attachments || []).map((att) => (
                  <div key={att.id} className="p-3 flex items-center justify-between gap-2 hover:bg-slate-50 transition text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="w-4 h-4 text-slate-400 flex-shrink-0" />
                      <span className="font-medium text-slate-800 truncate">{att.name}</span>
                    </div>
                    <a
                      href={att.static_url || `/api/proposals/attachments?attachment_id=${encodeURIComponent(att.id)}`}
                      download={att.name}
                      className="px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 font-semibold flex items-center gap-1 flex-shrink-0 transition"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>다운로드</span>
                    </a>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: 우수제안발표대회 등급제 채점표 (5 cols) */}
        <div className="xl:col-span-5">
          <div className="bg-white rounded-2xl border-2 border-indigo-300 p-5 sm:p-6 shadow-md space-y-5 sticky top-20">
            <div className="border-b border-slate-100 pb-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-slate-900">우수제안발표대회 채점표</h3>
                  <p className="text-xs text-indigo-700 font-semibold">
                    심사위원: [{judgeDept}] {judgeName}
                  </p>
                </div>
              </div>
              <div className="text-right shrink-0">
                <span className="text-[12px] text-slate-400 block">
                  최종 총점 ({selectedCount}/4 선택)
                </span>
                <strong className="text-2xl font-extrabold text-indigo-600">
                  {totalScore}점
                </strong>
                <span className="text-xs text-slate-400 font-semibold"> / 120</span>
              </div>
            </div>

            <GradeCriteria />

            <div className="space-y-4 text-xs">
              {CRITERIA_LIST.map((crit) => {
                const selectedGrade = grades[crit.key];
                const selectedScore = selectedGrade ? contestGradeToScore(selectedGrade) : null;

                return (
                  <div
                    key={crit.key}
                    className={`p-3.5 rounded-xl border transition space-y-2.5 ${
                      selectedGrade
                        ? 'bg-indigo-50/40 border-indigo-200'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <label className="font-bold text-slate-900 text-sm">
                          {crit.number}. {crit.label}
                        </label>
                        <p className="text-[11px] text-slate-500 mt-0.5">{crit.desc}</p>
                      </div>
                      <div className="shrink-0">
                        {selectedGrade ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 text-white font-extrabold text-xs shadow-xs">
                            <span>{selectedGrade}등급</span>
                            <span>({selectedScore}점)</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-slate-200/80 text-slate-500 font-semibold text-xs">
                            등급 미선택
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-4 gap-2">
                      {CONTEST_GRADE_OPTIONS.map((opt) => {
                        const isSelected = selectedGrade === opt.grade;
                        return (
                          <button
                            key={opt.grade}
                            type="button"
                            onClick={() => handleSelectGrade(crit.key, opt.grade)}
                            className={`py-2.5 px-2 rounded-xl border-2 transition flex flex-col items-center justify-center gap-0.5 ${
                              isSelected
                                ? 'bg-indigo-600 border-indigo-700 text-white shadow-md shadow-indigo-500/25 scale-[1.02]'
                                : 'bg-white border-slate-200 text-slate-700 hover:border-indigo-400 hover:bg-indigo-50/60'
                            }`}
                          >
                            <span className={`text-lg font-extrabold leading-none ${isSelected ? 'text-white' : 'text-indigo-700'}`}>
                              {opt.grade}
                            </span>
                            <span className={`text-[11px] font-bold ${isSelected ? 'text-indigo-100' : 'text-slate-600'}`}>
                              {opt.score}점
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              {/* 5. 심사위원 의견 */}
              <div>
                <label className="block font-bold text-slate-800 text-sm mb-1.5">
                  5. 심사위원 검토 의견 (Opinion) <span className="text-xs font-normal text-slate-500">· 선택</span>
                </label>
                <textarea
                  rows={4}
                  value={opinion}
                  onChange={(e) => setOpinion(e.target.value)}
                  placeholder="우수제안 발표에 대한 심사 의견(강점, 발전 방향 등)을 입력해 주세요..."
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-3 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 leading-relaxed"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 space-y-2.5">
              {isSubmitted && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-indigo-50 border border-indigo-200 text-xs">
                  <span className="font-bold text-indigo-900">✓ 현재 최종 제출 완료 상태입니다.</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleCancelSubmission}
                      className="px-3 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-xs transition disabled:opacity-50"
                    >
                      제출 취소 (임시저장 전환)
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleResetScore}
                      className="px-3 py-1 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 font-bold text-xs transition disabled:opacity-50"
                    >
                      내용 초기화
                    </button>
                  </div>
                </div>
              )}
              <div className="flex gap-2">
                {!isSubmitted && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleResetScore}
                    className="py-3 px-3 rounded-xl bg-white hover:bg-slate-100 text-slate-600 border border-slate-300 font-semibold text-xs transition disabled:opacity-50 whitespace-nowrap"
                  >
                    내용 초기화
                  </button>
                )}
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleSaveScore(false)}
                  className="flex-1 py-3 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs transition disabled:opacity-50 whitespace-nowrap"
                >
                  임시저장
                </button>
                <button
                  type="button"
                  disabled={submitting || !allSelected}
                  onClick={() => handleSaveScore(true)}
                  className="flex-[2] py-3 px-4 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white font-bold text-xs shadow-lg shadow-indigo-600/25 flex items-center justify-center gap-1.5 transition disabled:opacity-50 whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {submitting
                      ? '제출 중...'
                      : allSelected
                        ? `심사 채점 제출 (${totalScore}점)`
                        : `4개 항목 등급 선택 필요 (${selectedCount}/4)`}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function ContestEvaluateProposalPage() {
  return (
    <Suspense fallback={<div className="text-center py-20 text-slate-500 text-xs">페이지 로딩 중...</div>}>
      <ContestEvaluateProposalContent />
    </Suspense>
  );
}
