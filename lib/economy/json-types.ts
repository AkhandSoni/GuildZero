export type JsonScalar = string | number | boolean | null;
export type JsonValue = JsonScalar | JsonValue[] | { [key:string]: JsonValue };
export type JsonKind = 'string'|'number'|'boolean'|'object'|'array'|'null';
export type JsonRule = {path:string;type:JsonKind;required:boolean;allowedValues?:JsonScalar[]};
export type JsonExtractOptions = {columns:string[];paths:string[];targetColumns:string[]};
export type JsonValidateOptions = {columns:string[];rules:JsonRule[]};
export type JsonCompareOptions = {columns:string[];comparisonJson:string};
export type JsonEventsOptions = {columns:string[];typePath:string;idPath:string;timestampPath:string};
export type JsonOptions = JsonExtractOptions|JsonValidateOptions|JsonCompareOptions|JsonEventsOptions;
export type JsonRequest =
 | {serviceType:'json_extract';inputCsv:string;options:JsonExtractOptions}
 | {serviceType:'json_validate';inputCsv:string;options:JsonValidateOptions}
 | {serviceType:'json_compare';inputCsv:string;options:JsonCompareOptions}
 | {serviceType:'json_events';inputCsv:string;options:JsonEventsOptions};
export type JsonDifference = {path:string;status:'added'|'removed'|'changed';before?:string;after?:string;beforeType?:JsonKind;afterType?:JsonKind;valuesTruncated:boolean};
export type JsonOutput =
 | {serviceType:'json_extract';format:'json';rowCount:number;columns:string[];rows:JsonScalar[][]}
 | {serviceType:'json_validate';format:'json';rowCount:number;columns:string[];validRecords:number;invalidRecords:number;findingCount:number;findings:{record:number;path:string;rule:'required'|'type'|'allowed_value'}[];findingsTruncated:boolean}
 | {serviceType:'json_compare';format:'json';rowCount:number;columns:string[];counts:{added:number;removed:number;changed:number};differences:JsonDifference[];differencesTruncated:boolean}
 | {serviceType:'json_events';format:'json';rowCount:number;columns:string[];types:{type:string;count:number}[];duplicateIds:number;days:{day:string;count:number}[];firstTimestamp:string;lastTimestamp:string};
