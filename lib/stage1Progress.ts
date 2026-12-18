import { DEFAULT_STAGE1_JUDGES } from './types';
import type { EvaluationSession } from './types';

export interface Stage1ProgressProposal { id: string; session_id: string }
export interface Stage1ProgressSubmission { id: string; session_id: string; proposal_id: string; evaluator_name: string; is_submitted: boolean }
export interface Stage1JudgeProgress { id: string; department: string; title: string; maskedName: string; assigned: number; completed: number; pending: number; percent: number | null }
export interface Stage1Progress {
  session: { id: string; title: string; readOnly: boolean };
  updatedAt: string;
  currentJudgeId: string | null;
  total: { proposals: number; judges: number; required: number; submitted: number; pending: number; completedProposals: number; percent: number | null };
  judges: Stage1JudgeProgress[];
}
const offices = ['사업계획처','사업개발처','시설관리처','시민회관체육운영처','공원수련관관리처','경영지원실','미래전략실','청렴감사단','안전총괄단'];
const percent = (completed: number, assigned: number) => assigned ? Math.round(completed / assigned * 1000) / 10 : null;
export function stage1ProgressNoticeKey(login: string, sessionId: string, judgeName: string) {
  return `gcuc_stage1_progress_seen:${login}:${sessionId}:${judgeName}`;
}
export function buildStage1Progress(session: EvaluationSession, proposals: Stage1ProgressProposal[], submissions: Stage1ProgressSubmission[], options: { judgeName?: string; readOnly?: boolean; updatedAt?: string } = {}): Stage1Progress {
  const roster = session.judges ?? DEFAULT_STAGE1_JUDGES;
  if (new Set(roster.map(j => j.name)).size !== roster.length || roster.some(j => !j.name?.trim())) throw new Error('심사위원 명단 확인이 필요합니다.');
  const proposalIds = new Set(proposals.filter(p => p.session_id === session.id).map(p => p.id));
  const completedByName = new Map(roster.map(j => [j.name, new Set<string>()]));
  for (const record of submissions) {
    if (record.session_id !== session.id || !record.id.startsWith('stage1-score-') || record.is_submitted !== true || !proposalIds.has(record.proposal_id)) continue;
    completedByName.get(record.evaluator_name)?.add(record.proposal_id);
  }
  let currentJudgeId: string | null = null;
  const rows = roster.map((judge, index) => {
    const id = judge.id || `judge-${index + 1}`, completed = completedByName.get(judge.name)!.size;
    if (judge.name === options.judgeName) currentJudgeId = id;
    return { id, department: judge.dept, title: judge.title, maskedName: `${Array.from(judge.name.trim())[0]}00`, assigned: proposalIds.size, completed, pending: proposalIds.size - completed, percent: percent(completed, proposalIds.size) };
  });
  if (new Set(rows.map(j => j.id)).size !== rows.length) throw new Error('심사위원 식별 정보 확인이 필요합니다.');
  const rank = (department: string) => { const index = offices.indexOf(department); return index < 0 ? offices.length : index; };
  rows.sort((a, b) => rank(a.department) - rank(b.department));
  const required = proposalIds.size * roster.length, submitted = rows.reduce((sum, row) => sum + row.completed, 0);
  return { session: { id: session.id, title: session.title, readOnly: Boolean(options.readOnly) }, updatedAt: options.updatedAt || new Date().toISOString(), currentJudgeId,
    total: { proposals: proposalIds.size, judges: roster.length, required, submitted, pending: required - submitted, completedProposals: roster.length ? Array.from(proposalIds).filter(id => roster.every(j => completedByName.get(j.name)!.has(id))).length : 0, percent: percent(submitted, required) }, judges: rows };
}
