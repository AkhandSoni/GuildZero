import type { ServiceType } from "./missions";
export type PublicAgentProfile = {
  id: string;
  name: string;
  role: string;
  capabilities: readonly ServiceType[];
  strategy: "aggressive" | "balanced" | "conservative" | null;
  capacity: number;
};
// Browser-safe metadata only. Pricing belongs to the backend.
export const PUBLIC_AGENTS = [
  {
    id: "clean-sprint",
    name: "Clean Sprint",
    role: "cleaning",
    capabilities: ["csv_normalize", "csv_validate", "csv_dedupe", "csv_map"],
    strategy: "aggressive",
    capacity: 2,
  },
  {
    id: "clean-steady",
    name: "Clean Steady",
    role: "cleaning",
    capabilities: ["csv_normalize", "csv_validate", "csv_dedupe", "csv_map"],
    strategy: "balanced",
    capacity: 2,
  },
  {
    id: "stats-core",
    name: "Stats Core",
    role: "statistics",
    capabilities: ["csv_summary", "csv_reconcile", "csv_report", "csv_filter", "csv_join", "csv_compute", "csv_period", "json_extract", "json_validate", "json_compare", "json_events"],
    strategy: "balanced",
    capacity: 2,
  },
  {
    id: "analysis-careful",
    name: "Analysis Careful",
    role: "analysis",
    capabilities: ["csv_summary", "csv_reconcile", "csv_report", "csv_filter", "csv_join", "csv_compute", "csv_period", "json_extract", "json_validate", "json_compare", "json_events"],
    strategy: "conservative",
    capacity: 1,
  },
  {
    id: "report-craft",
    name: "Report Craft",
    role: "reporting",
    capabilities: ["csv_summary", "csv_report"],
    strategy: "balanced",
    capacity: 1,
  },
  {id:"duplicate-resolver",name:"Duplicate Resolver",role:"cleaning",capabilities:["csv_dedupe"],strategy:"balanced",capacity:1},
  {id:"schema-mapper",name:"Schema Mapper",role:"mapping",capabilities:["csv_map"],strategy:"balanced",capacity:1},
  {id:"filter-specialist",name:"Filter Specialist",role:"filtering",capabilities:["csv_filter"],strategy:"balanced",capacity:1},
  {id:"join-specialist",name:"Join Specialist",role:"integration",capabilities:["csv_join"],strategy:"balanced",capacity:1},
  {id:"metrics-builder",name:"Metrics Builder",role:"calculation",capabilities:["csv_compute"],strategy:"balanced",capacity:1},
  {id:"period-analyst",name:"Period Analyst",role:"reporting",capabilities:["csv_period"],strategy:"balanced",capacity:1},
  {
    id: "verify",
    name: "Verify",
    role: "verification",
    capabilities: [],
    strategy: null,
    capacity: 1,
  },
  {
    id: "adversary",
    name: "Adversary",
    role: "adversarial",
    capabilities: [],
    strategy: null,
    capacity: 1,
  },
] as const satisfies readonly PublicAgentProfile[];
