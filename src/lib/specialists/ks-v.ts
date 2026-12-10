export type VaultFile=Readonly<{path:string;content:string}>;
export type IntegrityManifest=Readonly<{version:1;algorithm:"SHA-256";entries:readonly {path:string;sha256:string;sizeBytes:number}[]}>;
function safePath(path:string){return !!path.trim()&&!path.startsWith("/")&&!path.includes("\\")&&!path.split("/").some(part=>part===".."||part==="."||part==="");}
export async function sha256Hex(value:string):Promise<string>{
  if(!globalThis.crypto?.subtle) throw new Error("Web Crypto SHA-256 is unavailable in this runtime.");
  const digest=await globalThis.crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map(byte=>byte.toString(16).padStart(2,"0")).join("");
}
export async function createIntegrityManifest(files:readonly VaultFile[]):Promise<IntegrityManifest>{
  if(files.some(file=>!safePath(file.path))) throw new Error("Unsafe file path in integrity manifest.");
  const paths=files.map(x=>x.path);if(new Set(paths).size!==paths.length)throw new Error("Duplicate file path in integrity manifest.");
  const entries=await Promise.all([...files].sort((a,b)=>a.path.localeCompare(b.path)).map(async file=>({path:file.path,sha256:await sha256Hex(file.content),sizeBytes:new TextEncoder().encode(file.content).length})));
  return {version:1,algorithm:"SHA-256",entries};
}
export async function verifyIntegrityManifest(files:readonly VaultFile[],manifest:IntegrityManifest){
  const errors:string[]=[];if(manifest.version!==1||manifest.algorithm!=="SHA-256")errors.push("Unsupported integrity manifest version or algorithm.");
  const expected=new Map(manifest.entries.map(x=>[x.path,x]));const actual=new Map(files.map(x=>[x.path,x]));\n  if(expected.size!==manifest.entries.length) errors.push("Integrity manifest contains duplicate paths.");\n  if(actual.size!==files.length) errors.push("Input files contain duplicate paths.");\n  for(const file of files) if(!safePath(file.path)) errors.push("Input contains an unsafe file path.");
  for(const [path,entry] of expected){if(!safePath(path)||!/^[a-f0-9]{64}$/i.test(entry.sha256)) continue;const file=actual.get(path);if(!file){errors.push(`Missing file: ${path}`);continue;}if(await sha256Hex(file.content)!==entry.sha256)errors.push(`Integrity mismatch: ${path}`);}
  for(const path of actual.keys())if(!expected.has(path))errors.push(`Unexpected file: ${path}`);
  return {valid:errors.length===0,checked:files.length,errors};
}
export function validateRestorePlan(items:readonly {sourcePath:string;targetPath:string;expectedHash:string;actualHash:string}[]){
  const errors:string[]=[];const targets=new Set<string>();
  for(const item of items){if(!safePath(item.sourcePath)||!safePath(item.targetPath))errors.push("Unsafe restore path.");if(targets.has(item.targetPath))errors.push("Duplicate restore target.");targets.add(item.targetPath);if(!/^[a-f0-9]{64}$/i.test(item.expectedHash)||item.expectedHash!==item.actualHash)errors.push(`Restore hash mismatch: ${item.targetPath}`);}
  return {valid:errors.length===0,items:items.map(x=>({...x,action:"preflight-only" as const})),errors,requiresOwnerApproval:true};
}