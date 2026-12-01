import { v } from "convex/values";
import { JOB_STATES } from "../lib/economy/types";
export const jobState = v.union(
  ...JOB_STATES.map(v.literal),
);
export const delegationValidator = v.object({
  serviceType: v.union(v.literal("csv_normalize"),v.literal("csv_dedupe"),v.literal("csv_map")),
  columns: v.array(v.string()), targetColumns: v.optional(v.array(v.string())),
  caseMode: v.optional(v.union(v.literal("preserve"),v.literal("lowercase"))),
});
export const optionsValidator = v.object({
  columns: v.array(v.string()),
  caseMode: v.optional(v.union(v.literal("preserve"), v.literal("lowercase"))),
  numericColumns: v.optional(v.array(v.string())),
  keyColumn: v.optional(v.string()),
  comparisonCsv: v.optional(v.string()),
  groupBy: v.optional(v.string()),
  targetColumns: v.optional(v.array(v.string())),
  filterColumn: v.optional(v.string()),
  operator: v.optional(v.union(...["eq","neq","contains","gt","gte","lt","lte"].map(v.literal))),
  value: v.optional(v.string()),
  joinMode: v.optional(v.union(v.literal("inner"),v.literal("left"))),
  outputColumn: v.optional(v.string()),
  operation: v.optional(v.union(...["add","subtract","multiply","divide"].map(v.literal))),
  dateColumn: v.optional(v.string()),
  paths: v.optional(v.array(v.string())),
  rules: v.optional(v.array(v.object({path:v.string(),type:v.union(...["string","number","boolean","object","array","null"].map(v.literal)),required:v.boolean(),allowedValues:v.optional(v.array(v.union(v.string(),v.number(),v.boolean(),v.null())))}))),
  comparisonJson: v.optional(v.string()), typePath:v.optional(v.string()), idPath:v.optional(v.string()), timestampPath:v.optional(v.string()),
  period: v.optional(v.union(v.literal("month"),v.literal("year"))),
});
export const checkValidator = v.object({
  code: v.string(),
  passed: v.boolean(),
  detail: v.string(),
});
export const scoreValidator = v.object({ price: v.number(), time: v.number(), reputation: v.number(), capability: v.number(), total: v.number() });
