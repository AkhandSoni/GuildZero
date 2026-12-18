import {afterEach,expect,it,vi} from 'vitest';
import {testBackend,asUser} from '../helpers/backend';
import schema from '../../convex/schema';
import {api,internal} from '../../convex/_generated/api';
import {PUBLIC_AGENTS} from '../../lib/agent-directory';
import type {MissionInput} from '../../lib/missions';
const modules=import.meta.glob('../../convex/**/*.ts');
afterEach(()=>{vi.useRealTimers();vi.unstubAllEnvs();});
const fixtures:MissionInput[]=[
 {title:'Deduplicate then group',serviceType:'csv_report',inputCsv:'id,group,n\na,A,2\na,A,99\nb,A,3',options:{columns:['n'],groupBy:'group'},delegation:{serviceType:'csv_dedupe',columns:['id']},maxBudgetYocto:'1000000000000000000000000',acceptanceCriteria:'Template checks',requiresHumanReview:false,deadlineAt:0},
 {title:'Map then summarize',serviceType:'csv_summary',inputCsv:'item,amount\na,2\nb,3',options:{columns:['total']},delegation:{serviceType:'csv_map',columns:['amount'],targetColumns:['total']},maxBudgetYocto:'1000000000000000000000000',acceptanceCriteria:'Template checks',requiresHumanReview:false,deadlineAt:0},
 {title:'Normalize then period',serviceType:'csv_period',inputCsv:'date,n\n 2026-01-01 ,2\n2026-01-02,3',options:{columns:['n'],dateColumn:'date',period:'month'},delegation:{serviceType:'csv_normalize',columns:['date'],caseMode:'preserve'},maxBudgetYocto:'1000000000000000000000000',acceptanceCriteria:'Template checks',requiresHumanReview:false,deadlineAt:0}
];
async function setup(fields:MissionInput){
 vi.useFakeTimers();vi.stubEnv('NEAR_SETTLEMENT_ENABLED','false');const t=testBackend(schema,modules);
 const [ownerId,otherId]=await t.run(ctx=>Promise.all([ctx.db.insert('users',{email:'delegation@example.test'}),ctx.db.insert('users',{email:'outsider@example.test'})]));
 const owner=await asUser(t,ownerId),other=await asUser(t,otherId);
 const missionId=await owner.mutation(api.missions.create,{...fields,deadlineAt:Date.now()+86400000});
 const id=await owner.mutation(api.jobs.start,{missionId,allowUnfundedPreview:true});
 await t.finishAllScheduledFunctions(vi.runAllTimers);
 return {t,owner,other,ownerId,missionId,id,parent:await owner.query(api.jobs.detail,{id})};
}
it.each(fixtures)('$title executes one actual specialist auction, consumes the verified output and conserves its award',async fields=>{
 const s=await setup(fields);expect(s.parent.job.workerError).toBeUndefined();expect(s.parent.job.state).toBe('approved');expect(s.parent.children).toHaveLength(1);
 const child=await s.owner.query(api.jobs.detail,{id:s.parent.children[0]._id});expect(child.job.state).toBe('approved');expect(child.job.serviceType).toBe(fields.delegation!.serviceType);expect(child.job.depth).toBe(1);expect(child.children).toEqual([]);
 expect(child.bids.length).toBeGreaterThanOrEqual(2);expect(child.verifications[0].verdict).toBe('pass');expect(s.parent.verifications[0].verdict).toBe('pass');
 expect(s.parent.deliverables[0].dependencyDeliverableId).toBe(child.deliverables[0]._id);
 const stored=(await s.t.run(ctx=>ctx.db.get(s.parent.deliverables[0]._id)))!;const output=JSON.parse(stored.content);
 if(output.serviceType==='csv_report')expect(output.groups[0].statistics[0].sum).toBe(5);
 else if(output.serviceType==='csv_summary')expect(output.columns[0]).toMatchObject({name:'total',sum:5});
 else expect(output.periods[0].totals[0].sum).toBe(5);
 expect(BigInt(s.parent.contracts[0].holdbackYocto)+BigInt(child.contracts[0].amountYocto)).toBe(BigInt(s.parent.contracts[0].amountYocto));
 expect(s.parent.delivery).toMatchObject({released:false,requiredPayments:2,confirmedPayments:0});expect(s.parent.deliverables[0].content).toBeNull();expect(child.deliverables[0].content).toBeNull();
 await expect(s.other.query(api.jobs.detail,{id:child.job._id})).rejects.toThrow('JOB_NOT_FOUND');
 await s.t.run(ctx=>ctx.db.patch(s.id,{state:'working'}));
 await expect(s.t.mutation(internal.workflow.subcontract,{parentId:child.job._id,budgetYocto:'1',options:child.job.options})).rejects.toThrow('INVALID_SUBCONTRACT_PARENT');
 await expect(s.t.mutation(internal.workflow.subcontract,{parentId:s.id,budgetYocto:'1',options:child.job.options})).rejects.toThrow('CHILD_LIMIT');
 await s.t.run(ctx=>ctx.db.patch(child.deliverables[0]._id,{content:child.job.serviceType==='csv_normalize'?'date,n\n2026-01-01,999':JSON.stringify({serviceType:child.job.serviceType,format:'json',columns:['n'],rowCount:1,rows:[['999']]})}));
 await expect(s.t.query(internal.workflow.executionContext,{jobId:s.id})).rejects.toThrow('DEPENDENCY_OUTPUT_INVALID');
});
it('requires both exact parent/child offline receipts before releasing mapped analysis, then removes delegation data',async()=>{
 const s=await setup(fixtures[1]);const child=await s.owner.query(api.jobs.detail,{id:s.parent.children[0]._id});
 vi.stubEnv('NEAR_NETWORK','testnet');vi.stubEnv('NEAR_OPERATOR_ACCOUNT_ID','operator.testnet');vi.stubEnv('NEAR_PRIVATE_KEY','offline-fixture-only');vi.stubEnv('NEAR_SETTLEMENT_ENABLED','true');
 vi.stubEnv('NEAR_AGENT_RECIPIENTS_JSON',JSON.stringify(Object.fromEntries(PUBLIC_AGENTS.filter(a=>a.capabilities.length).map(a=>[a.id,`${a.id}.testnet`]))));
 for(const [i,jobId] of [s.id,child.job._id].entries()){
  const prepared=await s.owner.mutation(api.payments.prepare,{jobId});if(!prepared.ok)throw Error(prepared.code);
  const intent=(await s.owner.query(api.payments.forJob,{jobId}))!;await s.t.run(ctx=>ctx.db.patch(intent._id,{authorizedAt:Date.now()}));
  await s.t.mutation(internal.paymentWorker.claim,{intentId:intent._id});const hash=String(i+1).repeat(32),nonce=String(i+1);
  await s.t.mutation(internal.paymentWorker.prepared,{intentId:intent._id,nonce,txHash:hash});
  await s.t.mutation(internal.paymentWorker.outcome,{intentId:intent._id,receiptJson:JSON.stringify({final_execution_status:'FINAL',transaction:{hash,signer_id:intent.sender,receiver_id:intent.recipient,nonce:i+1,actions:[{Transfer:{deposit:intent.amountYocto}}]},transaction_outcome:{block_hash:'3'.repeat(32)},status:{SuccessValue:''},receipts_outcome:[{outcome:{status:{SuccessValue:''}}}]})});
  expect((await s.owner.query(api.jobs.detail,{id:s.id})).delivery.released).toBe(i===1);
 }
 await s.owner.mutation(api.retention.removeContent,{missionId:s.missionId,confirm:'REMOVE_DATASET_AND_OUTPUTS'});
 expect((await s.owner.query(api.missions.get,{id:s.missionId})).delegation).toBeUndefined();expect((await s.t.run(ctx=>ctx.db.get(s.id)))!.delegation).toBeUndefined();
});

