// Isolated fixtures: no production requests or data writes.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),ts=require('typescript');
const {NextResponse}=require('next/server');
function load(file,mocks={}){const module={exports:{}};vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,{module,exports:module.exports,require:name=>name in mocks?mocks[name]:require(name),URL,Date,Map,Set});return module.exports;}
const withdrawal=load('lib/proposalWithdrawals.ts');
const helpers=load('lib/stage0Progress.ts',{'./proposalWithdrawals':withdrawal}),{buildStage0Progress,progressNoticeKey,PROGRESS_OFFICE_ORDER}=helpers;
const departments=JSON.parse(fs.readFileSync('data/organization_2026.json','utf8')).departments;
const sid='session-manual-additional-test';
const session={id:sid,title:'추가 접수 테스트',stage:'STAGE_0'};
const p=(id,department='시설기획부',duplicate='')=>({id,session_id:sid,assigned_office:'시설관리처',assigned_department:department,is_duplicate:duplicate,status:'평가완료',title:'비공개 제안 제목',proposer_name:'비공개 이름',content:'비공개 본문'});
const proposals=[p('p1'),p('p2'),p('p3','시설기획부','중복'),p('p4','회계부'),p('p5'),p('not-published-206')];
const evaluation=(id,proposal_id,department_name,is_submitted=true)=>({id,session_id:sid,proposal_id,department_name,is_submitted,answers:{opinion:'비공개 심사의견',score:99},evaluator_name:'비공개 심사자'});
const evaluations=[evaluation('e1','p1','시설기획부'),evaluation('e1-copy','p1','시설기획부'),evaluation('draft','p2','시설기획부',false),evaluation('excluded','p3','시설기획부'),evaluation('wrong-dept','p4','시설기획부'),{...evaluation('wrong-session','p5','시설기획부'),session_id:'other'}];
const visible=new Set(['p1','p2','p3','p4','p5']);
const baseline=JSON.stringify({proposals,evaluations,departments});
const result=buildStage0Progress(session,proposals.filter(p=>visible.has(p.id)),evaluations,departments,'2026-12-14T00:00:00Z');
const additionalSid='session-manual-additional-20261211-test';
const additionalSession={...session,id:additionalSid};
const newProposal={...p(`${additionalSid}-board-2026-274`,'시설지원부'),session_id:additionalSid,assigned_office:'공원수련관관리처'};
assert.equal(buildStage0Progress(additionalSession,[],[],departments).additionalProposals,undefined,'No announcement before publication');
const newResult=buildStage0Progress(additionalSession,[newProposal],[],departments);
assert.equal(newResult.additionalProposals.count,1);assert.equal(newResult.additionalProposals.boardNumbers.join(','),'274');
assert.equal(newResult.total.assigned,1);assert.equal(newResult.total.pending,1);assert.equal(newResult.total.completed,0);
assert.equal(newResult.offices.find(o=>o.office==='공원수련관관리처').departments.find(d=>d.department==='시설지원부').pending,1);
assert.equal(buildStage0Progress(additionalSession,[{...newProposal,session_id:'other'}],[],departments).additionalProposals,undefined,'Another round does not trigger announcement');
assert.deepEqual({...result.total},{assigned:5,eligible:4,completed:1,pending:3,readOnly:1,percent:25});
assert.equal(result.offices.map(x=>x.office).join('|'),PROGRESS_OFFICE_ORDER.join('|'));
assert.equal(result.offices.find(o=>o.office==='경영지원실').assigned,1); // official organization overrides stale office text
assert.equal(result.offices.find(o=>o.office==='사업계획처').percent,null);
for(const row of [result.total,...result.offices,...result.offices.flatMap(o=>o.departments)]){assert.equal(row.assigned,row.completed+row.pending+row.readOnly);assert(row.pending>=0);}
const orphan=buildStage0Progress(session,[p('orphan','없는부서')],[],departments);
assert.equal(orphan.total.assigned,1);assert(orphan.offices.some(o=>o.departments.some(d=>d.department==='없는부서')));
const old=buildStage0Progress({id:'old',title:'기존 회차'},[{...p('old','시설기획부','중복'),session_id:'old'}],[{...evaluation('old-e','old','시설기획부'),session_id:'old'}],departments);
assert.equal(old.total.completed,1);assert.equal(old.total.readOnly,0);
assert.notEqual(progressNoticeKey('login1',sid,'시설기획부'),progressNoticeKey('login2',sid,'시설기획부'));
let access=null,failed=false;const selected=[];
const route=load('app/api/stage0-progress/route.ts',{
 'next/server':{NextResponse},
 '@/lib/accessSession':{getAccess:()=>access,accessDenied:a=>NextResponse.json({error:'denied'},{status:a?403:401})},
 '@/lib/store':{getOrganizationChartAsync:async()=>({departments})},
 '@/lib/resultReportData':{reportSessions:async()=>[session,{id:'stage1',stage:'STAGE_1'}]},
 '@/lib/supabaseClient':{supabase:{from:table=>{let where;const q={select:fields=>{selected.push(fields);return q;},eq:(key,value)=>{where={key,value};return q;},order:()=>q,range:async(from,to)=>failed?{error:{code:'TEST'},data:null}:{error:null,data:(table==='proposals'?proposals:evaluations).filter(x=>x[where.key]===where.value).slice(from,to+1)}};return q;}}},
 '@/lib/manualReviewStore':{getManualVisibleIds:async()=>visible,getManualReleasedIds:async()=>new Set([...visible].filter(id=>id!=='p3'))},
 '@/lib/manualReview':{isManualSession:id=>id.startsWith('session-manual-additional-')},
 '@/lib/stage0Progress':helpers
});
async function main(){
 const request=()=>new Request('https://test.invalid/api/stage0-progress?session_id='+sid);
 assert.equal((await route.GET(request())).status,401);
 for(const role of ['judge','contest_judge','stats','recording']){access={role};assert.equal((await route.GET(request())).status,403);}
 let expected;
 for(const a of [{role:'admin'},{role:'department',department:'시설기획부'},{role:'department',department:'회계부'}]){
  access=a;const response=await route.GET(request());assert.equal(response.status,200);assert(response.headers.get('cache-control').includes('no-store'));
  const data=await response.json();if(expected)assert.deepEqual(data.total,expected);else expected=data.total;
  assert.equal(data.total.assigned,5);assert.equal(data.total.completed,1);
  assert(!JSON.stringify(data).includes('비공개'));assert(!JSON.stringify(data).includes('p1'));
 }
 assert.equal((await route.GET(new Request('https://test.invalid/api/stage0-progress'))).status,400);
 assert.equal((await route.GET(new Request('https://test.invalid/api/stage0-progress?session_id=stage1'))).status,404);
 failed=true;assert.equal((await route.GET(request())).status,503);
 for(const field of selected)assert(!/answers|opinion|content|evaluator_name|proposer_name/.test(field));
 assert.deepEqual(Object.keys(route).sort(),['GET','dynamic']);
 assert.equal(JSON.stringify({proposals,evaluations,departments}),baseline);
 console.log('PASS: counts-only shared visibility, submitted/draft/duplicate/transfer/scope handling, official order, unpublished exclusion, role checks, fail-closed reads, and unchanged originals.');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
