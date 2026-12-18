import { ConvexError } from "convex/values";
import { allowanceSnapshot, allowanceDenials } from "./allowanceHelpers";
import type { QueryCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { configuration, activePaymentCap, testnetAccount } from "../lib/settlement/policy";
import type { AgentProfile } from "../lib/agents";
import { profilesForOwner } from "./agentPolicies";
import { validateDelegation } from "../lib/delegation";
import type { ServiceType } from "../lib/services";
import { allowanceRequired } from "../lib/settlement/allowance";
function hasConfiguredRecipient(config: ReturnType<typeof configuration>, agentId: string) {
  const recipient = config.recipients[agentId];
  return typeof recipient === "string" && testnetAccount(recipient) && recipient !== config.sender;
}

function hasConfiguredProvider(config: ReturnType<typeof configuration>, profiles: readonly AgentProfile[], service: ServiceType) {
  return profiles.some(profile => profile.capabilities.includes(service) && hasConfiguredRecipient(config, profile.id));
}

export function awardPaymentBlock(job: Pick<Doc<"jobs">,"engineManaged"|"serviceType"|"cleanBeforeProcessing"|"delegation"|"inputCsv"|"unfundedPreviewAcknowledged">, agentId: string, price: string, profiles: readonly AgentProfile[]) {
  if (!job.engineManaged) return null; // Existing legacy orchestration is not silently repriced.
  if (!/^[1-9]\d{0,27}$/.test(price) || BigInt(price) > activePaymentCap()) return "AWARD_EXCEEDS_SETTLEMENT_CAP";
  if (job.unfundedPreviewAcknowledged) return null;
  try {
    const config=configuration();
    if (!config.enabled || !hasConfiguredRecipient(config, agentId)) return "SETTLEMENT_NOT_READY";
    const plan = validateDelegation(job);
    if (!plan.ok) return "DELEGATION_CONFIGURATION_INVALID";
    if (plan.value && !hasConfiguredProvider(config, profiles, plan.value.serviceType)) return "CLEANING_RECIPIENT_NOT_READY";
    return null;
  } catch { return "SETTLEMENT_NOT_READY"; }
}
export async function settlementReadiness(ctx: QueryCtx, mission: Doc<"missions">) {
  const reasons:string[]=[];
  let sender:string|null=null;
  try {
    const config=configuration();
    sender=testnetAccount(config.sender)?config.sender:null;
    if (!config.enabled) reasons.push("Testnet settlement is disabled or its operator signing configuration is incomplete.");
    const profiles=await profilesForOwner(ctx, mission.ownerId);
    const configured = (service: ServiceType) => hasConfiguredProvider(config, profiles, service);
    if (!configured(mission.serviceType)) reasons.push("No eligible seller has a valid testnet recipient for this service.");
    const plan = validateDelegation(mission);
    if (!plan.ok) reasons.push("Specialist delegation configuration is invalid.");
    else if (plan.value && !configured(plan.value.serviceType)) reasons.push(mission.cleanBeforeProcessing ? "The required cleaning service has no valid testnet recipient." : "The required specialist has no valid testnet recipient.");
  } catch { reasons.push("Testnet recipient configuration is invalid."); }
  let allowance: { limitYocto: string; obligatedYocto: string; remainingYocto: string } | null = null;
  const allowanceReasons: string[] = [];
  if (allowanceRequired()) try {
    const s = await allowanceSnapshot(ctx, mission.ownerId);
    const remaining = s.personalLimit > s.ownerUsed ? s.personalLimit - s.ownerUsed : 0n;
    allowance = { limitYocto: s.personalLimit.toString(), obligatedYocto: s.ownerUsed.toString(), remainingYocto: remaining.toString() };
    if (remaining === 0n) allowanceReasons.push("DEMO_OWNER_ALLOWANCE_EXCEEDED");
    if (s.globalUsed >= s.globalLimit) allowanceReasons.push("DEMO_OPERATOR_ALLOWANCE_EXCEEDED");
  } catch (error) {
    const code = error instanceof ConvexError && typeof error.data === "string" && allowanceDenials[error.data] ? error.data : "DEMO_ALLOWANCE_CONFIGURATION_REQUIRED";
    allowanceReasons.push(code);
  }
  reasons.push(...allowanceReasons.map(code => allowanceDenials[code]));
  const balance=sender?await ctx.db.query("operatorWalletSnapshots").withIndex("by_account",q=>q.eq("account",sender!)).unique():null;
  return { blocked:reasons.length>0,reasons,allowanceReasons,allowance,paymentCapYocto:activePaymentCap().toString(),
    balance:balance?.checkedAt && balance.availableYocto!==undefined?{availableYocto:balance.availableYocto,checkedAt:balance.checkedAt,stale:Date.now()-balance.checkedAt>60000||!!balance.error}:null };
}
