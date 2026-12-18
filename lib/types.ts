export type Role = 'ADMIN' | 'EVALUATOR';

export interface Department {
  code: string;
  division: string;   // 본부 / 부문 (Division)
  office: string;     // 처 / 실 / 단 (Office)
  department: string; // 부 (Department)
  name: string;
  head_title?: string;
}

export interface OrganizationChart {
  name: string;
  version: string;
  updated_at: string;
  description: string;
  departments: Department[];
}

export interface EvaluationCriteria {
  id: string;
  key: string;
  label: string;
  type: 'RADIO' | 'SELECT' | 'TEXT' | 'TEXTAREA' | 'NUMBER';
  options?: string[];
  required: boolean;
  display_order: number;
  description?: string;
}

export type EvaluationStage = 'STAGE_0' | 'STAGE_1' | 'CONTEST'; // STAGE_0: 부서평가(0차), STAGE_1: 제안심사(1차), CONTEST: 우수제안발표대회 심사

export type ContestGrade = 'S' | 'A' | 'B' | 'C';

export interface ContestGradeOption {
  grade: ContestGrade;
  score: number;
  label: string;
}

export const CONTEST_GRADE_OPTIONS: ContestGradeOption[] = [
  { grade: 'S', score: 30, label: '탁월' },
  { grade: 'A', score: 25, label: '우수' },
  { grade: 'B', score: 20, label: '보통' },
  { grade: 'C', score: 15, label: '미흡' }
];

export const CONTEST_GRADE_SCORE_MAP: Record<ContestGrade, number> = {
  S: 30,
  A: 25,
  B: 20,
  C: 15
};

export function contestGradeToScore(grade: ContestGrade, dissemination = false): number {
  return dissemination ? ({ S: 10, A: 8, B: 6, C: 4 })[grade] : CONTEST_GRADE_SCORE_MAP[grade];
}

export function scoreToContestGrade(score?: number | null, dissemination = false): ContestGrade | null {
  if (dissemination) return score === 10 ? 'S' : score === 8 ? 'A' : score === 6 ? 'B' : score === 4 ? 'C' : null;
  if (score === 30) return 'S';
  if (score === 25) return 'A';
  if (score === 20) return 'B';
  if (score === 15) return 'C';
  return null;
}

export interface CommitteeJudge {
  id: string;
  name: string;
  dept: string;
  title: string; // 예: '제안1차심사자'
}

export const DEFAULT_CONTEST_JUDGES: CommitteeJudge[] = [
  { id: 'cj-1', name: '사장', dept: '임원', title: '사장' },
  { id: 'cj-2', name: '개발사업본부장', dept: '개발사업본부', title: '본부장' },
  { id: 'cj-3', name: '대행사업본부장', dept: '대행사업본부', title: '본부장' },
  { id: 'cj-4', name: '경영부문장', dept: '경영부문', title: '부문장' }
];

export const CONTEST_OFFICES = [
  { division: '개발사업본부', office: '사업계획처' },
  { division: '개발사업본부', office: '사업개발처' },
  { division: '운영관리본부', office: '시설관리처' },
  { division: '운영관리본부', office: '시민회관체육운영처' },
  { division: '운영관리본부', office: '공원수련관관리처' },
  { division: '경영부문', office: '경영지원실' },
  { division: '경영부문', office: '미래전략실' },
  { division: '사장 직속', office: '청렴감사단' },
  { division: '사장 직속', office: '안전총괄단' }
] as const;

export const DEFAULT_CONTEST_SESSION_ID = 'session-contest-2026';
export const DEFAULT_CONTEST_JUDGE_PASSWORD = '0000';

export const DEFAULT_STAGE1_JUDGES: CommitteeJudge[] = [
  { id: 'j-1', name: '박종용', dept: '사업계획처', title: '사업계획부장' },
  { id: 'j-2', name: '신송식', dept: '사업개발처', title: '기술지원부장' },
  { id: 'j-3', name: '김봉수', dept: '시설관리처', title: '시설기획부장' },
  { id: 'j-4', name: '최성훈', dept: '시민회관체육운영처', title: '여가체육부장' },
  { id: 'j-5', name: '장소희', dept: '공원수련관관리처', title: '공원운영부장' },
  { id: 'j-6', name: '장영수', dept: '경영지원실', title: '총무행정부장' },
  { id: 'j-7', name: '이은석', dept: '미래전략실', title: '스마트정보부장' },
  { id: 'j-8', name: '박인숙', dept: '청렴감사단', title: '청렴감사단장' },
  { id: 'j-9', name: '김만전', dept: '안전총괄단', title: '안전총괄단장' },
  { id: 'j-10', name: '김다정', dept: '직군별 심사자(추첨)', title: '행정' },
  { id: 'j-11', name: '이재봉', dept: '직군별 심사자(추첨)', title: '기술' },
  { id: 'j-12', name: '신상조', dept: '직군별 심사자(추첨)', title: '체육' }
];

