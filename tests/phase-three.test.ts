import {describe,it,expect} from 'vitest';
import {runPhaseThreeService,verifyPhaseThreeDeliverable,type PhaseThreeRequest} from '../lib/economy/phase-three';
describe('explicit arithmetic and calendar services',()=>{
 const compute:PhaseThreeRequest={serviceType:'csv_compute',inputCsv:'a,b\n2,3\n-4,2',options:{columns:['a','b'],operation:'multiply',outputColumn:'product'}};
 it('computes actual products and rejects changed output independently',()=>{const out=runPhaseThreeService(compute);expect(out.ok).toBe(true);if(!out.ok)return;expect(out.value).toMatchObject({rows:[['2','3','6'],['-4','2','-8']]});expect(verifyPhaseThreeDeliverable(compute,out.value,false)).toMatchObject({ok:true,value:{verdict:'pass'}});expect(verifyPhaseThreeDeliverable(compute,{...out.value,rowCount:3},false)).toMatchObject({ok:true,value:{verdict:'fail'}});});
 it('rejects divide by zero, overflow and invalid operands',()=>{for(const inputCsv of ['a,b\n1,0','a,b\n1000000000000,0.000000000001','a,b\n,2'])expect(runPhaseThreeService({...compute,inputCsv,options:{...compute.options,operation:'divide'}}).ok).toBe(false);});
 const period:PhaseThreeRequest={serviceType:'csv_period',inputCsv:'date,n\n2024-02-29,2\n2024-02-01,3\n2024-03-01,-1',options:{columns:['n'],dateColumn:'date',period:'month'}};
 it('uses strict calendar dates and independently checked sums',()=>{const out=runPhaseThreeService(period);expect(out).toMatchObject({ok:true,value:{periods:[{period:'2024-02',rowCount:2,totals:[{column:'n',sum:5}]},{period:'2024-03',rowCount:1,totals:[{column:'n',sum:-1}]}]}});if(out.ok)expect(verifyPhaseThreeDeliverable(period,out.value,true)).toMatchObject({ok:true,value:{verdict:'needs_human'}});for(const date of ['2023-02-29','2024-04-31','01/02/2024','0000-01-01'])expect(runPhaseThreeService({...period,inputCsv:`date,n\n${date},1`}).ok).toBe(false);});
 it('retains small cancelling contributions',()=>{const req={...period,inputCsv:'date,n\n2024-01-01,1000000000000\n2024-01-02,0.01\n2024-01-03,-1000000000000'};const out=runPhaseThreeService(req);expect(out).toMatchObject({ok:true,value:{periods:[{totals:[{sum:0.01}]}]}});if(out.ok)expect(verifyPhaseThreeDeliverable(req,out.value,false)).toMatchObject({ok:true,value:{verdict:'pass'}});});
});

it("rejects a materially altered large total while accepting the computed value", () => {
 const request: PhaseThreeRequest = {
  serviceType: "csv_period",
  inputCsv: "date,n\n2024-01-01,1000000000000",
  options: { columns: ["n"], dateColumn: "date", period: "month" },
 };
 const output = runPhaseThreeService(request);
 if (!output.ok || output.value.serviceType !== "csv_period") throw new Error("Expected a period report");
 expect(verifyPhaseThreeDeliverable(request, output.value, false)).toMatchObject({ ok: true, value: { verdict: "pass" } });
 output.value.periods[0].totals[0].sum += 999;
 expect(verifyPhaseThreeDeliverable(request, output.value, false)).toMatchObject({ ok: true, value: { verdict: "fail" } });
});
