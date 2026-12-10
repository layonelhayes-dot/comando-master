export type OperationalEvent=Readonly<{id:string;component:string;operation:string;durationMs:number;success:boolean;occurredAt:string}>;
function validate(events:readonly OperationalEvent[]){const errors:string[]=[];for(const e of events){if(!e.id.trim()||!e.component.trim()||!e.operation.trim())errors.push("Event identity is required.");if(!Number.isFinite(e.durationMs)||e.durationMs<0)errors.push("Event duration must be non-negative.");if(!Number.isFinite(Date.parse(e.occurredAt)))errors.push("Event timestamp is invalid.");}return errors;}
export function aggregateOperationalMetrics(events:readonly OperationalEvent[]){
  const errors=validate(events),valid=events.filter(e=>Number.isFinite(e.durationMs)&&e.durationMs>=0&&Number.isFinite(Date.parse(e.occurredAt)));
  const successCount=valid.filter(e=>e.success).length,failureCount=valid.length-successCount;
  return {eventCount:valid.length,successCount,failureCount,successRate:valid.length?successCount/valid.length:0,averageDurationMs:valid.length?valid.reduce((n,e)=>n+e.durationMs,0)/valid.length:0,errors};
}
export function detectOperationalBottlenecks(events:readonly OperationalEvent[]){
  const groups=new Map<string,OperationalEvent[]>();for(const event of events){if(!Number.isFinite(event.durationMs)||event.durationMs<0)continue;groups.set(event.component,[...(groups.get(event.component)??[]),event]);}
  return [...groups].map(([component,items])=>({component,eventCount:items.length,averageDurationMs:items.reduce((n,e)=>n+e.durationMs,0)/items.length,failureRate:items.filter(e=>!e.success).length/items.length})).filter(x=>x.averageDurationMs>=5000||x.failureRate>0).sort((a,b)=>b.failureRate-a.failureRate||b.averageDurationMs-a.averageDurationMs);
}
export function buildIntelligenceReport(events:readonly OperationalEvent[]){
  return {metrics:aggregateOperationalMetrics(events),bottlenecks:detectOperationalBottlenecks(events),predictiveClaims:[],readOnly:true};
}