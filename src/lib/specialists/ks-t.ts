export type TechnologyCandidate = Readonly<{id:string;name:string;compatibility:number;licenseClarity:number;maintenance:number;security:number;platformFit:number;costMonthlyCents:number;evidence:readonly string[]}>;
export type TechnologyEvaluation = Readonly<{id:string;name:string;score:number;monthlyCostCents:number;confidence:"high"|"medium"|"low";criteria:Readonly<Record<string,number>>;errors:readonly string[]}>;
export function evaluateTechnology(item:TechnologyCandidate):TechnologyEvaluation {
  const errors:string[]=[];
  if(!item.id.trim()||!item.name.trim()) errors.push("Technology identity is required.");
  for(const key of ["compatibility","licenseClarity","maintenance","security","platformFit"] as const) if(!Number.isFinite(item[key])||item[key]<0||item[key]>5) errors.push(`${key} must be between 0 and 5.`);
  if(!Number.isSafeInteger(item.costMonthlyCents)||item.costMonthlyCents<0) errors.push("Monthly cost must be a non-negative integer in cents.");
  const criteria={compatibility:item.compatibility,licenseClarity:item.licenseClarity,maintenance:item.maintenance,security:item.security,platformFit:item.platformFit};
  const score=Math.round((Object.values(criteria).reduce((a,b)=>a+b,0)/25)*100);
  const evidence=item.evidence.filter(x=>x.trim()).length;
  const confidence:TechnologyEvaluation["confidence"]=evidence>=2&&item.licenseClarity>=3&&item.security>=3?"high":evidence===0||item.licenseClarity===0||item.security===0?"low":"medium";
  return {id:item.id,name:item.name,score,monthlyCostCents:item.costMonthlyCents,confidence,criteria,errors};
}
export function rankTechnologyCandidates(items:readonly TechnologyCandidate[]) {
  return items.map(evaluateTechnology).sort((a,b)=>b.score-a.score||a.monthlyCostCents-b.monthlyCostCents||a.id.localeCompare(b.id));
}
export function buildTechnologyReport(items:readonly TechnologyCandidate[]) {
  const candidates=rankTechnologyCandidates(items);
  return {generatedAt:null,candidateCount:candidates.length,candidates,requiresOwnerApproval:true,notice:"Avaliação técnica não equivale a aprovação, instalação ou integração."};
}