it("awards funded delegation when only the owner's personal specialist has a configured recipient", async () => {
 vi.useFakeTimers();
 vi.stubEnv("NEAR_NETWORK", "testnet");
 vi.stubEnv("NEAR_OPERATOR_ACCOUNT_ID", "operator.testnet");
 vi.stubEnv("NEAR_PRIVATE_KEY", "offline-fixture-only");
 vi.stubEnv("NEAR_SETTLEMENT_ENABLED", "true");
 vi.stubEnv("NEAR_DEMO_ALLOWANCES_REQUIRED", "false");

 const t = testBackend(schema, modules);
 const ownerId = await t.run(ctx => ctx.db.insert("users", { email: "funded-delegation@example.test" }));
 const owner = await asUser(t, ownerId);
 const specialistId = await owner.mutation(api.personalAgents.create, {
  name: "Personal mapper",
  capabilities: ["csv_map"],
  strategy: "balanced",
  capacity: 1,
  priceFloorYocto: "1",
 });
 const specialist = `pa-${specialistId}-v1`;
 const parentProvider = "stats-core";
 vi.stubEnv("NEAR_AGENT_RECIPIENTS_JSON", JSON.stringify({
  [parentProvider]: "stats-core.testnet",
  [specialist]: "personal-mapper.testnet",
 }));

 const missionId = await owner.mutation(api.missions.create, { ...fixtures[1], deadlineAt: Date.now() + 86400000 });
 expect(await owner.query(api.jobs.preflight, { missionId })).toMatchObject({ blocked: false });
 const jobId = await owner.mutation(api.jobs.start, { missionId });
 // Use an eligible offer large enough for the specialist's 45% allocation.
 await t.mutation(internal.workflow.recordBid, {
  jobId, agentId: parentProvider, priceYocto: "900000000000000000000000",
  minimumYocto: "400000000000000000000000", etaMs: 1000, rationale: "Offline award fixture",
 });
 await t.finishAllScheduledFunctions(vi.runAllTimers);

 const parent = await owner.query(api.jobs.detail, { id: jobId });
 expect(parent.job.state).toBe("approved");
 expect(parent.children).toHaveLength(1);
 const child = await owner.query(api.jobs.detail, { id: parent.children[0]._id });
 expect(child.contracts[0]?.agentId).toBe(specialist);
 expect(parent.delivery).toMatchObject({ released: false, requiredPayments: 2, confirmedPayments: 0 });
});
