// Independent reference: scan preceding input rows rather than using the executor's key set.
import { parseBoundedCsv, MAX_OUTPUT_BYTES } from './csv-input';
import { validateServiceOptions } from './contracts';
import type { TransformRequest, Result, VerificationResult } from './types';
export function verifyTransform(request: TransformRequest, actual: unknown, subjective: boolean): Result<VerificationResult> {
  const source = parseBoundedCsv(request.inputCsv);
  if (!source.ok) return source;
  const valid = validateServiceOptions(request.serviceType,request.options,source.value.rawHeader);
  if (!valid.ok) return valid;
  const headers = source.value.rawHeader, original = source.value.rawRows;
  const removedRecords: number[] = [], rows: string[][] = [];
  for (let i=0;i<original.length;i++) {
    const duplicate = request.serviceType === 'csv_dedupe' && original.slice(0,i).some(previous => request.options.columns.every(name => previous[headers.indexOf(name)] === original[i][headers.indexOf(name)]));
    if (duplicate) removedRecords.push(i+2);
    else rows.push(request.serviceType === 'csv_map' ? request.options.columns.map(name => original[i][headers.indexOf(name)]) : [...original[i]]);
  }
  const expected = {serviceType:request.serviceType,format:'json',inputRowCount:original.length,rowCount:rows.length,columns:request.serviceType === 'csv_map' ? request.options.targetColumns : headers,rows,removedRecords};
  const eq = (a: unknown,b:unknown): boolean => {
    if (Array.isArray(b)) return Array.isArray(a) && a.length === b.length && b.every((v,i)=>eq(a[i],v));
    if (b && typeof b === 'object') return !!a && typeof a === 'object' && !Array.isArray(a) && Object.keys(a).length === Object.keys(b).length && Object.entries(b).every(([k,v])=>Object.hasOwn(a,k)&&eq((a as Record<string,unknown>)[k],v));
    return a === b;
  };
  const passed = new TextEncoder().encode(JSON.stringify(expected)).length <= MAX_OUTPUT_BYTES && eq(actual,expected);
  return {ok:true,value:{verdict:passed ? subjective ? 'needs_human':'pass':'fail',reasonCode:passed?'VERIFICATION_PASSED':'CONTENT_MISMATCH',checks:[{code:'TRANSFORM_REFERENCE',passed,detail:passed?'Stored transformation matches the independent reference.':'Stored transformation failed independent checks.'}]}};
}
