import { deliveryAccess } from "./deliveryAccess";
import { query } from "./_generated/server";
import { v } from "convex/values";
import { user } from "./ownership";
import { profilesForOwner, profileByIdentity, publicProfile, activeAssignmentsForProfile, profileFamilyIdentities } from "./agentPolicies";
import { publicBid, publicContract, publicEvent } from "./publicMarket";
export const overview = query({
  args: {},
  handler: async (ctx) => {
    const ownerId = await user(ctx);
    const [rows, eventRows, paymentRows] = await Promise.all([
      ctx.db
        .query("jobs")
        .withIndex("by_owner", (q) => q.eq("ownerId", ownerId))
        .order("desc")
        .take(51),
      ctx.db
        .query("economyEvents")
        .withIndex("by_owner", (q) => q.eq("ownerId", ownerId))
        .order("desc")
        .take(101),
      ctx.db
        .query("paymentIntents")
        .withIndex("by_owner", (q) => q.eq("ownerId", ownerId))
        .order("desc")
        .take(51),
    ]);
    const jobs = await Promise.all(
      rows.slice(0, 50).map(async (j) => {
        const m = await ctx.db.get(j.missionId);
        const access = await deliveryAccess(ctx,j);
        return {
          deliveryReleased: access.released,
          deliveryConfirmedPayments: access.obligations.filter(row=>row.confirmed).length,
          deliveryRequiredPayments: access.obligations.length,
          _id: j._id,
          missionId: j.missionId,
          parentId: j.parentId ?? null,
          serviceType: j.serviceType,
          state: j.state,
          title: m?.title ?? "Mission",
          budgetYocto: j.budgetYocto,
          reservedYocto: j.reservedYocto,
        };
      }),
    );
    const bids = (
      await Promise.all(
        jobs.map((j) =>
          ctx.db
            .query("bids")
            .withIndex("by_job", (q) => q.eq("jobId", j._id))
            .take(10),
        ),
      )
    ).flat();
    const contracts = (
      await Promise.all(
        jobs.map((j) =>
          ctx.db
            .query("contracts")
            .withIndex("by_job", (q) => q.eq("jobId", j._id))
            .take(1),
        ),
      )
    ).flat();
    return {
      jobs,
      bids: bids.map(publicBid),
      contracts: contracts.map(publicContract),
      events: eventRows.slice(0, 100).map(publicEvent),
      payments: await Promise.all(paymentRows.slice(0, 50).map(async payment => {
        const job = await ctx.db.get(payment.jobId);
        const mission = job && job.ownerId === ownerId ? await ctx.db.get(job.missionId) : null;
        return { ...payment, missionId: mission?.ownerId === ownerId ? mission._id : null, missionTitle: mission?.ownerId === ownerId ? mission.title : null };
      })),
      truncated: {
        jobs: rows.length > 50,
        events: eventRows.length > 100,
        payments: paymentRows.length > 50,
      },
    };
  },
});
export const agent = query({
  args: { agentId: v.string() },
  handler: async (ctx, { agentId }) => {
    const ownerId = await user(ctx);
    const privateProfile = await profileByIdentity(ctx,ownerId,agentId);
    const profile = privateProfile ? publicProfile(privateProfile) : null;
    if (!profile) return null;
    const family = new Set(await profileFamilyIdentities(ctx, ownerId, agentId));
    const jobs = await ctx.db
      .query("jobs")
      .withIndex("by_owner", (q) => q.eq("ownerId", ownerId))
      .order("desc")
      .take(101);
    const contracts = (
      await Promise.all(
        jobs.slice(0, 100).map((j) =>
          ctx.db
            .query("contracts")
            .withIndex("by_job", (q) => q.eq("jobId", j._id))
            .take(1),
        ),
      )
    )
      .flat()
      .filter((c) => family.has(c.agentId));
    const reputation = (
      await Promise.all(
        jobs.slice(0, 100).map((j) =>
          ctx.db
            .query("reputationEvents")
            .withIndex("by_job", (q) => q.eq("jobId", j._id))
            .take(1),
        ),
      )
    )
      .flat()
      .filter((r) => family.has(r.agentId));
    return {
      profile,
      contracts: contracts.map(publicContract),
      reputation,
      totalDelta: reputation.reduce((sum, r) => sum + r.delta, 0),
      truncated: jobs.length > 100,
    };
  },
});


/** Compare the actual provider roster; return aggregate workload and this owner's recent outcomes only. */
export const agents = query({args:{},handler:async ctx=>{
 const ownerId=await user(ctx);
 const builtinAndActive=await profilesForOwner(ctx,ownerId);
 const personal=await ctx.db.query('personalAgents').withIndex('by_owner',q=>q.eq('ownerId',ownerId)).take(5);
 const paused=await Promise.all(personal.filter(p=>!p.active).map(async p=>({profile:await profileByIdentity(ctx,ownerId,`pa-${p._id}-v${p.revision}`),active:false})));
 const rows=[...builtinAndActive.map(profile=>({profile,active:true})),...paused];
 const jobs=await ctx.db.query('jobs').withIndex('by_owner',q=>q.eq('ownerId',ownerId)).order('desc').take(101);
 const ownerContracts=(await Promise.all(jobs.slice(0,100).map(j=>ctx.db.query("contracts").withIndex("by_job",q=>q.eq("jobId",j._id)).take(1)))).flat();
 const ownerBids=(await Promise.all(jobs.slice(0,100).map(j=>ctx.db.query("bids").withIndex("by_job",q=>q.eq("jobId",j._id)).take(20)))).flat();
 const ownerReputation=(await Promise.all(jobs.slice(0,100).map(j=>ctx.db.query("reputationEvents").withIndex("by_job",q=>q.eq("jobId",j._id)).take(1)))).flat();
 return Promise.all(rows.map(async({profile,active})=>{
  if(!profile)throw new Error('AGENT_NOT_FOUND');
  const family=new Set(await profileFamilyIdentities(ctx,ownerId,profile.id));
  const outcomes=ownerContracts.filter(c=>family.has(c.agentId)&&c.state==='completed');
  const activeAssignments=await activeAssignmentsForProfile(ctx,ownerId,profile.id);
  const latest=ownerBids.filter(b=>family.has(b.agentId)).sort((a,b)=>b.createdAt-a.createdAt)[0];
  return {profile:publicProfile(profile),active,personal:profile.id.startsWith('pa-'),activeAssignments,completedRecent:outcomes.length,reputationDelta:ownerReputation.filter(r=>family.has(r.agentId)).reduce((sum,r)=>sum+r.delta,0),lastQuoteYocto:latest?.priceYocto??null,historyTruncated:jobs.length>100};
 }));
}});
