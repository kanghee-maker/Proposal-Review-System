// Read-only regression tests: isolated records, no network, no production DB.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const { NextResponse } = require('next/server');
let access = { role: 'admin' }, mutations = 0;
const sessions = [
  { id: 'session-1793120018279', stage: 'STAGE_0', status: 'ACTIVE', created_at: '2026-12-10T10:00:00Z' },
  { id: 'session-stage1-1793970010694', stage: 'STAGE_1', status: 'ACTIVE', created_at: '2026-12-10T10:00:00Z' },
  { id: 'session-contest-2026', stage: 'CONTEST', status: 'ACTIVE', created_at: '2026-12-10T10:00:00Z' },
];
const proposals = sessions.map((s,i) => ({ id: `p${i}`, session_id: s.id, assigned_department: '테스트부서', title: '원본 제목' }));
const evaluations = [{ id: 'original-eval', session_id: sessions[0].id, proposal_id: 'p0', answers: { result: 'Yes', opinion: '원본 의견' }, is_submitted: true, submitted_at: '2026-12-01T00:00:00Z' }];
const scores = [{ id: 'original-score', proposal_id: 'p1', session_id: sessions[1].id, total_score: 75, opinion: '원본 심사의견', submitted_at: '2026-12-01T00:00:00Z' }];
const snapshot = JSON.stringify({ sessions, proposals, evaluations, scores });
const mutate = () => { mutations++; throw new Error('A locked record reached a mutation'); };
const mocks = {
  'next/server': { NextResponse },
  '@/lib/accessSession': { getAccess: () => access, accessDenied: a => NextResponse.json({}, { status: a ? 403 : 401 }) },
  '@/lib/auth': { verifyAdminPassword: () => true },
  '@/lib/store': {
    getSessionsAsync: async () => sessions, getProposalsAsync: async id => proposals.filter(p => !id || p.session_id === id),
    getEvaluationsAsync: async () => evaluations, saveEvaluationAsync: mutate, updateProposalAsync: mutate,
    saveSessionAsync: mutate, updateSessionAsync: mutate, deleteSessionAsync: mutate, seedDefaultProposalsForSessionAsync: mutate,
    saveCustomProposalsForSessionAsync: mutate, addProposalAttachmentAsync: mutate, deleteProposalAttachmentAsync: mutate,
    ensureContestSessionAsync: mutate, assignContestProposalFromSourceAsync: mutate, getDefaultContestCriteria: () => [],
  },
  '@/lib/committeeScores': { getCommitteeScoresAsync: async () => scores, saveCommitteeScoresAsync: mutate, unsubmitCommitteeScoresAsync: mutate, resetCommitteeScoresAsync: mutate },
  '@/lib/contestScores': { getContestScoresAsync: async () => scores, saveContestScoresAsync: mutate, unsubmitContestScoresAsync: mutate, resetContestScoresAsync: mutate },
  '@/lib/proposalTransfers': { getProposalTransfers: async () => ({}), saveProposalTransfer: mutate },
  '@/lib/resultReportData': { reportProposals: async () => proposals, reportSessions: async () => sessions },
  '@/lib/stage0ReviewLinks': { getStage0ReviewLinks: async () => null },
  '@/lib/contestPresentations': { attachContestPresentations: p => p },
  './proposalWithdrawals': { isProposalWithdrawn: () => false, isDuplicateReviewExcluded: () => false },
  '@/lib/proposalWithdrawals': { isProposalWithdrawn: () => false },
};
function load(file) {
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(file,'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, require: name => {
    if (name in mocks) return mocks[name];
    if (name.startsWith('@/lib/')) throw new Error('Unmocked app dependency: ' + name);
    return require(name);
  }, Buffer, Request, Response, URL, process, console });
  return module.exports;
}
const req = body => new Request('http://localhost/test', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body) });
async function main() {
  mocks['@/lib/types'] = load('lib/types.ts');
  const lock = load('lib/reviewLock.ts'); mocks['@/lib/reviewLock'] = lock;
  const policy = load('lib/reviewAccess.ts'); mocks['@/lib/reviewAccess'] = policy;
  assert.ok(sessions.every(s => policy.canReviewSession(s) === false));
  assert.equal(policy.canReviewSession({ id:'new-future-round', stage:'STAGE_0', status:'ACTIVE', created_at:'2026-12-11T00:00:00Z' }), true, 'Future additional rounds are not silently frozen');
  let blocked = 0;
  for (const [route, body, methods] of [
    ['evaluations', { proposal_id:'p0',session_id:sessions[0].id, answers:{result:'No',opinion:'changed'},is_submitted:true }, ['POST']],
    ['proposals', { id:'p0',title:'changed',transfer_action:'APPROVE' }, ['PUT']],
    ['proposals', { id:'p2',title:'changed' }, ['PUT']],
    ['proposals/attachments', { proposal_id:'p0',attachment_id:'a',name:'file.pdf',data_url:'data:application/pdf;base64,dGVzdA==' }, ['POST','DELETE']],
    ['contest/session', {action:'assign_source',contest_proposal_id:'p2',source_proposal_id:'p0'}, ['POST']],
  ]) {
    const api=load(`app/api/${route}/route.ts`);
    for(const method of methods) { assert.equal((await api[method](req(body))).status,409,`${route} ${method}`); blocked++; }
  }
  for(const s of sessions) {
    const api=load('app/api/sessions/route.ts');
    for(const method of ['PUT','DELETE']) { assert.equal((await api[method](req({id:s.id,password:'test',status:'ACTIVE'}))).status,409);blocked++; }
  }
  for(const route of ['stage1/scores','contest/scores']) {
    const index=route.startsWith('contest')?2:1;
    const api=load(`app/api/${route}/route.ts`);
    for(const role of ['admin',index===2?'contest_judge':'judge']) {
      access={role,judge:'테스트위원'};
      for(const action of [undefined,'reset','unsubmit']) {
        assert.equal((await api.POST(req({proposal_id:`p${index}`,session_id:sessions[index].id,action}))).status,409);blocked++;
      }
    }
    access={role:'admin'};
    const read=await api.GET(new Request(`http://localhost/api/${route}?session_id=${sessions[index].id}`));
    assert.equal(read.status,200);assert.equal((await read.json())[0].total_score,75);
  }
  const contestRead=await load('app/api/contest/session/route.ts').GET();
  assert.equal(contestRead.status,200,'Viewing contest sessions must not auto-create/upsert records');
  assert.equal((await load('app/api/evaluations/route.ts').GET(new Request('http://localhost/api/evaluations'))).status,200);
  assert.equal(mutations,0);
  assert.equal(JSON.stringify({sessions,proposals,evaluations,scores}),snapshot);
  console.log(`PASS: ${blocked} locked-review mutations blocked before stores; scores/opinions/timestamps unchanged, reads allowed, contest GET has no writes, future round preserved. No production DB used.`);
}
main().catch(error => { console.error(error);process.exitCode=1; });
