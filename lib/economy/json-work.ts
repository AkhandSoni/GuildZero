import type { Result } from './types';
import type { JsonValue,JsonRequest,JsonOutput,JsonDifference,JsonScalar } from './json-types';
import { parseBoundedJson,validateJsonInput,valueAt,jsonKind } from './json-input';
const pointer=(key:string)=>key.replace(/~/g,'~0').replace(/\//g,'~1');
const label=(v:JsonValue)=>typeof v==='string'?v.slice(0,80):v!==null&&typeof v==='object'?`[${jsonKind(v)}]`:JSON.stringify(v);
export function runJsonService(request:JsonRequest):Result<JsonOutput>{
 const valid=validateJsonInput(request);if(!valid.ok)return valid;const source=parseBoundedJson(request.inputCsv);if(!source.ok)return source;
 let output:JsonOutput;const records=source.value as JsonValue[];
 if(request.serviceType==='json_extract')output={serviceType:'json_extract',format:'json',rowCount:records.length,columns:[...request.options.targetColumns],rows:records.map(r=>request.options.paths.map(p=>(valueAt(r,p)??null) as JsonScalar))};
 else if(request.serviceType==='json_validate'){
  const findings:Extract<JsonOutput,{serviceType:'json_validate'}>['findings']=[];let findingCount=0,invalidRecords=0;
  records.forEach((record,i)=>{let invalid=false;for(const rule of request.options.rules){const value=valueAt(record,rule.path);const failure=value===undefined?rule.required?'required':null:jsonKind(value)!==rule.type?'type':rule.allowedValues&&!rule.allowedValues.some(v=>v===value)?'allowed_value':null;if(failure){findingCount++;invalid=true;if(findings.length<100)findings.push({record:i+1,path:rule.path,rule:failure});}}if(invalid)invalidRecords++;});
  output={serviceType:'json_validate',format:'json',rowCount:records.length,columns:request.options.rules.map(r=>r.path),validRecords:records.length-invalidRecords,invalidRecords,findingCount,findings,findingsTruncated:findingCount>findings.length};
 }else if(request.serviceType==='json_compare'){
  const other=parseBoundedJson(request.options.comparisonJson);if(!other.ok)return other;
  const differences:JsonDifference[]=[],counts={added:0,removed:0,changed:0};
  const record=(path:string,status:JsonDifference['status'],left:JsonValue|undefined,right:JsonValue|undefined)=>{counts[status]++;if(differences.length<100)differences.push({path,status,...(left!==undefined?{before:label(left),beforeType:jsonKind(left)}:{}),...(right!==undefined?{after:label(right),afterType:jsonKind(right)}:{}),valuesTruncated:typeof left==='string'&&left.length>80||typeof right==='string'&&right.length>80});};
  const walk=(left:JsonValue|undefined,right:JsonValue|undefined,path:string):void=>{if(left===undefined){record(path,'added',left,right);return;}if(right===undefined){record(path,'removed',left,right);return;}if(jsonKind(left)!==jsonKind(right)){record(path,'changed',left,right);return;}if(left!==null&&typeof left==='object'&&right!==null&&typeof right==='object'){const keys=[...new Set([...Object.keys(left),...Object.keys(right)])].sort();for(const key of keys)walk(Object.hasOwn(left,key)?(left as Record<string,JsonValue>)[key]:undefined,Object.hasOwn(right,key)?(right as Record<string,JsonValue>)[key]:undefined,path+'/'+pointer(key));}else if(left!==right)record(path,'changed',left,right);};
  walk(source.value,other.value,'');output={serviceType:'json_compare',format:'json',rowCount:1,columns:[],counts,differences,differencesTruncated:counts.added+counts.removed+counts.changed>differences.length};
 }else{
  const types=new Map<string,number>(),days=new Map<string,number>(),seen=new Set<string>(),stamps:string[]=[];let duplicateIds=0;
  for(const record of records){const type=valueAt(record,request.options.typePath) as string,id=valueAt(record,request.options.idPath) as string,stamp=valueAt(record,request.options.timestampPath) as string;types.set(type,(types.get(type)??0)+1);const day=stamp.slice(0,10);days.set(day,(days.get(day)??0)+1);if(seen.has(id))duplicateIds++;seen.add(id);stamps.push(stamp);}
  stamps.sort();output={serviceType:'json_events',format:'json',rowCount:records.length,columns:[],types:[...types.keys()].sort().map(type=>({type,count:types.get(type)!})),duplicateIds,days:[...days.keys()].sort().map(day=>({day,count:days.get(day)!})),firstTimestamp:stamps[0],lastTimestamp:stamps.at(-1)!};
 }
 if(new TextEncoder().encode(JSON.stringify(output)).length>131072)return {ok:false,code:'OUTPUT_TOO_LARGE',message:'Complete JSON output exceeds 128 KiB.'};return {ok:true,value:output};
}
