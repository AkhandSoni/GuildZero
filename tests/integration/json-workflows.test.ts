import { afterEach, expect, it, vi } from "vitest";
import { testBackend, asUser } from "../helpers/backend";
import schema from "../../convex/schema";
import { api, internal } from "../../convex/_generated/api";
import { PUBLIC_AGENTS } from "../../lib/agent-directory";
const businessFixtures: ServiceRequest[] = [
 {serviceType:"json_extract",inputCsv:'[{"customer":{"name":"Ada"},"amount":12},{"customer":{"name":"Lin"},"amount":14}]',options:{columns:[],paths:["/customer/name","/amount"],targetColumns:["name","amount"]}},
 {serviceType:"json_validate",inputCsv:'[{"id":1,"status":"ok"},{"id":"bad"},{}]',options:{columns:[],rules:[{path:"/id",type:"number",required:true},{path:"/status",type:"string",required:false,allowedValues:["ok"]}]}},
 {serviceType:"json_compare",inputCsv:'{"private_source":"before","version":1}',options:{columns:[],comparisonJson:'{"private_source":"after","version":2,"enabled":true}'}},
 {serviceType:"json_events",inputCsv:'[{"type":"open","id":"a","time":"2024-01-01T00:00:00.000Z"},{"type":"close","id":"a","time":"2024-01-02T00:00:00.000Z"}]',options:{columns:[],typePath:"/type",idPath:"/id",timestampPath:"/time"}}
];
import type { ServiceRequest } from "../../lib/economy/types";
const modules=import.meta.glob("../../convex/**/*.ts");
afterEach(()=>{vi.useRealTimers();vi.unstubAllEnvs();});
async function setup(request: ServiceRequest, budget="1000000000000000000000000", human=false) {
  vi.useFakeTimers(); vi.stubEnv("NEAR_SETTLEMENT_ENABLED","false");
  const t=testBackend(schema,modules);
  const [ownerId,otherId]=await t.run(ctx=>Promise.all([ctx.db.insert("users",{email:"business@example.com"}),ctx.db.insert("users",{email:"other@example.com"})]));
  const owner=await asUser(t,ownerId), other=await asUser(t,otherId);
  const fields={...request,title:"JSON work",acceptanceCriteria:"Computed template checks",requiresHumanReview:human,maxBudgetYocto:budget,deadlineAt:Date.now()+86400000};
  const missionId=await owner.mutation(api.missions.create,fields);
  return {t,owner,other,ownerId,fields,missionId,drain:()=>t.finishAllScheduledFunctions(vi.runAllTimers)};
}
it.each(businessFixtures)("$serviceType competes, negotiates, verifies, withholds output, settles offline policy fixture and erases private content", async request=>{
  const s=await setup(request);
  await expect(s.other.query(api.missions.get,{id:s.missionId})).rejects.toThrow("MISSION_NOT_FOUND");
  const id=await s.owner.mutation(api.jobs.start,{missionId:s.missionId,allowUnfundedPreview:true});await s.drain();
  const detail=await s.owner.query(api.jobs.detail,{id});
  expect(detail.job.state).toBe("approved");expect(detail.bids.length).toBeGreaterThanOrEqual(2);
  expect(detail.negotiations.length).toBeGreaterThanOrEqual(2);expect(detail.negotiations.every(n=>n.round<=3)).toBe(true);
  expect(detail.verifications[0].verdict).toBe("pass");expect(detail.contracts[0].score).toBeDefined();
  expect(detail.children).toEqual([]);expect(detail.delivery.released).toBe(false);
  expect(detail.deliverables[0].content).toBeNull();
  expect(JSON.stringify(detail.verifications)).not.toContain("private_source");
  expect(JSON.stringify(detail.events)).not.toContain("private_source");
  expect(detail.deliverables[0]).not.toHaveProperty("verificationPayload");
  await expect(s.other.query(api.jobs.detail,{id})).rejects.toThrow("JOB_NOT_FOUND");
  await expect(s.t.query(api.jobs.detail,{id})).rejects.toThrow("UNAUTHENTICATED");
  const stored=(await s.t.run(ctx=>ctx.db.get(detail.deliverables[0]._id)))!;
  expect(JSON.parse(stored.content).serviceType).toBe(request.serviceType);
  const copy=await s.owner.mutation(api.missions.duplicate,{id:s.missionId});
  expect((await s.owner.query(api.missions.get,{id:copy})).options).toEqual(request.options);
  await s.owner.mutation(api.missions.remove,{id:copy});
  // Explicit offline adapter receipt fixture only; no network or real signer.
  vi.stubEnv("NEAR_NETWORK","testnet");vi.stubEnv("NEAR_OPERATOR_ACCOUNT_ID","operator.testnet");vi.stubEnv("NEAR_PRIVATE_KEY","offline-fixture-only");vi.stubEnv("NEAR_SETTLEMENT_ENABLED","true");
  vi.stubEnv("NEAR_DEMO_ALLOWANCES_JSON",JSON.stringify({[s.ownerId]:"10000000000000000000000000"}));vi.stubEnv("NEAR_DEMO_OPERATOR_LIMIT_YOCTO","10000000000000000000000000");
  vi.stubEnv("NEAR_AGENT_RECIPIENTS_JSON",JSON.stringify(Object.fromEntries(PUBLIC_AGENTS.filter(a=>a.capabilities.length).map(a=>[a.id,`${a.id}.testnet`]))));
  const prepared=await s.owner.mutation(api.payments.prepare,{jobId:id});if(!prepared.ok)throw Error(prepared.code);
  const intent=(await s.owner.query(api.payments.forJob,{jobId:id}))!;
  await expect(s.other.mutation(api.payments.authorize,{intentId:intent._id,recipient:intent.recipient,amountYocto:intent.amountYocto})).rejects.toThrow();
  expect(await s.owner.mutation(api.payments.authorize,{intentId:intent._id,recipient:"substitution.testnet",amountYocto:intent.amountYocto})).toMatchObject({ok:false});
  await s.t.run(ctx=>ctx.db.patch(intent._id,{authorizedAt:Date.now()}));
  await s.t.mutation(internal.paymentWorker.claim,{intentId:intent._id});
  expect((await s.owner.query(api.jobs.detail,{id})).delivery.released).toBe(false);
  const txHash="1".repeat(32);
  await s.t.mutation(internal.paymentWorker.prepared,{intentId:intent._id,nonce:"1",txHash});
  await s.t.mutation(internal.paymentWorker.outcome,{intentId:intent._id,receiptJson:JSON.stringify({final_execution_status:"FINAL",transaction:{hash:txHash,signer_id:intent.sender,receiver_id:intent.recipient,nonce:1,actions:[{Transfer:{deposit:intent.amountYocto}}]},transaction_outcome:{block_hash:"3".repeat(32)},status:{SuccessValue:""},receipts_outcome:[{outcome:{status:{SuccessValue:""}}}]})});
  const released=await s.owner.query(api.jobs.detail,{id});
  expect(released.delivery.released).toBe(true);expect(released.deliverables[0].content).toBe(stored.content);
  expect((await s.owner.query(api.retention.status,{missionId:s.missionId})).eligible).toBe(true);
  await s.owner.mutation(api.retention.removeContent,{missionId:s.missionId,confirm:"REMOVE_DATASET_AND_OUTPUTS"});
  const erased=await s.owner.query(api.missions.get,{id:s.missionId});expect(erased.inputCsv).toBe("");expect(erased.options).toBeUndefined();
  expect((await s.t.run(ctx=>ctx.db.get(id)))!.options).toEqual({columns:[]});
  expect((await s.t.run(ctx=>ctx.db.get(stored._id)))!.content).toBe("");
  expect((await s.owner.query(api.payments.forJob,{jobId:id}))!.status).toBe("CONFIRMED");
});
