// Isolated fixtures only. No credentials, production requests, or original-data writes.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),ts=require('typescript');
const {NextResponse}=require('next/server'),XLSX=require('xlsx');
const config=require('../data/proposal-withdrawals.json'),record=config.withdrawals.find(r=>r.boardNo==='174');
assert(record);const sid=record.sessionId;
function load(file,mocks={},globals={}){const module={exports:{}};const code=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;vm.runInNewContext(code,{module,exports:module.exports,require:n=>n in mocks?mocks[n]:require(n),Date,Request,Response,URL,Buffer,console,Map,Set,structuredClone,...globals},{filename:file});return module.exports;}
const withdrawals=load('lib/proposalWithdrawals.ts');
const coreMocks={'./proposalWithdrawals':withdrawals,'@/lib/proposalWithdrawals':withdrawals,'@/lib/reviewLock':{isLockedReviewSession:()=>false}};
const policy=load('lib/reviewAccess.ts',coreMocks),progress=load('lib/stage0Progress.ts',coreMocks);
const p=(id,board='x',extra={})=>({id,session_id:sid,board_no:board,seq_no:1,title:'테스트 제안',proposer_name:'테스트',assigned_office:'경영지원실',assigned_department:'회계부',assigned_raw_dept:'회계부',status:'미평가',is_duplicate:'',...extra});
const target=p(record.proposalId,'174',{assigned_office:'시설관리처',assigned_department:'시설기획부'});
const active=p('active','199'),yes=p('yes','200',{status:'평가완료'}),no=p('no','201',{status:'평가완료'}),duplicate=p('duplicate','160',{is_duplicate:'중복'});
const proposals=[target,active,yes,no,duplicate],session={id:sid,title:'격리 테스트',stage:'STAGE_0',status:'ACTIVE',created_at:'2026-12-11T07:00:00Z'};
const evaluations=[{id:'ev-yes',session_id:sid,proposal_id:'yes',department_name:'회계부',is_submitted:true,answers:{result:'Yes',opinion:'원본 의견'}},{id:'ev-no',session_id:sid,proposal_id:'no',department_name:'회계부',is_submitted:true,answers:{result:'No',opinion:'원본 불수용 의견'}}];
const baseline=JSON.stringify({proposals,evaluations,session});
assert.equal(withdrawals.isProposalWithdrawn(target),true);assert.equal(withdrawals.isDuplicateReviewExcluded(target),false);
assert.equal(withdrawals.isProposalWithdrawn({...target,session_id:'historical-round'}),false);
assert.equal(policy.canReviewProposal(session,target),false);assert.equal(policy.canReviewProposal(session,active),true);
const annotated=withdrawals.applyProposalWithdrawal(target);assert.equal(annotated.status,'심사 철회');assert.equal(annotated.withdrawal.reason,record.reason);assert.equal(target.status,'미평가');
const counts=progress.buildStage0Progress(session,proposals,evaluations,[{office:'시설관리처',department:'시설기획부'},{office:'경영지원실',department:'회계부'}]);
assert.deepEqual(JSON.parse(JSON.stringify(counts.total)),{assigned:5,eligible:3,completed:2,pending:1,readOnly:2,withdrawn:1,percent:66.7});
const dept=counts.offices.find(o=>o.office==='시설관리처').departments[0];assert.equal(dept.assigned,1);assert.equal(dept.eligible,0);assert.equal(dept.percent,null);
let access={role:'department',department:'시설기획부'},writes=0;
const routeMocks={...coreMocks,'next/server':{NextResponse},'@/lib/accessSession':{getAccess:()=>access,accessDenied:a=>NextResponse.json({},{status:a?403:401})},'@/lib/reviewAccess':policy,'@/lib/store':{getSessionsAsync:async()=>[session],getProposalsAsync:async()=>proposals.map(withdrawals.applyProposalWithdrawal),getEvaluationsAsync:async()=>evaluations,saveEvaluationAsync:async()=>{writes++;}}};
const api=load('app/api/evaluations/route.ts',routeMocks);
async function main(){
 for(const role of ['department','admin'])for(const submitted of [false,true]){
  access={role,department:'시설기획부'};const response=await api.POST(new Request('https://isolated.test/api/evaluations',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({session_id:sid,proposal_id:target.id,answers:{result:'Yes',opinion:'저장 금지'},is_submitted:submitted})}));
  assert.equal(response.status,409);assert.match((await response.json()).error,/심사 철회/);assert.equal(writes,0);
 }
 const reports=load('lib/resultReports.ts',{'./stage1Decision':{stage1Decision:()=>''},...coreMocks});
 const rows=proposals.map(p=>({proposal:withdrawals.applyProposalWithdrawal(p),stage1:[],evaluations:evaluations.filter(e=>e.proposal_id===p.id),scores:[],transfers:[],judges:[],missingJudges:[],linkIssue:'',stage0Result:p.id==='yes'?'Yes':p.id==='no'?'No':withdrawals.isProposalWithdrawn(p)?'심사 철회':'기록 없음',stage0Complete:p.status==='평가완료',state:withdrawals.isProposalWithdrawn(p)?'심사 철회':'0차 평가 미완료',rank:null,average:null}));
 const summary=reports.resultSummary(rows);assert.equal(summary.proposals,5);assert.equal(summary.eligible,3);assert.equal(summary.withdrawn,1);assert.equal(summary.rejected,1);
 const wide=load('lib/wideResultRows.ts',{'./types':{DEFAULT_STAGE1_JUDGES:[]},'./resultReports':reports,'./stage1Decision':{exportStage1Decision:()=>''},...coreMocks});
 const workbook=load('lib/resultReportWorkbook.ts',{'xlsx':XLSX,'./wideResultRows':wide,'./resultReports':reports,...coreMocks});
 const book=XLSX.read(workbook.buildResultWorkbook({mode:'stage0',sessionId:sid,sessions:[session],generatedAt:'2026-12-18T00:00:00Z',warnings:[]},rows,''),{type:'array'});
 const exported=XLSX.utils.sheet_to_json(book.Sheets['제안별 종합 결과']).find(r=>String(r['게시판번호'])==='174');assert.equal(exported['0차_제출상태'],'심사 철회');assert.equal(exported['행정처리_사유'],record.reason);
 assert.equal(XLSX.utils.sheet_to_json(book.Sheets['심사 철회 내역']).length,1);
 assert(!XLSX.utils.sheet_to_json(book.Sheets['미완료·연결 확인 목록']).some(r=>String(r['관리번호'])==='174'));

 // Exercise the actual bridge function, with every dependency isolated in memory.
 const source=fs.readFileSync('lib/store.ts','utf8'),ast=ts.createSourceFile('store.ts',source,ts.ScriptTarget.Latest,true),node=ast.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='createStage1SessionFromStage0Async');assert(node);
 const code=ts.transpileModule(node.getText(ast),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 let copied=[],sessions=[],links=[];
 const context={exports:{},require:n=>{assert.equal(n,'./manualReviewStore');return {getManualReleasedIds:async()=>new Set(proposals.filter(p=>p!==duplicate).map(p=>p.id))};},Date,Map,Set,Promise,isProposalWithdrawn:withdrawals.isProposalWithdrawn,getSessionsAsync:async()=>[session],getProposalsAsync:async()=>proposals,getEvaluationsAsync:async()=>[...evaluations,{proposal_id:target.id,is_submitted:true,answers:{result:'Yes'}}],DEFAULT_STAGE1_JUDGES:[],getDefaultStage1Criteria:()=>[],saveStage0ReviewLinks:async(id,value)=>links.push(value),saveSessionAsync:async s=>sessions.push(s),readJson:()=>[],writeJson:()=>{},getAttachmentsIndexAsync:async()=>({}),saveAttachmentsIndexAsync:async()=>{},toSupabaseProposal:p=>p,supabase:{from:()=>({upsert:async values=>{copied.push(...values);return {error:null};}})}};
 vm.runInNewContext(code,context);const bridge=context.exports.createStage1SessionFromStage0Async;
 const created=await bridge({sourceSessionId:sid,filterOnlyYes:true});assert.equal(created.proposalsCount,1);assert(!links[0].sourceProposalIds || !Object.values(links[0].sourceProposalIds).includes(target.id));
 copied=[];sessions=[];links=[];await assert.rejects(bridge({sourceSessionId:sid,filterOnlyYes:false,selectedProposalIds:[target.id]}),/평가대상 제안이 없습니다/);assert.equal(copied.length+sessions.length+links.length,0);
 assert.equal(JSON.stringify({proposals,evaluations,session}),baseline);
 console.log('PASS: withdrawal kept distinct from duplicates/rejection; original receipt retained; eligible/pending/progress adjusted; zero-target display; admin/department draft+submit blocked; reports and Excel retain reason/time; incomplete list excludes withdrawal; actual bridge blocks withdrawn selection before any write; all input records immutable.');
}
main().catch(error=>{console.error(error.stack);process.exitCode=1;});
