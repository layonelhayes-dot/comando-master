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
  it("routes KS-I latency and KS-N DNS/redirect preflight through the dispatcher",async()=>{
    const events=[{id:"latency-1",component:"stinger",operation:"build",durationMs:100,success:true,occurredAt:"2026-12-10T00:00:00Z"}];
    await expect(invokeSpecialistLocalOperation("ks-i","latency-distribution",{events})).resolves.toMatchObject({ok:true,data:{overall:{eventCount:1,minMs:100,maxMs:100},readOnly:true}});
    await expect(invokeSpecialistLocalOperation("ks-n","validate-resolved-addresses",{addresses:["8.8.8.8"]})).resolves.toMatchObject({ok:true,data:{valid:true,addresses:["8.8.8.8"]}});
    await expect(invokeSpecialistLocalOperation("ks-n","validate-redirect-chain",{urls:["https://api.example.com"]})).resolves.toMatchObject({ok:true,data:{valid:true,urls:["https://api.example.com/"]}});
  });

  it("routes isolated build planning, pinned connector targets and 3D transforms", async () => {
    await expect(invokeSpecialistLocalOperation("ks-bt", "create-runner-plan", {
      repository: "owner/project",
      headSha: "a".repeat(40),
      paths: ["package.json", "package-lock.json"],
    })).resolves.toMatchObject({ ok: true, data: { plan: { platform: "node", sandbox: { credentials: "none" } } } });

    await expect(invokeSpecialistLocalOperation("ks-n", "validate-pinned-target", {
      url: "https://api.example.com",
      resolvedAddresses: ["8.8.8.8"],
      connectedAddress: "8.8.8.8",
    })).resolves.toMatchObject({ ok: true, data: { valid: true, pinnedAddress: "8.8.8.8", redirectsAllowed: false } });

    await expect(invokeSpecialistLocalOperation("ks-3d", "transform-mesh", {
      mesh: { vertices: [[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]], faces: [[0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],[3,7,6],[3,6,2],[0,4,7],[0,7,3],[1,2,6],[1,6,5]] },
      transform: { translation: [2,0,0] },
    })).resolves.toMatchObject({ ok: true, data: { vertices: expect.any(Array), faces: expect.any(Array) } });
  });

  it("keeps KS-V operations integrity-only and restore preflight-only",async()=>{
    await expect(invokeSpecialistLocalOperation("ks-v","restore-preflight",{items:[]})).resolves.toMatchObject({ok:true,data:{valid:true,requiresOwnerApproval:true}});
  });
});