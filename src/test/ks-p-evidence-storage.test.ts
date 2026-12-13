import { describe, expect, it } from "vitest";
import {
  createPhantomEvidenceObjectPath,
  phantomEvidenceSha256,
  validatePhantomEvidenceObjectPath,
  validatePhantomEvidenceStoredSize,
  validatePhantomEvidenceUploadDescriptor,
  verifyPhantomEvidenceBytes,
} from "../lib/specialists/ks-p-evidence-storage";

const tenant = "11111111-1111-4111-8111-111111111111";
const caseId = "22222222-2222-4222-8222-222222222222";
const objectId = "33333333-3333-4333-8333-333333333333";

describe("KS-P private evidence object controls", () => {
  it("accepts only bounded allow-listed file descriptors and matching extensions", () => {
    expect(validatePhantomEvidenceUploadDescriptor({ fileName: "report.pdf", contentType: "application/pdf", sizeBytes: 1024 }).contentType).toBe("application/pdf");
    expect(() => validatePhantomEvidenceUploadDescriptor({ fileName: "payload.exe", contentType: "application/pdf", sizeBytes: 10 })).toThrow();
    expect(() => validatePhantomEvidenceUploadDescriptor({ fileName: "../report.pdf", contentType: "application/pdf", sizeBytes: 10 })).toThrow();
    expect(() => validatePhantomEvidenceUploadDescriptor({ fileName: "large.pdf", contentType: "application/pdf", sizeBytes: 50 * 1024 * 1024 + 1 })).toThrow();
    expect(() => validatePhantomEvidenceUploadDescriptor({ fileName: "page.html", contentType: "text/html", sizeBytes: 10 })).toThrow();
  });

  it("validates Storage metadata sizes before an object is downloaded", () => {
    expect(validatePhantomEvidenceStoredSize(1)).toBe(1);
    expect(validatePhantomEvidenceStoredSize("52428800")).toBe(50 * 1024 * 1024);
    for (const size of [0, -1, 50 * 1024 * 1024 + 1, Number.NaN, Infinity, "not-a-size", ""]) {
      expect(() => validatePhantomEvidenceStoredSize(size)).toThrow();
    }
  });

  it("generates tenant/case-bound immutable paths and rejects traversal or cross-case paths", () => {
    const descriptor = validatePhantomEvidenceUploadDescriptor({ fileName: "proof.png", contentType: "image/png", sizeBytes: 8 });
    const path = createPhantomEvidenceObjectPath(tenant, caseId, descriptor, objectId);
    expect(path).toBe(`${tenant}/${caseId}/${objectId}.png`);
    expect(validatePhantomEvidenceObjectPath(path, tenant, caseId)).toBe(true);
    expect(validatePhantomEvidenceObjectPath(path, tenant, "44444444-4444-4444-8444-444444444444")).toBe(false);
    expect(validatePhantomEvidenceObjectPath(`${tenant}/${caseId}/../secret.png`, tenant, caseId)).toBe(false);
  });

  it("checks content signatures instead of trusting the declared MIME type", () => {
    expect(() => verifyPhantomEvidenceBytes(new TextEncoder().encode("not a PDF"), "application/pdf")).toThrow();
    expect(() => verifyPhantomEvidenceBytes(new Uint8Array([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]), "image/png")).not.toThrow();
    expect(() => verifyPhantomEvidenceBytes(new TextEncoder().encode("{bad"), "application/json")).toThrow();
  });

  it("calculates a SHA-256 digest from actual bytes", async () => {
    expect(await phantomEvidenceSha256(new TextEncoder().encode("abc"))).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});
