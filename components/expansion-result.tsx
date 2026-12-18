import { SERVICE_LABELS, type ServiceType } from '@/lib/services';
export function ExpansionResult({content}:{content:string}){
 let value:unknown;try{value=JSON.parse(content);}catch{return null;}
 if(!value||typeof value!=='object')return null;
 const v=value as Record<string,unknown>;
 if(new TextEncoder().encode(content).length>131072)return null;
 if(!['csv_dedupe','csv_map','csv_filter','csv_join','csv_compute','csv_period'].includes(String(v.serviceType)))return null;
 if(v.serviceType==='csv_period'&&Array.isArray(v.periods)&&v.periods.length<=50&&v.periods.every(p=>p&&typeof p==='object'&&typeof p.period==='string'&&typeof p.rowCount==='number'&&Array.isArray(p.totals)&&p.totals.length<=32&&p.totals.every((t:{column?:unknown;sum?:unknown})=>t&&typeof t.column==='string'&&typeof t.sum==='number'&&Number.isFinite(t.sum))))return <section className="mt-4 overflow-x-auto"><h3>Period totals</h3><table className="w-full text-left text-xs"><thead><tr><th>Period</th><th>Rows</th><th>Measure</th><th>Sum</th></tr></thead><tbody>{v.periods.map((p: {period:string;rowCount:number;totals:{column:string;sum:number}[]})=>p.totals.map(t=><tr key={p.period+t.column}><td>{p.period}</td><td>{p.rowCount}</td><td>{t.column}</td><td>{t.sum}</td></tr>))}</tbody></table></section>;
 if(!Array.isArray(v.columns)||v.columns.length>32||!v.columns.every(c=>typeof c==='string')||!Array.isArray(v.rows)||v.rows.length>500||!v.rows.every(r=>Array.isArray(r)&&r.length===(v.columns as string[]).length&&r.every(c=>typeof c==='string')))return null;
 return <section className="mt-4 max-w-full overflow-x-auto" aria-label="Processed table"><h3>{SERVICE_LABELS[v.serviceType as ServiceType]} · {String(v.rowCount)} output rows</h3><p className="muted text-xs">First 20 rows shown. Download the JSON for the complete result.</p><table className="w-full text-left text-xs"><thead><tr>{(v.columns as string[]).map((h,i)=><th className="p-2" key={i}>{h}</th>)}</tr></thead><tbody>{(v.rows as string[][]).slice(0,20).map((row,i)=><tr key={i}>{row.map((cell,j)=><td className="p-2 max-w-64 break-words whitespace-pre-wrap" key={j}>{cell||'—'}</td>)}</tr>)}</tbody></table></section>;
}
