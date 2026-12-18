// Read-only fixtures only. No production API or data writes.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),ts=require('typescript');
const {NextResponse}=require('next/server');
function load(file,mocks={}){const module={exports:{}};vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,{module,exports:module.exports,require:name=>name in mocks?mocks[name]:require(name),URL,Date,Map,Set});return module.exports;}
const defaults=[{id:'j1',name:'위원가',dept:'사업계획처',title:'사업계획부장'},{id:'j2',name:'위원나',dept:'미래전략실',title:'스마트정보부장'},{id:'j3',name:'위원다',dept:'직군별 심사자(추첨)',title:'행정'}];
const helpers=load('lib/stage1Progress.ts',{'./types':{DEFAULT_STAGE1_JUDGES:defaults}});
const sid='stage1-test',session={id:sid,title:'테스트 회차',stage:'STAGE_1',judges:[defaults[1],defaults[2],defaults[0]]};
const proposal=id=>({id,session_id:sid,board_no:'1',content:'비공개 본문'});
const record=(id,pid,judge,submitted=true,extra={})=>({id:'stage1-score-'+id,session_id:sid,proposal_id:pid,evaluator_name:judge,is_submitted:submitted,answers:{opinion:'비공개 심사의견',total_score:98},...extra});
let proposals=['p1','p2','p3'].map(proposal),records=[record('1','p1','위원가'),record('1-copy','p1','위원가'),record('draft','p2','위원가',false),record('2','p1','위원나'),record('3','p2','위원나'),record('4','p1','위원다'),record('other-session','p3','위원가',true,{session_id:'other'}),record('unknown-judge','p3','명단외위원'),record('unknown-proposal','other','위원가'),record('stage0','p3','위원가',true,{id:'stage0-evaluation'})];
const original=JSON.stringify({session,proposals,records});
const result=helpers.buildStage1Progress(session,[...proposals,proposals[0]],records,{judgeName:'위원가',updatedAt:'2026-12-18T00:00:00Z'});
assert.deepEqual(JSON.parse(JSON.stringify(result.total)),{proposals:3,judges:3,required:9,submitted:4,pending:5,completedProposals:1,percent:44.4});
assert.deepEqual(Array.from(result.judges,j=>j.id),['j1','j2','j3']);assert.equal(result.currentJudgeId,'j1');assert.equal(result.judges[0].completed,1);assert.equal(result.judges[0].maskedName,'위00');
for(const name of defaults.map(j=>j.name))assert(!JSON.stringify(result).includes(name));assert(!JSON.stringify(result).includes('비공개'));
const cancelled=helpers.buildStage1Progress(session,proposals,records.filter(e=>e.evaluator_name!=='위원가'));assert.equal(cancelled.total.submitted,3);assert.equal(cancelled.total.completedProposals,0);
assert.equal(helpers.buildStage1Progress(session,[],records).total.percent,null);
const noJudges=helpers.buildStage1Progress({...session,judges:[]},proposals,records);assert.equal(noJudges.total.percent,null);assert.equal(noJudges.total.completedProposals,0);
assert.equal(helpers.buildStage1Progress({...session,judges:undefined},proposals,records).total.judges,3);
assert.throws(()=>helpers.buildStage1Progress({...session,judges:[defaults[0],defaults[0]]},proposals,records),/심사위원/);
assert.notEqual(helpers.stage1ProgressNoticeKey('login1',sid,'위원가'),helpers.stage1ProgressNoticeKey('login2',sid,'위원가'));assert.notEqual(helpers.stage1ProgressNoticeKey('login1',sid,'위원가'),helpers.stage1ProgressNoticeKey('login1','another','위원가'));
let access=null,failed=false,sessionFailure=false,dbReads=0;const selected=[];
function query(table){let filters=[],after='',take=500,columns='*';const q={select(fields){columns=fields;selected.push(fields);return q;},eq(key,value){filters.push(row=>row[key]===value);return q;},like(key,value){filters.push(row=>String(row[key]).startsWith(value.replace(/%$/,'')));return q;},order(){return q;},limit(n){take=n;return q;},gt(key,value){assert.equal(key,'id');after=value;return q;},then(resolve,reject){dbReads++;const rows=(table==='proposals'?proposals:records).filter(row=>filters.every(f=>f(row))&&(!after||row.id>after)).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0).slice(0,take).map(row=>Object.fromEntries(columns.split(',').map(key=>[key,row[key]])));return Promise.resolve(failed?{data:null,error:{code:'TEST'}}:{data:rows,error:null}).then(resolve,reject);}};return q;}
const route=load('app/api/stage1-progress/route.ts',{'next/server':{NextResponse},'@/lib/accessSession':{getAccess:()=>access,accessDenied:a=>NextResponse.json({error:'denied'},{status:a?403:401})},'@/lib/resultReportData':{reportSessions:async()=>{if(sessionFailure)throw Error('test');return [session,{id:'stage0',stage:'STAGE_0'}];}},'@/lib/supabaseClient':{supabase:{from:query}},'@/lib/types':{DEFAULT_STAGE1_JUDGES:defaults},'@/lib/proposalSources':{isExcludedProposal:p=>p.board_no==='23'},'@/lib/reviewAccess':{canReviewSession:()=>true},'@/lib/stage1Progress':helpers});
async function main(){
 const request=id=>new Request('https://isolated.test/api/stage1-progress'+(id===undefined?'':'?session_id='+id));
 assert.equal((await route.GET(request(sid))).status,401);
 for(const role of ['department','contest_judge','recording','stats']){access={role};assert.equal((await route.GET(request(sid))).status,403);}assert.equal(dbReads,0);
 access={role:'judge',judge:'명단외위원'};assert.equal((await route.GET(request(sid))).status,403);assert.equal(dbReads,0);
 access={role:'admin'};assert.equal((await route.GET(request())).status,400);assert.equal((await route.GET(request('stage0'))).status,404);
 for(const judge of defaults){access={role:'judge',judge:judge.name};const response=await route.GET(request(sid));assert.equal(response.status,200);assert(response.headers.get('cache-control').includes('no-store'));const body=await response.json();assert.deepEqual(body.total,JSON.parse(JSON.stringify(result.total)));assert.equal(body.currentJudgeId,judge.id);assert(!JSON.stringify(body).includes('비공개'));assert(!JSON.stringify(body).includes(judge.name));}
 access={role:'admin'};const admin=await(await route.GET(request(sid))).json();assert.equal(admin.currentJudgeId,null);
 assert.equal(JSON.stringify({session,proposals,records}),original);
 // More than 1,000 final submissions must survive API pagination.
 session.judges=[defaults[0]];proposals=Array.from({length:1101},(_,i)=>proposal('p'+String(i).padStart(4,'0')));records=proposals.map((p,i)=>record(String(i).padStart(4,'0'),p.id,'위원가'));
 const large=await(await route.GET(request(sid))).json();assert.equal(large.total.submitted,1101);assert.equal(large.total.percent,100);assert.equal(large.total.completedProposals,1101);
 failed=true;assert.equal((await route.GET(request(sid))).status,503);failed=false;sessionFailure=true;assert.equal((await route.GET(request(sid))).status,503);
 for(const fields of selected)assert(!/answers|opinion|score|content|proposer_name/.test(fields));
 assert.deepEqual(Object.keys(route).sort(),['GET','dynamic']);
 console.log('PASS: submitted-only unique counts, draft/cancellation handling, all-judge completion, official order, masked names, login+round notice keys, 1,000+ pagination, role/roster/session isolation, aggregate-only responses, fail-closed reads; no writes.');
}
main().catch(error=>{console.error(error.stack);process.exitCode=1;});
