import { parseBoundedCsv, isSafeNumericLiteral, MAX_OUTPUT_BYTES } from './csv-input';
import type { Result, VerificationResult } from './types';
export type ComputeOptions = { columns: string[]; outputColumn: string; operation: 'add'|'subtract'|'multiply'|'divide' };
export type PeriodOptions = { columns: string[]; dateColumn: string; period: 'month'|'year' };
export type PhaseThreeOptions = ComputeOptions | PeriodOptions;
export type PhaseThreeRequest = { serviceType:'csv_compute'; inputCsv:string; options:ComputeOptions } | {serviceType:'csv_period'; inputCsv:string; options:PeriodOptions};
export type PhaseThreeOutput = {serviceType:'csv_compute';format:'json';columns:string[];rows:string[][];rowCount:number;inputRowCount:number} | {serviceType:'csv_period';format:'json';columns:string[];rowCount:number;dateColumn:string;period:'month'|'year';periods:{period:string;rowCount:number;totals:{column:string;sum:number}[]}[]};
const bad = (message:string):Result<never> => ({ok:false,code:'INVALID_OPTIONS',message});
export function validatePhaseThreeOptions(service:string, input:unknown, headers:readonly string[]):Result<ComputeOptions|PeriodOptions> {
 if (!input || typeof input !== 'object' || Array.isArray(input)) return bad('Choose processing options.');
 const o=input as Record<string,unknown>, columns=o.columns;
 if (!Array.isArray(columns)||!columns.length||columns.length>32||columns.some(c=>typeof c!=='string'||!headers.includes(c))||new Set(columns).size!==columns.length) return bad('Choose unique source columns.');
 if(service==='csv_compute') {
  if(Object.keys(o).some(k=>!['columns','operation','outputColumn'].includes(k))||columns.length!==2||(typeof o.operation!=='string'||!['add','subtract','multiply','divide'].includes(o.operation))||typeof o.outputColumn!=='string'||!o.outputColumn.trim()||o.outputColumn.length>100||headers.includes(o.outputColumn)||headers.length>=32) return bad('Choose exactly two numeric columns, an operation and a new column name; input must have fewer than 32 columns.');
  return {ok:true,value:{columns:[...columns],outputColumn:o.outputColumn,operation:o.operation as ComputeOptions['operation']}};
 }
 if(Object.keys(o).some(k=>!['columns','dateColumn','period'].includes(k))||typeof o.dateColumn!=='string'||!headers.includes(o.dateColumn)||columns.includes(o.dateColumn)||(typeof o.period!=='string'||!['month','year'].includes(o.period))) return bad('Choose a separate date column and month or year.');
 return {ok:true,value:{columns:[...columns],dateColumn:o.dateColumn,period:o.period as PeriodOptions['period']}};
}
function strictDate(v:string) { if(!/^\d{4}-\d{2}-\d{2}$/.test(v)||v.slice(0,4)==='0000')return false;const date=new Date(v+'T00:00:00.000Z');return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===v; }
export function validatePhaseThreeInput(req:PhaseThreeRequest):Result<null>{
 const parsed=parseBoundedCsv(req.inputCsv);if(!parsed.ok)return parsed;
 const opt=validatePhaseThreeOptions(req.serviceType,req.options,parsed.value.rawHeader);if(!opt.ok)return opt;
 const {rawHeader:h,rawRows:rows}=parsed.value;
 for(const row of rows){
  if(req.options.columns.some(c=>!isSafeNumericLiteral(row[h.indexOf(c)].trim())))return bad('Every selected measure must contain a supported nonblank number.');
  if(req.serviceType==='csv_compute'){
   const [a,b]=req.options.columns.map(c=>Number(row[h.indexOf(c)].trim()));
   const n=req.options.operation==='add'?a+b:req.options.operation==='subtract'?a-b:req.options.operation==='multiply'?a*b:a/b;
   if(!Number.isFinite(n)||Math.abs(n)>1e12||(req.options.operation==='divide'&&b===0)||(req.options.operation==='multiply'&&a!==0&&b!==0&&n===0)||(req.options.operation==='divide'&&a!==0&&n===0))return bad('Computed values must remain finite within ±1e12; division by zero and underflow are rejected.');
  }else if(!strictDate(row[h.indexOf(req.options.dateColumn)]))return bad('Dates must be real calendar dates in exact YYYY-MM-DD format.');
 }
 if(req.serviceType==='csv_period') {const groups=new Set(rows.map(r=>r[h.indexOf(req.options.dateColumn)].slice(0,req.options.period==='month'?7:4)));if(groups.size>50||groups.size*req.options.columns.length>128)return bad('Use at most 50 periods and 128 period/measure combinations.');}
 return {ok:true,value:null};
}
export function runPhaseThreeService(req:PhaseThreeRequest):Result<PhaseThreeOutput>{
 const valid=validatePhaseThreeInput(req);if(!valid.ok)return valid;
 const parsed=parseBoundedCsv(req.inputCsv);if(!parsed.ok)return parsed;
 const {rawHeader:h,rawRows:rows}=parsed.value;let out:PhaseThreeOutput;
 if(req.serviceType==='csv_compute')out={serviceType:req.serviceType,format:'json',rowCount:rows.length,inputRowCount:rows.length,columns:[...h,req.options.outputColumn],rows:rows.map(r=>{const[a,b]=req.options.columns.map(c=>Number(r[h.indexOf(c)].trim()));const n=req.options.operation==='add'?a+b:req.options.operation==='subtract'?a-b:req.options.operation==='multiply'?a*b:a/b;return [...r,String(n)];})};
 else {const size=req.options.period==='month'?7:4,index=h.indexOf(req.options.dateColumn);const groups=new Map<string,string[][]>();for(const row of rows){const key=row[index].slice(0,size);groups.set(key,[...(groups.get(key)??[]),row]);}out={serviceType:req.serviceType,format:'json',rowCount:rows.length,columns:[...req.options.columns],dateColumn:req.options.dateColumn,period:req.options.period,periods:[...groups.keys()].sort().map(period=>{const group=groups.get(period)!;return {period,rowCount:group.length,totals:req.options.columns.map(column=>{let sum=0,correction=0;for(const row of group){const n=Number(row[h.indexOf(column)].trim()),t=sum+n;correction+=Math.abs(sum)>=Math.abs(n)?(sum-t)+n:(n-t)+sum;sum=t;}return {column,sum:sum+correction};})};})};}
 if(new TextEncoder().encode(JSON.stringify(out)).length>MAX_OUTPUT_BYTES)return {ok:false,code:'OUTPUT_TOO_LARGE',message:'Result exceeds 128 KiB.'};return {ok:true,value:out};
}
// Independent reference path: it does not call the executor or its arithmetic reducer.
export function verifyPhaseThreeDeliverable(req:PhaseThreeRequest,actual:unknown,subjective:boolean):Result<VerificationResult>{
 const valid=validatePhaseThreeInput(req);if(!valid.ok)return valid;
 const parsed=parseBoundedCsv(req.inputCsv);if(!parsed.ok)return parsed;const {rawHeader:h,rawRows:r}=parsed.value;let expected:PhaseThreeOutput;
 if(req.serviceType==='csv_compute') {const o=req.options;expected={serviceType:'csv_compute',format:'json',rowCount:r.length,inputRowCount:r.length,columns:h.concat(o.outputColumn),rows:r.map(row=>{const left=Number(row[h.indexOf(o.columns[0])]),right=Number(row[h.indexOf(o.columns[1])]);let result:number;switch(o.operation){case 'add':result=left+right;break;case 'subtract':result=left-right;break;case 'multiply':result=left*right;break;default:result=left/right;}return row.concat(String(result));})};}
 else {const o=req.options;const keys=Array.from(new Set(r.map(row=>row[h.indexOf(o.dateColumn)].substring(0,o.period==='year'?4:7)))).sort();expected={serviceType:'csv_period',format:'json',rowCount:r.length,columns:o.columns,dateColumn:o.dateColumn,period:o.period,periods:keys.map(period=>{const selected=r.filter(row=>row[h.indexOf(o.dateColumn)].startsWith(period));return {period,rowCount:selected.length,totals:o.columns.map(column=>{const parts:number[]=[];for(let x of selected.map(row=>Number(row[h.indexOf(column)]))){let i=0;for(let y of parts){if(Math.abs(x)<Math.abs(y))[x,y]=[y,x];const hi=x+y,lo=y-(hi-x);if(lo)parts[i++]=lo;x=hi;}parts.length=i;parts.push(x);}return {column,sum:parts.reduce((a,b)=>a+b,0)};})};})};}
 // Allow a few floating-point rounding units between independent sums. Zero must match exactly.
 function equal(a:unknown,b:unknown,key=''):boolean{if(key==='sum'&&typeof a==='number'&&typeof b==='number')return Number.isFinite(a)&&Math.abs(a-b)<=4 * Number.EPSILON * Math.abs(b);if(Array.isArray(b))return Array.isArray(a)&&a.length===b.length&&b.every((v,i)=>equal(a[i],v));if(b&&typeof b==='object'){if(!a||typeof a!=='object'||Array.isArray(a))return false;const aa=a as Record<string,unknown>,bb=b as Record<string,unknown>;return Object.keys(aa).length===Object.keys(bb).length&&Object.keys(bb).every(k=>Object.hasOwn(aa,k)&&equal(aa[k],bb[k],k));}return a===b;}
 const pass=new TextEncoder().encode(JSON.stringify(actual)??'').length<=MAX_OUTPUT_BYTES&&equal(actual,expected);return {ok:true,value:{verdict:!pass?'fail':subjective?'needs_human':'pass',reasonCode:!pass?'CONTENT_MISMATCH':subjective?'UNSUPPORTED_CRITERIA':'VERIFICATION_PASSED',checks:[{code:'REFERENCE_MATCH',passed:pass,detail:pass?'Independent reference matches the stored result.':'Stored result differs from the independent reference.'}]}};
}
