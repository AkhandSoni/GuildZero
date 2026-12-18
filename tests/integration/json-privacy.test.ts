import { afterEach, expect, it,vi } from 'vitest';
import {testBackend,asUser} from '../helpers/backend';
import schema from '../../convex/schema';
import {api,internal} from '../../convex/_generated/api';
import {credentialDigest} from '../../convex/mcpPolicy';
import type {JsonRequest} from '../../lib/economy/json-types';
import type {McpToolName} from '../../lib/mcp/contracts';
const modules=import.meta.glob('../../convex/**/*.ts');
const secret='PRIVATE_OUTPUT_SENTINEL_8ce6d0';
const cases:JsonRequest[]=[
 {serviceType:'json_extract',inputCsv:JSON.stringify([{customer:{name:secret},amount:12}]),options:{columns:[],paths:['/customer/name','/amount'],targetColumns:['name','amount']}},
 {serviceType:'json_compare',inputCsv:JSON.stringify({name:'old'}),options:{columns:[],comparisonJson:JSON.stringify({name:secret})}},
 {serviceType:'json_events',inputCsv:JSON.stringify([{type:secret,id:'a',time:'2026-01-01T00:00:00.000Z'}]),options:{columns:[],typePath:'/type',idPath:'/id',timestampPath:'/time'}},
];
afterEach(()=>{vi.useRealTimers();vi.unstubAllEnvs();});
it.each(cases)('$serviceType keeps paid values out of result/verification/activity projections',async request=>{
 vi.useFakeTimers();vi.stubEnv('NEAR_SETTLEMENT_ENABLED','false');
 const t=testBackend(schema,modules);const ownerId=await t.run(ctx=>ctx.db.insert('users',{email:'private-json@example.com'}));const owner=await asUser(t,ownerId);
 const missionId=await owner.mutation(api.missions.create,{...request,title:'Private JSON mission',acceptanceCriteria:'Template checks',requiresHumanReview:false,maxBudgetYocto:'1000000000000000000000000',deadlineAt:Date.now()+86400000});
 const jobId=await owner.mutation(api.jobs.start,{missionId,allowUnfundedPreview:true});await t.finishAllScheduledFunctions(vi.runAllTimers);
 const detail=await owner.query(api.jobs.detail,{id:jobId});expect(detail.job.state).toBe('approved');
 expect(detail.deliverables.every(d=>d.content===null)).toBe(true);
 const stored=await t.run(ctx=>ctx.db.get(detail.deliverables[0]._id));expect(stored?.content).toContain(secret);
 for(const projected of [detail.deliverables,detail.verifications,detail.events,detail.disputes])expect(JSON.stringify(projected)).not.toContain(secret);
 const credential=await owner.action(api.mcpCredentials.create,{label:'privacy check',scopes:['results:read','verification:read','activity:read']});
 for(const tool of ['guildzero_get_result','guildzero_get_verification','guildzero_get_activity'] as McpToolName[]){
  const result=await t.mutation(internal.mcpGateway.dispatch,{digest:await credentialDigest(credential.token),request:{tool,arguments:{jobId}}});
  expect(result.ok).toBe(true);expect(JSON.stringify(result)).not.toContain(secret);
 }
});
