// Isolated fixtures only. Never connects to the production database or writes original data.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const { NextResponse } = require('next/server');
const { webcrypto } = require('node:crypto');

let access = null, issued = null, savedEvaluation = null, savedScores = [], writes = 0;
let saveFailure = false;
const sessions = [
  { id: 'old0', stage: 'STAGE_0', status: 'ACTIVE', created_at: '2026-10-01T00:00:00Z' },
  { id: 'new0', stage: 'STAGE_0', status: 'ACTIVE', created_at: '2026-12-10T03:00:00Z' },
  { id: 'closed0', stage: 'STAGE_0', status: 'CLOSED', created_at: '2026-12-10T03:00:00Z' },
  { id: 'old1', stage: 'STAGE_1', status: 'ACTIVE', created_at: '2026-11-01T00:00:00Z' },
  { id: 'new1', stage: 'STAGE_1', status: 'ACTIVE', created_at: '2026-12-10T04:00:00Z', judges: [{ name: '위원A', dept: '테스트처' }] },
];
const proposals = [
  { id: 'old-proposal', session_id: 'old0', assigned_department: '테스트부서', assigned_raw_dept: '테스트처 테스트부서' },
  { id: 'new-proposal', session_id: 'new0', assigned_department: '테스트부서', assigned_raw_dept: '테스트처 테스트부서', attachments: [{ id: 'own-file', static_url: '/proposal-sources/test.pdf' }] },
  { id: 'other-proposal', session_id: 'new0', assigned_department: '다른부서', assigned_raw_dept: '다른부서 테스트부서', attachments: [{ id: 'other-file' }] },
  { id: 'closed-proposal', session_id: 'closed0', assigned_department: '테스트부서' },
  { id: 'old-stage1', session_id: 'old1' },
  { id: 'new-stage1', session_id: 'new1' },
  { id: 'closed-stage1', session_id: 'new1', stage1_is_closed: true },
];
const originals = JSON.stringify({ sessions, proposals });
const denied = a => NextResponse.json({ success: false }, { status: a ? 403 : 401 });
const common = {
  'next/server': { NextResponse },
  'server-only': {},
  '@/lib/accessSession': { getAccess: () => access, accessDenied: denied, setAccess: (r, a) => { issued = a; return r; } },
  '@/lib/auth': { verifyAdminPassword: p => p === 'test-admin-only', verifyDepartmentPassword: async (d, p) => (d === '테스트부서' || d === '위원A') && p === 'test-department-only' },
  '@/lib/types': { DEFAULT_STAGE1_JUDGES: [{ name: '위원A', dept: '테스트처' }], getStage1PasswordDepartment: j => j.name },
  '@/lib/store': {
    getSessionsAsync: async () => sessions,
    getOrganizationChartAsync: async () => ({ departments: [{ department: '테스트부서' }] }),
    getProposalsAsync: async id => proposals.filter(p => !id || p.session_id === id),
    getEvaluationsAsync: async () => [
      { proposal_id: 'new-proposal', session_id: 'new0', answers: { result: 'Yes', opinion: '본인 부서 의견' } },
      { proposal_id: 'other-proposal', session_id: 'new0', answers: { result: 'No', opinion: '다른 부서 의견' } },
    ],
    saveEvaluationAsync: async e => { if (saveFailure) throw new Error('test storage unavailable'); writes++; savedEvaluation = e; },
    attachStage0Reviews: async p => p,
    updateProposalAsync: async () => { writes++; },
    getAttachmentFileAsync: async () => ({ name: 'test.pdf', type: 'application/pdf', data_url: 'data:application/pdf;base64,dGVzdA==' }),
  },
  '@/lib/committeeScores': {
    saveCommitteeScoresAsync: async s => { writes++; savedScores = s; },
    getCommitteeScoresAsync: async () => savedScores,
    resetCommitteeScoresAsync: async () => { writes++; },
    unsubmitCommitteeScoresAsync: async () => { writes++; return []; },
  },
  '@/lib/proposalTransfers': { getProposalTransfers: async () => ({}), saveProposalTransfer: async () => { writes++; } },
  '@/lib/contestPresentations': { attachContestPresentations: p => p },
  '@/lib/resultReportData': { reportProposals: async () => proposals, reportSessions: async () => sessions },
  '@/lib/stage0ReviewLinks': { getStage0ReviewLinks: async () => null },
};
function load(file, extra = {}) {
  const module = { exports: {} }, mocks = { ...common, ...extra };
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, require: name => {
    if (name in mocks) return mocks[name];
    if (name.startsWith('@/lib/')) throw new Error('Unmocked application module: ' + name);
    return require(name);
  }, Request, Response, URL, Buffer, crypto: webcrypto, process, console: { ...console, error() {} } }, { filename: file });
  return module.exports;
}
const withdrawal=load('lib/proposalWithdrawals.ts');
common['./proposalWithdrawals']=withdrawal;common['@/lib/proposalWithdrawals']=withdrawal;
common['@/lib/reviewLock'] = load('lib/reviewLock.ts');
const policy = load('lib/reviewAccess.ts');
common['@/lib/reviewAccess'] = policy;
const request = body => new Request('http://localhost/api/test', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
async function blocked(api, body, status = 403, method = 'POST') {
  const before = writes;
  assert.equal((await api[method](request(body))).status, status);
  assert.equal(writes, before, 'Blocked request must not reach a mutation');
}

async function main() {
  assert.equal(policy.canReviewSession(sessions[0]), false);
  assert.equal(policy.canReviewSession(sessions[1]), true);
  assert.equal(policy.canReviewSession(sessions[2]), false);
  assert.equal(policy.canReviewSession({ ...sessions[1], created_at: 'invalid' }), false);
  assert.equal(policy.canReviewProposal(sessions[4], proposals[6]), false);
  assert.equal(policy.sortReviewSessions([sessions[0], sessions[1]])[0].id, 'new0');

  const auth = load('app/api/auth/department/route.ts');
  assert.equal((await auth.POST(request({ stage: 'STAGE_0', dept: '테스트부서', password: 'wrong' }))).status, 401);
  assert.equal(issued, null);
  assert.equal((await auth.POST(request({ stage: 'STAGE_0', dept: '없는부서', password: 'test-admin-only' }))).status, 400);
  assert.equal((await auth.POST(request({ stage: 'STAGE_0', dept: '테스트부서', password: 'test-department-only' }))).status, 200);
  assert.equal(issued.role, 'department');
  assert.equal(issued.department, '테스트부서');
  assert.equal((await auth.POST(request({ stage: 'STAGE_1', dept: '위원A', password: 'test-department-only' }))).status, 200);
  assert.equal(issued.role, 'judge');
  assert.equal((await auth.POST(request({ stage: 'CONTEST', dept: '위원A', password: 'test-department-only' }))).status, 400);

  access = { role: 'department', department: '테스트부서' };
  const evalApi = load('app/api/evaluations/route.ts');
  const base = { proposal_id: 'new-proposal', session_id: 'new0', answers: { result: 'Yes', opinion: '실행 가능성 검토' }, is_submitted: true };
  assert.equal((await evalApi.POST(request({ ...base, department_name: '다른부서', evaluator_name: '위조 이름', id: 'old-evaluation' }))).status, 200);
  assert.equal(savedEvaluation.department_name, '테스트부서');
  assert.equal(savedEvaluation.id, 'eval-new-proposal');
  assert.equal(savedEvaluation.evaluator_name, '테스트부서 평가자');
  assert.equal(savedEvaluation.is_submitted, true);
  assert.equal((await evalApi.POST(request({ ...base, is_submitted: false, answers: { result: '', opinion: '' } }))).status, 200);
  assert.equal(savedEvaluation.is_submitted, false);
  await blocked(evalApi, { ...base, proposal_id: 'other-proposal' });
  await blocked(evalApi, { ...base, proposal_id: 'old-proposal', session_id: 'old0' }, 409);
  await blocked(evalApi, { ...base, proposal_id: 'closed-proposal', session_id: 'closed0' }, 409);
  await blocked(evalApi, { ...base, session_id: 'old0' });
  await blocked(evalApi, { ...base, answers: { result: 'Yes', opinion: ' ' } }, 400);
  const ownEvals = await (await evalApi.GET(new Request('http://localhost/api/evaluations?session_id=new0'))).json();
  assert.equal(ownEvals.length, 1);
  assert.equal(ownEvals[0].proposal_id, 'new-proposal');
  saveFailure = true;
  assert.equal((await (await evalApi.POST(request(base))).json()).success, false);
  saveFailure = false;

  const proposalApi = load('app/api/proposals/route.ts');
  const ownProposals = await (await proposalApi.GET(new Request('http://localhost/api/proposals?session_id=new0&department=다른부서'))).json();
  assert.deepEqual(ownProposals, [], 'Client department query cannot expand signed access');
  const normalProposals = await (await proposalApi.GET(new Request('http://localhost/api/proposals?session_id=new0'))).json();
  assert.equal(normalProposals.length, 1);
  assert.equal(normalProposals[0].review_read_only, false);
  await blocked(proposalApi, { id: 'other-proposal', transfer_action: 'REQUEST', transfer_target_dept: '다른부서', transfer_reason: '소관 확인' }, 403, 'PUT');
  await blocked(proposalApi, { id: 'new-proposal', assigned_department: '다른부서' }, 403, 'PUT');
  await blocked(proposalApi, { id: 'old-proposal', transfer_action: 'REQUEST', transfer_target_dept: '다른부서', transfer_reason: '소관 확인' }, 409, 'PUT');
  assert.equal((await proposalApi.PUT(request({ id: 'new-proposal', transfer_action: 'REQUEST', transfer_target_dept: '다른부서', transfer_reason: '소관 검토 요청' }))).status, 200);

  const attachmentApi = load('app/api/proposals/attachments/route.ts');
  assert.equal((await attachmentApi.GET(new Request('http://localhost/api/proposals/attachments?id=other-file'))).status, 403);
  assert.equal((await attachmentApi.GET(new Request('http://localhost/api/proposals/attachments?id=own-file'))).status, 200);

  const scores = load('app/api/stage1/scores/route.ts');
  assert.equal((await scores.GET(new Request('http://localhost/api/stage1/scores'))).status, 403);
  access = { role: 'judge', judge: '위원A' };
  const scoreBody = { proposal_id: 'new-stage1', session_id: 'new1', creativity: 25, feasibility: 25, effectiveness: 25, dissemination: 8, opinion: '검토 의견' };
  assert.equal((await scores.POST(request({ ...scoreBody, judge_name: '다른위원' }))).status, 200);
  assert.equal(savedScores[0].judge_name, '위원A');
  assert.equal(savedScores[0].total_score, 83);
  for (const role of ['judge', 'admin']) {
    access = role === 'judge' ? { role, judge: '위원A' } : { role };
    for (const action of [undefined, 'reset', 'unsubmit']) {
      await blocked(scores, { ...scoreBody, proposal_id: 'old-stage1', session_id: 'old1', action }, 409);
      await blocked(scores, { ...scoreBody, proposal_id: 'closed-stage1', action }, 409);
    }
  }
  access = { role: 'judge', judge: '위원A' };
  await blocked(scores, { ...scoreBody, dissemination: null }, 400);
  access = { role: 'judge', judge: '배정안된위원' };
  await blocked(scores, scoreBody);
  access = null;
  await blocked(evalApi, base, 401);
  await blocked(scores, scoreBody, 401);
  assert.equal(JSON.stringify({ sessions, proposals }), originals, 'Original fixtures must be unchanged');
  console.log('PASS: new-round department/judge login, submission/draft, cross-department and attachment isolation, legacy/closed-round protection, score ownership, failure reporting. No production database used.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
