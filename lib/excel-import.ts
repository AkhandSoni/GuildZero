import { Unzip, UnzipInflate, strFromU8 } from 'fflate';
import Papa from 'papaparse';
import { parseBoundedCsv } from './economy/csv-input';

export type WorkbookPreview = {sheets:{name:string;path:string}[]; files:Record<string,Uint8Array>};
function xml(bytes:Uint8Array|undefined):Document {
 if(!bytes)throw new Error('Workbook part is missing.');
 const text=strFromU8(bytes);
 if(/<!DOCTYPE|<!ENTITY/i.test(text))throw new Error('Workbook XML entities are unsupported.');
 const doc=new DOMParser().parseFromString(text,'application/xml');
 if(doc.getElementsByTagName('parsererror').length)throw new Error('Workbook XML is malformed.');
 return doc;
}
const all=(root:Document|Element,name:string)=>Array.from(root.getElementsByTagNameNS('*',name));
export function unpackWorkbook(bytes:Uint8Array):Record<string,Uint8Array> {
 if(!bytes.length||bytes.length>262144)throw new Error('Choose an .xlsx workbook up to 256 KiB.');
 let total=0,count=0;const seen=new Set<string>(),pending=new Set<string>();
 const files:Record<string,Uint8Array>=Object.create(null);
 const unzip=new Unzip(entry=>{
  if(++count>128||(entry.originalSize??0)>524288)throw new Error('Workbook exceeds the bounded import size.');
  if(seen.has(entry.name))throw new Error('Workbook contains duplicate archive entries.');seen.add(entry.name);
  if(entry.name.includes('..')||entry.name.startsWith('/')||entry.name.includes('\\'))throw new Error('Workbook contains an unsupported path.');
  if(/vbaProject|externalLinks/i.test(entry.name))throw new Error('Macros and external workbook links are unsupported.');
  if(entry.compression!==0&&entry.compression!==8)throw new Error('Unsupported workbook compression.');
  if(!/^(\[Content_Types\]\.xml|xl\/.*\.xml|xl\/_rels\/workbook\.xml\.rels)$/.test(entry.name))return;
  const chunks:Uint8Array[]=[];let size=0;pending.add(entry.name);
  entry.ondata=(error,chunk,final)=>{
   if(error)throw error;size+=chunk.length;total+=chunk.length;
   if(size>524288||total>2097152){entry.terminate();throw new Error('Workbook exceeds the actual decompressed import size.');}
   chunks.push(chunk);
   if(final){if(entry.originalSize!==undefined&&entry.originalSize!==size)throw new Error('Workbook archive size does not match its content.');const content=new Uint8Array(size);let at=0;for(const data of chunks){content.set(data,at);at+=data.length;}files[entry.name]=content;pending.delete(entry.name);}
  };
  entry.start();
 });
 unzip.register(UnzipInflate);
 // Small compressed chunks bound work and allocation between actual-byte checks.
 for(let at=0;at<bytes.length;at+=128)unzip.push(bytes.subarray(at,at+128),at+128>=bytes.length);
 if(pending.size)throw new Error('Workbook archive is truncated.');
 return files;
}
export function openWorkbook(bytes:Uint8Array):WorkbookPreview {
 const files=unpackWorkbook(bytes);
 const workbook=xml(files['xl/workbook.xml']), rels=xml(files['xl/_rels/workbook.xml.rels']);
 const targets=new Map(all(rels,'Relationship').map(r=>{
  if(r.getAttribute('TargetMode')==='External')throw new Error('External workbook relationships are unsupported.');
  let path=r.getAttribute('Target')??'';path=path.startsWith('/xl/')?path.slice(1):'xl/'+path;
  if(path.includes('..')||!/^xl\/worksheets\/[^/]+\.xml$/.test(path))return [r.getAttribute('Id'),null] as const;
  return [r.getAttribute('Id'),path] as const;
 }));
 const sheets=all(workbook,'sheet').map(s=>({name:s.getAttribute('name')??'',path:targets.get(s.getAttribute('r:id')??s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id'))??''}));
 if(!sheets.length||sheets.length>20||sheets.some(s=>!s.name||!s.path||!files[s.path]))throw new Error('Choose a workbook with 1–20 ordinary worksheets.');
 return {sheets,files};
}
export function worksheetCsv(workbook:WorkbookPreview,path:string):string {
 if(!workbook.sheets.some(s=>s.path===path))throw new Error('Choose a listed worksheet.');
 const doc=xml(workbook.files[path]);
 if(all(doc,'f').length)throw new Error('Formula cells are unsupported. Export calculated values first.');
 if(all(doc,'mergeCell').length)throw new Error('Merged cells are unsupported. Use a rectangular worksheet.');
 const strings=workbook.files['xl/sharedStrings.xml']?all(xml(workbook.files['xl/sharedStrings.xml']),'si').map(si=>all(si,'t').map(t=>t.textContent??'').join('')):[];
 const table:string[][]=[];let width=0;
 for(const row of all(doc,'row')){
  const rowNumber=Number(row.getAttribute('r'));
  if(!Number.isSafeInteger(rowNumber)||rowNumber<1||rowNumber>501||rowNumber!==table.length+1)throw new Error('Use contiguous worksheet rows 1–501 with a header in row 1.');
  const cells:string[]=[];
  for(const cell of all(row,'c')){
   const ref=/^([A-Z]{1,2})([1-9]\d*)$/.exec(cell.getAttribute('r')??'');
   if(!ref||Number(ref[2])!==rowNumber)throw new Error('Invalid worksheet cell reference.');
   const index=Array.from(ref[1]).reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)-1;
   if(index>=32||cells[index]!==undefined)throw new Error('Use at most 32 columns without duplicate cells.');
   const type=cell.getAttribute('t'),raw=all(cell,'v')[0]?.textContent??'';
   let value=raw;
   if(type==='s'){const n=Number(raw);if(!/^\d+$/.test(raw)||!Number.isSafeInteger(n)||strings[n]===undefined)throw new Error('Invalid shared string.');value=strings[n];}
   else if(type==='inlineStr')value=all(cell,'t').map(t=>t.textContent??'').join('');
   else if(type==='b'){if(raw!=='0'&&raw!=='1')throw new Error('Invalid boolean cell.');value=raw==='1'?'true':'false';}
   else if(type&&type!=='n'&&type!=='str'&&type!=='d')throw new Error('Unsupported worksheet cell type.');
   cells[index]=value;
  }
  width=Math.max(width,cells.length);table.push(cells);
 }
 if(table.length<2)throw new Error('Choose a worksheet with headers and at least one data row.');
 const csv=Papa.unparse(table.map(row=>Array.from({length:width},(_,i)=>row[i]??'')),{newline:'\n',quotes:true});
 const checked=parseBoundedCsv(csv);if(!checked.ok)throw new Error(checked.message);
 return csv;
}
