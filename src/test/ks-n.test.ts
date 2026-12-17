import { describe, expect, it } from "vitest";
import { calculateRetryDelay, canInvokeIntegration, validateIntegrationEndpoint, validateIntegrationRedirectChain, validatePinnedIntegrationTarget, validateResolvedIntegrationAddresses } from "../lib/specialists/ks-n";

describe("KS-N", () => {
  it("accepts secure public endpoints and rejects unsafe URL schemes and credentials", () => {
    expect(validateIntegrationEndpoint("https://api.example.com/v1").valid).toBe(true);
    for (const url of [
      "http://example.com", "https://localhost", "https://127.0.0.1", "https://10.0.0.2",
      "https://user:pass@example.com", "file:///etc/passwd",
    ]) expect(validateIntegrationEndpoint(url).valid).toBe(false);
  });

  it("canonicalizes trailing-dot local names and blocks internal suffixes", () => {
    for (const url of ["https://localhost.", "https://service.local.", "https://db.internal.", "https://host.localhost.", "https://printer", "https://router.home.arpa", "https://demo.test", "https://hidden.onion"]) {
      expect(validateIntegrationEndpoint(url).valid).toBe(false);
    }
  });

  it("rejects malformed DNS names and invalid hostname labels", () => {
    for (const url of [
      "https://bad..example.com", "https://-bad.example.com", "https://bad-.example.com",
      "https://bad_label.example.com", "https://a".concat("x".repeat(64), ".com"),
    ]) expect(validateIntegrationEndpoint(url).valid).toBe(false);
    expect(validateIntegrationEndpoint("https://api.example.com").valid).toBe(true);
  });

  it("rejects reserved IPv4 ranges and non-global IPv6 literals", () => {
    for (const url of [
      "https://0.1.2.3", "https://100.64.0.1", "https://169.254.10.20",
      "https://192.0.2.10", "https://198.18.0.1", "https://203.0.113.8",
      "https://[::]", "https://[::1]", "https://[fc00::1]", "https://[fe80::1]",
      "https://[ff02::1]", "https://[2001:db8::1]", "https://[2002::1]",
    ]) expect(validateIntegrationEndpoint(url).valid).toBe(false);
  });

  it("accepts globally-routable IPv6 and public IPv4 endpoints", () => {
    expect(validateIntegrationEndpoint("https://8.8.8.8").valid).toBe(true);
    expect(validateIntegrationEndpoint("https://[2606:4700:4700::1111]").valid).toBe(true);
  });

  it("calculates bounded exponential retry delays and rejects invalid bounds", () => {
    expect(calculateRetryDelay(0)).toBe(500);
    expect(calculateRetryDelay(3)).toBe(4000);
    expect(calculateRetryDelay(20)).toBe(30000);
    expect(() => calculateRetryDelay(-1)).toThrow();
    expect(() => calculateRetryDelay(1, 100, 10)).toThrow();
  });

  it("requires permissions and owner approval for protected integrations", () => {
    expect(canInvokeIntegration(
      { requiredPermissions: ["network:write"], requiresOwnerApproval: true },
      { grantedPermissions: ["network:write"], ownerApproved: false },
    )).toBe(false);
    expect(canInvokeIntegration(
      { requiredPermissions: ["network:read"], requiresOwnerApproval: false },
      { grantedPermissions: ["network:read"], ownerApproved: false },
    )).toBe(true);
  });

  it("fails closed for malformed runtime permission data", () => {
    expect(canInvokeIntegration(
      { requiredPermissions: ["admin"] as never, requiresOwnerApproval: false },
      { grantedPermissions: ["network:read"], ownerApproved: true },
    )).toBe(false);
    expect(canInvokeIntegration(null as never, { grantedPermissions: [], ownerApproved: false })).toBe(false);
  });
  it("validates every DNS answer and rejects mixed public/private address sets", () => {
    expect(validateResolvedIntegrationAddresses(["8.8.8.8", "1.1.1.1"]).valid).toBe(true);
    expect(validateResolvedIntegrationAddresses(["2606:4700:4700::1111"]).valid).toBe(true);
    for (const addresses of [
      ["8.8.8.8", "127.0.0.1"],
      ["10.0.0.1"],
      ["169.254.169.254"],
      ["192.31.196.1"],
      ["192.52.193.1"],
      ["192.175.48.1"],
      ["::1"],
      ["::ffff:127.0.0.1"],
      ["3fff::1"],
      ["not-an-ip"],
      [],
    ]) expect(validateResolvedIntegrationAddresses(addresses).valid).toBe(false);
    expect(validateResolvedIntegrationAddresses(Array.from({ length: 17 }, () => "8.8.8.8")).valid).toBe(false);
  });

  it("validates every redirect target and rejects private redirects, loops and long chains", () => {
    expect(validateIntegrationRedirectChain([
      "https://api.example.com", "https://cdn.example.com/resource",
    ]).valid).toBe(true);
    expect(validateIntegrationRedirectChain([
      "https://api.example.com", "https://127.0.0.1/admin",
    ]).valid).toBe(false);
    expect(validateIntegrationRedirectChain([
      "https://api.example.com", "https://api.example.com",
    ]).valid).toBe(false);
    expect(validateIntegrationRedirectChain(Array.from({ length: 7 }, (_, i) => `https://host${i}.example.com`).concat()).valid).toBe(false);
  });

  it("pins the socket to a previously validated public DNS answer", () => {
    expect(validatePinnedIntegrationTarget({
      url: "https://api.example.com/v1",
      resolvedAddresses: ["8.8.8.8", "1.1.1.1"],
      connectedAddress: "1.1.1.1",
    })).toMatchObject({
      valid: true,
      hostname: "api.example.com",
      pinnedAddress: "1.1.1.1",
      tlsServerName: "api.example.com",
      redirectsAllowed: false,
      requiresPinnedTransport: true,
    });
  });

  it("canonicalizes equivalent IPv6 answers and binds IP-literal endpoints to their exact address", () => {
    expect(validateResolvedIntegrationAddresses([
      "2606:4700:4700::1111",
      "2606:4700:4700:0:0:0:0:1111",
    ])).toMatchObject({ valid: true, addresses: ["2606:4700:4700:0:0:0:0:1111"] });
    expect(validatePinnedIntegrationTarget({
      url: "https://8.8.8.8",
      resolvedAddresses: ["1.1.1.1"],
      connectedAddress: "1.1.1.1",
    }).valid).toBe(false);
    expect(validatePinnedIntegrationTarget({
      url: "https://[2606:4700:4700::1111]",
      resolvedAddresses: ["2606:4700:4700:0:0:0:0:1111"],
      connectedAddress: "2606:4700:4700::1111",
    }).valid).toBe(true);
  });

  it("rejects socket address mismatch, private DNS answers and malformed input", () => {
    expect(validatePinnedIntegrationTarget({
      url: "https://api.example.com",
      resolvedAddresses: ["8.8.8.8"],
      connectedAddress: "1.1.1.1",
    }).valid).toBe(false);
    expect(validatePinnedIntegrationTarget({
      url: "https://api.example.com",
      resolvedAddresses: ["8.8.8.8", "127.0.0.1"],
      connectedAddress: "8.8.8.8",
    }).valid).toBe(false);
    expect(validatePinnedIntegrationTarget(null as never).valid).toBe(false);
  });

});
