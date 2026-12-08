import { readFileSync } from "node:fs";

const [auditPath, lockPath] = process.argv.slice(2);
if (!auditPath || !lockPath) {
  console.error("Uso: node scripts/check-android-toolchain-audit.mjs <audit.json> <package-lock.json>");
  process.exit(2);
}

const audit = JSON.parse(readFileSync(auditPath, "utf8"));
const lock = JSON.parse(readFileSync(lockPath, "utf8"));
const vulnerabilities = audit.vulnerabilities ?? {};
const names = Object.keys(vulnerabilities);

if (names.length === 0) {
  console.log("Android toolchain dependency audit: no known vulnerabilities.");
  process.exit(0);
}

const tar = vulnerabilities.tar;
const capacitorCli = lock.packages?.["node_modules/@capacitor/cli"];
const tarNodes = tar?.nodes ?? [];
const onlyKnownBuildToolIssue =
  names.length === 1 &&
  names[0] === "tar" &&
  capacitorCli?.dev === true &&
  typeof capacitorCli.dependencies?.tar === "string" &&
  tarNodes.length > 0 &&
  tarNodes.every((nodePath) => lock.packages?.[nodePath]?.dev === true);

if (!onlyKnownBuildToolIssue) {
  console.error("Android toolchain audit found vulnerabilities outside the documented Capacitor CLI build-only tar dependency.");
  console.error(JSON.stringify(vulnerabilities, null, 2));
  process.exit(1);
}

console.warn("::warning::Known high-severity node-tar advisory is confined to the Capacitor CLI development/build dependency. Runtime dependencies are audited separately; no vulnerable tar package is shipped as an application runtime dependency.");
console.warn("The build-tool advisory remains a supply-chain exception and must be re-evaluated when Capacitor updates its tar dependency range.");
