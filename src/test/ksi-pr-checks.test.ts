import { describe, expect, it } from "vitest";
import { normalizePullRequestChecks } from "../../supabase/functions/command-center/pr-checks";

const workflow = (status:string, conclusion:string|null) => ({
  id:1,name:"CI",display_title:"Build",status,conclusion,html_url:"https://github.com/example/repo/actions/runs/1",head_branch:"feature",
});
const check = (status:string, conclusion:string|null) => ({
  id:1,name:"Unit tests",status,conclusion,html_url:"https://github.com/example/repo/runs/1",
});
const commitStatus = (state:string) => ({
  context:"legacy-ci",state,target_url:"https://ci.example/run",description:"CI result",
});

describe("STINGER Pull Request check normalization", () => {
  it("prefers GitHub Check Runs when they exist", () => {
    const result = normalizePullRequestChecks({
      checks:[check("completed","success")],
      workflows:[workflow("completed","failure")],
      commitState:"success",
      statuses:[],
    });
    expect(result.source).toBe("checks");
    expect(result.checkRuns.map(item=>item.name)).toEqual(["Unit tests"]);
    expect(result.status).toBe("success");
  });

  it("falls back to GitHub Actions when the Checks API is empty", () => {
    const result = normalizePullRequestChecks({
      checks:[],
      workflows:[workflow("completed","failure")],
      commitState:"pending",
      statuses:[],
    });
    expect(result.source).toBe("actions");
    expect(result.checkRuns[0]).toMatchObject({name:"CI — Build",conclusion:"failure"});
    expect(result.status).toBe("failure");
  });

  it("uses commit status contexts when Checks and Actions are empty", () => {
    const result = normalizePullRequestChecks({
      checks:[],
      workflows:[],
      commitState:"success",
      statuses:[commitStatus("success")],
    });
    expect(result.source).toBe("statuses");
    expect(result.checkRuns[0]).toMatchObject({name:"legacy-ci",conclusion:"success"});
    expect(result.status).toBe("success");
  });

  it("surfaces aggregate failure even when the provider gives no context rows", () => {
    const result = normalizePullRequestChecks({
      checks:[],
      workflows:[],
      commitState:"error",
      statuses:[],
    });
    expect(result.checkRuns).toEqual([expect.objectContaining({name:"Commit status",conclusion:"failure"})]);
    expect(result.status).toBe("failure");
  });

  it("keeps queued and in-progress checks pending", () => {
    const result = normalizePullRequestChecks({
      checks:[check("in_progress",null)],
      workflows:[],
      commitState:"pending",
      statuses:[],
    });
    expect(result.status).toBe("pending");
  });

  it("does not report success when no validation has been published", () => {
    const result = normalizePullRequestChecks({checks:[],workflows:[],commitState:null,statuses:[]});
    expect(result.checkRuns).toEqual([]);
    expect(result.status).toBe("pending");
  });

  it("treats timed-out and action-required checks as failures", () => {
    for (const conclusion of ["timed_out","action_required"]) {
      expect(normalizePullRequestChecks({
        checks:[check("completed",conclusion)],
        workflows:[],
        commitState:"success",
        statuses:[],
      }).status).toBe("failure");
    }
  });
});
