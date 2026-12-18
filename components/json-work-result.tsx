import {SERVICE_LABELS,type ServiceType} from '@/lib/services';
export function JsonWorkResult({content}:{content:string}){
 let value:Record<string,unknown>;try{value=JSON.parse(content);}catch{return null;}
 if(!value||typeof value!=='object'||typeof value.serviceType!=='string'||!value.serviceType.startsWith('json_'))return null;
 const rows=Array.isArray(value.rows)?value.rows:null,columns=Array.isArray(value.columns)?value.columns:null;
 return <section className="mt-4 min-w-0" aria-label="JSON work result"><h3>{SERVICE_LABELS[value.serviceType as ServiceType]??'JSON result'}</h3>
 {rows&&columns?<div className="overflow-x-auto"><p className="muted text-xs">First 20 records shown. The JSON download contains the full verified result.</p><table className="w-full text-left text-xs"><thead><tr>{columns.map((c,i)=><th key={i}>{String(c)}</th>)}</tr></thead><tbody>{rows.slice(0,20).map((r,i)=><tr key={i}>{Array.isArray(r)&&r.map((c,j)=><td key={j} className="p-2 max-w-64 break-words">{c===null?'null':String(c)}</td>)}</tr>)}</tbody></table></div>:<dl className="grid gap-3">{Object.entries(value).filter(([key])=>key!=='serviceType'&&key!=='format').map(([key,v])=><div key={key}><dt className="font-medium">{key.replace(/([A-Z])/g,' $1')}</dt><dd className="overflow-x-auto whitespace-pre-wrap break-words text-xs">{typeof v==='object'?<pre>{JSON.stringify(v,null,2)}</pre>:String(v)}</dd></div>)}</dl>}
 </section>;
}
