export type TestCase = Readonly<{id:string;title:string;kind:"unit"|"integration"|"e2e"|"regression";required:boolean}>;
export type TestResult = Readonly<{testId:string;status:"passed"|"failed"|"skipped";durationMs:number;recordedAt:string;failureKey?:string;command?:string; evidence?:readonly string[]}>;
export function validateTestCase(item: TestCase): string[] {
  const errors:string[]=[];
  if(!item.id.trim()) errors.push("Test case id is required.");
  if(!item.title.trim()) errors.push("Test case title is required.");
  if(!["unit","integration","e2e","regression"].includes(item.kind)) errors.push("Unsupported test kind.");
  return errors;
}
export function createTestPlan(name:string,cases:readonly TestCase[]) {
  const errors:string[]=[];
  if(!name.trim()) errors.push("Test plan name is required.");
  const seen=new Set<string>();
  for(const item of cases){errors.push(...validateTestCase(item));if(seen.has(item.id)) errors.push(`Duplicate test case id: ${item.id}`);seen.add(item.id);}
  return {name:name.trim(),cases:[...cases],errors};
}
export function summarizeTestResults(results:readonly TestResult[]) {
  const errors:string[]=[];
  for(const item of results){if(!item.testId.trim()) errors.push("Test id is required.");if(!Number.isFinite(item.durationMs)||item.durationMs<0) errors.push("Test duration must be a non-negative finite number.");if(!Number.isFinite(Date.parse(item.recordedAt))) errors.push("Test timestamp is invalid.");}
  const passed=results.filter(x=>x.status==="passed").length,failed=results.filter(x=>x.status==="failed").length,skipped=results.filter(x=>x.status==="skipped").length;
  return {total:results.length,passed,failed,skipped,successRate:results.length?passed/results.length:0,averageDurationMs:results.length?results.reduce((n,x)=>n+Math.max(0,x.durationMs),0)/results.length:0,errors};
}
export function groupRegressionFailures(results:readonly TestResult[]) {
  const groups=new Map<string,string[]>();
  for(const item of results){if(item.status!=="failed") continue;const key=item.failureKey?.trim()||"unclassified";groups.set(key,[...(groups.get(key)??[]),item.testId]);}
  return [...groups].sort(([a],[b])=>a.localeCompare(b)).map(([failureKey,testIds])=>({failureKey,testIds:[...testIds].sort(),count:testIds.length}));
}