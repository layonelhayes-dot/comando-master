import { isMissingStorageObjectResponse } from "./storage-errors.ts";

Deno.test("Storage NoSuchKey JSON response is normalized when surfaced as HTTP 400", async () => {
  const response = new Response(JSON.stringify({
    httpStatusCode: 400, code: "NoSuchKey", message: "Object not found",
  }), { status: 400, headers: { "Content-Type": "application/json" } });
  if (!await isMissingStorageObjectResponse(response)) throw new Error("NoSuchKey JSON must mean missing optional object.");
});

Deno.test("legacy wrapped 404 JSON response is normalized", async () => {
  const response = new Response(JSON.stringify({
    httpStatusCode: 404, userStatusCode: 400, code: "NoSuchKey", error: "not_found",
  }), { status: 400, headers: { "Content-Type": "application/json" } });
  if (!await isMissingStorageObjectResponse(response)) throw new Error("Legacy wrapped 404 must mean missing object.");
});

Deno.test("S3 XML NoSuchKey response is normalized", async () => {
  const response = new Response("<Error><Code>NoSuchKey</Code><Message>Not found</Message></Error>", {
    status: 400, headers: { "Content-Type": "application/xml" },
  });
  if (!await isMissingStorageObjectResponse(response)) throw new Error("S3 XML NoSuchKey must mean missing object.");
});

Deno.test("direct 404 remains a missing object", async () => {
  if (!await isMissingStorageObjectResponse(new Response(null, { status: 404 }))) throw new Error("Direct 404 must be missing.");
});

Deno.test("unrelated 400 and server errors are not hidden", async () => {
  const invalid = new Response(JSON.stringify({ code: "InvalidKey", message: "Invalid key" }), { status: 400 });
  if (await isMissingStorageObjectResponse(invalid)) throw new Error("Unrelated 400 must remain an error.");
  if (await isMissingStorageObjectResponse(new Response("failure", { status: 500 }))) throw new Error("500 must remain an error.");
});
