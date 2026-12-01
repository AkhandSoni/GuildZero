import { describe,it,expect } from 'vitest';
import {runTransform} from '../../lib/economy/transform';
import {verifyTransform} from '../../lib/economy/transform-verification';
import type {TransformRequest} from '../../lib/economy/types';
describe('exact CSV transformations',()=>{
  const request: TransformRequest={serviceType:'csv_dedupe',inputCsv:'key,value\na,1\na,2\nA,3\n a,4',options:{columns:['key']}};
  it('keeps the first exact key and records source record numbers',()=>{
    const result=runTransform(request);expect(result.ok).toBe(true);
    if(result.ok) expect(result.value).toMatchObject({rowCount:3,inputRowCount:4,removedRecords:[3],rows:[['a','1'],['A','3'],[' a','4']]});
  });
  it('uses unambiguous compound keys',()=>{
    const result=runTransform({serviceType:'csv_dedupe',inputCsv:'a,b\nx|y,z\nx,y|z',options:{columns:['a','b']}});
    expect(result.ok && result.value.rowCount).toBe(2);
  });
  it('projects and renames in the explicit order, preserving text',()=>{
    const result=runTransform({serviceType:'csv_map',inputCsv:'a,b\n=SUM(1),two',options:{columns:['b','a'],targetColumns:['second','first']}});
    expect(result.ok && result.value.rows).toEqual([['two','=SUM(1)']]);
    expect(result.ok && result.value.columns).toEqual(['second','first']);
  });
  it('rejects ambiguous mapping targets and unknown options',()=>{
    expect(runTransform({serviceType:'csv_map',inputCsv:'a,b\nx,y',options:{columns:['a','b'],targetColumns:['x','x']}}).ok).toBe(false);
    expect(runTransform({...request,options:{columns:['key'],bad:true}} as TransformRequest).ok).toBe(false);
  });
  it('independently verifies, rejects tampering and keeps subjective review',()=>{
    const result=runTransform(request);if(!result.ok)throw Error('fixture');
    expect(verifyTransform(request,result.value,false)).toMatchObject({ok:true,value:{verdict:'pass'}});
    expect(verifyTransform(request,result.value,true)).toMatchObject({ok:true,value:{verdict:'needs_human'}});
    expect(verifyTransform(request,{...result.value,removedRecords:[]},false)).toMatchObject({ok:true,value:{verdict:'fail'}});
    expect(verifyTransform(request,{...result.value,extra:'leak'},false)).toMatchObject({ok:true,value:{verdict:'fail'}});
  });
  it('rejects oversized JSON output',()=>{
    const csv='key,value\n'+Array.from({length:450},(_,i)=>`${i},${'"'.repeat(65).replaceAll('"','""')}`).map(row=>row.split(',')[0]+',"'+row.split(',')[1]+'"').join('\n');
    const result=runTransform({serviceType:'csv_map',inputCsv:csv,options:{columns:['key','value'],targetColumns:['a','b']}});
    // Every accepted transformation is bounded even when JSON escaping expands it.
    if(result.ok)expect(new TextEncoder().encode(JSON.stringify(result.value)).length).toBeLessThanOrEqual(131072);
  });
});

import {validatePhaseTwoOptions,runPhaseTwoService,verifyPhaseTwoDeliverable} from '../../lib/economy/phase-two';
import {validatePhaseThreeOptions,runPhaseThreeService,verifyPhaseThreeDeliverable} from '../../lib/economy/phase-three';
it('rejects array coercion in every new enum option',()=>{
 expect(validatePhaseTwoOptions('csv_filter',{columns:['a'],filterColumn:'a',operator:['eq'],value:'x'},['a']).ok).toBe(false);
 expect(validatePhaseTwoOptions('csv_join',{columns:['a'],keyColumn:'a',joinMode:['left'],comparisonCsv:'a,b\nx,y'},['a']).ok).toBe(false);
 expect(validatePhaseThreeOptions('csv_compute',{columns:['a','b'],outputColumn:'c',operation:['add']},['a','b']).ok).toBe(false);
 expect(validatePhaseThreeOptions('csv_period',{columns:['a'],dateColumn:'b',period:['month']},['a','b']).ok).toBe(false);
});
it('bounds JSON output after joining two inputs and rejects oversized verification',()=>{
 const payload='\\'.repeat(140),primary='id,a\n'+Array.from({length:400},(_,i)=>`${i},${payload}`).join('\n');
 const comparison='id,b\n'+Array.from({length:400},(_,i)=>`${i},${payload}`).join('\n');
 const request={serviceType:'csv_join' as const,inputCsv:primary,options:{columns:['id','a'],keyColumn:'id',joinMode:'left' as const,comparisonCsv:comparison}};
 expect(runPhaseTwoService(request)).toMatchObject({ok:false,code:'OUTPUT_TOO_LARGE'});
 expect(verifyPhaseTwoDeliverable(request,{rows:'x'.repeat(131073)},false)).toMatchObject({ok:true,value:{verdict:'fail'}});
});
it('period reference retains cancellation contributions and rejects altered totals',()=>{
 const req={serviceType:'csv_period' as const,inputCsv:'date,n\n2024-01-01,1000000000000\n2024-01-02,0.001\n2024-01-03,-1000000000000',options:{columns:['n'],dateColumn:'date',period:'month' as const}};
 const result=runPhaseThreeService(req);expect(result.ok).toBe(true);if(!result.ok||result.value.serviceType!=='csv_period')throw Error('fixture');
 expect(result.value.periods[0].totals[0].sum).toBeCloseTo(0.001,12);
 expect(verifyPhaseThreeDeliverable(req,result.value,false)).toMatchObject({ok:true,value:{verdict:'pass'}});
 result.value.periods[0].totals[0].sum=0;
 expect(verifyPhaseThreeDeliverable(req,result.value,false)).toMatchObject({ok:true,value:{verdict:'fail'}});
});
