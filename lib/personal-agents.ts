import { SERVICE_TYPES, type ServiceType } from './services';
export const MAX_PERSONAL_AGENTS = 5;
export const MAX_AGENT_VERSIONS = 20;
export type PersonalAgentConfiguration = {name:string;capabilities:ServiceType[];strategy:'aggressive'|'balanced'|'conservative';reservePriceYocto:string;capacity:number};
export function validatePersonalAgent(value: PersonalAgentConfiguration): PersonalAgentConfiguration {
 const name=value.name.trim();
 if(!name||name.length>60)throw Error('Name must contain 1–60 characters.');
 if(!Array.isArray(value.capabilities)||!value.capabilities.length||value.capabilities.length>SERVICE_TYPES.length||new Set(value.capabilities).size!==value.capabilities.length||value.capabilities.some(c=>!SERVICE_TYPES.includes(c)))throw Error('Choose unique supported capabilities.');
 if(!['aggressive','balanced','conservative'].includes(value.strategy))throw Error('Choose a supported bidding strategy.');
 if(!Number.isInteger(value.capacity)||value.capacity<1||value.capacity>3)throw Error('Capacity must be 1–3.');
 if(!/^[1-9]\d{0,24}$/.test(value.reservePriceYocto)||BigInt(value.reservePriceYocto)>10n**24n)throw Error('Minimum price must be positive and at most one testnet NEAR.');
 return {...value,name,capabilities:[...value.capabilities]};
}
export function personalIdentity(id:string,revision:number){return `pa-${id}-v${revision}`;}
