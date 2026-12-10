export type TreasuryKind="revenue"|"expense";
export type TreasuryEntry=Readonly<{id:string;kind:TreasuryKind;amountCents:number;currency:string;occurredAt:string;description?:string}>;
export function createTreasuryEntry(input:TreasuryEntry):TreasuryEntry{
  if(!input.id.trim())throw new Error("Treasury entry id is required.");\n  if(input.kind!=="revenue"&&input.kind!=="expense")throw new Error("Treasury entry kind is invalid.");
  if(!Number.isSafeInteger(input.amountCents)||input.amountCents<0)throw new Error("Amount must be a non-negative safe integer in cents.");
  if(!/^[A-Z]{3}$/.test(input.currency))throw new Error("Currency must be a three-letter uppercase code.");
  if(!Number.isFinite(Date.parse(input.occurredAt)))throw new Error("Treasury entry date is invalid.");
  if(input.description&&input.description.length>500)throw new Error("Description exceeds 500 characters.");
  return {...input};
}
export function summarizeTreasury(entries:readonly TreasuryEntry[]){
  const errors:string[]=[];const currencies=[...new Set(entries.map(x=>x.currency))];if(currencies.length>1)errors.push("Mixed currencies cannot be totalled without an explicit exchange rate.");
  for(const entry of entries){if(!Number.isSafeInteger(entry.amountCents)||entry.amountCents<0)errors.push(`Invalid amount for entry ${entry.id}.`);if(entry.kind!=="revenue"&&entry.kind!=="expense")errors.push(`Invalid kind for entry ${entry.id}.`);if(!Number.isFinite(Date.parse(entry.occurredAt)))errors.push(`Invalid date for entry ${entry.id}.`);}
  const currency=currencies[0]??"BRL",revenueCents=entries.filter(x=>x.kind==="revenue"&&x.currency===currency).reduce((n,x)=>n+x.amountCents,0),expenseCents=entries.filter(x=>x.kind==="expense"&&x.currency===currency).reduce((n,x)=>n+x.amountCents,0);
  return {currency,revenueCents,expenseCents,balanceCents:revenueCents-expenseCents,entryCount:entries.length,errors};
}
export function evaluateBudgetThreshold(input:{spentCents:number;limitCents:number;warningPercent?:number}){
  const warningPercent=input.warningPercent??80;if(!Number.isSafeInteger(input.spentCents)||input.spentCents<0||!Number.isSafeInteger(input.limitCents)||input.limitCents<0||!Number.isFinite(warningPercent)||warningPercent<0||warningPercent>100)throw new Error("Budget threshold inputs are invalid.");
  const status=input.spentCents>=input.limitCents?"exceeded":input.limitCents>0&&input.spentCents/input.limitCents*100>=warningPercent?"warning":"ok";
  return {status,spentCents:input.spentCents,limitCents:input.limitCents,remainingCents:input.limitCents-input.spentCents,usagePercent:input.limitCents?input.spentCents/input.limitCents*100:input.spentCents?Infinity:0};
}