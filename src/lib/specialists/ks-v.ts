export type VaultFile=Readonly<{path:string;content:string}>;
export type IntegrityManifest=Readonly<{version:1;algorithm:"SHA-256";entries:readonly {path:string;sha256:string;sizeBytes:number}[]}>;
const MAX_FILES = 1_000;
const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_TOTAL_BYTES = 10 * 1024 * 1024;
function safePath(path:string):boolean {
  if (typeof path !== "string" || !path.trim() || path.length > 240 || /[\x00-\x1f\x7f]/.test(path)) return false;
  if (path.startsWith("/") || /^[A-Za-z]:/.test(path) || path.includes("\\") || path.includes(":")) return false;
  return path.split("/").every(part => part !== "" && part !== "." && part !== ".." && part.toLowerCase() !== ".git");
}
function validateFiles(files:readonly VaultFile[]):string[] {
  if (!Array.isArray(files)) return ["Vault files must be an array."];
  const errors:string[]=[];
  if (files.length > MAX_FILES) errors.push("Vault file count exceeds 1000.");
  const paths = new Set<string>();
  let totalBytes = 0;
  for (const file of files) {
    if (!file || typeof file !== "object" || !safePath(file.path) || typeof file.content !== "string") {
      errors.push("Vault contains an invalid file or unsafe path.");
      continue;
    }
    if (paths.has(file.path)) errors.push("Duplicate file path in integrity manifest.");
    paths.add(file.path);
    const bytes = new TextEncoder().encode(file.content).length;
    if (bytes > MAX_FILE_BYTES) errors.push(`Vault file exceeds 2 MiB: ${file.path}`);
    totalBytes += bytes;
    if (totalBytes > MAX_TOTAL_BYTES) { errors.push("Vault input exceeds 10 MiB."); break; }
  }
  return errors;
}
export async function sha256Hex(value:string):Promise<string>{
  if (typeof value !== "string") throw new Error("SHA-256 input must be text.");
  if(!globalThis.crypto?.subtle) throw new Error("Web Crypto SHA-256 is unavailable in this runtime.");
  const digest=await globalThis.crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map(byte=>byte.toString(16).padStart(2,"0")).join("");
}
export async function createIntegrityManifest(files:readonly VaultFile[]):Promise<IntegrityManifest>{
  const errors=validateFiles(files);
  if(errors.length) throw new Error(errors.join(" "));
  const entries=await Promise.all([...files].sort((a,b)=>a.path.localeCompare(b.path)).map(async file=>({path:file.path,sha256:await sha256Hex(file.content),sizeBytes:new TextEncoder().encode(file.content).length})));
  return {version:1,algorithm:"SHA-256",entries};
}
export async function verifyIntegrityManifest(files:readonly VaultFile[],manifest:IntegrityManifest){
  const errors=validateFiles(files);
  if (!manifest || typeof manifest !== "object" || !Array.isArray(manifest.entries)) {
    return {valid:false,checked:0,errors:[...errors,"Integrity manifest is invalid."]};
  }
  if(manifest.version!==1||manifest.algorithm!=="SHA-256")errors.push("Unsupported integrity manifest version or algorithm.");
  if(manifest.entries.length>MAX_FILES)errors.push("Integrity manifest exceeds 1000 entries.");
  const expected=new Map(manifest.entries.filter(entry=>entry&&typeof entry==="object").map(entry=>[entry.path,entry]));
  const actual=new Map(files.map(x=>[x.path,x]));
  if(expected.size!==manifest.entries.length) errors.push("Integrity manifest contains invalid or duplicate entries.");
  if(actual.size!==files.length) errors.push("Input files contain duplicate paths.");
  for(const [path,entry] of expected){
    if(!safePath(path)||!/^[a-f0-9]{64}$/i.test(entry.sha256)||!Number.isSafeInteger(entry.sizeBytes)||entry.sizeBytes<0){errors.push(`Invalid manifest entry: ${path}`);continue;}
    const file=actual.get(path);
    if(!file){errors.push(`Missing file: ${path}`);continue;}
    const bytes=new TextEncoder().encode(file.content).length;
    if(bytes!==entry.sizeBytes){errors.push(`Size mismatch: ${path}`);continue;}
    if(await sha256Hex(file.content)!==entry.sha256)errors.push(`Integrity mismatch: ${path}`);
  }
  for(const path of actual.keys())if(!expected.has(path))errors.push(`Unexpected file: ${path}`);
  return {valid:errors.length===0,checked:actual.size,errors};
}
export function validateRestorePlan(items:readonly {sourcePath:string;targetPath:string;expectedHash:string;actualHash:string}[]){
  const errors:string[]=[];
  if(!Array.isArray(items)||items.length>MAX_FILES) return {valid:false,items:[],errors:["Restore plan must contain at most 1000 items."],requiresOwnerApproval:true};
  const targets=new Set<string>();
  for(const item of items){
    if(!item||typeof item!=="object"||!safePath(item.sourcePath)||!safePath(item.targetPath)){errors.push("Unsafe restore path.");continue;}
    if(targets.has(item.targetPath))errors.push("Duplicate restore target.");
    targets.add(item.targetPath);
    if(!/^[a-f0-9]{64}$/i.test(item.expectedHash)||item.expectedHash!==item.actualHash)errors.push(`Restore hash mismatch: ${item.targetPath}`);
  }
  return {valid:errors.length===0,items:items.map(x=>({...x,action:"preflight-only" as const})),errors,requiresOwnerApproval:true};
}
