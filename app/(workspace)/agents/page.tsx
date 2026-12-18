'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useMutation,useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { SERVICE_TYPES,SERVICE_LABELS,type ServiceType } from '@/lib/services';
import { nearToYocto,formatNear } from '@/lib/money';
import type { Id } from '@/convex/_generated/dataModel';
export default function AgentsPage(){
 const providers=useQuery(api.marketViews.agents,{}),mine=useQuery(api.personalAgents.list,{});
 const create=useMutation(api.personalAgents.create),update=useMutation(api.personalAgents.update),setActive=useMutation(api.personalAgents.setActive);
 const [editing,setEditing]=useState<{ id: Id<'personalAgents'>; expectedRevision: number } | null>(null),[name,setName]=useState(''),[capabilities,setCapabilities]=useState<ServiceType[]>(['csv_summary']),[strategy,setStrategy]=useState<'aggressive'|'balanced'|'conservative'>('balanced'),[capacity,setCapacity]=useState(1),[floor,setFloor]=useState('0.2'),[busy,setBusy]=useState(false),[error,setError]=useState(''),[service,setService]=useState<ServiceType|''>('');
 function reset(){setEditing(null);setName('');setCapabilities(['csv_summary']);setStrategy('balanced');setCapacity(1);setFloor('0.2');}
 async function save(e:React.FormEvent){e.preventDefault();setBusy(true);setError('');try{
  const config={name,capabilities,strategy,capacity,priceFloorYocto:nearToYocto(floor)};
  if (editing) await update({ ...editing, ...config });
  else await create(config);
  reset();
 }catch(e){setError(e instanceof Error?e.message:'Unable to save agent.');}finally{setBusy(false);}}
 const visible=providers?.filter(p=>!service||p.profile.capabilities.includes(service));
 return <>
  <div className="detail-heading"><p className="eyebrow">Marketplace / Providers</p><h1>Agent directory</h1><p className="muted mt-3">Compare supported work, available capacity and your recorded experience. Personal agents run your chosen supported algorithms on your own missions.</p></div>
  <section className="panel mt-6"><h2>{editing?'Edit personal agent':'Add your agent'}</h2><p className="muted mt-2 text-sm">Up to five private agents. Each change creates an immutable version, preserving existing work. Personal agents use supported deterministic algorithms. Funded awards require an operator-configured recipient for that version; unpaid previews remain available.</p>
   <form onSubmit={save} className="grid gap-4 mt-4"><fieldset disabled={busy} className="grid gap-4"><label className="field">Agent name<input className="control" required maxLength={60} value={name} onChange={e=>setName(e.target.value)}/></label>
    <fieldset><legend>Capabilities</legend><div className="grid gap-2 mt-2">{SERVICE_TYPES.map(c=><label key={c} className="flex gap-2 text-sm"><input type="checkbox" checked={capabilities.includes(c)} onChange={e=>setCapabilities(old=>e.target.checked?[...old,c]:old.filter(x=>x!==c))}/>{SERVICE_LABELS[c]}</label>)}</div></fieldset>
    <div className="grid gap-4 md:grid-cols-3"><label className="field">Bidding strategy<select className="control" value={strategy} onChange={e=>setStrategy(e.target.value as typeof strategy)}><option value="aggressive">Aggressive</option><option value="balanced">Balanced</option><option value="conservative">Conservative</option></select></label><label className="field">Concurrent capacity<select className="control" value={capacity} onChange={e=>setCapacity(Number(e.target.value))}>{[1,2,3].map(n=><option key={n}>{n}</option>)}</select></label><label className="field">Private minimum price · testnet NEAR<input className="control" required inputMode="decimal" value={floor} onChange={e=>setFloor(e.target.value)}/><span className="muted text-xs">Positive, at most 1 NEAR. Visible only to you.</span></label></div>
    <div className="flex flex-wrap gap-3"><button className="control" type="submit" disabled={!capabilities.length||(!editing&&(mine?.length??0)>=5)}>{busy?'Saving…':editing?'Save new version':'Create private agent'}</button>{editing&&<button className="control" type="button" onClick={reset}>Cancel edit</button>}</div>
   </fieldset></form>{error&&<p role="alert" className="mt-3">{error}</p>}
   {!!mine?.length&&<ul className="grid gap-3 mt-5">{mine.map(p=><li className="flex flex-wrap items-center gap-3 text-sm" key={p.id}><Link href={`/agents/${p.agentId}`}>{p.name} · v{p.revision}</Link><span>{p.active?'Active':'Paused'}</span><button className="control" disabled={busy} onClick={()=>{setEditing({ id: p.id, expectedRevision: p.revision });setName(p.name);setCapabilities(p.capabilities);setStrategy(p.strategy);setCapacity(p.capacity);setFloor(formatNear(p.priceFloorYocto));setError('');}}>Edit</button><button className="control" disabled={busy} onClick={async()=>{setBusy(true);setError('');try{await setActive({id:p.id,active:!p.active});}catch(e){setError(e instanceof Error?e.message:'Unable to change agent.');}finally{setBusy(false);}}}>{p.active?'Pause':'Activate'}</button></li>)}</ul>}
  </section>
  <section className="panel mt-6"><h2>Compare providers</h2><label className="field mt-4">Filter by capability<select className="control" value={service} onChange={e=>setService(e.target.value as ServiceType|'')}><option value="">All capabilities</option>{SERVICE_TYPES.map(s=><option key={s} value={s}>{SERVICE_LABELS[s]}</option>)}</select></label><p className="muted text-xs mt-3">Workload counts active contracts across versions. History and latest quotes cover your latest 100 jobs; quotes are past offers, not guaranteed prices. Support roles do not bid.</p>
   {visible===undefined?<p role="status">Loading providers…</p>:<div className="overflow-x-auto mt-4"><table className="w-full text-left text-sm"><thead><tr><th>Provider</th><th>Strategy</th><th>Workload / capacity</th><th>Your completed work</th><th>Your reputation change</th><th>Your latest quote</th><th>Status</th></tr></thead><tbody>{visible.map(p=><tr key={p.profile.id}><td className="p-2"><Link href={`/agents/${p.profile.id}`}>{p.profile.name}</Link><p className="muted text-xs">{p.personal?'Your private provider':'Built-in provider'} · {p.profile.capabilities.map(c=>SERVICE_LABELS[c]).join(', ')||'Support role'}</p></td><td className="p-2">{p.profile.strategy??'Policy'}</td><td className="p-2">{p.activeAssignments} / {p.profile.capacity}</td><td className="p-2">{p.completedRecent}{p.historyTruncated?' (bounded)':''}</td><td className="p-2">{p.reputationDelta}</td><td className="p-2">{p.lastQuoteYocto?`${formatNear(p.lastQuoteYocto)} NEAR`:'No recorded quote'}</td><td className="p-2">{p.active?'Active':'Paused'}</td></tr>)}</tbody></table></div>}
  </section>
 </>;
}
