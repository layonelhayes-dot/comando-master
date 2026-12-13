import { isMissingStorageObjectResponse } from "./storage-errors.ts";

Deno.test("Storage NoSuchKey is normalized when surfaced as HTTP 400", async () => {
  const documentedResponse = new Response(JSON.stringify({
    httpStatusCode: 400,
    code: "NoSuchKey",
    message: "Object not found",
  }), { status: 400, headers: { "Content-Type": "application/json" } });
  if (!await isMissingStorageObjectResponse(documentedResponse)) {
    throw new Error("A Storage NoSuchKey response must be treated as an absent optional credential.");
  }
});

Deno.test("legacy wrapped 404 response is normalized", async () => {
  const legacyResponse = new Response(JSON.stringify({
    httpStatusCode: 404,
    userStatusCode: 400,
    code: "NoSuchKey",
    error: "not_found",
  }), { status: 400, headers: { "Content-Type": "application/json" } });
  if (!await isMissingStorageObjectResponse(legacyResponse)) {
    throw new Error("A legacy Storage NoSuchKey response must be treated as a missing object.");
  }
});

Deno.test("direct 404 remains a missing object", async () => {
  if (!await isMissingStorageObjectResponse(new Response(null, { status: 404 }))) {
    throw new Error("A direct 404 must be treated as a missing object.");
  }
});

Deno.test("unrelated 400 and server errors are not hidden as missing objects", async () => {
  const invalidRequest = new Response(JSON.stringify({ code: "InvalidKey", message: "Invalid key" }), { status: 400 });
  if (await isMissingStorageObjectResponse(invalidRequest)) {
    throw new Error("An unrelated 400 must remain an error.");
  }
  if (await isMissingStorageObjectResponse(new Response("failure", { status: 500 }))) {
    throw new Error("A server error must remain an error.");
  }
});
