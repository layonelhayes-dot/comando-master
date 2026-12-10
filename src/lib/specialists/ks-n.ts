import type { SpecialistPermission } from "./contracts";
export function validateIntegrationEndpoint(input:string){
  try{
    const url=new URL(input),host=url.hostname.toLowerCase().replace(/^\[|\]$/g,"");
    if(url.protocol!=="https:")return {valid:false,reason:"Only HTTPS endpoints are allowed."};
    if(url.username||url.password)return {valid:false,reason:"Credentials must not be embedded in endpoint URLs."};
    if(!host||host==="localhost"||host.endsWith(".localhost")||host.endsWith(".local")||host.endsWith(".internal"))return {valid:false,reason:"Local and internal hosts are not allowed."};
    if(host==="::1"||host.startsWith("fc")||host.startsWith("fd")||host.startsWith("fe80:")||host.startsWith("::ffff:"))return {valid:false,reason:"Private or link-local IP addresses are not allowed."};
    const octets=host.split(".").map(Number);
    if(octets.length===4&&octets.every(n=>Number.isInteger(n)&&n>=0&&n<=255)){const a=octets[0]!,b=octets[1]!;if(a===0||a===10||a===127||a>=224||a===169&&b===254||a===172&&b>=16&&b<=31||a===192&&(b===168||b===0||b===2)||a===100&&b>=64&&b<=127||a===198&&(b===18||b===19||b===51)||a===203&&b===0)return {valid:false,reason:"Private, loopback, or link-local IP addresses are not allowed."};}
    return {valid:true,normalized:url.toString(),reason:null};
  }catch{return {valid:false,reason:"Endpoint URL is invalid."};}
}
export function calculateRetryDelay(attempt:number,baseMs=500,maxMs=30000){
  if(!Number.isInteger(attempt)||attempt<0)throw new Error("Retry attempt must be a non-negative integer.");
  if(!Number.isFinite(baseMs)||baseMs<1||!Number.isFinite(maxMs)||maxMs<baseMs)throw new Error("Retry bounds are invalid.");
  return Math.min(maxMs,baseMs*2**Math.min(attempt,30));
}
export function canInvokeIntegration(integration:{requiredPermissions:readonly SpecialistPermission[];requiresOwnerApproval:boolean},context:{grantedPermissions:readonly SpecialistPermission[];ownerApproved:boolean}){
  return integration.requiredPermissions.every(permission=>context.grantedPermissions.includes(permission))&&(!integration.requiresOwnerApproval||context.ownerApproved);
}