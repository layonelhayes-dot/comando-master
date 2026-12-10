export type SecuritySeverity="critical"|"high"|"medium"|"low"|"info";
export type SecurityFinding=Readonly<{id:string;source:string;severity:SecuritySeverity;message:string;evidence?:string}>;
export type SecurityEvidence=Readonly<{id:string;source:string;status:"inspected"|"executed"|"not-run";summary:string}>;
const SECRET_PATTERNS=[/gh[pousr]_[A-Za-z0-9]{12,}/g,/nvapi-[A-Za-z0-9_-]{12,}/g,/sk-[A-Za-z0-9_-]{12,}/g,/AIza[0-9A-Za-z_-]{20,}/g,/Bearer\s+[A-Za-z0-9._~+/-]{12,}/gi,/((?:api[_-]?key|secret|token|password)\s*[:=]\s*)[^\s,;]+/gi];
export function redactSecurityText(value:string):string {let safe=value;for(const pattern of SECRET_PATTERNS)safe=safe.replace(pattern,(match,prefix)=>typeof prefix==="string"?prefix+"[REDACTED]":"[REDACTED]");return safe.slice(0,4000);}
export function normalizeSecurityFindings(items:readonly SecurityFinding[]) {
  const seen=new Set<string>();const result:{id:string;source:string;severity:SecuritySeverity;message:string;evidence?:string}[]=[];
  for(const item of items){const message=redactSecurityText(item.message),evidence=item.evidence?redactSecurityText(item.evidence):undefined;const key=[item.source,item.severity,message].join("|");if(seen.has(key))continue;seen.add(key);result.push({id:item.id,source:item.source,severity:item.severity,message,...(evidence?{evidence}:{})});}
  return result;
}
export function inspectSecurityEvidence(items:readonly SecurityEvidence[]) {
  const safe=items.map(item=>({...item,summary:redactSecurityText(item.summary)}));
  return {items:safe,scannersExecuted:safe.filter(x=>x.status==="executed").length};
}
export function buildSecurityReport(evidence:ReturnType<typeof inspectSecurityEvidence>,findings:readonly SecurityFinding[]=[]){
  const normalized=normalizeSecurityFindings(findings);
  return {status:evidence.scannersExecuted>0?"evidence-collected":"partial",evidenceCount:evidence.items.length,scannersExecuted:evidence.scannersExecuted,findings:normalized,criticalCount:normalized.filter(x=>x.severity==="critical").length,highCount:normalized.filter(x=>x.severity==="high").length,notice:"Relatório limitado às evidências fornecidas; não afirma que scanners não executados foram executados."};
}