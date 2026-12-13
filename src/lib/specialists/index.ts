import { SPECIALIST_CATALOG, getSpecialist } from "./registry";
import type { SpecialistId } from "./contracts";
import { validateKsiBuildRequest } from "../ks-c/builds";
import { validateKsiAppManifest } from "../ks-c/app-manifest";
import { createKsiSourceProjectPlan } from "../ks-c/intake";
import * as KSBt from "./ks-bt";
import { createIsolatedRunnerPlan, evaluateDeliveryGate, validateIsolatedRunnerResult } from "./ks-bt-runner";
import * as KST from "./ks-t";
import * as KS3D from "./ks-3d";
import * as KSS from "./ks-s";
import * as KSV from "./ks-v";
import * as KSI from "./ks-i";
import * as KSN from "./ks-n";
import * as KSTs from "./ks-ts";
import * as KSP from "./ks-p";
import * as KPSim from "./ks-p-simulation";
import * as KSPResponse from "./ks-p-response";
import * as KSPQueue from "./ks-p-queue";
import * as KSPCorrelation from "./ks-p-correlation";
import * as KSPTimeline from "./ks-p-timeline";
import * as KSPReport from "./ks-p-report";
import * as KSPReportTrust from "./ks-p-report-trust";
import * as KSPAttestation from "./ks-p-runtime-attestation";
export { SPECIALIST_CATALOG, getSpecialist } from "./registry";
export { validateSpecialistDescriptor } from "./contracts";
export type { SpecialistDescriptor, SpecialistId, SpecialistPermission, SpecialistResult } from "./contracts";
export * from "./ks-bt";
export * from "./ks-bt-runner";
export * from "./ks-bt-jobs";
export * from "./ks-t";
export * from "./ks-3d";
export * from "./ks-s";
export * from "./ks-v";
export * from "./ks-i";
export * from "./ks-n";
export * from "./ks-ts";
export * from "./ks-p";
export * from "./ks-p-authorization";
export * from "./ks-p-evidence";
export * from "./ks-p-simulation";
export * from "./ks-p-response";
export * from "./ks-p-queue";
export * from "./ks-p-correlation";
export * from "./ks-p-timeline";
export * from "./ks-p-report";
export * from "./ks-p-report-trust";
export * from "./ks-p-runtime-attestation";
export * from "./ks-db";
export * from "./ks-f";
export function listStingerSpecialists(){return SPECIALIST_CATALOG;}
export function getStingerSpecialist(id:SpecialistId){return getSpecialist(id);}
type LocalOperationResult = Readonly<{ok:true;data:unknown}|{ok:false;error:string}>;
const MAX_SPECIALIST_INPUT_BYTES = 16 * 1024 * 1024;
const MAX_SPECIALIST_ARRAY_ITEMS = 1_000;
function inputRecord(input:unknown):Record<string,unknown>{
  if(!input||typeof input!=="object"||Array.isArray(input)) throw new Error("Specialist input must be an object.");
  let serialized:string;
  try { serialized = JSON.stringify(input); } catch { throw new Error("Specialist input must be serializable JSON."); }
  if(new TextEncoder().encode(serialized).byteLength > MAX_SPECIALIST_INPUT_BYTES) throw new Error("Specialist input exceeds the 16 MiB safety limit.");
  return input as Record<string,unknown>;
}
function requiredArray<T>(value:unknown,label:string):T[]{
  if(!Array.isArray(value)) throw new Error(`${label} must be an array.`);
  if(value.length > MAX_SPECIALIST_ARRAY_ITEMS) throw new Error(`${label} exceeds the ${MAX_SPECIALIST_ARRAY_ITEMS}-item safety limit.`);
  return value as T[];
}
/** Executes deterministic local-only specialist operations. It never performs network, shell, filesystem, payment, deployment, or repository writes. */
export async function invokeSpecialistLocalOperation(id:SpecialistId,operation:string,input:unknown):Promise<LocalOperationResult>{
  try{
    const descriptor = getSpecialist(id);
    if(!descriptor) throw new Error("Unknown specialist.");
    if(descriptor.status === "development-only") throw new Error(`${id.toUpperCase()} está em desenvolvimento e permanece desativado até a liberação explícita de recursos e infraestrutura.`);
    const data=inputRecord(input); let result:unknown;
    switch(id){
      case "ks-c":
        if(operation==="validate-build-request")result=validateKsiBuildRequest(data.request as Parameters<typeof validateKsiBuildRequest>[0]);
        else if(operation==="validate-app-manifest")result={valid:validateKsiAppManifest(data.manifest)};
        else if(operation==="create-source-project-plan")result=createKsiSourceProjectPlan(data.request as Parameters<typeof createKsiSourceProjectPlan>[0],requiredArray<string>(data.sourcePaths,"sourcePaths"));
        else throw new Error("Unsupported KS-C operation."); break;
      case "ks-bt":
        if(operation==="create-runner-plan")result=createIsolatedRunnerPlan({repository:data.repository,headSha:data.headSha,paths:requiredArray<string>(data.paths,"paths")});
        else if(operation==="validate-runner-result")result=validateIsolatedRunnerResult(data.result,{repository:String(data.repository??""),headSha:String(data.headSha??"")});
        else if(operation==="evaluate-delivery-gate")result=evaluateDeliveryGate(data);
        else if(operation==="create-test-plan")result=KSBt.createTestPlan(String(data.name??""),requiredArray<KSBt.TestCase>(data.cases,"cases"));
        else if(operation==="summarize-results")result=KSBt.summarizeTestResults(requiredArray<KSBt.TestResult>(data.results,"results"));
        else if(operation==="group-failures")result=KSBt.groupRegressionFailures(requiredArray<KSBt.TestResult>(data.results,"results"));
        else if(operation==="evaluate-plan")result=KSBt.evaluateTestPlan(data.plan as KSBt.TestPlan,requiredArray<KSBt.TestResult>(data.results,"results"));
        else throw new Error("Unsupported KS-BT operation."); break;
      case "ks-t":
        if(operation==="evaluate")result=KST.evaluateTechnology(data.candidate as KST.TechnologyCandidate);
        else if(operation==="rank")result=KST.rankTechnologyCandidates(requiredArray<KST.TechnologyCandidate>(data.candidates,"candidates"));
        else if(operation==="report")result=KST.buildTechnologyReport(requiredArray<KST.TechnologyCandidate>(data.candidates,"candidates"));
        else throw new Error("Unsupported KS-T operation."); break;
      case "ks-3d":
        if(operation==="create-box")result=KS3D.createBoxMesh(Number(data.width),Number(data.height),Number(data.depth));
        else if(operation==="create-sphere")result=KS3D.createSphereMesh(Number(data.radius),data.segments===undefined?24:Number(data.segments),data.rings===undefined?12:Number(data.rings));
        else if(operation==="create-cylinder")result=KS3D.createCylinderMesh(Number(data.radius),Number(data.height),data.segments===undefined?32:Number(data.segments));
        else if(operation==="create-cone")result=KS3D.createConeMesh(Number(data.radius),Number(data.height),data.segments===undefined?32:Number(data.segments));
        else if(operation==="validate-mesh")result=KS3D.validateMesh(data.mesh as KS3D.Mesh);
        else if(operation==="transform-mesh")result=KS3D.transformMesh(data.mesh as KS3D.Mesh,data.transform as KS3D.MeshTransform);
        else if(operation==="merge-meshes")result=KS3D.mergeMeshes(requiredArray<KS3D.Mesh>(data.meshes,"meshes"));
        else if(operation==="mesh-bounds")result=KS3D.calculateMeshBounds(data.mesh as KS3D.Mesh);
        else if(operation==="export-obj")result=KS3D.exportMeshToObj(data.mesh as KS3D.Mesh);
        else if(operation==="export-stl")result=KS3D.exportMeshToAsciiStl(data.mesh as KS3D.Mesh);
        else throw new Error("Unsupported KS-3D operation."); break;
      case "ks-s":
        if(operation==="scan-sources")result=KSS.scanSecuritySources(requiredArray<KSS.SecuritySourceFile>(data.files,"files"));
        else if(operation==="inspect-evidence")result=KSS.inspectSecurityEvidence(requiredArray<KSS.SecurityEvidence>(data.evidence,"evidence"));
        else if(operation==="normalize-findings")result=KSS.normalizeSecurityFindings(requiredArray<KSS.SecurityFinding>(data.findings,"findings"));
        else if(operation==="report")result=KSS.buildSecurityReport(KSS.inspectSecurityEvidence(requiredArray<KSS.SecurityEvidence>(data.evidence,"evidence")),requiredArray<KSS.SecurityFinding>(data.findings??[],"findings"));
        else throw new Error("Unsupported KS-S operation."); break;
      case "ks-v":
        if(operation==="encrypt-backup")result=await KSV.encryptVaultBackup(requiredArray<KSV.VaultFile>(data.files,"files"),String(data.passphrase??""));
        else if(operation==="decrypt-backup")result=await KSV.decryptVaultBackup(data.backup as KSV.EncryptedVaultBackup,String(data.passphrase??""));
        else if(operation==="create-manifest")result=await KSV.createIntegrityManifest(requiredArray<KSV.VaultFile>(data.files,"files"));
        else if(operation==="verify-manifest")result=await KSV.verifyIntegrityManifest(requiredArray<KSV.VaultFile>(data.files,"files"),data.manifest as KSV.IntegrityManifest);
        else if(operation==="restore-preflight")result=KSV.validateRestorePlan(requiredArray<{sourcePath:string;targetPath:string;expectedHash:string;actualHash:string}>(data.items,"items"));
        else if(operation==="signed-restore-preflight")result=await KSV.verifySignedRestorePreflight(requiredArray<KSV.VaultFile>(data.files,"files"),data.signedManifest as KSV.SignedIntegrityManifest,data.trustedPublicKey as JsonWebKey,requiredArray<{sourcePath:string;targetPath:string;expectedHash:string;actualHash:string}>(data.items,"items"));
        else throw new Error("Unsupported KS-V operation."); break;
      case "ks-i":
        if(operation==="aggregate")result=KSI.aggregateOperationalMetrics(requiredArray<KSI.OperationalEvent>(data.events,"events"));
        else if(operation==="bottlenecks")result=KSI.detectOperationalBottlenecks(requiredArray<KSI.OperationalEvent>(data.events,"events"));
        else if(operation==="report")result=KSI.buildIntelligenceReport(requiredArray<KSI.OperationalEvent>(data.events,"events"));
        else if(operation==="latency-distribution")result=KSI.summarizeLatencyDistribution(requiredArray<KSI.OperationalEvent>(data.events,"events"));
        else throw new Error("Unsupported KS-I operation."); break;
      case "ks-n":
        if(operation==="validate-endpoint")result=KSN.validateIntegrationEndpoint(String(data.url??""));
        else if(operation==="retry-delay")result=KSN.calculateRetryDelay(Number(data.attempt),data.baseMs===undefined?500:Number(data.baseMs),data.maxMs===undefined?30000:Number(data.maxMs));
        else if(operation==="can-invoke")result=KSN.canInvokeIntegration(data.integration as Parameters<typeof KSN.canInvokeIntegration>[0],data.context as Parameters<typeof KSN.canInvokeIntegration>[1]);
        else if(operation==="validate-resolved-addresses")result=KSN.validateResolvedIntegrationAddresses(data.addresses);
        else if(operation==="validate-redirect-chain")result=KSN.validateIntegrationRedirectChain(data.urls);
        else if(operation==="validate-pinned-target")result=KSN.validatePinnedIntegrationTarget({url:data.url,resolvedAddresses:data.resolvedAddresses,connectedAddress:data.connectedAddress});
        else throw new Error("Unsupported KS-N operation."); break;
      case "ks-ts":
        if(operation==="create-entry")result=KSTs.createTreasuryEntry(data.entry as KSTs.TreasuryEntry);
        else if(operation==="summarize")result=KSTs.summarizeTreasury(requiredArray<KSTs.TreasuryEntry>(data.entries,"entries"));
        else if(operation==="budget")result=KSTs.evaluateBudgetThreshold(data.budget as Parameters<typeof KSTs.evaluateBudgetThreshold>[0]);
        else throw new Error("Unsupported KS-Ts operation."); break;
      case "ks-p":
        if(operation==="validate-authorization")result=KSP.validatePhantomAuthorization(data.authorization,data.now===undefined?Date.now():Number(data.now));
        else if(operation==="evaluate-operation")result=KSP.evaluatePhantomOperation(data as Parameters<typeof KSP.evaluatePhantomOperation>[0]);
        else if(operation==="create-lab-plan")result=KSP.createCyberRangePlan(data as Parameters<typeof KSP.createCyberRangePlan>[0]);
        else if(operation==="validate-isolation-attestation")result=KSP.validateCyberRangeIsolationAttestation(data.attestation);
        else if(operation==="normalize-finding")result=KSP.normalizePhantomFinding(data as Parameters<typeof KSP.normalizePhantomFinding>[0]);
        else if(operation==="compare-detections")result=KSP.comparePhantomDetections(data as Parameters<typeof KSP.comparePhantomDetections>[0]);
        else if(operation==="assess-risk")result=KSP.assessPhantomRisk(data as Parameters<typeof KSP.assessPhantomRisk>[0]);
        else if(operation==="run-static-assessment")result=await KSP.runPhantomStaticAssessment(data as Parameters<typeof KSP.runPhantomStaticAssessment>[0]);
        else if(operation==="run-synthetic-scenario")result=KPSim.runPhantomSyntheticScenario(data as Parameters<typeof KPSim.runPhantomSyntheticScenario>[0]);
        else if(operation==="list-synthetic-scenarios")result=KPSim.listPhantomSyntheticScenarios();
        else if(operation==="create-response-plan")result=KSPResponse.createPhantomResponsePlan(data as Parameters<typeof KSPResponse.createPhantomResponsePlan>[0]);
        else if(operation==="prepare-lab-job")result=KSPQueue.preparePhantomLabJob(data as Parameters<typeof KSPQueue.preparePhantomLabJob>[0]);
        else if(operation==="evaluate-lab-run-transition")result=KSPQueue.evaluatePhantomLabRunTransition(data as Parameters<typeof KSPQueue.evaluatePhantomLabRunTransition>[0]);
        else if(operation==="recover-expired-lab-lease")result=KSPQueue.recoverExpiredPhantomLabLease(data as Parameters<typeof KSPQueue.recoverExpiredPhantomLabLease>[0]);
        else if(operation==="correlate-detections")result=KSPCorrelation.correlatePhantomDetections(data as Parameters<typeof KSPCorrelation.correlatePhantomDetections>[0]);
        else if(operation==="build-case-timeline")result=KSPTimeline.buildPhantomCaseTimeline(data as Parameters<typeof KSPTimeline.buildPhantomCaseTimeline>[0]);
        else if(operation==="create-case-report")result=await KSPReport.createPhantomCaseReport(data as Parameters<typeof KSPReport.createPhantomCaseReport>[0]);
        else if(operation==="verify-case-report")result=await KSPReport.verifyPhantomCaseReport(data.report as Parameters<typeof KSPReport.verifyPhantomCaseReport>[0]);
        else if(operation==="verify-signed-case-report")result=await KSPReport.verifySignedPhantomCaseReport(data.signedReport,data.trustedPublicKey as JsonWebKey);
        else if(operation==="evaluate-report-signer-trust")result=await KSPReportTrust.evaluatePhantomReportSignerTrust(data as Parameters<typeof KSPReportTrust.evaluatePhantomReportSignerTrust>[0]);
        else if(operation==="verify-runtime-attestation")result=await KSPAttestation.verifyPhantomRuntimeAttestation(data as Parameters<typeof KSPAttestation.verifyPhantomRuntimeAttestation>[0]);
        else if(operation==="verify-cleanup-receipt")result=await KSPAttestation.verifyPhantomCleanupReceipt(data as Parameters<typeof KSPAttestation.verifyPhantomCleanupReceipt>[0]);
        else throw new Error("Unsupported KS-P operation."); break;
    }
    return {ok:true,data:result};
  }catch(error){return {ok:false,error:error instanceof Error?error.message:"Specialist operation failed."};}
}

export { invokeSpecialistThroughRuntime } from "./runtime";
export type { SpecialistRuntimeEvent, SpecialistRuntimeRequest, SpecialistRuntimeResult } from "./runtime";
