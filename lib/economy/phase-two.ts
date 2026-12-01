import { parseBoundedCsv, isSafeNumericLiteral, MAX_OUTPUT_BYTES } from './csv-input';
import type { Result, VerificationResult } from './types';

export type FilterOptions = { columns: string[]; filterColumn: string; operator: 'eq'|'neq'|'contains'|'gt'|'gte'|'lt'|'lte'; value: string };
export type JoinOptions = { columns: string[]; keyColumn: string; comparisonCsv: string; joinMode: 'inner'|'left' };
export type PhaseTwoOptions = FilterOptions | JoinOptions;
export type PhaseTwoRequest = { serviceType: 'csv_filter'; inputCsv: string; options: FilterOptions } | { serviceType: 'csv_join'; inputCsv: string; options: JoinOptions };
export type PhaseTwoOutput = { serviceType: 'csv_filter'|'csv_join'; format: 'json'; rowCount: number; inputRowCount: number; columns: string[]; rows: string[][]; comparisonRowCount?: number; unmatchedCount?: number };
const invalid = (message: string): Result<never> => ({ok:false,code:'INVALID_OPTIONS',message});
export function validatePhaseTwoOptions(service: string, options: unknown, headers: readonly string[]): Result<FilterOptions|JoinOptions> {
  if (!options || typeof options !== 'object' || Array.isArray(options)) return invalid('Save explicit service options.');
  const o = options as Record<string,unknown>;
  const allowed = service === 'csv_filter' ? ['columns','filterColumn','operator','value'] : ['columns','keyColumn','comparisonCsv','joinMode'];
  if (Object.keys(o).some(k=>!allowed.includes(k)) || !Array.isArray(o.columns) || !o.columns.length || o.columns.length>32 || o.columns.some(c=>typeof c!=='string'||!headers.includes(c)) || new Set(o.columns).size!==o.columns.length) return invalid('Select unique source columns and supported options.');
  if (service==='csv_filter') {
    if (typeof o.filterColumn!=='string'||!headers.includes(o.filterColumn)||(typeof o.operator!=='string'||!['eq','neq','contains','gt','gte','lt','lte'].includes(o.operator))||typeof o.value!=='string'||o.value.length>100) return invalid('Choose a filter column, supported operator and value up to 100 characters.');
    if (['gt','gte','lt','lte'].includes(String(o.operator))&&!isSafeNumericLiteral(o.value.trim())) return invalid('Numeric filters require a plain finite comparison number within ±1e12.');
  } else {
    if (typeof o.keyColumn!=='string'||!headers.includes(o.keyColumn)||!o.columns.includes(o.keyColumn)||typeof o.comparisonCsv!=='string'||(typeof o.joinMode!=='string'||!['inner','left'].includes(o.joinMode))) return invalid('Choose a selected key column, comparison CSV and inner or left join.');
    const other=parseBoundedCsv(o.comparisonCsv); if(!other.ok)return other;
    if(!other.value.rawHeader.includes(o.keyColumn))return invalid('The comparison CSV must contain the exact key header.');
    const names=[...o.columns,...other.value.rawHeader.filter(c=>c!==o.keyColumn).map(c=>`right.${c}`)];
    if(names.length>32||new Set(names).size!==names.length||names.some(c=>c.length>100))return invalid('Joined headers must be unique, at most 32 columns, and at most 100 characters each.');
  }
  return {ok:true,value: options as FilterOptions|JoinOptions};
}
export function validatePhaseTwoInput(request: PhaseTwoRequest): Result<null> {
  const source=parseBoundedCsv(request.inputCsv);if(!source.ok)return source;
  const opts=validatePhaseTwoOptions(request.serviceType,request.options,source.value.rawHeader);if(!opts.ok)return opts;
  if(request.serviceType==='csv_join') {
    const other=parseBoundedCsv(request.options.comparisonCsv);if(!other.ok)return other;
    for(const csv of [source.value,other.value]) {
      const index=csv.rawHeader.indexOf(request.options.keyColumn),seen=new Set<string>();
      for(const row of csv.rawRows) {const key=row[index];if(!key.trim()||key.length>100||seen.has(key))return invalid('Both join inputs require nonblank unique exact keys of at most 100 characters.');seen.add(key);}
    }
  } else if(['gt','gte','lt','lte'].includes(request.options.operator)) {
    const index=source.value.rawHeader.indexOf(request.options.filterColumn);
    if(source.value.rawRows.some(r=>r[index].trim()!==''&&!isSafeNumericLiteral(r[index].trim())))return invalid('Numeric filter cells must be blank or plain finite numbers within ±1e12.');
  }
  return {ok:true,value:null};
}
export function runPhaseTwoService(request: PhaseTwoRequest): Result<PhaseTwoOutput> {
  const valid=validatePhaseTwoInput(request);if(!valid.ok)return valid;
  const source=parseBoundedCsv(request.inputCsv);if(!source.ok)return source;
  const {rawHeader:headers,rawRows:rows}=source.value;
  const columns=[...request.options.columns];
  let output:PhaseTwoOutput;
  if(request.serviceType==='csv_filter') {
    const o=request.options,index=headers.indexOf(o.filterColumn);
    const selected=rows.filter(row=>{const cell=row[index];switch(o.operator){case'eq':return cell===o.value;case'neq':return cell!==o.value;case'contains':return cell.includes(o.value);default:if(!cell.trim())return false;const a=Number(cell),b=Number(o.value);return o.operator==='gt'?a>b:o.operator==='gte'?a>=b:o.operator==='lt'?a<b:a<=b;}});
    output={serviceType:request.serviceType,format:'json',inputRowCount:rows.length,rowCount:selected.length,columns,rows:selected.map(row=>columns.map(c=>row[headers.indexOf(c)]))};
  } else {
    const other=parseBoundedCsv(request.options.comparisonCsv);if(!other.ok)return other;
    const key=request.options.keyColumn,li=headers.indexOf(key),ri=other.value.rawHeader.indexOf(key);
    const indices=other.value.rawHeader.map((_,i)=>i).filter(i=>i!==ri),lookup=new Map(other.value.rawRows.map(row=>[row[ri],row]));
    const result:string[][]=[];let unmatchedCount=0;
    for(const row of rows){const match=lookup.get(row[li]);if(!match){unmatchedCount++;if(request.options.joinMode==='inner')continue;}result.push([...columns.map(c=>row[headers.indexOf(c)]),...indices.map(i=>match?.[i]??'')]);}
    output={serviceType:request.serviceType,format:'json',inputRowCount:rows.length,comparisonRowCount:other.value.rawRows.length,unmatchedCount,rowCount:result.length,columns:[...columns,...indices.map(i=>`right.${other.value.rawHeader[i]}`)],rows:result};
  }
  if(new TextEncoder().encode(JSON.stringify(output)).length>MAX_OUTPUT_BYTES)return {ok:false,code:'OUTPUT_TOO_LARGE',message:'The complete table exceeds 128 KiB.'};
  return {ok:true,value:output};
}
// Reference uses row searches rather than the executor's join index or filter switch.
export function verifyPhaseTwoDeliverable(request: PhaseTwoRequest, actual: unknown, subjective: boolean): Result<VerificationResult> {
  const valid=validatePhaseTwoInput(request);if(!valid.ok)return valid;
  const source=parseBoundedCsv(request.inputCsv);if(!source.ok)return source;
  const headers=source.value.rawHeader,sourceRows=source.value.rawRows,columns=[...request.options.columns];
  let expected:PhaseTwoOutput;
  if(request.serviceType==='csv_filter'){
    const o=request.options;
    const predicates:Record<FilterOptions['operator'],(v:string)=>boolean>={eq:v=>v===o.value,neq:v=>v!==o.value,contains:v=>v.indexOf(o.value)!==-1,gt:v=>v.trim()!==''&&Number(v)>Number(o.value),gte:v=>v.trim()!==''&&Number(v)>=Number(o.value),lt:v=>v.trim()!==''&&Number(v)<Number(o.value),lte:v=>v.trim()!==''&&Number(v)<=Number(o.value)};
    const result=sourceRows.filter(r=>predicates[o.operator](r[headers.indexOf(o.filterColumn)])).map(r=>columns.map(c=>r[headers.indexOf(c)]));
    expected={serviceType:'csv_filter',format:'json',inputRowCount:sourceRows.length,rowCount:result.length,columns,rows:result};
  }else{
    const other=parseBoundedCsv(request.options.comparisonCsv);if(!other.ok)return other;
    const o=request.options,extra=other.value.rawHeader.filter(c=>c!==o.keyColumn),result:string[][]=[];
    let unmatchedCount=0;
    for(const row of sourceRows){const match=other.value.rawRows.find(r=>r[other.value.rawHeader.indexOf(o.keyColumn)]===row[headers.indexOf(o.keyColumn)]);if(!match)unmatchedCount++;if(match||o.joinMode==='left')result.push([...columns.map(c=>row[headers.indexOf(c)]),...extra.map(c=>match?match[other.value.rawHeader.indexOf(c)]:'')]);}
    expected={serviceType:'csv_join',format:'json',inputRowCount:sourceRows.length,comparisonRowCount:other.value.rawRows.length,unmatchedCount,rowCount:result.length,columns:[...columns,...extra.map(c=>`right.${c}`)],rows:result};
  }
  const equal=(a:unknown,b:unknown):boolean=>{if(Array.isArray(b))return Array.isArray(a)&&a.length===b.length&&b.every((v,i)=>equal(a[i],v));if(b&&typeof b==='object'){if(!a||typeof a!=='object'||Array.isArray(a))return false;return Object.keys(a).length===Object.keys(b).length&&Object.entries(b).every(([k,v])=>Object.hasOwn(a,k)&&equal((a as Record<string,unknown>)[k],v));}return a===b;};
  let passed=false;try{passed=new TextEncoder().encode(JSON.stringify(actual)).length<=MAX_OUTPUT_BYTES&&equal(actual,expected);}catch{}
  return {ok:true,value:{verdict:!passed?'fail':subjective?'needs_human':'pass',reasonCode:!passed?'CONTENT_MISMATCH':subjective?'UNSUPPORTED_CRITERIA':'VERIFICATION_PASSED',checks:[{code:'TABLE_MATCHES_INPUT',passed,detail:passed?'The complete table independently matches saved inputs and options.':'The table does not match the independent reference.'}]}};
}
