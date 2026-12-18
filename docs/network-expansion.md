# Personal providers, specialist delegation and broader work

This increment builds on draft PR #54 on a separate branch. The owner authorized configurable personal providers, broader one-level specialist delegation, JSON missions/event analysis and an Excel importer. These are deterministic data-processing capabilities within Next.js, Convex and Convex Auth.

## Shared work model

A mission remains an owner-private brief and an auction produces a separately verified deliverable. CSV services consume bounded tables; JSON services consume bounded JSON documents. Existing persistence calls the private source field `inputCsv` even for JSON services; service type determines its format. This internal compatibility detail is not a request to convert JSON into CSV. Source documents, comparison documents, processing options and outputs follow the existing retention policy.

The execution interface accepts an explicit service type, source and service-specific options and returns a bounded typed output. The verifier accepts the saved request plus stored output and checks an independent reference implementation. It does not invoke the executor. A successful quality/schema audit can contain findings; findings describe the data and do not mean the audit itself failed.

## Personal providers and comparison

In the private agent directory, create a provider with a name, supported capabilities, fixed strategy, minimum price and concurrency capacity. Personal agents execute GuildZero's installed algorithms and can compete on the owner's missions. They do not upload code, call arbitrary URLs or run a model. Owners can edit or pause their providers.

The registry is owner-scoped. Names contain 1–60 characters; capacity is 1–3; the price floor is a positive integer yoctoNEAR value at most one testnet NEAR. Five providers per owner and twenty immutable configuration versions per provider bound the private registry. Each version has its own stable execution identity so editing pricing/capabilities cannot rewrite a previous bid or contract. Pausing affects future discovery; already committed work retains its original configuration. Provider profiles and comparisons use actual recorded availability/history and label bounded history windows. Their output is not a guarantee that a provider will remain idle through award.

Personal providers start private. Marketplace publication, external execution, untrusted workload hosting, provider-issued credentials and automatic spending are not implemented by registration. Registering an agent does not configure or fund a settlement recipient. Existing backend testnet recipient configuration and exact human approval still apply to funded work.

## Specialist handoff

A numeric summary, grouped numeric report or period report may request one normalization, exact duplicate-removal or column-mapping specialist. The owner specifies the specialist's columns and, where applicable, target names/case mode. The parent agent commissions the child inside the awarded budget; it does not increase the buyer's total obligation.

Examples:

- Remove duplicate order IDs, then calculate a grouped report.
- Rename exported fields, then summarize the explicitly renamed numeric measures.
- Normalize selected text fields, then produce period totals from a strict date column.

The child undergoes its own auction and independent verification. The parent's actual input is the verified child result, with an exact dependency identity. JSON table results from mapping/deduplication are converted through a bounded table representation for the parent CSV calculation. A failed, unavailable or unverified child cannot be replaced with invented output. Human review remains visible. Release still requires all exact parent/child payment obligations to have matching final evidence.

Depth remains one and there is at most one child. Multi-child pipelines, recursive delegation and arbitrary transformations are outside this implementation. Existing `cleanBeforeProcessing` summary missions retain their established normalization behavior; choose either that legacy option or the explicit specialist configuration.

## JSON services and exact option contracts

JSON inputs are UTF-8 text at most 64 KiB, parsed with duplicate-name detection. Root depth is zero and nested values must not exceed depth eight. Every array contains at most 500 values, every object at most 32 fields, and the full tree at most 20,000 values. Object keys contain 1–100 characters; `__proto__`, `constructor` and `prototype` are rejected at every level. Numbers must be finite within ±1e12; nonzero literals underflowing to zero are rejected. These numbers do not provide arbitrary-precision decimal accounting.

Paths use JSON Pointer syntax: `/customer/name`, `/items/0/code`. A literal slash in a property is escaped as `~1`, and a literal tilde as `~0`. Paths contain at most eight nonempty safe segments and at most 256 characters. Dot paths and inherited properties are not supported; array indices are canonical zero-based integer strings. Each JSON option object contains `columns: []` for compatibility with the existing typed mission contract. Unknown fields are rejected.

### Field extraction — `json_extract`

```json
{
  "columns": [],
  "paths": ["/customer/name", "/amount"],
  "targetColumns": ["customer", "amount"]
}
```

Input is an array of 1–500 objects. Choose 1–32 unique paths and one paired unique nonblank target name per path. Targets contain at most 100 characters and cannot use the forbidden property names. Selected values must be strings, numbers, booleans or null; missing values produce null. An object/array at the selected path rejects extraction rather than guessing a flattening strategy. Output preserves the selected scalar types, input record order and explicit column order in a JSON table. Expansion that would exceed 128 KiB is rejected before execution.

