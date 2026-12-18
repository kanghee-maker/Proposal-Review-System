import 'server-only';
import { createHash } from 'node:crypto';
import { supabase } from './supabaseClient';
import { reportProposals, reportSessions } from './resultReportData';
import { getDefaultStage1Criteria, toSupabaseProposal } from './store';
import { getStage0ReviewLinks, saveStage0ReviewLinks, Stage0ReviewLinks } from './stage0ReviewLinks';
import { attachManualReviewDetails } from './manualReviewGate';
import { getManualReleasedIds } from './manualReviewStore';
import { isStage0EvaluationExcluded } from './proposalWithdrawals';
import { ADDITIONAL_REVIEW_START } from './reviewAccess';
import { isLockedReviewSession } from './reviewLock';
import { CommitteeJudge, DEFAULT_STAGE1_JUDGES, Evaluation, EvaluationSession, Proposal } from './types';

export interface Stage1BridgeParams {
  sourceSessionId: string; newTitle?: string; year?: string; description?: string;
  filterOnlyYes?: boolean; selectedProposalIds?: string[]; judges?: CommitteeJudge[]; dryRun?: boolean;
}

async function sessionRows(table: 'proposals' | 'evaluations', sessionId: string): Promise<any[]> {
  const result: any[] = []; let last = '';
  for (;;) {
    let query = supabase.from(table).select('*').eq('session_id', sessionId).order('id').limit(500);
    if (last) query = query.gt('id', last);
    const { data, error } = await query;
    if (error || !data) throw new Error('연계할 원본 자료를 DB에서 확인하지 못했습니다. 연계를 중단합니다.');
    result.push(...data);
    if (data.length < 500) return result;
    const next: unknown = data[data.length - 1].id;
    if (typeof next !== 'string' || next <= last) throw new Error('연계 자료 페이지 확인 실패');
    last = next;
  }
}

