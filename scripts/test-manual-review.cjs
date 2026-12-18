// Isolated memory DB. No production API, credentials, or source workbook writes.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
const {NextResponse}=require('next/server'),XLSX=require('xlsx');
const testBoard=process.env.TEST_LATE_BOARD==='274'?'274':'156';
const fixtures=[
 {id:`board-2026-${testBoard}`,target:true,number:testBoard,title:'추가 원가 분석',author:'테스트',department:'경영지원실 회계부',assignedDepartment:'경영지원실 회계부',body:'신규 분석 절차',year:'2026',date:'2026-11-01',background:'',effect:'',rank:'행정6급',category:'업무개선',type:'실행제안',sourceFile:'test.xlsx',sourceSheet:'Sheet1',sourceRow:2,sourceHash:'abc',evidence:[]},
 {id:'board-2026-206',target:true,number:'206',title:'제안서 미첨부',body:'',year:'2026',evidence:[]},
 {id:'old',target:false,number:'2024-001',year:'2024',title:'원가 분석',body:'기존 분석 절차',evidence:[],sourceFile:'old.xlsx',sourceSheet:'2024',sourceRow:3,sourceHash:'abc'},
 {id:'title-only',target:false,number:'2022-001',year:'2022',title:'원가 분석',body:'',evidence:[]},
];
fixtures.push({...fixtures[0],id:'board-2026-160',number:'160',title:'중복 제안 테스트'});
fixtures.push({...fixtures[0],id:'board-2026-164',number:'164',title:'유사성 보류 테스트'});
fixtures.push({...fixtures[0],id:'board-2026-199',number:'199',title:'하나로브랜치 재검토 테스트'});
const corpus={version:'test',records:fixtures,summary:{targets:2},sources:[]};
const original={id:'original',title:'기존 원본',score:83,opinion:'보존',submitted_at:'2026-01-01'};
const db={organization_charts:[],evaluation_sessions:[structuredClone(original)],proposals:[structuredClone(original)],evaluations:[structuredClone(original)]};
const baseline=JSON.stringify(original);let access={role:'admin'},failProposal=false,failRead=false;
function query(table){
 let filters=[],kind='select',payload,ignore=false,single=false,selected=false,range=[0,1e9],count=false,head=false,invalidSessionColumn=false;
 const sessionColumns=new Set(['id','title','year','description','status','proposals_count','criteria','created_at']);
 const q={select(cols,opts){selected=true;count=!!opts?.count;head=!!opts?.head;invalidSessionColumn=table==='evaluation_sessions'&&cols!=='*'&&cols.split(',').some(col=>!sessionColumns.has(col.trim()));return q;},eq(k,v){filters.push(r=>r[k]===v);return q;},like(k,v){filters.push(r=>r[k].startsWith(v.replace(/%$/,'')));return q;},order(){return q;},range(a,b){range=[a,b];return q;},single(){single=true;return q;},maybeSingle(){single=true;return q;},insert(p){kind='insert';payload=p;return q;},upsert(p,opts){kind='upsert';payload=p;ignore=opts?.ignoreDuplicates;return q;},update(p){kind='update';payload=p;return q;},then(resolve,reject){try{
  if(invalidSessionColumn)return Promise.resolve({error:{code:'42703'},data:null}).then(resolve,reject);
  if(failRead&&table==='organization_charts'&&kind==='select')return Promise.resolve({error:{code:'TEST'}}).then(resolve,reject);
  if(failProposal&&table==='proposals'&&kind!=='select')return Promise.resolve({error:{code:'TEST'}}).then(resolve,reject);
  let rows=db[table].filter(r=>filters.every(f=>f(r)));
  if(kind==='insert'||kind==='upsert'){
   const existing=db[table].find(r=>r.id===payload.id);
   if(existing&&kind==='insert')return Promise.resolve({error:{code:'23505'}}).then(resolve,reject);
   if(existing&&!ignore)Object.assign(existing,structuredClone(payload));
   if(!existing)db[table].push(structuredClone(payload));
   rows=existing&&ignore?[]:[db[table].find(r=>r.id===payload.id)];
  } else if(kind==='update')rows.forEach(r=>Object.assign(r,structuredClone(payload)));
  const result={data:head?null:single?rows[0]||null:rows.slice(range[0],range[1]+1).map(r=>({...r})),error:null,count:count?rows.length:undefined};
  return Promise.resolve(result).then(resolve,reject);
 }catch(e){return Promise.reject(e).then(resolve,reject);}}};return q;
}
const mocks={'server-only':{},'@/lib/manualReviewAI':{manualAIReviews:{}},'next/server':{NextResponse},'@/lib/accessSession':{getAccess:()=>access,accessDenied:a=>NextResponse.json({},{status:a?403:401})},'./supabaseClient':{supabase:{from:query}},'./manualReviewCorpus':{manualCorpus:corpus},'@/lib/manualReviewCorpus':{manualCorpus:corpus},'../data/organization_2026.json':{departments:[{name:'경영지원실 회계부',division:'경영부문',office:'경영지원실',department:'회계부'}]},'@/data/organization_2026.json':{departments:[{name:'경영지원실 회계부'}]},'../data/default_evaluation_criteria.json':[], './stage0ReviewLinks':{getStage0ReviewLinks:async()=>null}};
function load(file){const module={exports:{}};const code=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;vm.runInNewContext(code,{module,exports:module.exports,require:n=>n in mocks?mocks[n]:require(n),Request,Response,URL,Buffer,process,console,structuredClone});return module.exports;}
const withdrawal=load('lib/proposalWithdrawals.ts');mocks['./proposalWithdrawals']=withdrawal;mocks['@/lib/proposalWithdrawals']=withdrawal;
const core=load('lib/manualReview.ts');mocks['./manualReview']=core;mocks['@/lib/manualReview']=core;
mocks['./manualReviewAI']={manualAIReviews:{}};
mocks['./manualReviewAttachments']={withManualAttachments:p=>p};
const store=load('lib/manualReviewStore.ts');mocks['./manualReviewStore']=store;mocks['@/lib/manualReviewStore']=store;
const exported=load('lib/manualReviewExport.ts');mocks['@/lib/manualReviewExport']=exported;
const gate=load('lib/manualReviewGate.ts'),api=load('app/api/manual-review/route.ts');
const req=b=>new Request('http://local/api/manual-review',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)});
const decision={...core.emptyDecision(fixtures[0]),classification:'EXTENDED',outcome:'PASS',actor:'테스트 관리자',referenceIds:['old'],viewedIds:['old'],common:'분석 업무',difference:'신규 분석 절차',reason:'기존 방식과 다른 분석 단계를 확인',scopeConfirmed:true,searches:['2021~2026 전 연도 원가 분석']};
async function main(){
 assert.equal(core.validateDecision(decision,fixtures[0],corpus),null);
 assert.equal(core.isAdditionalReviewTarget({...fixtures[0],id:'board-2026-155',number:'155',target:true}),false);
 assert.equal(core.isAdditionalReviewTarget({...fixtures[0],id:'board-2026-197',number:'197',target:true}),false);
 assert.equal(core.isAdditionalReviewTarget({...fixtures[0],id:'board-2026-273',number:'273',target:true}),false);
 assert.equal(core.isAdditionalReviewTarget({...fixtures[0],id:'board-2026-274',number:'274',target:true}),true,'Explicitly received 274 is allowed');
 assert.equal(core.isAdditionalReviewTarget({...fixtures[0],id:'board-2026-275',number:'275',target:true}),false,'Other new board numbers are not implicitly authorized');
 assert.equal(core.isAdditionalReviewTarget({...fixtures[0],id:'board-2026-274',number:'274',target:false}),false,'Comparison-only records remain excluded');
 assert.equal(core.isAdditionalReviewTarget(fixtures[0]),true);
 assert.match(core.validateDecision({...decision,classification:'SAME'},fixtures[0],corpus),/동일/);
 assert.match(core.validateDecision({...decision,referenceIds:['title-only'],viewedIds:['title-only']},fixtures[0],corpus),/원문/);
 assert.match(core.validateDecision({...decision,referenceIds:[fixtures[0].id]},fixtures[0],corpus),/올바르지/);
 assert.match(core.validateDecision({...decision,difference:''},fixtures[0],corpus),/차별점/);
 assert.match(core.validateDecision({...decision,viewedIds:[]},fixtures[0],corpus),/열람/);
 assert.match(core.validateDecision(decision,fixtures[1],corpus),/206/);
 assert.equal(core.searchCandidates(corpus,fixtures[0]).some(x=>x.record.id===fixtures[0].id),false);
 assert.equal(core.searchCandidates(corpus,fixtures[0],'','2024').every(x=>x.record.year==='2024'),true);
 for(const a of [null,{role:'department',department:'회계부'},{role:'judge',judge:'심사자'}]){access=a;assert.ok((await api.GET(new Request('http://local/api/manual-review'))).status>=401);assert.ok((await api.POST(req({}))).status>=401);}
 access={role:'admin'};
 const post=(target,revision,action,d=decision)=>api.POST(req({targetId:target,expectedRevision:revision,action,corpusVersion:corpus.version,decision:d}));
 assert.equal((await post(fixtures[0].id,0,'FORWARD')).status,409);
 assert.equal((await post(fixtures[0].id,0,'REVIEW')).status,200);
 assert.equal((await post(fixtures[0].id,0,'REVIEW')).status,409,'Stale revision must not overwrite');
 const historyBefore=JSON.stringify(await store.getManualEvents());
 assert.equal((await post(fixtures[0].id,1,'REVIEW',{...decision,reason:'修正 근거'.replace('修正','수정')})).status,200);
 assert.equal((await store.getManualEvents())[0].decision.reason,decision.reason,'Original review preserved');
 // Two writers race on revision 3; atomic insert allows only one.
 const race=await Promise.all([post(fixtures[0].id,2,'REVIEW'),post(fixtures[0].id,2,'REVIEW')]);
 assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
 failProposal=true;assert.equal((await post(fixtures[0].id,3,'FORWARD')).status,409);failProposal=false;
 let history=await store.getManualEvents();assert.equal(core.stateFor(history,fixtures[0].id).latest.action,'FORWARD_FAILED');
 assert.equal((await store.getManualReleasedIds(store.manualSessionId)).size,0,'Failure cannot release a target');
 assert.equal((await post(fixtures[0].id,5,'REVIEW')).status,409,'Forward intent freezes verdict');
 assert.equal((await post(fixtures[0].id,5,'FORWARD')).status,200,'Failure can retry without duplicate rows');
 history=await store.getManualEvents();assert.equal(core.stateFor(history,fixtures[0].id).forwarded,true);
 assert.equal(db.proposals.length,2);assert.equal(db.evaluation_sessions.length,2);
 assert.equal((await post(fixtures[0].id,6,'FORWARD')).status,200,'Duplicate forward is idempotent');
 assert.equal(db.proposals.length,2);
 const released=await store.getManualReleasedIds(store.manualSessionId);assert.ok(released.has(store.manualProposalId(fixtures[0].id)));
 const visible=await gate.filterManualReleased([{id:'old',session_id:'original-session'},{id:store.manualProposalId(fixtures[0].id),session_id:store.manualSessionId},{id:'pending',session_id:store.manualSessionId}]);
 assert.deepEqual(Array.from(visible,p=>p.id),['old',store.manualProposalId(fixtures[0].id)]);
 assert.equal((await post(fixtures[1].id,0,'REVIEW',decision)).status,400,'206 without body cannot pass');
 const hold={...core.emptyDecision(fixtures[1]),outcome:'INELIGIBLE',actor:'테스트 관리자',reason:'제안서 미첨부로 판정불가'};
 assert.equal((await post(fixtures[1].id,0,'REVIEW',hold)).status,200);assert.equal((await post(fixtures[1].id,1,'FORWARD')).status,409);
 // Confirmed duplicates are visible but excluded from grading. Held proposals retain their grounds and remain evaluable.
 const duplicate={...decision,classification:'SAME',outcome:'EXCLUDE',common:'대상과 방법 일치',reason:'기존 제안과 동일한 방법'};
 const held={...decision,classification:'SIMILAR',outcome:'HOLD',common:'방법 일부 유사',difference:'현장 적용 차이 확인 필요',reason:'기존 제안과 비슷함; 차별성은 부서에서 검토 요청'};
 const dupTarget=fixtures[4],heldTarget=fixtures[5];
 assert.equal((await post(dupTarget.id,0,'REVIEW',duplicate)).status,200);
 assert.equal((await post(heldTarget.id,0,'REVIEW',held)).status,200);
 assert.equal((await store.getManualVisibleIds(store.manualSessionId)).has(store.manualProposalId(dupTarget.id)),false,'Unpublished duplicates remain private');
 assert.equal((await post(dupTarget.id,1,'FORWARD')).status,200);
 assert.equal((await post(heldTarget.id,1,'FORWARD')).status,200);
 const dupId=store.manualProposalId(dupTarget.id),heldId=store.manualProposalId(heldTarget.id);
 assert.equal((await store.getManualVisibleIds(store.manualSessionId)).has(dupId),true);
 assert.equal((await store.getManualReleasedIds(store.manualSessionId)).has(dupId),false,'Duplicates never receive grading permission');
 assert.equal((await store.getManualReleasedIds(store.manualSessionId)).has(heldId),true,'Hold is delegated to department review');
 const annotated=await gate.attachManualReviewDetails(db.proposals);
 assert.equal(annotated.find(p=>p.id===heldId).manual_review.reason,held.reason);
 assert.equal(annotated.find(p=>p.id===heldId).manual_review.common,held.common);
 assert.equal(annotated.find(p=>p.id===heldId).manual_review.difference,held.difference);
 assert.equal(annotated.find(p=>p.id===dupId).manual_review.references[0].title,'원가 분석');
 mocks['@/lib/reviewLock']=load('lib/reviewLock.ts');
 const reviewAccess=load('lib/reviewAccess.ts');mocks['@/lib/reviewAccess']=reviewAccess;
 const active=db.evaluation_sessions.find(s=>s.id===store.manualSessionId);
 assert.equal(reviewAccess.canReviewProposal(active,annotated.find(p=>p.id===dupId)),false);
 assert.equal(reviewAccess.canReviewProposal(active,annotated.find(p=>p.id===heldId)),true);
 let scoreWrites=0;
 mocks['@/lib/store']={getSessionsAsync:async()=>db.evaluation_sessions,getProposalsAsync:async(sid)=>db.proposals.filter(p=>!sid||p.session_id===sid),getEvaluationsAsync:async()=>[],saveEvaluationAsync:async()=>scoreWrites++};
 const evalApi=load('app/api/evaluations/route.ts');
 for(const role of [{role:'admin'},{role:'department',department:'회계부'}]) for(const submitted of [false,true]) {
   access=role;const res=await evalApi.POST(req({proposal_id:dupId,session_id:store.manualSessionId,answers:{result:'Yes',opinion:'임의 수정·제출 시도'},is_submitted:submitted}));
   assert.equal(res.status,409);
 }
 assert.equal(scoreWrites,0,'No draft/save/submit writes for duplicates');access={role:'admin'};
 mocks['@/lib/manualReviewGate']=gate;
 Object.assign(mocks['@/lib/store'],{getProposalsAsync:async(sid)=>db.proposals.filter(p=>p.session_id&&(!sid||p.session_id===sid)),attachStage0Reviews:async p=>p});
 mocks['@/lib/proposalTransfers']={getProposalTransfers:async()=>({})};
 mocks['@/lib/contestPresentations']={attachContestPresentations:p=>p};
 const proposalApi=load('app/api/proposals/route.ts');
 access={role:'department',department:'회계부'};
 const departmentList=await (await proposalApi.GET(new Request('http://local/api/proposals?session_id='+store.manualSessionId))).json();
 assert.equal(departmentList.find(p=>p.id===dupId).review_read_only,true,'Duplicates appear in their department with readonly projection');
 assert.equal(departmentList.find(p=>p.id===dupId).manual_review.reason,duplicate.reason);
 assert.equal(departmentList.find(p=>p.id===heldId).review_read_only,false,'Held proposal remains evaluable');
 assert.equal(departmentList.find(p=>p.id===heldId).manual_review.reason,held.reason,'Hold rationale reaches evaluator unchanged');
 const heldSubmit=await evalApi.POST(req({proposal_id:heldId,session_id:store.manualSessionId,answers:{result:'Yes',opinion:'유사점과 차이 확인 후 부서 검토'},is_submitted:true}));
 assert.equal(heldSubmit.status,200);assert.equal(scoreWrites,1);
 access={role:'department',department:'다른부서'};
 assert.equal(await (await proposalApi.GET(new Request('http://local/api/proposals?id='+dupId))).json(),null,'Another department cannot read this duplicate');
 access={role:'admin'};
 // Reopen only user-requested 199, retaining exclusion history and failing closed until publication finishes.
 const reopenTarget=fixtures[6];
 assert.equal((await post(reopenTarget.id,0,'REVIEW',duplicate)).status,200);
 assert.equal((await post(reopenTarget.id,1,'FORWARD')).status,200);
 const reopenId=store.manualProposalId(reopenTarget.id),priorEvents=await store.getManualEvents();
 const prior199=priorEvents.filter(e=>e.targetId===reopenTarget.id),proposalCount=db.proposals.length,evaluationBaseline=JSON.stringify(db.evaluations);
 const reopen=(id,revision)=>api.POST(req({action:'REOPEN',targetId:id,expectedRevision:revision,corpusVersion:corpus.version,reason:'사용자 요청으로 ERP 연계·부서 확대의 개선 여부를 회계부에서 재검토'}));
 access={role:'department',department:'회계부'};assert.equal((await reopen(reopenTarget.id,3)).status,403);
 access={role:'admin'};assert.equal((await reopen(dupTarget.id,3)).status,409,'Other duplicates remain locked');
 assert.equal((await reopen(reopenTarget.id,0)).status,409,'Stale revision cannot reopen');
 db.evaluations.push({id:'existing-199',proposal_id:reopenId,session_id:store.manualSessionId,is_submitted:true});
 assert.equal((await reopen(reopenTarget.id,3)).status,409,'Already evaluated proposals are not altered');db.evaluations.pop();
 failProposal=true;assert.equal((await reopen(reopenTarget.id,3)).status,409);failProposal=false;
 assert.equal(core.stateFor(await store.getManualEvents(),reopenTarget.id).latest.action,'REOPEN_REQUESTED');
 assert.equal((await store.getManualReleasedIds(store.manualSessionId)).has(reopenId),false,'Failed metadata update cannot grant grading permission');
 assert.equal((await reopen(reopenTarget.id,4)).status,200,'A failed request can resume without rewriting history');
 const reopened=core.stateFor(await store.getManualEvents(),reopenTarget.id);
 assert.equal(reopened.reviewed.action,'REOPENED');assert.equal(reopened.reviewed.decision.outcome,'HOLD');
 assert.equal(JSON.stringify(reopened.history.slice(0,prior199.length)),JSON.stringify(prior199),'Exclusion evidence remains unchanged');
 assert.equal((await store.getManualReleasedIds(store.manualSessionId)).has(reopenId),true);
 assert.equal(db.proposals.length,proposalCount);assert.equal(JSON.stringify(db.evaluations),evaluationBaseline,'Reopen never writes scores or submission records');
 assert.equal((await reopen(reopenTarget.id,5)).status,200,'Repeated reopening is idempotent');
 const afterReopen=await gate.attachManualReviewDetails(db.proposals);
 assert.equal(afterReopen.find(p=>p.id===reopenId).manual_review.outcome,'HOLD');
 assert.equal(reviewAccess.canReviewProposal(active,afterReopen.find(p=>p.id===reopenId)),true);
 assert.equal(reviewAccess.canReviewProposal(active,afterReopen.find(p=>p.id===dupId)),false);
 access={role:'department',department:'회계부'};
 assert.equal((await evalApi.POST(req({proposal_id:reopenId,session_id:store.manualSessionId,answers:{result:'Yes',opinion:'부서 재검토 테스트'},is_submitted:true}))).status,200);
 access={role:'admin'};
 const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet([{score:83,opinion:'원본'}]),'원본결과');
 exported.appendReviewSheets(wb,await store.getManualEvents());const bytes=XLSX.write(wb,{type:'buffer',bookType:'xlsx'}),saved=XLSX.read(bytes,{type:'buffer'});
 assert.equal(saved.Sheets['원본결과'].A2.v,83);assert.equal(saved.SheetNames.length,4);
 const rows=XLSX.utils.sheet_to_json(saved.Sheets['관리자_전체검수이력']);assert.equal(rows.length,(await store.getManualEvents()).length);
 assert.ok(rows.some(r=>r['판단근거']==='제안서 미첨부로 판정불가'));
 assert.ok(rows.some(r=>r['게시판번호']==='199'&&r['처리']==='REOPENED'));
 const summaryRows=XLSX.utils.sheet_to_json(saved.Sheets['관리자_중복검수결과']);
 assert.equal(summaryRows.find(r=>r['게시판번호']==='199')['평가대상구분'],'부서 검토 대상(보류 의견 포함)');
 assert.equal(JSON.stringify(db.proposals[0]),baseline);assert.equal(JSON.stringify(db.evaluation_sessions[0]),baseline);assert.equal(JSON.stringify(db.evaluations[0]),baseline);
 failRead=true;assert.equal((await api.GET(new Request('http://local/api/manual-review'))).status,503);await assert.rejects(()=>gate.filterManualReleased([{id:'pending',session_id:store.manualSessionId}]));failRead=false;
 console.log('PASS: duplicate department visibility, comparison title/reason preservation, draft/submit blocking (admin + evaluator), held-proposal submission, cross-department isolation, 206 exclusion, immutable history, retry/idempotency, XLSX read-back and original records preservation. Isolated memory DB only; no production writes.');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
