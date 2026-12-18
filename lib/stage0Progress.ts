import type { Department, Evaluation, EvaluationSession, Proposal } from './types';
import { isProposalWithdrawn } from './proposalWithdrawals';

export const PROGRESS_OFFICE_ORDER = ['사업계획처', '사업개발처', '시설관리처', '시민회관체육운영처', '공원수련관관리처', '경영지원실', '미래전략실', '청렴감사단', '안전총괄단'];

export type ProgressCounts = {
  assigned: number;
  eligible: number;
  completed: number;
  pending: number;
  readOnly: number;
  withdrawn?: number;
  percent: number | null;
};
export type DepartmentProgress = ProgressCounts & { department: string };
export type OfficeProgress = ProgressCounts & { office: string; departments: DepartmentProgress[] };
export type Stage0Progress = {
  session: { id: string; title: string };
  updatedAt: string;
  total: ProgressCounts;
  offices: OfficeProgress[];
  additionalProposals?: { count: number; boardNumbers: string[] };
};

const counts = (): ProgressCounts => ({ assigned: 0, eligible: 0, completed: 0, pending: 0, readOnly: 0, percent: null });
function finish<T extends ProgressCounts>(row: T): T {
  row.pending = row.eligible - row.completed;
  row.percent = row.eligible ? Math.round(row.completed / row.eligible * 1000) / 10 : null;
  return row;
}

// Returns counts only: no proposal titles, people, scores, opinions or evaluation identifiers.
export function buildStage0Progress(
  session: EvaluationSession,
  proposals: Proposal[],
  evaluations: Evaluation[],
  departments: Department[],
  updatedAt = new Date().toISOString()
): Stage0Progress {
  const offices: OfficeProgress[] = PROGRESS_OFFICE_ORDER.map(office => ({ office, ...counts(), departments: [] }));
  const officeByName = new Map(offices.map(row => [row.office, row]));
  const departmentByName = new Map<string, { office: OfficeProgress; row: DepartmentProgress }>();
  const getOffice = (name: string) => {
    let office = officeByName.get(name);
    if (!office) { office = { office: name, ...counts(), departments: [] }; offices.push(office); officeByName.set(name, office); }
    return office;
  };
  for (const department of departments) {
    const office = getOffice(department.office);
    const row = { department: department.department, ...counts() };
    office.departments.push(row);
    departmentByName.set(department.department, { office, row });
  }
  const submitted = new Set(evaluations.filter(e => e.session_id === session.id && e.is_submitted === true)
    .map(e => JSON.stringify([e.proposal_id, e.department_name])));
  const total = counts();
  const seen = new Set<string>();
  for (const proposal of proposals) {
    if (proposal.session_id !== session.id || seen.has(proposal.id)) continue;
    seen.add(proposal.id);
    let target = departmentByName.get(proposal.assigned_department);
    if (!target) {
      const office = getOffice(proposal.assigned_office || '배정 확인 필요');
      const row = { department: proposal.assigned_department || '미배정', ...counts() };
      office.departments.push(row); target = { office, row };
      departmentByName.set(proposal.assigned_department, target);
    }
    const duplicate = proposal.session_id.startsWith('session-manual-additional-') && proposal.is_duplicate === '중복';
    const withdrawn = isProposalWithdrawn(proposal);
    const complete = !duplicate && !withdrawn && submitted.has(JSON.stringify([proposal.id, proposal.assigned_department]));
    for (const row of [target.office, target.row, total]) {
      row.assigned++;
      if (withdrawn) { row.readOnly++; row.withdrawn = (row.withdrawn || 0) + 1; }
      else if (duplicate) row.readOnly++;
      else { row.eligible++; if (complete) row.completed++; }
    }
  }
  for (const office of offices) { finish(office); office.departments.forEach(finish); }
  const additional = session.id.startsWith('session-manual-additional-20261211-') &&
    proposals.some(proposal => proposal.session_id === session.id && proposal.id === `${session.id}-board-2026-274`);
  return { session: { id: session.id, title: session.title }, updatedAt, total: finish(total), offices,
    ...(additional ? { additionalProposals: { count: 1, boardNumbers: ['274'] } } : {}) };
}

export function progressNoticeKey(login: string, sessionId: string, department: string) {
  return `gcuc_stage0_progress_seen:${login}:${sessionId}:${department}`;
}
