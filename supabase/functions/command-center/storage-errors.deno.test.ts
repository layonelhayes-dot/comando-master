import { isMissingStorageObjectResponse } from "./storage-errors.ts";

Deno.test("Storage missing-object 404 is normalized when wrapped as HTTP 400", async () => {
  const response = new Response(JSON.stringify({
    httpStatusCode: 404,
    userStatusCode: 400,
    code: "NoSuchKey",
    error: "not_found",
  }), { status: 400, headers: { "Content-Type": "application/json" } });
  if (!await isMissingStorageObjectResponse(response)) {
    throw new Error("A Storage NoSuchKey response must be treated as an absent optional credential.");
  }
});

Deno.test("direct 404 remains a missing object", async () => {
  if (!await isMissingStorageObjectResponse(new Response(null, { status: 404 }))) {
    throw new Error("A direct 404 must be treated as a missing object.");
  }
});

Deno.test("unrelated 400 and server errors are not hidden as missing objects", async () => {
  const invalidRequest = new Response(JSON.stringify({ code: "InvalidKey", error: "invalid_key" }), { status: 400 });
  if (await isMissingStorageObjectResponse(invalidRequest)) {
    throw new Error("An unrelated 400 must remain an error.");
  }
  if (await isMissingStorageObjectResponse(new Response("failure", { status: 500 }))) {
    throw new Error("A server error must remain an error.");
  }
});
