import { ConvexError } from "convex/values";
import { INITIAL_AGENTS, type AgentProfile } from "../lib/agents";
// Internal worker access only. Never import this module into browser components.
export function privateProfiles(): readonly AgentProfile[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(process.env.AGENT_PRIVATE_FLOORS_JSON ?? "{}");
  } catch {
    throw new ConvexError("AGENT_PRICING_CONFIGURATION_INVALID");
  }
  if (
    !parsed ||
    typeof parsed !== "object" ||
    Array.isArray(parsed) ||
    Object.keys(parsed).length > INITIAL_AGENTS.length
  )
    throw new ConvexError("AGENT_PRICING_CONFIGURATION_INVALID");
  const overrides = parsed as Record<string, unknown>;
  for (const [id, value] of Object.entries(overrides)) {
    const profile = INITIAL_AGENTS.find((a) => a.id === id);
    if (
      !profile?.capabilities.length ||
      typeof value !== "string" ||
      !/^[1-9]\d{0,27}$/.test(value)
    )
      throw new ConvexError("AGENT_PRICING_CONFIGURATION_INVALID");
  }
  return INITIAL_AGENTS.map((p) => ({
    ...p,
    reservePriceYocto:
      typeof overrides[p.id] === "string"
        ? (overrides[p.id] as string)
        : p.reservePriceYocto,
  }));
}

import type { QueryCtx } from './_generated/server';
import type { Id } from './_generated/dataModel';
import { MAX_PERSONAL_AGENTS, personalIdentity } from '../lib/personal-agents';
/** Personal providers are private to this buyer. Every version has a durable economic identity. */
export async function profilesForOwner(ctx: QueryCtx, ownerId: Id<'users'>): Promise<readonly AgentProfile[]> {
  const personal=await ctx.db.query('personalAgents').withIndex('by_owner',q=>q.eq('ownerId',ownerId)).take(MAX_PERSONAL_AGENTS);
  return [...privateProfiles(),...personal.filter(row=>row.active).map(row=>({...row.versions[row.revision-1],id:personalIdentity(row._id,row.revision),role:'personal'}))];
}
export async function profileByIdentity(ctx: QueryCtx, ownerId: Id<'users'>, agentId: string): Promise<AgentProfile|null> {
  const builtin=privateProfiles().find(p=>p.id===agentId);if(builtin)return builtin;
  const match=/^pa-([A-Za-z0-9]+)-v([1-9]\d?)$/.exec(agentId);if(!match)return null;
  const id=ctx.db.normalizeId('personalAgents',match[1]);if(!id)return null;
  const row=await ctx.db.get(id);const revision=Number(match[2]);
  if(!row||row.ownerId!==ownerId||revision>row.revision)return null;
  const config=row.versions[revision-1];if(!config)return null;
  return {...config,id:agentId,role:'personal'};
}
export function publicProfile(profile: AgentProfile) {
 const {reservePriceYocto: _private, ...safe}=profile;
 void _private;return safe;
}
/** Capacity follows the logical personal provider across configuration versions. */
export async function activeAssignmentsForProfile(ctx: QueryCtx, ownerId: Id<'users'>, agentId:string):Promise<number> {
  const match=/^pa-([A-Za-z0-9]+)-v([1-9]\d?)$/.exec(agentId);
  if(!match)return (await ctx.db.query('contracts').withIndex('by_agent_state',q=>q.eq('agentId',agentId).eq('state','active')).take(100)).length;
  const id=ctx.db.normalizeId('personalAgents',match[1]);const row=id?await ctx.db.get(id):null;
  if(!row||row.ownerId!==ownerId)return 100;
  const contracts=await Promise.all(row.versions.map((_,i)=>ctx.db.query('contracts').withIndex('by_agent_state',q=>q.eq('agentId',personalIdentity(row._id,i+1)).eq('state','active')).take(4)));
  return contracts.reduce((n,list)=>n+list.length,0);
}
export async function profileFamilyIdentities(ctx: QueryCtx, ownerId: Id<'users'>, agentId:string):Promise<string[]> {
  const match=/^pa-([A-Za-z0-9]+)-v([1-9]\d?)$/.exec(agentId);if(!match)return [agentId];
  const id=ctx.db.normalizeId('personalAgents',match[1]);const row=id?await ctx.db.get(id):null;
  if(!row||row.ownerId!==ownerId)return [];
  return row.versions.map((_,i)=>personalIdentity(row._id,i+1));
}
