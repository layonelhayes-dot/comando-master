import { describe, expect, it } from "vitest";
import { createTestPlan, groupRegressionFailures, summarizeTestResults, validateTestCase } from "../lib/specialists/ks-bt";

describe("KS-BT", () => {
  it("validates and creates unique test plans", () => {
    const cases = [{id:"unit-1",title:"validates input",kind:"unit" as const,required:true},{id:"api-1",title:"checks API",kind:"integration" as const,required:false}];
    expect(createTestPlan("core", cases).cases).toHaveLength(2);
    expect(createTestPlan("core", [cases[0]!,cases[0]!]).errors).toContain("Duplicate test case id: unit-1");
    expect(validateTestCase({...cases[0],title:" "}).length).toBeGreaterThan(0);
  });
  it("summarizes outcomes and groups regression failures", () => {
    const results = [
      {testId:"a",status:"passed" as const,durationMs:12,recordedAt:"2026-12-10T00:00:00.000Z"},
      {testId:"b",status:"failed" as const,durationMs:7,recordedAt:"2026-12-10T00:00:01.000Z",failureKey:"assertion"},
      {testId:"c",status:"failed" as const,durationMs:9,recordedAt:"2026-12-10T00:00:02.000Z",failureKey:"assertion"},
    ];
    expect(summarizeTestResults(results)).toMatchObject({total:3,passed:1,failed:2,successRate:1/3});
    expect(groupRegressionFailures(results)).toEqual([{failureKey:"assertion",testIds:["b","c"],count:2}]);
  });
  it("rejects negative durations and malformed timestamps", () => {
    expect(summarizeTestResults([{testId:"x",status:"passed",durationMs:-1,recordedAt:"bad"}]).errors.length).toBeGreaterThan(0);
  });
});