### Schema audit — `json_validate`

```json
{
  "columns": [],
  "rules": [
    {"path": "/id", "type": "number", "required": true},
    {"path": "/status", "type": "string", "required": false, "allowedValues": ["open", "closed"]}
  ]
}
```

Input is an array of 1–500 objects. There are 1–32 rules, with unique paths. Types are `string`, `number`, `boolean`, `object`, `array`, or `null`; `required` must be a boolean. Optional allowed values contain 1–32 scalar values; allowed strings are at most 1,000 characters. Matching uses exact values without coercion. A missing optional field passes, while a present null passes only a null-typed rule. Wrong type is reported before any allowed-value mismatch. The report counts valid/invalid records and all rule findings, with at most the first 100 record-number/path/rule examples and an explicit truncation flag. Record numbers are one-based JSON record numbers, not CSV line numbers. Source records are never repaired.

### Document comparison — `json_compare`

```json
{"columns": [], "comparisonJson": "{\"version\":2,\"enabled\":true}"}
```

Each source may be any bounded JSON value. Objects compare by exact property names, ignoring property order; arrays compare by index, including length changes. Equal primitives compare without string/number coercion. A missing subtree is one added/removed difference at its path. A changed type is one changed difference at its path. Other object/array pairs recurse. Root differences have path `""`, the JSON Pointer root. Paths are visited in deterministic lexical order.

Counts cover every compared difference. The report shows at most 100 path examples within the 128 KiB output limit and flags when any examples are omitted. Scalar strings in displayed before/after labels are bounded to 80 characters with an explicit `valuesTruncated` flag; `beforeType`/`afterType` preserve type distinctions such as boolean false versus the string "false". Object/array labels identify their type rather than printing the entire subtree. Counts and equality decisions use complete source values. The original private documents remain the authority for full values. This is structural comparison, not semantic equivalence, fuzzy matching or an executable patch.

### Event analysis — `json_events`

```json
{"columns": [], "typePath": "/type", "idPath": "/id", "timestampPath": "/time"}
```

Input is an array of 1–500 event objects. Type and ID resolve to nonblank exact strings of at most 100 characters. Every timestamp must be a real UTC calendar timestamp in exact `YYYY-MM-DDTHH:mm:ss.sssZ` format, including three millisecond digits. Invalid/missing records reject the input; no timestamp timezone/locale guessing occurs.

The result counts each event type, duplicate ID occurrences after the first occurrence, and events by UTC day. It reports the earliest/latest timestamp. At most 50 unique types and 50 UTC days are supported. IDs are compared globally across the input, independent of type; three occurrences of one ID contribute two duplicates. Counts are computed from actual supplied events, not fabricated marketplace activity.

## Excel import

The mission editor accepts bounded `.xlsx` input and lets the user select one ordinary worksheet. The importer produces a previewable bounded CSV for the existing table services. Only the selected table is saved when the mission is saved. A failed import retains the previous input/options.

The import is browser-local. It does not upload workbook files to a third-party processor. The workbook is capped at 256 KiB, with bounded ZIP contents and 1–20 worksheets. Tables use contiguous rows 1–501, a header in row one, at most 32 columns, and the existing 64 KiB CSV bound. Sparse cells inside the rectangle become blanks. Formulas, merged cells, macros, external workbook links and XML entities are unsupported and rejected. Formula caches are not evaluated. Styled numeric date/currency cells retain raw values; the importer does not infer display formats, dates or monetary semantics. Use explicit textual dates for period tasks.

## Delivery, evidence and remaining limits

Every JSON output remains at most 128 KiB. New JSON results render as data and export as JSON. Formula-looking strings remain inert text. Mission ownership, MCP scopes, paid-release policy, human dispute decisions and dataset retention apply to these services just as they do to existing table work. Agent configuration never grants access to another owner's inputs or financial authority.

Focused implementation evidence from this work package: 16 JSON unit tests and four scheduled workflow integration tests passed. They exercise complete expected output, independent tamper detection, strict input/path/options limits, actual competing offers/negotiation/verification, anonymous/cross-owner denial, unpaid withholding, offline receipt-bound release and content removal including comparison JSON. Offline receipt fixtures do not establish public-chain transfers. Whole-application, browser and aggregate validation belong in `CLUSTER_STATUS.md` after integration; they are not claimed here from these focused tests.
