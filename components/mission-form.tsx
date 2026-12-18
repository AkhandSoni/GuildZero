"use client";
import { ExcelImport } from "./excel-import";
import { JsonWorkControls, JSON_SAMPLES, type JsonDraft } from "./json-work-controls";
import { prepareDelegatedInput, type Delegation as DelegationSpec } from "@/lib/delegation";
import { ExpansionControls, type ExpansionDraft } from "./expansion-controls";
import { useMemo, useRef, useState } from "react";
import { useUnsavedMission } from "@/components/use-unsaved-mission";
import { DatasetPreview } from "@/components/dataset-preview";
import { inspectDataset, readCsvFile } from "@/lib/dataset-preview";
import { inspectSummaryInput, summaryIssueMessage, STRICT_SUMMARY_INPUT } from "@/lib/summary-preflight";
import Papa from "papaparse";
import { ConvexError } from "convex/values";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  SAMPLE_CSV,
  validateMission,
  type MissionInput,
  type ServiceType,
} from "@/lib/missions";
import { formatNear, nearToYocto } from "@/lib/money";
import { SERVICE_LABELS, SERVICE_TYPES } from "@/lib/services";
import { BusinessControls, type BusinessDraft } from "./business-controls";
import type { ServiceOptions } from "@/lib/economy/types";
import { RECONCILIATION_SAMPLE } from "@/lib/business-samples";
function localDate(value: number) {
  const date = new Date(value);
  return new Date(value - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}
export function MissionForm({
  initial,
  defaultService = "csv_summary",
  onSave,
  onCancel,
}: {
  initial?: MissionInput;
  defaultService?: ServiceType;
  onSave: (input: MissionInput) => Promise<void | (() => void)>;
  onCancel?: () => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [budget, setBudget] = useState(initial ? formatNear(initial.maxBudgetYocto) : "10");
  const [criteria, setCriteria] = useState(initial?.acceptanceCriteria ?? "Preserve row count. Report missing numeric values explicitly. Produce output matching the selected template.");
  const [caseMode, setCaseMode] = useState<"preserve" | "lowercase">(initial?.options && "caseMode" in initial.options ? initial.options.caseMode : "preserve");
  const [cleanFirst, setCleanFirst] = useState(initial?.cleanBeforeProcessing ?? false);
  const [humanReview, setHumanReview] = useState(initial ? initial.requiresHumanReview ?? true : false);
  const [csv, setCsv] = useState(initial?.inputCsv ?? "");
  const [serviceType, setServiceType] = useState<ServiceType>(initial?.serviceType ?? defaultService);
  const [selectedColumns, setSelectedColumns] = useState(initial?.options?.columns ?? []);
  const [business, setBusiness] = useState<BusinessDraft>(() => ({
    numericColumns: initial?.options && "numericColumns" in initial.options ? initial.options.numericColumns : [],
    keyColumn: initial?.options && "keyColumn" in initial.options ? initial.options.keyColumn : "",
    groupBy: initial?.options && "groupBy" in initial.options ? initial.options.groupBy : "",
    comparisonCsv: initial?.options && "comparisonCsv" in initial.options ? initial.options.comparisonCsv : "",
  }));
  const [expansion, setExpansion] = useState<ExpansionDraft>(() => {
    const o = (initial?.options ?? {}) as Partial<ExpansionDraft> & { columns?: string[]; targetColumns?: string[] };
    const targetNames = Object.fromEntries((o.targetColumns ?? []).map((name, index) => [o.columns?.[index] ?? "", name]));
    return { targetNames, filterColumn:o.filterColumn??"",operator:o.operator??"eq",value:o.value??"",joinMode:o.joinMode??"inner",outputColumn:o.outputColumn??"computed_value",operation:o.operation??"add",dateColumn:o.dateColumn??"",period:o.period??"month" };
  });
  const isJson = serviceType.startsWith("json_");
  const [jsonDraft,setJsonDraft] = useState<JsonDraft>(()=>{
    const o=initial?.options as unknown as Record<string,unknown> | undefined;
    return {paths:Array.isArray(o?.paths)?o.paths.join("\n"):"/customer/name\n/amount",targetColumns:Array.isArray(o?.targetColumns)?o.targetColumns.join("\n"):"customer\namount",rules:JSON.stringify(o?.rules??[{path:"/id",type:"string",required:true}],null,2),comparisonJson:typeof o?.comparisonJson==="string"?o.comparisonJson:'{"version":2,"enabled":true}',typePath:typeof o?.typePath==="string"?o.typePath:"/type",idPath:typeof o?.idPath==="string"?o.idPath:"/id",timestampPath:typeof o?.timestampPath==="string"?o.timestampPath:"/timestamp"};
  });
  const [delegateType,setDelegateType]=useState(initial?.delegation?.serviceType??"");
  const [delegateColumns,setDelegateColumns]=useState(initial?.delegation?.columns.join("\n")??"");
  const [delegateTargets,setDelegateTargets]=useState(initial?.delegation?.targetColumns?.join("\n")??"");
  const [delegateCaseMode, setDelegateCaseMode] = useState<"preserve" | "lowercase">(initial?.delegation?.caseMode ?? "preserve");
  const lines=(value:string)=>value.split("\n").map(s=>s.trim()).filter(Boolean);
  let jsonRules:unknown;try{jsonRules=JSON.parse(jsonDraft.rules);}catch{jsonRules=null;}
  const delegation = delegateType ? {serviceType:delegateType,columns:delegateColumns.split(/\r?\n/).filter(column => column.trim().length > 0),...(delegateType==="csv_map"?{targetColumns:lines(delegateTargets)}:{}),...(delegateType==="csv_normalize"?{caseMode:delegateCaseMode}:{})} as DelegationSpec : undefined;
  const processingOptions: ServiceOptions = serviceType === "json_extract" ? {columns:[],paths:lines(jsonDraft.paths),targetColumns:lines(jsonDraft.targetColumns)}
    : serviceType === "json_validate" ? {columns:[],rules:jsonRules} as ServiceOptions
    : serviceType === "json_compare" ? {columns:[],comparisonJson:jsonDraft.comparisonJson}
    : serviceType === "json_events" ? {columns:[],typePath:jsonDraft.typePath,idPath:jsonDraft.idPath,timestampPath:jsonDraft.timestampPath}
    : serviceType === "csv_normalize" ? { columns: selectedColumns, caseMode }
    : serviceType === "csv_validate" ? { columns: selectedColumns, numericColumns: business.numericColumns.filter(c => selectedColumns.includes(c)) }
    : serviceType === "csv_report" ? { columns: selectedColumns, groupBy: business.groupBy }
    : serviceType === "csv_reconcile" ? { columns: selectedColumns, keyColumn: business.keyColumn, comparisonCsv: business.comparisonCsv }
    : serviceType === "csv_map" ? { columns:selectedColumns,targetColumns:selectedColumns.map(column => Object.hasOwn(expansion.targetNames, column) ? expansion.targetNames[column] : column) }
    : serviceType === "csv_filter" ? {columns:selectedColumns,filterColumn:expansion.filterColumn,operator:expansion.operator,value:expansion.value}
    : serviceType === "csv_join" ? {columns:selectedColumns,keyColumn:business.keyColumn,comparisonCsv:business.comparisonCsv,joinMode:expansion.joinMode}
    : serviceType === "csv_compute" ? {columns:selectedColumns,outputColumn:expansion.outputColumn,operation:expansion.operation}
    : serviceType === "csv_period" ? {columns:selectedColumns,dateColumn:expansion.dateColumn,period:expansion.period}
    : { columns: selectedColumns };
  const [readingFile, setReadingFile] = useState(false);
  const [fileName, setFileName] = useState("");
  const [importError, setImportError] = useState("");
  const errorRef = useRef<HTMLParagraphElement>(null);
  const dataset = useMemo(() => inspectDataset(csv), [csv]);
  const prepared = prepareDelegatedInput({serviceType,inputCsv:csv,delegation,cleanBeforeProcessing:!delegation && cleanFirst});
  const processingCsv = prepared.ok ? prepared.value.inputCsv : csv;
  const summaryInput = inspectSummaryInput(processingCsv, selectedColumns);
  function changeCsv(next: string) {
    setFileName("");
    setImportError("");
    const nextHeaders = Papa.parse<string[]>(next.slice(0, 65536), {
      delimiter: ",", skipEmptyLines: "greedy", preview: 1,
    }).data[0] ?? [];
    setCsv(next);
    setSelectedColumns((previous) => previous.filter((column) => nextHeaders.includes(column)));
  }
  const headers = Papa.parse<string[]>(processingCsv.slice(0, 65536), {
    delimiter: ",", skipEmptyLines: "greedy", preview: 1,
  }).data[0] ?? [];
  const [deadline, setDeadline] = useState(() =>
    localDate(initial?.deadlineAt ?? Date.now() + 86400000),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const snapshot = JSON.stringify({ title, budget, criteria, caseMode, cleanFirst, humanReview, csv, serviceType, selectedColumns, deadline, business, expansion, jsonDraft, delegateType, delegateColumns, delegateTargets, delegateCaseMode });
  const [baseline, setBaseline] = useState(snapshot);
  const dirty = snapshot !== baseline;
  const guard = useUnsavedMission(dirty);
  return (
    <form
      className="mission-form min-w-0 grid gap-5"
      autoComplete="off"
      onSubmit={async (event) => {
        event.preventDefault();
        if (readingFile) return;
        setError("");
        setBusy(true);
        try {
          const input = validateMission({
            title,
            serviceType,
            options: processingOptions,
            inputCsv: csv,
            maxBudgetYocto: nearToYocto(budget),
            acceptanceCriteria: criteria,
            deadlineAt: new Date(deadline).getTime(),
            requiresHumanReview: humanReview,
            delegation: ["csv_summary","csv_report","csv_period"].includes(serviceType) ? delegation : undefined,
            cleanBeforeProcessing: serviceType === "csv_summary" && !delegation && cleanFirst,
          });
          const afterSave = await onSave(input);
          await guard.saved();
          setBaseline(snapshot);
          afterSave?.();
        } catch (err) {
          setError(
            err instanceof ConvexError
              ? typeof err.data === "object" && err.data !== null && "message" in err.data ? String(err.data.message) : String(err.data)
              : err instanceof Error
                ? err.message
                : "Unable to save mission.",
          );
          requestAnimationFrame(() => errorRef.current?.focus());
        } finally {
          setBusy(false);
        }
      }}
    >
      <fieldset disabled={busy || readingFile} className="grid min-w-0 gap-5" aria-busy={busy || readingFile}>
      <p role="status" className="muted text-sm">{dirty ? "Unsaved changes. Save this private brief to keep your edits." : "No unsaved changes."} Nothing is autosaved in this browser.</p>
      <section className="form-section"><div className="form-section-heading"><span>01</span><div><h2>Define the mission</h2><p>Choose the work, its budget cap and deadline.</p></div></div>
      <label className="field">
        Mission title
        <Input
          name="title"
          type="text"
          maxLength={100}
          required
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Summarize weekly sales"
        />
      </label>
      <div className="form-field-pair">
        <label className="field">
          <span>Service template</span>
          <select
            className="control"
            aria-label="Service template"
            name="serviceType"
            value={serviceType}
            onChange={(e) => setServiceType(e.target.value as ServiceType)}
          >
            <option value="csv_summary">CSV summary statistics</option>
            <option value="csv_normalize">CSV column normalization</option>
            {SERVICE_TYPES.filter(s => s !== "csv_summary" && s !== "csv_normalize").map(s => <option key={s} value={s}>{SERVICE_LABELS[s]}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Maximum budget (testnet NEAR)</span>
          <Input
            name="budget"
            type="text"
            inputMode="decimal"
            required
            value={budget}
            onChange={(event) => setBudget(event.target.value)}
          />
          <span className="muted text-xs">
            Planning limit only. No deposit or payment.
          </span>
        </label>
      </div>
      <label className="field">
        Deadline (your local time)
        <Input
          name="deadline"
          type="datetime-local"
          required
          value={deadline}
          onChange={(event) => setDeadline(event.target.value)}
        />
        <span className="muted text-xs">Within the next 30 days.</span>
      </label>
      </section>
      <section className="form-section"><div className="form-section-heading"><span>02</span><div><h2>Bring your dataset</h2><p>Import a file or paste data. Review the source before configuring the work.</p></div></div>
      {!isJson && <ExcelImport onReading={setReadingFile} onImport={(value,name)=>{changeCsv(value);setFileName(name);}}/>}
      <div className="grid gap-3 min-w-0">
        <label className="field" htmlFor="csv-file">{isJson ? "Upload a JSON file" : "Upload a CSV file"}</label>
        <Input id="csv-file" type="file" accept={isJson?".json,application/json":".csv,text/csv"} disabled={busy || readingFile}
          aria-describedby={importError ? "csv-file-help csv-file-error" : "csv-file-help"}
          aria-invalid={!!importError || undefined}
          onChange={async (event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (!file) return;
            setReadingFile(true); setImportError("");
            try { let content:string;if(isJson){if(!/\.json$/i.test(file.name)||file.size>65536)throw new Error("Choose a JSON file up to 64 KiB.");content=new TextDecoder("utf-8",{fatal:true}).decode(await file.arrayBuffer());JSON.parse(content);}else content=await readCsvFile(file); changeCsv(content); setFileName(file.name); }
            catch (err) { setImportError(err instanceof Error ? err.message : "Could not read this file. Choose it again or paste the CSV below."); }
            finally { setReadingFile(false); }
          }} />
        <p id="csv-file-help" className="muted text-xs">One UTF-8 data file, up to 64 KiB. Or paste your data below. Your file is read locally; data is stored only when you save the private mission.</p>
        {readingFile && <p role="status" className="muted text-sm">Reading CSV…</p>}
        {fileName && <p role="status" className="text-sm break-all">Loaded {fileName} into the editor. Save the mission to keep it.</p>}
        {importError && <p id="csv-file-error" role="alert" className="text-sm text-red-800">{importError} Your existing dataset has been kept.</p>}
      </div>
      <label className="field">
        {isJson ? "JSON input" : "CSV dataset"}
        <textarea
          id="mission-dataset"
          aria-label={isJson?"JSON input":"CSV dataset"}
          aria-describedby="csv-dataset-help"
          className="control min-h-48 font-mono"
          disabled={busy || readingFile}
          value={csv}
          onChange={(event) => changeCsv(event.target.value)}
          required
          maxLength={65536}
          placeholder="product,units,price"
        />
        <span id="csv-dataset-help" className="muted text-xs">
          Header required. Maximum 64 KiB, 500 data rows, 32 columns. Do not
          upload sensitive personal data.
        </span>
      </label>
      <div className="flex flex-wrap gap-3"><Button
        type="button"
        variant="outline"
        className="w-fit"
        disabled={readingFile || busy}
        onClick={() => changeCsv(isJson ? (serviceType === "json_compare" ? JSON_SAMPLES.document : JSON_SAMPLES.records) : (serviceType === "csv_reconcile" || serviceType === "csv_join") ? RECONCILIATION_SAMPLE : SAMPLE_CSV)}
      >
        {isJson ? "Use synthetic sample JSON" : "Use synthetic sample CSV"}
      </Button>
      {csv && <Button type="button" variant="outline" disabled={busy || readingFile} onClick={() => changeCsv("")}>Clear dataset</Button>}</div>
      {!isJson && <DatasetPreview csv={csv} data={dataset} />}
      </section>
      <section className="form-section"><div className="form-section-heading"><span>03</span><div><h2>Configure processing</h2><p>Only your selected template and columns control the transformation.</p></div></div>
      <p className="service-description text-sm">{serviceType === "csv_summary" ? "Summary statistics keeps every data row and calculates count, missing values, minimum, maximum, sum and mean for your chosen numeric columns. Full result downloads unlock as JSON or CSV after confirmed settlement." : serviceType === "csv_normalize" ? "Column normalization trims surrounding spaces in selected columns and optionally lowercases them. Other cells and the row count are preserved. The full CSV download unlocks after confirmed settlement." : serviceType === "csv_validate" ? "Audit missing cells, repeated values and whitespace, with optional numeric checks. Findings are the report's useful result; they do not mean the service failed verification." : serviceType === "csv_reconcile" ? "Compare two files by an explicit unique key. Report unchanged, changed and unmatched records without guessing conversions. Counts are complete; examples show up to 25 differing keys, three changed fields per key and 80 characters per value." : serviceType !== "csv_report" ? "Configure explicit processing rules below. Results are independently verified and full JSON output unlocks after confirmed settlement." : "Compute a separate numeric summary for each exact group label. This produces real counts, missing values, totals and descriptive statistics, without changing the source."}</p>
      {!isJson && <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm">Columns to process</legend>
        <p className="muted mb-2 text-xs">
          {serviceType === "csv_summary" || serviceType === "csv_report" ? "Select numeric measures. The grouping column is configured separately." : serviceType === "csv_normalize" ? "Selected columns are trimmed; choose how to handle letter case." : serviceType === "csv_reconcile" ? "Select the shared value columns to compare, excluding the key." : serviceType === "csv_validate" ? "Select columns to audit; configure optional numeric checks below." : "Select columns in the desired order, then configure the explicit rules below."}
          {" "}These options are saved with the mission. Column names match the CSV header exactly.
        </p>
        <div className="flex flex-wrap gap-3 mb-2">
          {(serviceType === "csv_summary" || serviceType === "csv_report") && dataset.ok && dataset.value.numericColumns.length > 0 && <Button type="button" variant="outline" onClick={() => setSelectedColumns(dataset.value.numericColumns.filter(c => serviceType !== "csv_report" || c !== business.groupBy))}>Select numeric columns</Button>}
          {selectedColumns.length > 0 && <Button type="button" variant="outline" onClick={() => setSelectedColumns([])}>Clear column selection</Button>}
        </div>
        {serviceType === "csv_summary" && <div className="grid gap-2 text-sm" aria-label="Summary input requirements">
          <p className="muted text-xs">{STRICT_SUMMARY_INPUT} Numeric values must be finite, within ±1e12 and must not underflow to zero. This is numerical analysis, not financial accounting.</p>
          {summaryInput.ok && summaryInput.value.length > 0 && <div role="status" className="text-amber-900"><p>Save this draft to keep editing; an auction cannot start until these selected columns are corrected or deselected:</p><ul>{summaryInput.value.map(issue => <li key={issue.column}>{summaryIssueMessage(issue)}</li>)}</ul></div>}
        </div>}
        <div className="column-choices">{headers.length > 0 && headers.length <= 32 ? headers.map((header, i) => (
          <label key={`${i}:${header}`} className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="column" value={header}
              checked={selectedColumns.includes(header)}
              onChange={(e) => setSelectedColumns(e.target.checked
                ? [...selectedColumns, header]
                : selectedColumns.filter((column) => column !== header))} />
            {header}
          </label>
        )) : <p className="muted text-sm">Enter a CSV dataset to choose its columns.</p>}</div>
      </fieldset>}
      {isJson && <JsonWorkControls service={serviceType} value={jsonDraft} onChange={setJsonDraft}/>}
      <ExpansionControls service={serviceType} headers={headers} columns={selectedColumns} value={expansion} onChange={setExpansion}/>
      <BusinessControls serviceType={serviceType} headers={headers} columns={selectedColumns} value={business} onChange={setBusiness} onReading={setReadingFile} onReservedColumn={column => setSelectedColumns(previous => previous.filter(c => c !== column))}/>
      {serviceType === "csv_normalize" && <label className="field">
        Case handling
        <select name="caseMode" aria-label="Case handling" className="control"
          value={caseMode} onChange={(event) => setCaseMode(event.target.value as typeof caseMode)}>
          <option value="preserve">Preserve case</option>
          <option value="lowercase">Lowercase</option>
        </select>
      </label>}
      </section>
      <section className="form-section"><div className="form-section-heading"><span>04</span><div><h2>Set the acceptance rules</h2><p>Choose automatic template checks or a final human review.</p></div></div>
      <label className="field">
        Acceptance criteria
        <textarea
          className="control min-h-24"
          name="acceptanceCriteria"
          maxLength={1000}
          required
          value={criteria}
          onChange={(event) => setCriteria(event.target.value)}
        />
        <span className="muted text-xs">
          Human review notes. Processing uses the saved template options; these notes cannot change execution or payment rules.
        </span>
      </label>
      {error && (
        <p ref={errorRef} tabIndex={-1} role="alert" className="text-sm text-red-800">
          {error}
        </p>
      )}
      {["csv_summary", "csv_report", "csv_period"].includes(serviceType) && (
        <fieldset className="grid gap-3">
          <legend>Hire a specialist first</legend>
          <label className="field">Specialist task
            <select aria-label="Specialist task" className="control" value={delegateType} onChange={event => {
              setDelegateType(event.target.value);
              if (event.target.value) setCleanFirst(false);
            }}>
              <option value="">No specialist</option>
              <option value="csv_normalize">Normalize text</option>
              <option value="csv_dedupe">Remove exact duplicates</option>
              <option value="csv_map">Select and rename columns</option>
            </select>
          </label>
          {delegateType && <>
            <label className="field">Specialist columns
              <textarea className="control" value={delegateColumns} onChange={event => setDelegateColumns(event.target.value)} maxLength={4000} />
              <span className="muted text-xs">One exact source column per line. Dedupe uses these as a compound key. Configure the main task using the resulting column names.</span>
            </label>
            {delegateType === "csv_normalize" && (
              <label className="field">Specialist case handling
                <select className="control" value={delegateCaseMode} onChange={event => setDelegateCaseMode(event.target.value === "lowercase" ? "lowercase" : "preserve")}>
                  <option value="preserve">Preserve case</option>
                  <option value="lowercase">Lowercase</option>
                </select>
              </label>
            )}
            {delegateType === "csv_map" && (
              <label className="field">Specialist output names
                <textarea className="control" value={delegateTargets} onChange={event => setDelegateTargets(event.target.value)} maxLength={4000} />
                <span className="muted text-xs">One name per selected column. Include all columns needed by the main task.</span>
              </label>
            )}
            <p className="muted text-sm">One specialist is hired within the main award. Its independently verified output becomes the main task input. Both required payments must confirm before full delivery.</p>
          </>}
        </fieldset>
      )}
      <div className="review-options grid gap-5 text-sm">
        {serviceType === "csv_summary" && !delegateType && <label className="flex items-start gap-3"><input type="checkbox" name="cleanBeforeProcessing" checked={cleanFirst} onChange={(event) => setCleanFirst(event.target.checked)} className="mt-1 shrink-0" /><span>Clean before analysis<span className="muted block text-xs mt-1">Hire one cleaning subcontractor within the awarded budget. Its verified CSV becomes the summary input.</span></span></label>}
        <label className="flex items-start gap-3"><input type="checkbox" name="requiresHumanReview" checked={humanReview} onChange={(event) => setHumanReview(event.target.checked)} className="mt-1 shrink-0" /><span>Require human review of acceptance notes<span className="muted block text-xs mt-1">Automatic verification covers the selected template and columns. Extra subjective requirements need your recorded decision before payment.</span></span></label>
      </div>
      </section>
      <div className="form-submit"><p>Saving creates a private brief. It does not open an auction or send funds.</p><div className="form-submit-actions"><Button type="submit" className="w-fit" disabled={busy || readingFile}>
        {busy ? "Saving…" : initial ? "Save changes" : "Create private mission"}
      </Button>{onCancel && <Button type="button" variant="outline" disabled={busy || readingFile} onClick={async () => { if (await guard.discard()) onCancel(); }}>Cancel editing</Button>}</div></div>
      </fieldset>
    </form>
  );
}
