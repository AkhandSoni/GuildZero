import { parseBoundedCsv } from './csv-input';
import type { Result, ServiceOptions } from './types';
import type { ServiceType } from '../services';
import type { JsonValue,JsonScalar,JsonKind,JsonOptions,JsonRequest } from './json-types';
export const JSON_SERVICES=['json_extract','json_validate','json_compare','json_events'] as const;
export const isJsonService=(value:string):value is JsonRequest['serviceType']=>JSON_SERVICES.some(s=>s===value);
const bad=(message:string):Result<never>=>({ok:false,code:'INVALID_INPUT',message});
const forbidden=new Set(['__proto__','constructor','prototype']);
export const jsonKind=(v:JsonValue):JsonKind=>v===null?'null':Array.isArray(v)?'array':typeof v as JsonKind;
/** Strict JSON reader also rejects duplicate property names, unsafe numbers and ambiguous/prototype keys. */
export function parseBoundedJson(text:string):Result<JsonValue>{
 if(typeof text!=='string'||new TextEncoder().encode(text).length>65536)return bad('JSON input must be at most 64 KiB of UTF-8.');
 let at=0,nodes=0;
 const ws=()=>{while(at<text.length&&/[\x20\t\n\r]/.test(text[at]))at++;};
 const str=():string=>{const start=at++;while(at<text.length){if(text[at]==='\\'){at+=2;continue;}if(text[at++]==='"')return JSON.parse(text.slice(start,at));}throw Error();};
 const read=(depth:number):JsonValue=>{
  if(depth>8||++nodes>20000)throw Error();ws();const c=text[at];
  if(c==='"')return str();
  if(c==='{'||c==='['){at++;ws();const object=c==='{',end=object?'}':']',values:JsonValue[]=[],entries:[string,JsonValue][]=[];const keys=new Set<string>();if(text[at]===end){at++;return object?{}:[];}
   while(at<text.length){ws();if(object){if(text[at]!=='"')throw Error();const key=str();if(!key.length||key.length>100||forbidden.has(key)||keys.has(key))throw Error();keys.add(key);ws();if(text[at++]!==':')throw Error();entries.push([key,read(depth+1)]);if(entries.length>32)throw Error();}else{values.push(read(depth+1));if(values.length>500)throw Error();}ws();if(text[at]===end){at++;return object?Object.fromEntries(entries):values;}if(text[at++]!==',')throw Error();}
   throw Error();
  }
  for(const [token,value] of [['true',true],['false',false],['null',null]] as const)if(text.startsWith(token,at)){at+=token.length;return value;}
  const match=/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(text.slice(at));if(!match)throw Error();at+=match[0].length;const number=Number(match[0]);if(!Number.isFinite(number)||Math.abs(number)>1e12||(number===0&&/[1-9]/.test(match[0].split(/[eE]/)[0])))throw Error();return number;
 };
 try{const value=read(0);ws();if(at!==text.length)throw Error();return {ok:true,value};}catch{return bad('Use valid JSON: depth at most 8, arrays at most 500 items, objects at most 32 unique safe keys, and finite numbers within ±1e12 without underflow.');}
}
export function pointerParts(path:unknown):string[]|null{
 if(typeof path!=='string'||path.length>256||!path.startsWith('/'))return null;
 const parts=path.slice(1).split('/');if(parts.length>8)return null;
 const decoded:string[]=[];for(const p of parts){if(/~(?:[^01]|$)/.test(p))return null;const key=p.replace(/~1/g,'/').replace(/~0/g,'~');if(!key||key.length>100||forbidden.has(key))return null;decoded.push(key);}return decoded;
}
export function valueAt(value:JsonValue,path:string):JsonValue|undefined{
 let current:JsonValue|undefined=value;for(const key of pointerParts(path)??[]){if(current===null||typeof current!=='object'||!Object.hasOwn(current,key))return undefined;if(Array.isArray(current)&&!/^(0|[1-9]\d*)$/.test(key))return undefined;current=(current as Record<string,JsonValue>)[key];}return current;
}
const scalar=(v:unknown):v is JsonScalar=>v===null||typeof v==='string'||typeof v==='boolean'||typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=1e12;
export function validateJsonOptions(service:string,options:unknown):Result<JsonOptions>{
 if(!options||typeof options!=='object'||Array.isArray(options))return bad('Choose explicit JSON processing options.');const o=options as Record<string,unknown>;
 if(!Array.isArray(o.columns)||o.columns.length!==0)return bad('JSON options use an empty columns list; choose explicit JSON paths.');
 const keys:Record<string,string[]>={json_extract:['columns','paths','targetColumns'],json_validate:['columns','rules'],json_compare:['columns','comparisonJson'],json_events:['columns','typePath','idPath','timestampPath']};
 if(!keys[service]||Object.keys(o).some(k=>!keys[service].includes(k)))return bad('Unsupported JSON options.');
 if(service==='json_extract'){
  if(!Array.isArray(o.paths)||!o.paths.length||o.paths.length>32||o.paths.some(p=>!pointerParts(p))||new Set(o.paths).size!==o.paths.length||!Array.isArray(o.targetColumns)||o.targetColumns.length!==o.paths.length||o.targetColumns.some(c=>typeof c!=='string'||!c.trim()||c.length>100||forbidden.has(c))||new Set(o.targetColumns).size!==o.targetColumns.length)return bad('Select 1–32 unique JSON pointers and paired unique target column names.');
 }else if(service==='json_validate'){
  if(!Array.isArray(o.rules)||!o.rules.length||o.rules.length>32)return bad('Provide 1–32 explicit validation rules.');
  for(const rule of o.rules){if(!rule||typeof rule!=='object'||Array.isArray(rule))return bad('Invalid validation rule.');const r=rule as Record<string,unknown>;if(Object.keys(r).some(k=>!['path','type','required','allowedValues'].includes(k))||!pointerParts(r.path)||typeof r.required!=='boolean'||typeof r.type!=='string'||!['string','number','boolean','object','array','null'].includes(r.type)||r.allowedValues!==undefined&&(!Array.isArray(r.allowedValues)||!r.allowedValues.length||r.allowedValues.length>32||r.allowedValues.some(v=>!scalar(v)||typeof v==='string'&&v.length>1000)))return bad('Each rule needs a JSON pointer, type, required flag and optional bounded scalar allowed values.');}
  if(new Set(o.rules.map(r=>(r as {path:string}).path)).size!==o.rules.length)return bad('Each validation path must be unique.');
 }else if(service==='json_compare'){
  if(typeof o.comparisonJson!=='string')return bad('Supply a comparison JSON document.');const other=parseBoundedJson(o.comparisonJson);if(!other.ok)return other;
 }else if(['typePath','idPath','timestampPath'].some(k=>!pointerParts(o[k])))return bad('Choose event type, ID and timestamp JSON pointers.');
 return {ok:true,value:options as JsonOptions};
}
export function validateJsonInput(request:JsonRequest):Result<null>{
 const options=validateJsonOptions(request.serviceType,request.options);if(!options.ok)return options;
 const source=parseBoundedJson(request.inputCsv);if(!source.ok)return source;
 if(request.serviceType==='json_compare')return {ok:true,value:null};
 const records=source.value;if(!Array.isArray(records)||!records.length||records.length>500||records.some(r=>r===null||typeof r!=='object'||Array.isArray(r)))return bad('Use an array of 1–500 JSON objects.');
 if(request.serviceType==='json_extract'){
  const rows=records.map(record=>request.options.paths.map(path=>valueAt(record,path)??null));if(rows.some(r=>r.some(v=>!scalar(v))))return bad('Extraction paths must resolve to scalar values, null, or missing fields.');
  if(new TextEncoder().encode(JSON.stringify({serviceType:request.serviceType,format:'json',rowCount:rows.length,columns:request.options.targetColumns,rows})).length>131072)return {ok:false,code:'OUTPUT_TOO_LARGE',message:'Extracted table exceeds 128 KiB; select fewer paths.'};
 }else if(request.serviceType==='json_events'){
  const types=new Set<string>(),days=new Set<string>();
  for(const record of records){const type=valueAt(record,request.options.typePath),id=valueAt(record,request.options.idPath),stamp=valueAt(record,request.options.timestampPath);if(typeof type!=='string'||!type.trim()||type.length>100||typeof id!=='string'||!id.trim()||id.length>100||typeof stamp!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(stamp)||!Number.isFinite(Date.parse(stamp))||new Date(stamp).toISOString()!==stamp)return bad('Every event needs nonblank type/ID strings up to 100 characters and a valid UTC timestamp YYYY-MM-DDTHH:mm:ss.sssZ.');types.add(type);days.add(stamp.slice(0,10));}
  if(types.size>50||days.size>50)return bad('Event summaries support at most 50 types and 50 days.');
 }
 return {ok:true,value:null};
}
export function workloadForInput(serviceType:ServiceType,inputCsv:string,options:ServiceOptions):Result<{rowCount:number;columnCount:number;hasMissing:boolean}>{
 if(isJsonService(serviceType)){const source=parseBoundedJson(inputCsv);if(!source.ok)return source;const other=serviceType==='json_compare'&&'comparisonJson' in options?parseBoundedJson(options.comparisonJson):null;if(other&&!other.ok)return other;const records=Array.isArray(source.value)?source.value:[source.value];return {ok:true,value:{rowCount:Math.max(1,records.length)+(other?.ok?(Array.isArray(other.value)?Math.max(1,other.value.length):1):0),columnCount:Math.max(1,...records.map(r=>r&&typeof r==='object'&&!Array.isArray(r)?Object.keys(r).length:1)),hasMissing:false}};}
 const source=parseBoundedCsv(inputCsv);if(!source.ok)return source;const other=['csv_join','csv_reconcile'].includes(serviceType)&&'comparisonCsv' in options?parseBoundedCsv(options.comparisonCsv):null;if(other&&!other.ok)return other;const rows=[...source.value.rawRows,...(other?.ok?other.value.rawRows:[])];return {ok:true,value:{rowCount:rows.length,columnCount:Math.max(source.value.rawHeader.length,other?.ok?other.value.rawHeader.length:0),hasMissing:rows.some(r=>r.some(c=>!c.trim()))}};
}
