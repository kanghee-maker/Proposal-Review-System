// Shared manual-review rules. Search candidates never determine the verdict.
export const MANUAL_RULE_VERSION = '2026-12-11-v1';
export const MANUAL_SESSION_PREFIX = 'session-manual-additional-';
export const CLASSIFICATIONS = { SAME: '동일 제안', SIMILAR: '유사 제안', EXTENDED: '개선·확장 제안', HOLD: '판단 보류', NONE: '중복 후보 없음' } as const;
export const OUTCOMES = { PASS: '검수 통과', EXCLUDE: '중복제안 · 평가 제외', HOLD: '보완·판단 보류', INELIGIBLE: '판정불가 · 평가 제외' } as const;
export const REVIEW_RULES = [
  '문제 상황·적용 대상·핵심 해결 방법·추진내용을 함께 비교. 제목·제안자·같은 단어만으로 중복 확정 금지.',
  '동일 제안: 대상과 핵심 해결 방법이 사실상 같고 실질적인 차별점이 없음. 원문과 공통점 근거 필수.',
  '유사 제안: 일부 내용은 겹치나 대상·범위·방법에 차이가 있음. 차별점 확인 후 통과 또는 보류.',
  '개선·확장 제안: 기존 제안 대비 구체적인 새 기능·절차·개선이 추가됨. 추가 내용과 효과의 근거 확인.',
  '제목만 있거나 원문이 부족하면 판단 보류. 과거 채택·불채택 여부는 참고 자료이며 자동 제외 사유로 사용하지 않음.',
  '중복 후보 없음은 제공 자료·검색 범위 내 결과. 비교 대상이 없다는 이유로 신규성·실행 가능성까지 인정하는 것은 아님.',
  '2026년 추가 접수 간 비교도 포함. 접수일이 뒤인 관련 제안은 참고로 구분하고 먼저 접수된 제안을 자동 탈락시키지 않음.',
];
export interface ReviewRecord {
  id: string; year: string; number: string; title: string; author: string; department: string; rank: string;
  type: string; category: string; date: string; background: string; body: string; effect: string;
  sourceFile: string; sourceSheet: string; sourceRow: number; sourceHash: string; sourceWarning?: string;
  masterFile?: string; masterRow?: number; assignedDepartment?: string; evidence: any[]; target: boolean;
  bodySource?: string; bodyHash?: string;
}
export interface ReviewCorpus { version: string; records: ReviewRecord[]; sources: { file: string; sha256: string }[];
  summary: { targets: number; library: number; years: Record<string, number>; missingNumbers: number[]; missingTargetBody: string[]; notes: string[] } }
