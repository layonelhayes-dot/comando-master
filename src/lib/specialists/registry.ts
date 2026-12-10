import type { SpecialistDescriptor, SpecialistId } from "./contracts";
import { validateSpecialistDescriptor } from "./contracts";

const catalog: SpecialistDescriptor[] = [
  {id:"ks-bt",name:"KSI Bot Tester",description:"Planejamento, validação e evidências de testes.",version:"1.0.0",status:"implemented",cost:"free",requiresOwnerApproval:true,permissions:["project:read","tests:run"],capabilities:["test-planning","result-analysis"]},
  {id:"ks-t",name:"KSI Transformium",description:"Avaliação técnica, econômica, de licença e segurança de tecnologias.",version:"1.0.0",status:"implemented",cost:"free",requiresOwnerApproval:true,permissions:["network:read","project:read"],capabilities:["technology-evaluation","compatibility-scoring"]},
  {id:"ks-3d",name:"KSI 3D Generative Engine",description:"Geometria procedural offline e exportação OBJ/ASCII STL.",version:"1.0.0",status:"implemented",cost:"free",requiresOwnerApproval:true,permissions:["assets:write"],capabilities:["procedural-mesh","obj-export","stl-export"]},
  {id:"ks-s",name:"KSI Sentinel",description:"Normalização de evidências e relatórios de postura de segurança.",version:"1.0.0",status:"implemented",cost:"free",requiresOwnerApproval:true,permissions:["security:inspect","project:read"],capabilities:["security-evidence","secret-redaction"]},
  {id:"ks-v",name:"KSI Vault",description:"Manifestos SHA-256, verificação de integridade e pré-validação de restauração.",version:"1.0.0",status:"implemented",cost:"free",requiresOwnerApproval:true,permissions:["project:read","assets:write"],capabilities:["integrity-manifest","restore-preflight"]},
  {id:"ks-i",name:"KSI Intelligence",description:"Agregação determinística de métricas operacionais.",version:"1.0.0",status:"implemented",cost:"free",requiresOwnerApproval:true,permissions:["project:read"],capabilities:["metrics","bottleneck-analysis"]},
  {id:"ks-n",name:"KSI Nexus",description:"Governança de integrações, endpoints e políticas de retry.",version:"1.0.0",status:"implemented",cost:"free",requiresOwnerApproval:true,permissions:["network:read","network:write"],capabilities:["integration-catalog","endpoint-policy","resilience"]},
  {id:"ks-ts",name:"KSI Treasury",description:"Registro local de receitas, despesas e limites orçamentários.",version:"1.0.0",status:"implemented",cost:"free",requiresOwnerApproval:true,permissions:["finance:read","finance:write"],capabilities:["ledger","budget-analysis"]},
];
export const SPECIALIST_CATALOG: readonly SpecialistDescriptor[] = Object.freeze(catalog.map(item=>Object.freeze({...item,permissions:Object.freeze([...item.permissions]),capabilities:Object.freeze([...item.capabilities])})));
export function getSpecialist(id: SpecialistId): SpecialistDescriptor | null {return SPECIALIST_CATALOG.find(item => item.id === id) ?? null;}
export { validateSpecialistDescriptor };