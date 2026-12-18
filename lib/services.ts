export const SERVICE_TYPES = ["csv_normalize", "csv_summary", "csv_validate", "csv_reconcile", "csv_report", "csv_dedupe", "csv_map", "csv_filter", "csv_join", "csv_compute", "csv_period", "json_extract", "json_validate", "json_compare", "json_events"] as const;
export type ServiceType = (typeof SERVICE_TYPES)[number];
export function isServiceType(value: unknown): value is ServiceType {
  return SERVICE_TYPES.some(service => service === value);
}
export const SERVICE_LABELS: Record<ServiceType, string> = {
  csv_normalize: "Column normalization",
  csv_summary: "Summary statistics",
  csv_validate: "Data quality audit",
  csv_reconcile: "Keyed reconciliation",
  csv_report: "Grouped numeric report",
  csv_dedupe: "Exact duplicate removal",
  csv_map: "Column selection and renaming",
  csv_filter: "Rule-based row filter",
  csv_join: "Keyed dataset join",
  csv_compute: "Derived numeric column",
  csv_period: "Period totals",
  json_extract: "JSON field extraction",
  json_validate: "JSON schema audit",
  json_compare: "JSON document comparison",
  json_events: "Event log analysis",
};
