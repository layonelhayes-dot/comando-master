import type { SpecialistPermission } from "./contracts";

const PRIVATE_HOST_SUFFIXES = [".localhost", ".local", ".internal", ".home.arpa", ".test", ".example", ".invalid", ".onion"] as const;

function isValidDnsHostname(host: string): boolean {
  if (host.length < 1 || host.length > 253 || host.includes("..")) return false;
  return host.split(".").every((label) =>
    label.length >= 1 && label.length <= 63
    && /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label)
  );
}

function isBlockedIpv4(host: string): boolean {
  const parts = host.split(".");
  if (parts.length !== 4) return false;
  const octets = parts.map(Number);
  if (!octets.every((part) => Number.isInteger(part) && part >= 0 && part <= 255)) return false;
  const [a, b, c] = octets as [number, number, number, number];
  return a === 0 || a === 10 || a === 127 || a >= 224
    || (a === 100 && b >= 64 && b <= 127)
    || (a === 169 && b === 254)
    || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 0)
    || (a === 192 && b === 2)
    || (a === 192 && b === 31 && c === 196)
    || (a === 192 && b === 52 && c === 193)
    || (a === 192 && b === 88 && c === 99)
    || (a === 192 && b === 175 && c === 48)
    || (a === 192 && b === 168)
    || (a === 198 && (b === 18 || b === 19))
    || (a === 198 && b === 51 && c === 100)
    || (a === 203 && b === 0 && c === 113);
}

/** Parses an IPv6 literal into eight 16-bit groups. URL has already validated the literal syntax. */
function parseIpv6(host: string): number[] | null {
  let value = host.toLowerCase().replace(/^\[|\]$/g, "");
  if (value.includes("%")) return null; // Zone identifiers are not accepted.
  if (value.includes(".")) {
    const lastColon = value.lastIndexOf(":");
    if (lastColon < 0) return null;
    const ipv4 = value.slice(lastColon + 1).split(".").map(Number);
    if (ipv4.length !== 4 || !ipv4.every((part) => Number.isInteger(part) && part >= 0 && part <= 255)) return null;
    const high = ((ipv4[0]! << 8) | ipv4[1]!) >>> 0;
    const low = ((ipv4[2]! << 8) | ipv4[3]!) >>> 0;
    value = value.slice(0, lastColon + 1) + high.toString(16) + ":" + low.toString(16);
  }
  const halves = value.split("::");
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(":") : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const parseGroups = (groups: string[]) => groups.map((group) => /^[0-9a-f]{1,4}$/.test(group) ? Number.parseInt(group, 16) : -1);
  const leftValues = parseGroups(left), rightValues = parseGroups(right);
  if ([...leftValues, ...rightValues].some((part) => part < 0)) return null;
  if (halves.length === 1) return leftValues.length === 8 ? leftValues : null;
  const zeros = 8 - leftValues.length - rightValues.length;
  if (zeros < 1) return null;
  return [...leftValues, ...Array.from({ length: zeros }, () => 0), ...rightValues];
}

function normalizeIpv6(host: string): string | null {
  const groups = parseIpv6(host);
  return groups ? groups.map(group => group.toString(16)).join(":") : null;
}

function isBlockedIpv6(host: string): boolean {
  const groups = parseIpv6(host);
  if (!groups) return true;
  // Only globally-routable unicast space (2000::/3) is accepted.
  if ((groups[0]! & 0xe000) !== 0x2000) return true;
  // Documentation and 6to4 ranges are not valid public integration targets.
  if (groups[0] === 0x2001 && (groups[1]! <= 0x01ff || groups[1] === 0x0db8)) return true;
  if (groups[0] === 0x2002 || groups[0] === 0x3ffe || (groups[0] === 0x3fff && (groups[1]! & 0xf000) === 0)) return true;
  return false;
}

export function validateIntegrationEndpoint(input: string) {
  try {
    const url = new URL(input);
    const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.+$/, "");
    if (url.protocol !== "https:") return { valid: false, reason: "Only HTTPS endpoints are allowed." };
    if (url.username || url.password) return { valid: false, reason: "Credentials must not be embedded in endpoint URLs." };
    if (!host || host === "localhost" || (!host.includes(":") && !host.includes("."))
      || PRIVATE_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))) {
      return { valid: false, reason: "Local and internal hosts are not allowed." };
    }
    if (!host.includes(":") && !/^\d+(?:\.\d+){0,3}$/.test(host) && !isValidDnsHostname(host)) {
      return { valid: false, reason: "Endpoint hostname is malformed or contains invalid DNS labels." };
    }
    if (host.includes(":")) {
      if (isBlockedIpv6(host)) return { valid: false, reason: "Non-global, private, or reserved IPv6 addresses are not allowed." };
    } else if (/^\d+(?:\.\d+){0,3}$/.test(host) && isBlockedIpv4(host)) {
      return { valid: false, reason: "Private, loopback, link-local, or reserved IPv4 addresses are not allowed." };
    }
    return { valid: true, normalized: url.toString(), reason: null };
  } catch {
    return { valid: false, reason: "Endpoint URL is invalid." };
  }
}

export function calculateRetryDelay(attempt: number, baseMs = 500, maxMs = 30_000) {
  if (!Number.isInteger(attempt) || attempt < 0) throw new Error("Retry attempt must be a non-negative integer.");
  if (!Number.isFinite(baseMs) || baseMs < 1 || !Number.isFinite(maxMs) || maxMs < baseMs) {
    throw new Error("Retry bounds are invalid.");
  }
  return Math.min(maxMs, baseMs * 2 ** Math.min(attempt, 30));
}