export interface ReviewDecision {
  classification: keyof typeof CLASSIFICATIONS; outcome: keyof typeof OUTCOMES;
  referenceIds: string[]; viewedIds: string[]; common: string; difference: string; reason: string;
  actor: string; assignedDepartment: string; scopeConfirmed: boolean; searches: string[];
}
export interface ReviewEvent {
  id: string; targetId: string; revision: number; previousId: string | null; at: string; actor: string;
  action: 'REVIEW' | 'FORWARD_REQUESTED' | 'FORWARDED' | 'FORWARD_FAILED' | 'REOPEN_REQUESTED' | 'REOPENED'; corpusVersion: string; ruleVersion: string;
  decision: ReviewDecision; sessionId?: string; proposalId?: string; message?: string;
}
export const isManualSession = (id?: string) => Boolean(id?.startsWith(MANUAL_SESSION_PREFIX));
export const isDuplicateDecision = (decision?: ReviewDecision) => decision?.classification==='SAME' && decision.outcome==='EXCLUDE';
export const canPublishDecision = (decision?: ReviewDecision) => decision?.outcome==='PASS' || decision?.outcome==='HOLD' || isDuplicateDecision(decision);
export const canForwardTarget = (target:ReviewRecord,decision?:ReviewDecision) => isAdditionalReviewTarget(target) && target.number!=='206' && Boolean(target.body) && canPublishDecision(decision);
export const isAdditionalReviewTarget = (r: ReviewRecord) => r.target && r.year==='2026' && r.id===`board-2026-${r.number}` && ((Number(r.number)>=156 && Number(r.number)<=272 && r.number!=='197') || r.number==='274');
export function stateFor(events: ReviewEvent[], id: string) {
  const history = events.filter(e => e.targetId === id).sort((a,b) => a.revision-b.revision);
  return { history, latest: history[history.length-1], reviewed: [...history].reverse().find(e=>e.action==='REVIEW'||e.action==='REOPENED'),
    forwarded: history.some(e=>e.action==='FORWARDED'||e.action==='REOPENED'), frozen: history.some(e=>e.action==='FORWARD_REQUESTED') };
}
export function validateDecision(d: ReviewDecision, target: ReviewRecord, corpus: ReviewCorpus): string | null {
  if (!d || !Object.prototype.hasOwnProperty.call(CLASSIFICATIONS,d.classification) || !Object.prototype.hasOwnProperty.call(OUTCOMES,d.outcome)) return '판정과 검수 결과를 선택해 주세요.';
  if (typeof d.actor!=='string' || !d.actor.trim() || d.actor.length>60) return '검수자 이름을 60자 이내로 입력해 주세요.';
  if (typeof d.reason!=='string' || !d.reason.trim() || d.reason.length>5000 || typeof d.common!=='string' || typeof d.difference!=='string' || d.common.length>5000 || d.difference.length>5000 || typeof d.assignedDepartment!=='string' || typeof d.scopeConfirmed!=='boolean') return '검수 근거를 입력해 주세요. 각 항목은 5,000자 이내입니다.';
  if (!Array.isArray(d.referenceIds) || !Array.isArray(d.viewedIds) || !Array.isArray(d.searches) || d.referenceIds.length>50 || d.viewedIds.length>300 || d.searches.length>100 || d.searches.some(x=>typeof x!=='string'||x.length>300)) return '비교 기록을 확인해 주세요.';
  const refs=d.referenceIds.map(id=>corpus.records.find(r=>r.id===id));
  if (new Set(d.referenceIds).size!==d.referenceIds.length || refs.some(r=>!r || r.id===target.id) || d.viewedIds.some(id=>!corpus.records.some(r=>r.id===id))) return '비교 대상 또는 열람 기록이 올바르지 않습니다.';
  if (d.referenceIds.some(id=>!d.viewedIds.includes(id))) return '근거로 연결한 제안의 본문을 먼저 열람해 주세요.';
  if (target.number==='206' && d.outcome!=='INELIGIBLE') return '206번은 제안서 미첨부로 판정불가·평가 제외입니다.';
  if (d.outcome==='INELIGIBLE' && (target.number!=='206' || d.classification!=='HOLD')) return '판정불가·평가 제외는 제안서 미첨부 206번에만 적용합니다.';
  if (d.classification==='HOLD' && !['HOLD','INELIGIBLE'].includes(d.outcome)) return '판단 보류 건은 보류 상태로 부서 검토를 요청해 주세요.';
  if (d.classification==='SAME' && d.outcome==='PASS') return '동일 제안은 검수 통과로 처리할 수 없습니다.';
  if (d.outcome==='EXCLUDE' && d.classification!=='SAME') return '중복 제외는 원문을 확인한 동일 제안에만 적용해 주세요.';
  if (d.classification==='NONE' && d.referenceIds.length) return '연결한 비교 제안이 있으면 유사·개선/확장·동일·보류 중 선택해 주세요.';
  if (['SAME','SIMILAR','EXTENDED'].includes(d.classification) && !refs.length) return '관련 제안을 근거로 연결해 주세요.';
  if (d.classification==='SAME' && (!target.body || refs.some(r=>!r?.body) || !d.common.trim())) return '동일 여부 확정에는 양쪽 원문과 공통점 근거가 필요합니다. 자료가 부족하면 보류해 주세요.';
  if (d.outcome==='PASS' && (!d.scopeConfirmed || !target.body || refs.some(r=>!r?.body))) return '2021~2026년 비교 범위 및 원문을 확인해야 통과할 수 있습니다. 자료가 부족하면 보류해 주세요.';
  if (d.outcome==='PASS' && ['SIMILAR','EXTENDED'].includes(d.classification) && !d.difference.trim()) return '유사·개선/확장 제안을 통과시키려면 실질적인 차별점을 기록해 주세요.';
  return null;
}
const normalize=(s:string)=>s.toLowerCase().replace(/\([^)]*제안\)|\[[^\]]*제안\]/g,'').replace(/[^가-힣a-z0-9]/g,'');
function tokens(s:string) { const n=normalize(s);return new Set(Array.from({length:Math.max(0,n.length-1)},(_,i)=>n.slice(i,i+2))); }
function overlap(a:Set<string>,b:Set<string>) { let n=0;a.forEach(x=>{if(b.has(x))n++;});return n/Math.sqrt(Math.max(1,a.size*b.size)); }
export function searchCandidates(corpus: ReviewCorpus, target: ReviewRecord, query='', year='전체') {
  const title=tokens(target.title),body=tokens([target.background,target.body,target.effect].join(' '));
  const q=query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return corpus.records.filter(r=>r.id!==target.id && (year==='전체'||r.year===year)).map(r=>{
    const hay=[r.title,r.number,r.author,r.department,r.body,r.background,r.effect].join(' ').toLowerCase();
    const matches=q.every(x=>hay.includes(x));
    const score=overlap(title,tokens(r.title))*.55+overlap(body,tokens([r.background,r.body,r.effect].join(' ')))*.45;
    return { record:r,score,matches };
  }).filter(x=>x.matches).sort((a,b)=>b.score-a.score||a.record.id.localeCompare(b.record.id));
}
export function emptyDecision(target: ReviewRecord): ReviewDecision {
  return {classification:'HOLD',outcome:'HOLD',referenceIds:[],viewedIds:[],common:'',difference:'',reason:'',actor:'',assignedDepartment:target.assignedDepartment||'',scopeConfirmed:false,searches:[]};
}
