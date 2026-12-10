import { describe, expect, it } from "vitest";
import { buildTechnologyReport, evaluateTechnology, rankTechnologyCandidates } from "../lib/specialists/ks-t";

describe("KS-T", () => {
  it("scores documented evidence deterministically and transparently", () => {
    const candidate = {id:"lib-a",name:"Library A",compatibility:5,licenseClarity:5,maintenance:4,security:4,platformFit:5,costMonthlyCents:0,evidence:["official-docs","release-history"]};
    expect(evaluateTechnology(candidate)).toMatchObject({id:"lib-a",score:92,monthlyCostCents:0,confidence:"high"});
  });
  it("reduces confidence when evidence is missing and rejects invalid cost", () => {
    expect(evaluateTechnology({id:"x",name:"X",compatibility:3,licenseClarity:0,maintenance:3,security:0,platformFit:3,costMonthlyCents:0,evidence:[]})).toMatchObject({confidence:"low"});
    expect(evaluateTechnology({id:"x",name:"X",compatibility:3,licenseClarity:3,maintenance:3,security:3,platformFit:3,costMonthlyCents:-1,evidence:[]}).errors.length).toBeGreaterThan(0);
  });
  it("ranks candidates and builds a report without authorizing integration", () => {
    const items = ["a","b"].map(id=>({id,name:id,compatibility:4,licenseClarity:4,maintenance:4,security:4,platformFit:4,costMonthlyCents:0,evidence:["source"]}));
    expect(rankTechnologyCandidates(items)[0].id).toBe("a");
    expect(buildTechnologyReport(items)).toMatchObject({requiresOwnerApproval:true,candidateCount:2});
  });
});