import { parseBoundedCsv, MAX_OUTPUT_BYTES } from './csv-input';
import { validateServiceOptions } from './contracts';
import type { TransformRequest, TransformOutput, Result } from './types';

export function runTransform(request: TransformRequest): Result<TransformOutput> {
  const source = parseBoundedCsv(request.inputCsv);
  if (!source.ok) return source;
  const valid = validateServiceOptions(request.serviceType, request.options, source.value.rawHeader);
  if (!valid.ok) return valid;
  const {rawHeader, rawRows} = source.value;
  const indices = request.options.columns.map(c => rawHeader.indexOf(c));
  const rows: string[][] = [], removedRecords: number[] = [];
  const seen = new Set<string>();
  rawRows.forEach((row, i) => {
    if (request.serviceType === 'csv_dedupe') {
      const key = JSON.stringify(indices.map(index => row[index]));
      if (seen.has(key)) { removedRecords.push(i + 2); return; }
      seen.add(key); rows.push([...row]);
    } else rows.push(indices.map(index => row[index]));
  });
  const output: TransformOutput = {serviceType: request.serviceType, format:'json', inputRowCount:rawRows.length, rowCount:rows.length,
    columns: request.serviceType === 'csv_map' ? [...request.options.targetColumns] : [...rawHeader], rows, removedRecords};
  if (new TextEncoder().encode(JSON.stringify(output)).length > MAX_OUTPUT_BYTES) return {ok:false,code:'OUTPUT_TOO_LARGE',message:'Transformed output exceeds 128 KiB.'};
  return {ok:true,value:output};
}