export function getStage1PasswordDepartment(judge: CommitteeJudge): string | undefined {
  return judge.title.match(/^(.*[부단])장$/)?.[1];
}

export interface CommitteeScore {
  id: string;
  proposal_id: string;
  session_id: string;
  judge_id?: string;
  judge_name: string;
  judge_dept: string;
  judge_title: string;
  creativity: number;    // 창의성
  feasibility: number;   // 실현성
  effectiveness: number; // 효과성
  dissemination: number; // 전파성
  creativity_grade?: ContestGrade | null;
  feasibility_grade?: ContestGrade | null;
  effectiveness_grade?: ContestGrade | null;
  dissemination_grade?: ContestGrade | null;
  total_score: number;   // 총점
  opinion: string;       // 의견
  submitted_at?: string;
  is_draft?: boolean;
}

export interface EvaluationSession {
  id: string;
  title: string;
  year: string;
  description: string;
  stage?: EvaluationStage; // 기본 'STAGE_0'
  source_session_id?: string; // 0차에서 연계 생성된 경우 출처 세션 ID
  judges?: CommitteeJudge[]; // 1차 평가 심사위원단
  status: 'DRAFT' | 'ACTIVE' | 'CLOSED';
  created_at: string;
  proposals_count: number;
  criteria: EvaluationCriteria[];
}

export interface ProposalAttachment {
  id: string;
  proposal_id: string;
  name: string;
  size: number;
  type: string;
  uploaded_at: string;
  data_url?: string;
  static_url?: string;
}

export interface ProposalExtraSheet {
  sheetName: string;
  rows: string[][];
}

export interface Proposal {
  withdrawal?: { id: string; sessionId: string; proposalId: string; boardNo: string; reason: string; recordedAt: string; actor: string }; // 별도 행정 처리 기록. 평가 원본은 보존.
  manual_review?: {
    classification: string; outcome: 'PASS' | 'EXCLUDE' | 'HOLD' | 'INELIGIBLE'; common: string; difference: string; reason: string;
    actor: string; reviewed_at: string; references: {id:string;year:string;number:string;title:string;source:string;sourceWarning:string}[];
  }; // 관리자 검수 이력에서 조회 시 연결. 평가 원본에는 저장하지 않음.
  review_read_only?: boolean; // 조회 응답에서 계산하며 원본 DB에는 저장하지 않음
  contest_presenter_name?: string;
  contest_presenter_rank?: string;
  contest_sources?: Proposal[];
  contest_selected_source_id?: string;
  id: string;
  session_id: string;
  seq_no: number;
  board_no: string;
  proposer_name: string;
  proposer_rank: string;
  proposer_division: string;
  proposer_office: string;
  proposer_department: string;
  proposer_raw_dept: string;
  proposal_type: string;
  category: string;
  assigned_division: string;
  assigned_office: string;
  assigned_department: string;
  assigned_raw_dept: string;
  assigned_dept_code?: string;
  submitted_at: string;
  title: string;
  background?: string;
  content?: string;
  expected_effect?: string;
  attachment_note?: string;
  extra_sheets?: ProposalExtraSheet[];
  is_duplicate: string;
  duplicate_title: string;
  review_result?: string;
  comparison_target?: string;
  review_basis?: string;
  status: '미평가' | '평가작성중' | '평가완료' | '심사 철회';
  attachments?: ProposalAttachment[];
  transfer_requested?: boolean;
  transfer_target_dept?: string;
  transfer_reason?: string;
  transfer_requested_at?: string;
  transfer_status?: 'PENDING' | 'APPROVED' | 'REJECTED';
  transfer_history?: TransferHistoryEntry[];
  // 0차 부서평가 연계 정보
  stage0_result?: string;
  stage0_opinion?: string;
  stage0_dept?: string;
  // 1차 제안심사 전용 정보
  contribution_rate?: number; // 기여율 (%) - 기본 100
  stage1_is_closed?: boolean; // 1차마감여부 (YES/NO)
  stage1_decision?: '미결' | '채택' | '조건부채택' | '불채택' | '과락 불채택' | '심사중' | string; // 심사결과
  stage1_avg_score?: number; // 심사위원 평균 총점
  stage1_review_date?: string; // 심사일자
}

export interface Evaluation {
  id: string;
  proposal_id: string;
  session_id: string;
  department_name: string;
  evaluator_name: string;
  answers: {
    result?: 'Yes' | 'No' | string;
    opinion?: string;
    [key: string]: any;
  };
  is_submitted: boolean;
  submitted_at?: string;
  updated_at: string;
}


export interface TransferHistoryEntry {
  id: string;
  action: 'REQUEST' | 'APPROVE' | 'REJECT' | 'CANCEL' | 'NOTE' | 'LEGACY';
  at: string;
  actor: string;
  comment: string;
  from_department: string;
  target_department: string;
  request_reason: string;
}
