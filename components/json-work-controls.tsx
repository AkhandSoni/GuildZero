"use client";
import type {ServiceType} from '@/lib/services';
export type JsonDraft={paths:string;targetColumns:string;rules:string;comparisonJson:string;typePath:string;idPath:string;timestampPath:string};
export const JSON_SAMPLES={records:'[{"id":"e1","type":"sale","timestamp":"2026-01-01T10:00:00.000Z","customer":{"name":"Asha"},"amount":12},{"id":"e2","type":"sale","timestamp":"2026-01-02T10:00:00.000Z","customer":{"name":"Ravi"},"amount":20}]',document:'{"version":1,"enabled":true}'};
export function JsonWorkControls({service,value,onChange}:{service:ServiceType;value:JsonDraft;onChange:(next:JsonDraft)=>void}){
 const field=(label:string,key:keyof JsonDraft,help:string,multiline=false)=><label className="field">{label}{multiline?<textarea className="control min-h-32 font-mono" value={value[key]} maxLength={key==='comparisonJson'?65536:12000} onChange={e=>onChange({...value,[key]:e.target.value})}/>:<input className="control" value={value[key]} maxLength={4000} onChange={e=>onChange({...value,[key]:e.target.value})}/>}<span className="muted text-xs">{help}</span></label>;
 return <div className="grid gap-3"><p className="muted text-sm">Paths use explicit JSON pointers such as /customer/name. Inputs remain private; full verified reports unlock under the existing settlement policy.</p>
 {service==='json_extract'&&<>{field('Fields to extract','paths','One JSON pointer per line.',true)}{field('Output column names','targetColumns','One unique name per line, in the same order as fields.',true)}</>}
 {service==='json_validate'&&field('Validation rules (JSON)','rules','An array of {path, type, required, allowedValues?}. Supported types: string, number, boolean, object, array, null.',true)}
 {service==='json_compare'&&field('Comparison JSON','comparisonJson','Paste the second document. The report lists exact added, removed and changed paths.',true)}
 {service==='json_events'&&<>{field('Event type path','typePath','Example: /type')}{field('Event identifier path','idPath','Example: /id')}{field('Timestamp path','timestampPath','Example: /timestamp; strict timestamps required.')}</>}
 </div>;
}
