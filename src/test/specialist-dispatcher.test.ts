import { describe, expect, it } from "vitest";
import { invokeSpecialistLocalOperation } from "../lib/specialists";

describe("local specialist dispatcher",()=>{
  it("routes deterministic local operations to the correct module",async()=>{
    await expect(invokeSpecialistLocalOperation("ks-3d","create-box",{width:1,height:1,depth:1})).resolves.toMatchObject({ok:true,data:{vertices:expect.any(Array),faces:expect.any(Array)}});
    await expect(invokeSpecialistLocalOperation("ks-n","validate-endpoint",{url:"https://api.example.com"})).resolves.toMatchObject({ok:true,data:{valid:true}});
    await expect(invokeSpecialistLocalOperation("ks-ts","budget",{budget:{spentCents:10,limitCents:100}})).resolves.toMatchObject({ok:true,data:{status:"ok"}});
  });
  it("rejects unknown operations and malformed input without side effects",async()=>{
    await expect(invokeSpecialistLocalOperation("ks-bt","shell",{command:"rm -rf /"})).resolves.toMatchObject({ok:false});
    await expect(invokeSpecialistLocalOperation("ks-i","aggregate",null)).resolves.toMatchObject({ok:false});
  });
  it("routes KS-S source scanning through the local dispatcher",async()=>{
    await expect(invokeSpecialistLocalOperation("ks-s","scan-sources",{
      files:[{path:"src/app.ts",content:"const value = eval(input);"}],
    })).resolves.toMatchObject({ok:true,data:{scanner:"ksi-static-heuristics",status:"executed",filesScanned:1}});
  });
  it("routes KS-BT plan evaluation through STINGER without executing test commands",async()=>{
    await expect(invokeSpecialistLocalOperation("ks-bt","evaluate-plan",{
      plan:{name:"smoke",cases:[{id:"a",title:"A",kind:"unit",required:true}]},
      results:[{testId:"a",status:"passed",durationMs:1,recordedAt:"2026-12-10T00:00:00Z"}],
    })).resolves.toMatchObject({ok:true,data:{status:"passed",planned:1,recorded:1}});
  });
  it("keeps KS-V operations integrity-only and restore preflight-only",async()=>{
    await expect(invokeSpecialistLocalOperation("ks-v","restore-preflight",{items:[]})).resolves.toMatchObject({ok:true,data:{valid:true,requiresOwnerApproval:true}});
  });
});