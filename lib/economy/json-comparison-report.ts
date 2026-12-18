import type { JsonDifference, JsonOutput } from "./json-types";

const MAX_DIFFERENCE_EXAMPLES = 100;
const MAX_REPORT_BYTES = 128 * 1024;

export function comparisonReport(
  counts: Record<JsonDifference["status"], number>,
  examples: JsonDifference[],
): Extract<JsonOutput, { serviceType: "json_compare" }> {
  const differences: JsonDifference[] = [];
  const total = counts.added + counts.removed + counts.changed;
  const report = {
    serviceType: "json_compare" as const,
    format: "json" as const,
    rowCount: 1,
    columns: [],
    counts,
    differences,
    differencesTruncated: false,
  };

  const encoder = new TextEncoder();
  // Reserve the envelope using the longer flag value and account for array separators.
  let bytes = encoder.encode(JSON.stringify(report)).length;
  for (const example of examples.slice(0, MAX_DIFFERENCE_EXAMPLES)) {
    bytes += encoder.encode(JSON.stringify(example)).length + (differences.length ? 1 : 0);
    if (bytes > MAX_REPORT_BYTES) break;
    differences.push(example);
  }
  report.differencesTruncated = total > differences.length;
  return report;
}
