"use client";
import {useState} from 'react';
import {Button} from './ui/button';
import type {WorkbookPreview} from '@/lib/excel-import';
export function ExcelImport({onImport,onReading}:{onImport:(csv:string,name:string)=>void;onReading:(reading:boolean)=>void}){
 const [workbook,setWorkbook]=useState<WorkbookPreview|null>(null),[sheet,setSheet]=useState(''),[name,setName]=useState(''),[error,setError]=useState('');
 return <section className="grid gap-3" aria-label="Excel worksheet import"><label className="field">Import Excel workbook<input className="control" type="file" accept=".xlsx" onChange={async e=>{
  const file=e.target.files?.[0];e.target.value='';if(!file)return;setError('');setWorkbook(null);onReading(true);
  try{if(!/\.xlsx$/i.test(file.name)||file.size>262144)throw new Error('Choose an .xlsx workbook up to 256 KiB.');const {openWorkbook}=await import('@/lib/excel-import');const book=openWorkbook(new Uint8Array(await file.arrayBuffer()));setWorkbook(book);setSheet(book.sheets[0].path);setName(file.name);}catch(err){setError(err instanceof Error?err.message:'Could not read this workbook.');}finally{onReading(false);}
 }}/></label><p className="muted text-xs">Select one worksheet. Values are imported locally without evaluating formulas or interpreting Excel number/date formatting. Formula cells and merged cells are rejected. The selected table must fit 64 KiB, 500 data rows and 32 columns.</p>
 {workbook&&<><label className="field">Worksheet<select aria-label="Worksheet" className="control" value={sheet} onChange={e=>setSheet(e.target.value)}>{workbook.sheets.map(s=><option value={s.path} key={s.path}>{s.name}</option>)}</select></label><Button type="button" variant="outline" onClick={async()=>{setError('');onReading(true);try{const {worksheetCsv}=await import('@/lib/excel-import');onImport(worksheetCsv(workbook,sheet),name);setWorkbook(null);}catch(err){setError(err instanceof Error?err.message:'Could not import the worksheet.');}finally{onReading(false);}}}>Use selected worksheet</Button></>}
 {error&&<p role="alert">{error} The previous dataset is preserved.</p>}</section>;
}
