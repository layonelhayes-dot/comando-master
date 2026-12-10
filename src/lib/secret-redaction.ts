const LABELED_SECRET = /^(\s*(?:[A-Z0-9_.-]*(?:API[_-]?KEY|API[_-]?SECRET|ACCESS[_-]?TOKEN|AUTH[_-]?TOKEN|SERVICE[_-]?ROLE[_-]?KEY|TOKEN|BEARER|PASSWORD|PASSWD|SECRET[_-]?KEY|SECRET|CLIENT[_-]?SECRET|PRIVATE[_-]?KEY|DATABASE[_-]?URL|DB[_-]?PASSWORD|WEBHOOK[_-]?SECRET|SIGNING[_-]?SECRET|JWT[_-]?SECRET)[A-Z0-9_.-]*)\s*[:=]\s*).+$/i;

const TOKEN_PATTERNS = [
  /\\bnvapi-[A-Za-z0-9_-]{20,}\\b/g,
  /\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{20,}\b/g,
  /\bvercel_[A-Za-z0-9_-]{20,}\b/g,
  /\brnd_[A-Za-z0-9_-]{20,}\b/g,
  /\bAIza[0-9A-Za-z_-]{30,}\b/g,
  /\btvly-[A-Za-z0-9_-]{20,}\b/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
  /\bsbp_[A-Za-z0-9_-]{16,}\b/g,
  /\bsb_secret_[A-Za-z0-9_-]{16,}\b/g,
  /\bsb_publishable_[A-Za-z0-9_-]{16,}\b/g,
  /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g,
  /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}\b/g,
  /\bwhsec_[A-Za-z0-9]{16,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
];

const PRIVATE_KEY_BLOCK = /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/g;

/** Redacts common credentials before any message is persisted or sent to a model. */
export function redactSensitiveValues(message: string): string {
  if (typeof message !== "string" || !message) return "";
  return message
    .split("\n")
    .map(line => {
      const labeled = line.match(LABELED_SECRET);
      if (labeled) return labeled[1] + "[SEGREDO OCULTADO]";
      return TOKEN_PATTERNS.reduce((value, pattern) => value.replace(pattern, "[SEGREDO OCULTADO]"), line);
    })
    .join("\n")
    .replace(PRIVATE_KEY_BLOCK, "[CHAVE PRIVADA OCULTADA]")
    .replace(/(https?:\/\/)[^\s/@:]+:[^\s/@]+@/gi, "$1[USUARIO:SENHA]@");
}