export async function createStage1Bridge(params: Stage1BridgeParams) {
  const sessions = await reportSessions();
  const source = sessions.find(s => s.id === params.sourceSessionId);
  if (!source || source.stage !== 'STAGE_0' || source.status === 'DRAFT' || isLockedReviewSession(source.id) ||
      Date.parse(source.created_at) < Date.parse(ADDITIONAL_REVIEW_START)) {
    throw new Error('추가 접수 0차 회차를 확인해 주세요. 기존 완료 회차는 변경하지 않습니다.');
  }
  // A deterministic key reserves one bridge per source, including concurrent/retry requests.
  const id = `session-stage1-bridge-${createHash('sha256').update(source.id).digest('hex').slice(0, 24)}`;
  const alreadyLinked = sessions.find(s => s.id === id || (s.stage === 'STAGE_1' && s.source_session_id === source.id));
  if (alreadyLinked && alreadyLinked.status !== 'DRAFT') {
    const [rows, links] = await Promise.all([sessionRows('proposals', alreadyLinked.id), getStage0ReviewLinks(alreadyLinked.id)]);
    if (!links || rows.length !== alreadyLinked.proposals_count || rows.some(p => !links.sourceProposalIds[p.id] || !links.proposalSnapshots?.[p.id])) {
      throw new Error('기존 연계 자료 확인이 필요합니다. 기존 회차를 덮어쓰거나 새로 만들지 않습니다.');
    }
    return { session: alreadyLinked, proposalsCount: rows.length, alreadyExists: true, dryRun: Boolean(params.dryRun) };
  }

  const [allProposals, evaluations, released] = await Promise.all([
    reportProposals(), sessionRows('evaluations', source.id), getManualReleasedIds(source.id)
  ]);
  const visible = await attachManualReviewDetails(allProposals.filter(p => p.session_id === source.id));
  const eligible = visible.filter(p => !isStage0EvaluationExcluded(p) && (!released || released.has(p.id)));
  const latest = new Map<string, Evaluation>();
  for (const e of evaluations as Evaluation[]) {
    if (e.id.startsWith('stage1-score-')) continue;
    const old = latest.get(e.proposal_id);
    if (!old || Date.parse(e.updated_at || e.submitted_at || '') > Date.parse(old.updated_at || old.submitted_at || '')) latest.set(e.proposal_id, e);
  }
  const unfinished = eligible.filter(p => {
    const e = latest.get(p.id);
    return !e?.is_submitted || e.department_name !== p.assigned_department || !['Yes', 'No'].includes(e.answers?.result || '') || !e.answers?.opinion?.trim();
  });
  if (!eligible.length || unfinished.length) throw new Error(`0차 최종 제출 미완료 ${unfinished.length}건이 있어 1차 연계를 진행하지 않습니다.`);
  const selected = params.selectedProposalIds?.length ? new Set(params.selectedProposalIds) : null;
  if (selected && Array.from(selected).some(key => !eligible.some(p => p.id === key))) throw new Error('1차로 연계할 평가대상 제안이 없습니다. 심사 철회·중복·평가 제외 여부를 확인해 주세요.');
  const targets = eligible.filter(p => (!selected || selected.has(p.id)) &&
    (params.filterOnlyYes === false || latest.get(p.id)!.answers.result === 'Yes'))
    .sort((a, b) => a.seq_no - b.seq_no || a.id.localeCompare(b.id));
  if (!targets.length) throw new Error('0차에서 수용(Yes)된 1차 연계 대상이 없습니다.');
  const judges = params.judges?.length ? params.judges : DEFAULT_STAGE1_JUDGES;
  if (!judges.length || new Set(judges.map(j => j.name?.trim())).size !== judges.length || judges.some(j => !j.id || !j.name?.trim())) throw new Error('1차 심사위원 명단 확인이 필요합니다.');
  const newSession: EvaluationSession = {
    id, title: params.newTitle?.trim() || `${source.title.replace('(0차 부서평가)', '').trim()} (1차 제안심사)`,
    year: params.year || source.year, description: params.description || '추가 접수 0차 최종 수용 제안 연계 · 원본 및 부서 검토의견 보존',
    stage: 'STAGE_1', source_session_id: source.id, judges, status: 'ACTIVE',
    created_at: alreadyLinked?.created_at || new Date().toISOString(), proposals_count: targets.length,
    criteria: getDefaultStage1Criteria().map(c => ({ ...c, label: ({ creativity: '창의성 (30점)', feasibility: '실현성 (30점)', effectiveness: '효과성 (30점)', dissemination: '전파성 (10점)' } as Record<string, string>)[c.key] || c.label }))
  };
  const clones: Proposal[] = targets.map((p, index) => {
    const e = latest.get(p.id)!;
    return { ...p, id: `${id}-prop-${index + 1}`, session_id: id, seq_no: p.seq_no,
      stage0_result: e.answers.result, stage0_opinion: e.answers.opinion, stage0_dept: e.department_name,
      status: '미평가', stage1_is_closed: false, stage1_decision: '심사대기', stage1_avg_score: undefined, stage1_review_date: undefined };
  });
  const links: Stage0ReviewLinks = {
    sourceSessionId: source.id,
    sourceProposalIds: Object.fromEntries(clones.map((p, index) => [p.id, targets[index].id])),
    sessionMetadata: { stage: 'STAGE_1', source_session_id: source.id, judges },
    proposalSnapshots: Object.fromEntries(clones.map(p => [p.id, {
      background: p.background, content: p.content, expected_effect: p.expected_effect, attachment_note: p.attachment_note,
      extra_sheets: p.extra_sheets, attachments: p.attachments || [], manual_review: p.manual_review,
      review_result: p.review_result, comparison_target: p.comparison_target, review_basis: p.review_basis
    }]))
  };
  const summary = { eligible: eligible.length, completed: eligible.length, excluded: visible.length - eligible.length,
    accepted: eligible.filter(p => latest.get(p.id)!.answers.result === 'Yes').length,
    attachments: clones.reduce((n, p) => n + (p.attachments?.length || 0), 0), judges: judges.length };
  if (params.dryRun) return { session: newSession, proposalsCount: clones.length, alreadyExists: false, dryRun: true, summary };

  // The legacy DB schema has no stage/source/judges columns. Durable metadata lives in the link record.
  const { stage, source_session_id, judges: roster, ...sessionRow } = newSession;
  const reserved = await supabase.from('evaluation_sessions').upsert({ ...sessionRow, status: 'DRAFT' }, { onConflict: 'id', ignoreDuplicates: true }).select('id');
  if (reserved.error) throw new Error('1차 회차 예약 저장 실패. 활성화하지 않았습니다.');
  const check = await supabase.from('evaluation_sessions').select('id,status,title,proposals_count').eq('id', id).single();
  if (check.error || check.data?.status !== 'DRAFT' || check.data.title !== newSession.title || check.data.proposals_count !== targets.length) throw new Error('다른 요청에서 연계를 진행했습니다. 회차 목록을 새로고침해 주세요.');
  const expected = clones.map(toSupabaseProposal);
  for (let i = 0; i < expected.length; i += 50) {
    const saved = await supabase.from('proposals').upsert(expected.slice(i, i + 50), { onConflict: 'id', ignoreDuplicates: true }).select('id');
    if (saved.error) throw new Error('1차 제안 저장 실패. 회차는 준비 상태이며 활성화하지 않았습니다. 동일 요청을 재시도할 수 있습니다.');
  }
  const savedRows = await sessionRows('proposals', id);
  if (savedRows.length !== expected.length || expected.some(row => {
    const saved = savedRows.find(p => p.id === row.id);
    return !saved || Object.entries(row).some(([key, value]) => saved[key] !== value);
  })) throw new Error('1차 제안 저장 대조 실패. 회차를 활성화하지 않았습니다.');
  await saveStage0ReviewLinks(id, links, true);
  const savedLinks = await getStage0ReviewLinks(id);
  if (JSON.stringify(savedLinks) !== JSON.stringify(links)) throw new Error('원문·첨부파일·0차 연결 정보 대조 실패');
  // Freeze only the completed source session status; original proposals/evaluations remain untouched.
  const closed = await supabase.from('evaluation_sessions').update({ status: 'CLOSED' }).eq('id', source.id).select('id');
  if (closed.error || closed.data?.length !== 1) throw new Error('0차 조회 전용 전환 확인 실패. 1차를 활성화하지 않았습니다.');
  const active = await supabase.from('evaluation_sessions').update({ status: 'ACTIVE' }).eq('id', id).eq('status', 'DRAFT').select('id');
  if (active.error || active.data?.length !== 1) throw new Error('1차 활성화 확인 실패. 동일 요청을 다시 시도해 주세요.');
  return { session: newSession, proposalsCount: clones.length, alreadyExists: false, dryRun: false, summary };
}
