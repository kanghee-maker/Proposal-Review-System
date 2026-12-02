const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
function load(file, mocks = {}) {
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, require: name => mocks[name] || require(name), Request, Response, URL, console });
  return module.exports;
}
const types = load('lib/types.ts');
const links = load('lib/contestPresentations.ts');
const session = { id: 'session-contest-2026', stage: 'CONTEST' };
const originals = links.CONTEST_PRESENTATIONS.flatMap(e => e.sources.map(([seq, board, author]) => ({
  id: `session-1793120018279-prop-${seq}`, board_no: board, proposer_name: author,
  proposer_office: e.office, content: `원문 ${board}`, title: `원본 제목 ${board}`
})));
const slots = links.CONTEST_PRESENTATIONS.map(e => ({ id: `${session.id}-slot-${e.order}`, session_id: session.id, seq_no: e.order, status: '미평가' }));
const before = JSON.stringify({ slots, originals });
const result = links.attachContestPresentations(slots, originals, [session]);
assert.equal(result.length, 9);
assert.equal(result[5].contest_sources.length, 2);
assert.equal(result[7].proposer_name, '박인숙');
assert.equal(result[7].contest_presenter_name, '오석현');
result.forEach((p, i) => { assert.equal(p.id, slots[i].id); assert.equal(p.title, links.CONTEST_PRESENTATIONS[i].title); });
const switched = links.selectContestSource(result[5], result[5].contest_sources[1]);
assert.equal(switched.board_no, '45');
assert.equal(switched.id, slots[5].id);
assert.equal(JSON.stringify({ slots, originals }), before);
assert.throws(() => links.attachContestPresentations(slots, [], [session]));
for (const [g, n] of Object.entries({ S: 10, A: 8, B: 6, C: 4 })) {
  assert.equal(types.contestGradeToScore(g, true), n);
  assert.equal(types.scoreToContestGrade(n, true), g);
}
let saved;
let loseReadback = false;
const route = load('app/api/contest/scores/route.ts', {
  '@/lib/types': types,
  '@/lib/accessSession': { getAccess: () => ({ role: 'contest_judge', judge: '사장' }) },
  '@/lib/store': { getSessionsAsync: async () => [session], getProposalsAsync: async () => slots, updateProposalAsync: async () => {} },
  '@/lib/contestScores': { saveContestScoresAsync: async a => { saved = a[0]; }, getContestScoresAsync: async () => !loseReadback && saved ? [saved] : [] }
});
async function main() {
  const request = body => new Request('http://localhost/api/contest/scores', { method: 'POST', body: JSON.stringify({ session_id: session.id, proposal_id: slots[0].id, ...body }) });
  const response = await route.POST(request({ creativity_grade: 'S', feasibility_grade: 'S', effectiveness_grade: 'S', dissemination_grade: 'S', total_score: 999 }));
  assert.equal(response.status, 200);
  assert.equal(saved.total_score, 100);
  assert.equal(saved.dissemination, 10);
  saved = undefined;
  assert.equal((await route.POST(request({ creativity: 30, feasibility: 30, effectiveness: 30, dissemination: 30 }))).status, 400);
  assert.equal(saved, undefined);
  loseReadback = true;
  assert.equal((await route.POST(request({ creativity_grade: 'S', feasibility_grade: 'S', effectiveness_grade: 'S', dissemination_grade: 'S' }))).status, 503);
  console.log('PASS: 9 entries, 10 original links, source switching, immutable originals, server-calculated 100-point total, invalid dissemination rejected (mock storage only)');
}
main().catch(e => { console.error(e); process.exitCode = 1; });