const PERMISSIONS = new Set<SpecialistPermission>([
  "project:read", "project:write", "tests:run", "network:read", "network:write",
  "assets:write", "security:inspect", "finance:read", "finance:write",
  "database:read", "database:write", "repository:read", "repository:write",
]);

export function canInvokeIntegration(
  integration: { requiredPermissions: readonly SpecialistPermission[]; requiresOwnerApproval: boolean },
  context: { grantedPermissions: readonly SpecialistPermission[]; ownerApproved: boolean },
) {
  if (!integration || typeof integration !== "object" || !Array.isArray(integration.requiredPermissions)
    || !context || typeof context !== "object" || !Array.isArray(context.grantedPermissions)
    || typeof integration.requiresOwnerApproval !== "boolean" || typeof context.ownerApproved !== "boolean") return false;
  if (![...integration.requiredPermissions, ...context.grantedPermissions].every((permission) =>
    typeof permission === "string" && PERMISSIONS.has(permission as SpecialistPermission))) return false;
  return integration.requiredPermissions.every((permission) => context.grantedPermissions.includes(permission))
    && (!integration.requiresOwnerApproval || context.ownerApproved);
}

/**
 * Validates every DNS answer before a future connector opens a socket.
 * Callers must validate the complete answer set, not just one selected address.
 */
export function validateResolvedIntegrationAddresses(input: unknown) {
  if (!Array.isArray(input) || input.length < 1 || input.length > 16) {
    return { valid: false, addresses: [] as string[], reason: "DNS resolution must return between 1 and 16 addresses." };
  }
  const normalized: string[] = [];
  for (const raw of input) {
    if (typeof raw !== "string") return { valid: false, addresses: [], reason: "DNS returned a non-text address." };
    if (raw.includes(":")) {
      const groups = parseIpv6(raw);
      if (!groups || isBlockedIpv6(raw)) {
        return { valid: false, addresses: [], reason: "DNS returned a private, reserved, malformed or non-global IPv6 address." };
      }
      const canonical = normalizeIpv6(raw);
      if (!canonical) return { valid: false, addresses: [], reason: "DNS returned a malformed IPv6 address." };
      normalized.push(canonical);
      continue;
    }
    const parts = raw.split(".");
    if (parts.length !== 4 || !parts.every((part) => /^(?:0|[1-9]\d{0,2})$/.test(part) && Number(part) <= 255)) {
      return { valid: false, addresses: [], reason: "DNS returned a malformed IPv4 address." };
    }
    if (isBlockedIpv4(raw)) {
      return { valid: false, addresses: [], reason: "DNS returned a private, loopback, link-local or reserved IPv4 address." };
    }
    normalized.push(parts.map(Number).join("."));
  }
  return { valid: true, addresses: [...new Set(normalized)], reason: null };
}

/** Validates the initial endpoint and every redirect target, with a five-hop maximum. */
export function validateIntegrationRedirectChain(input: unknown) {
  if (!Array.isArray(input) || input.length < 1 || input.length > 6) {
    return { valid: false, urls: [] as string[], reason: "Redirect chain must contain one endpoint and at most five redirects." };
  }
  const urls: string[] = [];
  const seen = new Set<string>();
  for (const raw of input) {
    if (typeof raw !== "string") return { valid: false, urls: [], reason: "Redirect target must be a URL string." };
    const checked = validateIntegrationEndpoint(raw);
    if (!checked.valid || !checked.normalized) return { valid: false, urls: [], reason: checked.reason };
    if (seen.has(checked.normalized)) return { valid: false, urls: [], reason: "Redirect chain contains a loop." };
    seen.add(checked.normalized);
    urls.push(checked.normalized);
  }
  return { valid: true, urls, reason: null };
}


/**
 * Builds a pinned connection target after DNS resolution.
 * The transport adapter must connect to pinnedAddress directly, preserve tlsServerName,
 * and disable automatic redirects; a normal fetch(url) does not enforce this contract.
 */
export function validatePinnedIntegrationTarget(input: {
  url: unknown;
  resolvedAddresses: unknown;
  connectedAddress: unknown;
}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { valid: false, reason: "Endpoint and connected address are required." };
  }
  if (typeof input.url !== "string" || typeof input.connectedAddress !== "string") {
    return { valid: false, reason: "Endpoint and connected address are required." };
  }
  const endpoint = validateIntegrationEndpoint(input.url);
  if (!endpoint.valid || !endpoint.normalized) return { valid: false, reason: endpoint.reason };
  const resolved = validateResolvedIntegrationAddresses(input.resolvedAddresses);
  if (!resolved.valid) return { valid: false, reason: resolved.reason };
  const connected = validateResolvedIntegrationAddresses([input.connectedAddress]);
  if (!connected.valid || !connected.addresses[0]) {
    return { valid: false, reason: connected.reason ?? "Connected address is invalid." };
  }
  if (!resolved.addresses.includes(connected.addresses[0])) {
    return { valid: false, reason: "The socket connected to an address outside the validated DNS answer set." };
  }
  const hostname = new URL(endpoint.normalized).hostname.replace(/^\[|\]$/g, "").toLowerCase();
  const literalAddress = hostname.includes(":")
    ? normalizeIpv6(hostname)
    : /^\d+(?:\.\d+){3}$/.test(hostname)
      ? hostname.split(".").map(Number).join(".")
      : null;
  if (literalAddress && (!resolved.addresses.includes(literalAddress) || connected.addresses[0] !== literalAddress)) {
    return { valid: false, reason: "An IP-literal endpoint must connect to that exact validated address." };
  }
  return {
    valid: true,
    url: endpoint.normalized,
    hostname,
    pinnedAddress: connected.addresses[0],
    tlsServerName: hostname,
    redirectsAllowed: false as const,
    requiresPinnedTransport: true as const,
    reason: null,
  };
}
