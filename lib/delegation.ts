import Papa from "papaparse";
import { parseBoundedCsv } from "./economy/csv-input";
import { validateServiceOptions } from "./economy/contracts";
import { runService } from "./economy/csv";
import { verifyDeliverable } from "./economy/verification";
import type { Result, ServiceRequest } from "./economy/types";

export type Delegation = { serviceType: "csv_normalize" | "csv_dedupe" | "csv_map"; columns: string[]; targetColumns?: string[]; caseMode?: "preserve" | "lowercase" };
export type DelegationSpec = Delegation;
type Brief = {serviceType:string; inputCsv:string; cleanBeforeProcessing?:boolean; delegation?:Delegation};
const fail = (message:string):Result<never> => ({ok:false,code:"INVALID_OPTIONS",message});
export function validateDelegation(brief:Brief):Result<Delegation|null> {
  if (!brief.delegation) {
    if (!brief.cleanBeforeProcessing) return {ok:true,value:null};
    if (brief.serviceType !== "csv_summary") return fail("Legacy cleaning is available for summary work only.");
    const source=parseBoundedCsv(brief.inputCsv);if(!source.ok)return source;
    return {ok:true,value:{serviceType:"csv_normalize",columns:source.value.rawHeader,caseMode:"preserve"}};
  }
  if (brief.cleanBeforeProcessing) return fail("Choose either specialist delegation or legacy cleaning, not both.");
  if (!["csv_summary","csv_report","csv_period"].includes(brief.serviceType)) return fail("Specialist delegation requires a summary, grouped report or period report parent.");
  const d=brief.delegation;
  if (!d || typeof d!=="object" || Array.isArray(d) || !["csv_normalize","csv_dedupe","csv_map"].includes(d.serviceType) || Object.keys(d).some(k=>!["serviceType","columns","targetColumns","caseMode"].includes(k))) return fail("Choose a supported specialist and explicit options.");
  if ((d.serviceType!=="csv_map"&&d.targetColumns!==undefined)||(d.serviceType!=="csv_normalize"&&d.caseMode!==undefined)) return fail("Use only options supported by the specialist.");
  const source=parseBoundedCsv(brief.inputCsv);if(!source.ok)return source;
  const options=validateServiceOptions(d.serviceType,delegationOptions(d),source.value.rawHeader);if(!options.ok)return options;
  return {ok:true,value:{serviceType:d.serviceType,...options.value} as Delegation};
}
export function delegationOptions(d:Delegation) {
  return d.serviceType==="csv_normalize"?{columns:d.columns,caseMode:d.caseMode??"preserve" as const}:d.serviceType==="csv_map"?{columns:d.columns,targetColumns:d.targetColumns??[]}:{columns:d.columns};
}
/** Consume only an independently verified complete child result; never guess output shape. */
export function childInputCsv(plan:Delegation,inputCsv:string,format:string,content:string):Result<string> {
  const request={serviceType:plan.serviceType,inputCsv,options:delegationOptions(plan)} as ServiceRequest;
  let output:unknown;
  try { output=format==="json"?JSON.parse(content):{serviceType:"csv_normalize",format:"csv",csv:content,rowCount:parseBoundedCsv(content).ok?(parseBoundedCsv(content) as {ok:true;value:{rawRows:string[][]}}).value.rawRows.length:0,columns:plan.columns}; }
  catch {return fail("The specialist output is malformed.");}
  // Normalization's verifier compares the complete output including original header metadata.
  if(plan.serviceType==="csv_normalize") {
    const parsed=parseBoundedCsv(content);if(!parsed.ok)return parsed;
    output={serviceType:"csv_normalize",format:"csv",csv:content,rowCount:parsed.value.rawRows.length,columns:plan.columns};
  }
  const verified=verifyDeliverable({request,deliverable:output});
  if(!verified.ok||verified.value.verdict!=="pass")return fail("The specialist output does not match its saved input and options.");
  if(plan.serviceType==="csv_normalize")return {ok:true,value:content};
  const table=output as {columns:string[];rows:string[][]};
  const serialized=Papa.unparse([table.columns,...table.rows],{newline:"\n",quotes:cell=>cell===""});
  const parsed=parseBoundedCsv(serialized);if(!parsed.ok)return parsed;
  return {ok:true,value:serialized};
}
/** Launch preflight computes a bounded preview only; paid execution still runs through child auction. */
export function prepareDelegatedInput(brief:Brief):Result<{inputCsv:string;plan:Delegation|null}> {
  const plan=validateDelegation(brief);if(!plan.ok)return plan;
  if(!plan.value)return {ok:true,value:{inputCsv:brief.inputCsv,plan:null}};
  // Preserve established legacy cleaning launches; execution handles unsafe export failures.
  if (!brief.delegation) return {ok:true,value:{inputCsv:brief.inputCsv,plan:plan.value}};
  const request={serviceType:plan.value.serviceType,inputCsv:brief.inputCsv,options:delegationOptions(plan.value)} as ServiceRequest;
  const result=runService(request);if(!result.ok)return result;
  const output=result.value;
  const transformed=childInputCsv(plan.value,brief.inputCsv,output.format,output.serviceType==="csv_normalize"?output.csv:JSON.stringify(output));
  return transformed.ok?{ok:true,value:{inputCsv:transformed.value,plan:plan.value}}:transformed;
}
