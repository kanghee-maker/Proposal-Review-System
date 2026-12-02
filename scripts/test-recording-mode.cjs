const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const { NextResponse } = require('next/server');

let access = { role: 'recording', stage: 'STAGE_0', subject: '테스트부서' };
let storeCalls = 0;
let issued;
const denied = a => NextResponse.json({ success: false }, { status: a ? 403 : 401 });
const forbiddenStore = new Proxy({}, { get: () => () => { storeCalls++; throw new Error('Recording accessed a mutation store'); } });
function load(file, extras = {}) {
  const module = { exports: {} };
  const mocks = {
    '@/lib/accessSession': { getAccess: () => access, accessDenied: denied, setAccess: (response, value) => { issued = value; return response; } },
    '@/lib/auth': { verifyAdminPassword: value => value === 'test-only-password' },
    '@/lib/types': { DEFAULT_STAGE1_JUDGES: [{ name: '테스트위원' }], DEFAULT_CONTEST_JUDGES: [], getStage1PasswordDepartment: () => undefined },
    'next/server': { NextResponse }, ...extras
  };
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(code, { exports: module.exports, module, require: name => name in mocks ? mocks[name] : name.startsWith('@/lib/') ? forbiddenStore : require(name), console, Request, Response, URL, Buffer, process }, { filename: file });
  return module.exports;
}
const request = (body = {}) => new Request('http://localhost/api/test', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
async function main() {
  const routes = [
    ['evaluations', ['POST']], ['proposals', ['PUT']], ['proposals/attachments', ['POST', 'DELETE']],
    ['stage1/scores', ['POST']], ['stage1/bridge', ['POST']], ['sessions', ['POST', 'PUT', 'DELETE']],
    ['organization', ['POST']], ['admin/passwords', ['POST']], ['contest/scores', ['POST']], ['contest/session', ['POST']]
  ];
  let blocked = 0;
  for (const stage of ['STAGE_0', 'STAGE_1']) {
    access = { role: 'recording', stage, subject: '테스트위원' };
    for (const [route, methods] of routes) {
      const api = load(`app/api/${route}/route.ts`);
      for (const method of methods) {
        assert.equal((await api[method](request())).status, 403, `${stage}: ${route} ${method}`);
        blocked++;
      }
    }
  }
  assert.equal(storeCalls, 0, 'No score/opinion/assignment store may be reached by recording writes');
  const auth = load('app/api/auth/recording/route.ts');
  assert.equal((await auth.POST(request({ password: 'wrong', dept: '테스트위원', stage: 'STAGE_1' }))).status, 401);
  assert.equal(issued, undefined);
  assert.equal((await auth.POST(request({ password: 'test-only-password', dept: '테스트위원', stage: 'STAGE_1' }))).status, 200);
  assert.equal(issued.role, 'recording');
  assert.equal(issued.stage, 'STAGE_1');
  assert.equal((await auth.POST(request({ password: 'test-only-password', dept: 'unknown', stage: 'STAGE_1' }))).status, 400);
  access = { role: 'recording', stage: 'STAGE_0', subject: '테스트부서' };
  const reads = load('app/api/evaluations/route.ts', { '@/lib/store': { getEvaluationsAsync: async () => [{ proposal_id: 'example', answers: { result: 'Yes', opinion: '원본 의견' } }] } });
  assert.equal((await reads.GET(new Request('http://localhost/api/evaluations?proposal_id=example'))).status, 200);
  access = { role: 'recording', stage: 'STAGE_1', subject: '테스트위원' };
  const scores = load('app/api/stage1/scores/route.ts', { '@/lib/committeeScores': { getCommitteeScoresAsync: async (_s, _p, judge) => { assert.equal(judge, '테스트위원'); return []; } } });
  assert.equal((await scores.GET(new Request('http://localhost/api/stage1/scores'))).status, 200);
  console.log(`PASS: ${blocked} recording mutation requests blocked before store calls; admin-only recording login and read access verified. No production DB used.`);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
