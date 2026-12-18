import { isJsonService, parseBoundedJson, validateJsonInput } from "./economy/json-input";
import type { JsonRequest } from "./economy/json-types";
import { validateDelegation, prepareDelegatedInput, type Delegation } from "./delegation";
import { parseBoundedCsv } from "./economy/csv-input";
import { validateBudget } from "./money";
import { validateServiceOptions } from "./economy/contracts";
import type { ServiceOptions, ReasonCode } from "./economy/types";
import { SERVICE_TYPES, type ServiceType } from "./services";
export { SERVICE_TYPES, type ServiceType } from "./services";
export const SAMPLE_CSV =
  "product,region,units,price\n Canvas bag ,North,3,12.50\nNotebook, South ,5,4.00\nCanvas bag,North,2,12.50\nNotebook,South,,4.00";
export type MissionInput = {
  delegation?: Delegation;
  cleanBeforeProcessing?: boolean;
  requiresHumanReview?: boolean;
  // Optional only for legacy and incomplete drafts; execution requires options.
  options?: ServiceOptions;
  title: string;
  serviceType: ServiceType;
  inputCsv: string;
  maxBudgetYocto: string;
  acceptanceCriteria: string;
  deadlineAt: number;
};
export class MissionValidationError extends Error {
  constructor(readonly code: ReasonCode, message: string) {
    super(message);
    this.name = "MissionValidationError";
  }
}
export function validateMission(
  input: MissionInput,
  now = Date.now(),
): MissionInput {
  const title = input.title.trim();
  const acceptanceCriteria = input.acceptanceCriteria.trim();
  if (!title || title.length > 100)
    throw new Error("Title must contain 1–100 characters.");
  if (!SERVICE_TYPES.includes(input.serviceType))
    throw new Error("Unsupported service type.");
  if (!acceptanceCriteria || acceptanceCriteria.length > 1000)
    throw new Error("Acceptance criteria must contain 1–1,000 characters.");
  try {
    validateBudget(input.maxBudgetYocto);
  } catch {
    throw new MissionValidationError("INVALID_AMOUNT", "Budget must be a canonical positive integer, at most 1,000 testnet NEAR.");
  }
  if (
    !Number.isSafeInteger(input.deadlineAt) ||
    input.deadlineAt <= now ||
    input.deadlineAt > now + 30 * 86400000
  )
    throw new Error("Deadline must be in the future, within 30 days.");
  const delegation = validateDelegation(input);
  if (!delegation.ok) throw new MissionValidationError(delegation.code, delegation.message);
  const prepared = input.delegation ? prepareDelegatedInput(input) : {ok:true as const,value:{inputCsv:input.inputCsv}};
  if (!prepared.ok) throw new MissionValidationError(prepared.code,prepared.message);
  const source = isJsonService(input.serviceType) ? parseBoundedJson(input.inputCsv) : parseBoundedCsv(prepared.value.inputCsv);
  if (!source.ok) throw new MissionValidationError(source.code,source.message);
  const header = isJsonService(input.serviceType) ? [] : (source.value as {rawHeader:string[]}).rawHeader;
  if (input.cleanBeforeProcessing && input.serviceType !== "csv_summary")
    throw new MissionValidationError("INVALID_OPTIONS", "Cleaning subcontract is only available for summary jobs.");
  if (input.options !== undefined) {
    const result = validateServiceOptions(input.serviceType, input.options, header);
    if (!result.ok) throw new MissionValidationError(result.code, result.message);
    if (isJsonService(input.serviceType)) {
      const valid = validateJsonInput({serviceType:input.serviceType,inputCsv:input.inputCsv,options:result.value} as JsonRequest);
      if (!valid.ok) throw new MissionValidationError(valid.code,valid.message);
    }
    return { ...input, title, acceptanceCriteria, options: result.value };
  }
  return { ...input, title, acceptanceCriteria };
}
