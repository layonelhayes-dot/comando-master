export type SecuritySeverity = "critical" | "high" | "medium";
export type SecurityFinding = {
  ruleId: string;
  severity: SecuritySeverity;
  path: string;
  message: string;
  evidence: string;
};

export type SecurityFile = { path: string; content: string };

const SECRET_PATTERNS: Array<{ ruleId: string; pattern: RegExp; message: string }> = [
  { ruleId: "SEC001", pattern: /\bsk-(?:(?:proj|svcacct)-)?[A-Za-z0-9_-]{24,}\b/g, message: "Possível chave OpenAI/DeepSeek exposta." },
  { ruleId: "SEC002", pattern: /\bsk-ant-[A-Za-z0-9_-]{24,}\b/g, message: "Possível chave Anthropic exposta." },
  { ruleId: "SEC003", pattern: /\bAIza[0-9A-Za-z_-]{30,}\b/g, message: "Possível chave Google AI exposta." },
  { ruleId: "SEC004", pattern: /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g, message: "Possível token GitHub exposto." },
  { ruleId: "SEC005", pattern: /\b(?:xai-[A-Za-z0-9_-]{20,}|tvly-[A-Za-z0-9_-]{20,}|vercel_[A-Za-z0-9_-]{20,}|rnd_[A-Za-z0-9_-]{20,})\b/g, message: "Possível token de serviço externo exposto." },
  { ruleId: "SEC006", pattern: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g, message: "Material de chave privada encontrado." },
  { ruleId: "SEC007", pattern: /\b(?:sb_secret_|sbp_)[A-Za-z0-9_-]{16,}\b/g, message: "Possível chave secreta Supabase exposta." },
];


function isEnvSecretFile(path: string): boolean {
  const name = path.split("/").pop() ?? "";
  return /^\.env(?:\.(?!example$).*)?$/i.test(name) || /(?:^|\/)(?:id_rsa|id_ed25519|private\.key)$/i.test(path);
}

function redact(value: string): string {
  return value.length > 12 ? value.slice(0, 5) + "…" + value.slice(-4) : "[redigido]";
}

export function auditSecurityFiles(files: SecurityFile[]): SecurityFinding[] {
  const findings: SecurityFinding[] = [];
  const gitignore = files.find(file => file.path === ".gitignore")?.content ?? "";
  const gitignoreRules = gitignore.split(/\r?\n/).map(line => line.trim());
  const hasGitignore = files.some(file => file.path === ".gitignore");
  const ignoresEnv = gitignoreRules.some(rule => rule === ".env*" || rule === ".env.*" || rule === ".env");
  const preservesEnvExample = gitignoreRules.some(rule => rule === "!.env.example");

  for (const file of files) {
    const normalizedPath = file.path.replaceAll("\\", "/");
    if (isEnvSecretFile(normalizedPath)) {
      findings.push({
        ruleId: "SEC010", severity: "critical", path: file.path,
        message: "Arquivo de ambiente ou chave privada não pode ser versionado.",
        evidence: normalizedPath,
      });
    }

    for (const item of SECRET_PATTERNS) {
      item.pattern.lastIndex = 0;
      for (const match of file.content.matchAll(item.pattern)) {
        findings.push({
          ruleId: item.ruleId, severity: "critical", path: file.path,
          message: item.message, evidence: redact(match[0]),
        });
      }
    }

    if (/^(?:src\/|app\/|pages\/|components\/)/.test(normalizedPath)) {
      const lines = file.content.split(/\r?\n/);
      lines.forEach((line, index) => {
        if (/\b(?:SUPABASE_SERVICE_ROLE_KEY|SUPABASE_SECRET_KEY|service_role)\b/i.test(line) &&
            !/process\.env|Deno\.env|getenv|import\.meta\.env/i.test(line)) {
          findings.push({
            ruleId: "SEC020", severity: "high", path: file.path,
            message: "Referência a credencial privilegiada em código de frontend; confirme que nenhum valor é enviado ao cliente.",
            evidence: "linha " + (index + 1) + ": nome de credencial privilegiada detectado",
          });
        }
      });
    }

    if (/\.sql$/i.test(normalizedPath) && /\bcreate\s+table\b/i.test(file.content) &&
        !/\balter\s+table\b[\s\S]{0,300}\benable\s+row\s+level\s+security\b/i.test(file.content) &&
        !/\benable\s+row\s+level\s+security\b/i.test(file.content)) {
      findings.push({
        ruleId: "SEC030", severity: "high", path: file.path,
        message: "Migration cria tabela sem evidência de ativação de RLS. Revisão obrigatória; o scanner não determina sozinho a exposição da tabela.",
        evidence: "CREATE TABLE sem ENABLE ROW LEVEL SECURITY detectável no mesmo arquivo",
      });
    }
  }

  if (hasGitignore && !ignoresEnv) {
    findings.push({
      ruleId: "SEC011", severity: "high", path: ".gitignore",
      message: "Não foi encontrada regra explícita para ignorar arquivos .env/.env.*. Preserve .env.example como modelo versionável.",
      evidence: "Esperado: .env* e exceção explícita para .env.example.",
    });
  } else if (hasGitignore && !preservesEnvExample) {
    findings.push({
      ruleId: "SEC012", severity: "medium", path: ".gitignore",
      message: "A regra de exclusão de arquivos .env também pode ocultar o modelo .env.example; adicione uma exceção explícita.",
      evidence: "Esperado: !.env.example.",
    });
  }
  return findings;
}

export function hasBlockingSecurityFindings(findings: SecurityFinding[]): boolean {
  return findings.some(finding => finding.severity === "critical" || finding.severity === "high");
}
