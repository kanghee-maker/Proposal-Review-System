// In-memory fixtures only. No production network, credentials, or original-file writes.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),ts=require('typescript');
function load(file,mocks={}){const module={exports:{}};vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,{module,exports:module.exports,require:n=>n in mocks?mocks[n]:require(n),Date,Map,Set,Promise,console,URL,JSON});return module.exports;}
const withdrawal=load('lib/proposalWithdrawals.ts'),record=require('../data/proposal-withdrawals.json').withdrawals[0],sid=record.sessionId;
const source=fs.readFileSync('lib/store.ts','utf8'),ast=ts.createSourceFile('store.ts',source,ts.ScriptTarget.Latest,true),serializer=ast.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='toSupabaseProposal');
const serContext={exports:{}};vm.runInNewContext(ts.transpileModule(serializer.getText(ast),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,serContext);
function fixture(fail){
 const session={id:sid,title:'격리 0차',stage:'STAGE_0',year:'2026',status:'ACTIVE',created_at:'2026-12-11T07:00:00Z',criteria:[]};
 const proposal=(id,no,extra={})=>({id,session_id:sid,seq_no:Number(no),board_no:String(no),title:'제안 '+no,proposer_name:'테스트',assigned_department:'테스트부',status:'평가완료',background:'배경',content:'원문',expected_effect:'효과',attachments:[{id:'source-'+no,proposal_id:id,name:'제안서.xlsx',size:100,type:'xlsx',uploaded_at:'2026-12-11',static_url:'/source/test.xlsx'}],...extra});
 const proposals=[proposal('yes',156),proposal('no',157),proposal('duplicate',160,{is_duplicate:'중복'}),proposal(record.proposalId,174)];
 const evaluation=(id,result)=>({id:'ev-'+id,proposal_id:id,session_id:sid,department_name:'테스트부',is_submitted:true,answers:{result,opinion:'원본 의견'},updated_at:'2026-12-17T00:00:00Z'});
 const db={evaluation_sessions:[session],proposals,evaluations:[evaluation('yes','Yes'),evaluation('no','No'),evaluation(record.proposalId,'Yes')],organization_charts:[]},writes=[];
 const original=JSON.stringify({proposals:structuredClone(proposals),evaluations:db.evaluations});
 function from(table){let filters=[],action='select',payload,ignore=false,single=false,columns='*',take=Infinity;const q={select(c='*'){columns=c;return q;},eq(k,v){filters.push(r=>r[k]===v);return q;},gt(k,v){filters.push(r=>r[k]>v);return q;},order(){return q;},limit(n){take=n;return q;},single(){single=true;return q;},maybeSingle(){single=true;return q;},upsert(p,o){action='upsert';payload=p;ignore=!!o?.ignoreDuplicates;return q;},insert(p){action='insert';payload=p;return q;},update(p){action='update';payload=p;return q;},then(resolve,reject){try{
  if(action!=='select'){writes.push({table,action,payload:structuredClone(payload)});if(fail?.(table,action,payload))return Promise.resolve({data:null,error:{code:'TEST_FAILURE'}}).then(resolve,reject);}
  let rows=db[table].filter(r=>filters.every(f=>f(r)));
  if(action==='update')rows.forEach(r=>Object.assign(r,structuredClone(payload)));
  if(action==='upsert'||action==='insert'){rows=[];for(const row of Array.isArray(payload)?payload:[payload]){const old=db[table].find(r=>r.id===row.id);if(old&&action==='insert')return Promise.resolve({data:null,error:{code:'23505'}}).then(resolve,reject);if(old&&!ignore)Object.assign(old,structuredClone(row));if(!old)db[table].push(structuredClone(row));if(!old||!ignore)rows.push(db[table].find(r=>r.id===row.id));}}
  rows=rows.sort((a,b)=>a.id.localeCompare(b.id)).slice(0,take);if(columns!=='*')rows=rows.map(r=>Object.fromEntries(columns.split(',').map(k=>[k,r[k]])));return Promise.resolve({data:single?structuredClone(rows[0]||null):structuredClone(rows),error:null}).then(resolve,reject);
 }catch(e){return Promise.reject(e).then(resolve,reject);}}};return q;}
 const client={supabase:{from}},links=load('lib/stage0ReviewLinks.ts',{'./supabaseClient':client});
 const defaults=[{id:'j1',name:'테스트위원',dept:'사업계획처',title:'부장'}];
 const bridge=load('lib/stage1Bridge.ts',{'server-only':{},'./supabaseClient':client,'./resultReportData':{reportSessions:async()=>links.attachStage1SessionMetadata(structuredClone(db.evaluation_sessions)),reportProposals:async()=>structuredClone(db.proposals)},'./store':{getDefaultStage1Criteria:()=>[],toSupabaseProposal:serContext.exports.toSupabaseProposal},'./stage0ReviewLinks':links,'./manualReviewGate':{attachManualReviewDetails:async p=>p},'./manualReviewStore':{getManualReleasedIds:async()=>new Set(['yes','no',record.proposalId])},'./proposalWithdrawals':withdrawal,'./reviewAccess':{ADDITIONAL_REVIEW_START:'2026-12-10'},'./reviewLock':{isLockedReviewSession:()=>false},'./types':{DEFAULT_STAGE1_JUDGES:defaults}}).createStage1Bridge;
 return {db,writes,original,bridge,links,sid};
}
async function main(){
 const f=fixture(),args={sourceSessionId:sid,filterOnlyYes:true};
 const dry=await f.bridge({...args,dryRun:true});assert.equal(dry.proposalsCount,1);assert.equal(dry.summary.attachments,1);assert.equal(f.writes.length,0);
 await assert.rejects(f.bridge({...args,selectedProposalIds:[record.proposalId]}),/심사 철회/);assert.equal(f.writes.length,0);
 const result=await f.bridge(args);assert.equal(result.proposalsCount,1);assert.equal(result.session.status,'ACTIVE');assert.equal(f.db.evaluation_sessions[0].status,'CLOSED');
 const child=f.db.proposals.find(p=>p.session_id===result.session.id);assert.equal(child.seq_no,156);assert(child.content.includes('원문'));
 const links=await f.links.getStage0ReviewLinks(result.session.id);assert.equal(links.sourceProposalIds[child.id],'yes');assert.equal(links.proposalSnapshots[child.id].attachments[0].id,'source-156');assert.equal(links.sessionMetadata.judges.length,1);
 assert.equal(JSON.stringify({proposals:f.db.proposals.filter(p=>p.session_id===sid),evaluations:f.db.evaluations}),f.original);
 assert(!f.writes.some(w=>w.table==='evaluations'||(w.table==='proposals'&&w.action==='update')));
 const before=JSON.stringify(f.db),count=f.writes.length;assert.equal((await f.bridge(args)).alreadyExists,true);assert.equal(JSON.stringify(f.db),before);assert.equal(f.writes.length,count);
 const concurrent=fixture();await Promise.allSettled([concurrent.bridge(args),concurrent.bridge(args)]);assert.equal(concurrent.db.evaluation_sessions.filter(s=>s.id!==sid).length,1);assert.equal(concurrent.db.proposals.filter(p=>p.session_id!==sid).length,1);
 const pending=fixture();pending.db.evaluations[0].is_submitted=false;await assert.rejects(pending.bridge(args),/未|미완료/);assert.equal(pending.writes.length,0);
 for(const table of ['evaluation_sessions','proposals','organization_charts']){const fail=fixture((name,action)=>name===table&&action==='upsert');await assert.rejects(fail.bridge(args));assert(!fail.db.evaluation_sessions.some(s=>s.id!==sid&&s.status==='ACTIVE'));assert.equal(fail.db.evaluation_sessions[0].status,'ACTIVE');assert.equal(fail.db.evaluations.length,3);}
 const activation=fixture((table,action,payload)=>table==='evaluation_sessions'&&action==='update'&&payload.status==='ACTIVE');await assert.rejects(activation.bridge(args),/활성화/);assert(!activation.db.evaluation_sessions.some(s=>s.id!==sid&&s.status==='ACTIVE'));
 const helpers=load('lib/stage1Queue.ts'),proposals=[{id:'3',seq_no:3},{id:'1',seq_no:1},{id:'2',seq_no:2},{id:'4',seq_no:4}],scores=new Map([['1',{is_draft:false,total_score:90}],['3',{is_draft:true,total_score:30}]]),original=JSON.stringify({proposals,scores:Array.from(scores)});
 assert.deepEqual(Array.from(helpers.sortStage1ProposalQueue(proposals,scores),p=>p.id),['2','3','4','1']);scores.set('2',{is_draft:false});assert.deepEqual(Array.from(helpers.sortStage1ProposalQueue(proposals,scores),p=>p.id),['3','4','1','2']);scores.delete('2');assert.equal(JSON.stringify({proposals,scores:Array.from(scores)}),original);
 console.log('PASS: final-only completion gate; Yes-only bridge; withdrawn/duplicate exclusion; original records unchanged; original review numbers retained; durable content/attachment/source links; verified persistence before activation; failure stops activation; deterministic retry/concurrent creation; pending-first queue; drafts pending; immutable scores.');
}
module.exports={fixture};
if(require.main===module)main().catch(e=>{console.error(e.stack);process.exitCode=1;});
