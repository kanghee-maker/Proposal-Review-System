// Isolated authentication/settings fixtures. No network or production database.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const { NextResponse } = require('next/server');
const jar = new Map();
let writes = 0;
const passwords = { '기존부서': '9876', '기존위원': '5678' };
const mocks = {
  'server-only': {},
  'next/server': { NextResponse },
  'next/headers': { cookies: () => ({ get: key => jar.has(key) ? { value: jar.get(key) } : undefined }) },
  '@/lib/auth': {
    verifyDepartmentPassword: async (key, value) => Boolean(passwords[key]) && passwords[key] === value,
    getAllDepartmentPasswordsAsync: async () => ({ ...passwords }),
    setupDepartmentPassword: async () => { throw new Error('Stage 2 must never use generic department setup'); },
    saveAllDepartmentPasswords: async updates => { writes++; Object.assign(passwords, updates); }
  },
  '@/lib/store': { getOrganizationChartAsync: async () => ({ departments: [] }) }
};
function load(file) {
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, require: name => {
    if (name in mocks) return mocks[name];
    if (name.startsWith('@/')) throw new Error('Unmocked application module: ' + name);
    if (name === './types') return mocks['@/lib/types'];
    return require(name);
  }, Buffer, Request, Response, URL, process, console, __GCPRS_ACCESS_SIGNING_KEY__: 'fixture-only-not-a-production-key' }, { filename: file });
  return module.exports;
}
function applyCookies(response) {
  for (const cookie of response.cookies.getAll()) {
    if (cookie.value) jar.set(cookie.name, cookie.value); else jar.delete(cookie.name);
  }
}
const request = body => new Request('http://localhost/test', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
async function main() {
  mocks['@/lib/types'] = load('lib/types.ts');
  const reviewers = load('lib/stage2Reviewers.ts');
  mocks['@/lib/stage2Reviewers'] = reviewers;
  const access = load('lib/accessSession.ts');
  mocks['@/lib/accessSession'] = access;
  const auth = load('app/api/auth/stage2/route.ts');
  const admin = load('app/api/admin/passwords/route.ts');
  assert.equal(reviewers.STAGE2_REVIEWERS.length, 9);
  assert.equal(reviewers.STAGE2_REVIEWERS.map(r => r.office).join(','), '사업계획처,사업개발처,시설관리처,시민회관체육운영처,공원수련관관리처,경영지원실,미래전략실,청렴감사단,안전총괄단');
  assert.equal((await admin.GET()).status, 401);
  assert.equal((await admin.POST(request({ dept: 'stage2:사업계획처', password: '1234' }))).status, 401);
  assert.equal(writes, 0);
  assert.equal((await auth.POST(request({ office: '사업계획처', password: '9876' }))).status, 401);
  assert.equal((await auth.POST(request({ office: '임의부서', password: '1234' }))).status, 400);
  assert.equal((await auth.POST(request({ office: '사업계획처', password: 1234 }))).status, 400);
  assert.equal((await auth.POST(request({ office: '사업계획처', password: '12345' }))).status, 400);

  applyCookies(access.setAccess(NextResponse.json({}), { role: 'admin' }));
  const adminResponse = await admin.GET();
  const listing = await adminResponse.json();
  assert.equal(listing.stage2Judges.length, 9);
  assert.ok(listing.stage2Judges.every(j => j.password === '' && j.hasPassword === false));
  assert.equal((await admin.POST(request({ dept: 'stage2:임의부서', password: '1234' }))).status, 400);
  assert.equal((await admin.POST(request({ passwords: { 'stage2:사업계획처': 'bad' } }))).status, 400);
  assert.equal(writes, 0);
  for (const reviewer of reviewers.STAGE2_REVIEWERS) {
    assert.equal((await admin.POST(request({ dept: reviewer.passwordKey, password: '1234' }))).status, 200);
  }
  assert.equal(passwords['기존부서'], '9876');
  assert.equal(passwords['기존위원'], '5678');
  const written = writes;
  for (const reviewer of reviewers.STAGE2_REVIEWERS) {
    applyCookies(access.setAccess(NextResponse.json({}), { role: 'admin' }));
    const response = await auth.POST(request({ office: reviewer.office, password: '1234' }));
    assert.equal(response.status, 200);
    const cookie = response.cookies.get('gcuc_stage2_access');
    assert.equal(cookie.httpOnly, true);
    assert.equal(cookie.sameSite, 'lax');
    applyCookies(response);
    assert.equal(access.getAccess(), null, 'Stage 2 login must not retain admin/old evaluation access');
    assert.equal(access.getStage2Access().office, reviewer.office);
    assert.equal((await auth.GET()).status, 200);
    assert.equal((await admin.GET()).status, 401);
    assert.equal((await admin.POST(request({ dept: 'stage2:사업계획처', password: '9999' }))).status, 401);
    assert.equal(writes, written, 'Login and unauthorized requests must not write anything');
    const original = jar.get('gcuc_stage2_access');
    jar.set('gcuc_stage2_access', original + '.tampered');
    assert.equal(access.getStage2Access(), null);
    jar.set('gcuc_stage2_access', original);
    applyCookies(auth.DELETE());
    assert.equal(access.getStage2Access(), null);
  }
  applyCookies(access.setStage2Access(NextResponse.json({}), '사업계획처'));
  applyCookies(access.setAccess(NextResponse.json({}), { role: 'department', department: '기존부서' }));
  assert.equal(access.getStage2Access(), null, 'Switching login must clear stage 2 access');
  applyCookies(access.clearAccess());
  assert.equal(access.getAccess(), null);
  assert.equal(access.getStage2Access(), null);
  console.log('PASS: all 9 stage 2 identities, separate passwords, admin-only settings, wrong/unset passwords, cookie isolation/tampering/logout, preserved existing credentials; no production DB used.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
