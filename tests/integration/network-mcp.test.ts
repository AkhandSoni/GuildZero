import {afterEach,it,expect,vi} from 'vitest';
import {testBackend,asUser} from '../helpers/backend';
import schema from '../../convex/schema';
import {api,internal} from '../../convex/_generated/api';
import {credentialDigest} from '../../convex/mcpPolicy';
import type {JsonRequest} from '../../lib/economy/json-types';
import type {Id} from '../../convex/_generated/dataModel';
const modules=import.meta.glob('../../convex/**/*.ts');
const fixtures:JsonRequest[]=[
 {serviceType:'json_extract',inputCsv:'[{"a":1}]',options:{columns:[],paths:['/a'],targetColumns:['value']}},
 {serviceType:'json_validate',inputCsv:'[{"a":1}]',options:{columns:[],rules:[{path:'/a',type:'number',required:true}]}},
 {serviceType:'json_compare',inputCsv:'{"a":1}',options:{columns:[],comparisonJson:'{"a":2}'}},
 {serviceType:'json_events',inputCsv:'[{"id":"x","type":"sale","time":"2026-01-01T00:00:00.000Z"}]',options:{columns:[],idPath:'/id',typePath:'/type',timestampPath:'/time'}}
];
const longPointerKeys = ["a".repeat(100), "b".repeat(100), "c".repeat(53)];
fixtures.push({
 serviceType: "json_extract",
 inputCsv: JSON.stringify([{ [longPointerKeys[0]]: { [longPointerKeys[1]]: { [longPointerKeys[2]]: 1 } } }]),
 options: { columns: [], paths: ["/" + longPointerKeys.join("/")], targetColumns: ["value"] },
});
afterEach(()=>{vi.useRealTimers();vi.unstubAllEnvs();});
it.each(fixtures)('$serviceType is creatable idempotently through scoped MCP and uses the actual worker',async request=>{
 vi.useFakeTimers();vi.stubEnv('NEAR_SETTLEMENT_ENABLED','false');const t=testBackend(schema,modules);
 const userId=await t.run(ctx=>ctx.db.insert('users',{email:'mcp-network@example.com'}));const owner=await asUser(t,userId);
 const {token}=await owner.action(api.mcpCredentials.create,{label:'JSON workflow',scopes:['missions:create','missions:read','results:read']});const digest=await credentialDigest(token);
 const input={requestId:'request-json',...request,title:'MCP JSON task',maxBudgetYocto:'1000000000000000000000000',acceptanceCriteria:'Template checks',deadlineAt:Date.now()+86400000,cleanBeforeProcessing:false,requiresHumanReview:false};
 const create=()=>t.mutation(internal.mcpGateway.dispatch,{digest,request:{tool:'guildzero_create_mission',arguments:input}});
 const first=await create();expect(first.ok).toBe(true);if(!first.ok || !("missionId" in first.data))throw new Error("Expected a created mission");expect(await create()).toMatchObject({ok:true,data:first.data});
 const missionId=first.data.missionId as Id<'missions'>;
 if (request.serviceType === "json_extract") {
  expect(await t.mutation(internal.mcpGateway.dispatch, {
   digest, request: { tool: "guildzero_get_mission", arguments: { missionId } },
  })).toMatchObject({ ok: true, data: { mission: { options: { paths: request.options.paths } } } });
 }
 const jobId=await owner.mutation(api.jobs.start,{missionId,allowUnfundedPreview:true});await t.finishAllScheduledFunctions(vi.runAllTimers);
 expect((await owner.query(api.jobs.detail,{id:jobId})).job.state).toBe('approved');
 expect(await t.mutation(internal.mcpGateway.dispatch,{digest,request:{tool:'guildzero_get_result',arguments:{jobId}}})).toMatchObject({ok:true,data:{locked:true,deliverable:null}});
});
it('MCP catalog includes only this owners active private providers without their price floor',async()=>{
 const t=testBackend(schema,modules);const ids=await t.run(ctx=>Promise.all([ctx.db.insert('users',{email:'one@example.com'}),ctx.db.insert('users',{email:'two@example.com'})]));const one=await asUser(t,ids[0]),two=await asUser(t,ids[1]);
 const configuration={name:'Private provider',capabilities:['json_compare' as const],strategy:'balanced' as const,capacity:1,priceFloorYocto:'123456789'};
 await one.mutation(api.personalAgents.create,configuration);await two.mutation(api.personalAgents.create,{...configuration,name:'Other owners provider'});
 const {token}=await one.action(api.mcpCredentials.create,{label:'catalog',scopes:['catalog:read']});
 const result=await t.mutation(internal.mcpGateway.dispatch,{digest:await credentialDigest(token),request:{tool:'guildzero_list_agents',arguments:{}}});expect(result.ok).toBe(true);const serialized=JSON.stringify(result);expect(serialized).toContain('Private provider');expect(serialized).not.toContain('Other owners provider');expect(serialized).not.toContain('123456789');expect(serialized).not.toContain('reservePriceYocto');
});
