import { ConvexError, v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { user } from './ownership';
import { SERVICE_TYPES } from '../lib/services';
import { MAX_PERSONAL_AGENTS, MAX_AGENT_VERSIONS, validatePersonalAgent, personalIdentity } from '../lib/personal-agents';
const configuration={name:v.string(),capabilities:v.array(v.union(...SERVICE_TYPES.map(v.literal))),strategy:v.union(v.literal('aggressive'),v.literal('balanced'),v.literal('conservative')),priceFloorYocto:v.string(),capacity:v.number()};
export const list = query({args:{},handler:async ctx=>{
 const ownerId=await user(ctx);
 return (await ctx.db.query('personalAgents').withIndex('by_owner',q=>q.eq('ownerId',ownerId)).take(MAX_PERSONAL_AGENTS)).map(row=>({id:row._id,agentId:personalIdentity(row._id,row.revision),active:row.active,revision:row.revision,name:row.versions[row.revision-1].name,capabilities:row.versions[row.revision-1].capabilities,strategy:row.versions[row.revision-1].strategy,capacity:row.versions[row.revision-1].capacity,priceFloorYocto:row.versions[row.revision-1].reservePriceYocto}));
}});
export const create = mutation({args:configuration,handler:async(ctx,args)=>{
 const ownerId=await user(ctx);const {priceFloorYocto,...fields}=args;const config=validatePersonalAgent({...fields,reservePriceYocto:priceFloorYocto});
 const existing=await ctx.db.query('personalAgents').withIndex('by_owner',q=>q.eq('ownerId',ownerId)).take(MAX_PERSONAL_AGENTS);
 if(existing.length>=MAX_PERSONAL_AGENTS)throw new ConvexError('PERSONAL_AGENT_LIMIT');
 const now=Date.now();return ctx.db.insert('personalAgents',{ownerId,active:true,revision:1,versions:[config],createdAt:now,updatedAt:now});
}});
export const update = mutation({args:{id:v.id('personalAgents'),expectedRevision:v.number(),...configuration},handler:async(ctx,{id,expectedRevision,...args})=>{
 const ownerId=await user(ctx);const row=await ctx.db.get(id);
 if(!row||row.ownerId!==ownerId)throw new ConvexError('AGENT_NOT_FOUND');
 if(row.revision!==expectedRevision)throw new ConvexError('AGENT_VERSION_CHANGED');
 if(row.revision>=MAX_AGENT_VERSIONS)throw new ConvexError('AGENT_VERSION_LIMIT');
 const {priceFloorYocto,...fields}=args;const config=validatePersonalAgent({...fields,reservePriceYocto:priceFloorYocto});
 await ctx.db.patch(id,{revision:row.revision+1,versions:[...row.versions,config],updatedAt:Date.now()});
 return personalIdentity(id,row.revision+1);
}});
export const setActive = mutation({args:{id:v.id('personalAgents'),active:v.boolean()},handler:async(ctx,{id,active})=>{
 const ownerId=await user(ctx);const row=await ctx.db.get(id);if(!row||row.ownerId!==ownerId)throw new ConvexError('AGENT_NOT_FOUND');
 await ctx.db.patch(id,{active,updatedAt:Date.now()});
}});
