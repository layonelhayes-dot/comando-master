import { useEffect, useMemo, useState } from "react";
import { collaborateWithFixedTeam, listGitHubTree, readGitHubFiles, type MultiAiResult } from "@/lib/command-executor";
import { redactSensitiveValues } from "@/lib/secret-redaction";
import {
  decryptVaultBackup, encryptVaultBackup, type VaultFile,
} from "@/lib/specialists/ks-v";
import { redactSecurityText } from "@/lib/specialists/ks-s";

type TreeFile = { path: string; sha: string; type: string; size?: number };
type Props = { project: string; onClose: () => void };

const MAX_VISIBLE_FILES = 250;
const MAX_SELECTED_FILES = 100;
const MAX_FILE_CHARS = 50_000;
const MAX_TOTAL_BYTES = 10 * 1024 * 1024;
const BINARY_EXTENSIONS = new Set([
  "7z", "a", "apk", "avi", "bin", "bmp", "class", "db", "dmg", "doc", "docx",
  "eot", "exe", "gif", "gz", "heic", "ico", "jar", "jpeg", "jpg", "keystore",
  "mp3", "mp4", "o", "otf", "pdf", "png", "ppt", "pptx", "psd", "so", "sqlite",
  "tar", "ttf", "war", "webm", "woff", "woff2", "xls", "xlsx", "zip",
]);
const BLOCKED_SEGMENTS = new Set([
  ".git", ".ssh", ".aws", ".azure", ".gcloud", ".gnupg", ".config", ".docker",
  ".kube", ".terraform", ".npm",
]);
const BLOCKED_NAMES = new Set([
  "credentials", "service-account.json", "application_default_credentials.json",
  "id_rsa", "id_ed25519", "id_ecdsa", "id_dsa", ".npmrc", ".pypirc", ".netrc",
]);
const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/i;

function isBackupCandidate(path: string): boolean {
  if (!path || path.length > 240 || /[\x00-\x1f\x7f]/.test(path)
    || path.startsWith("/") || path.includes("\\") || path.includes(":")
    || path.split("/").some(part => !part || part === "." || part === ".."
      || part.endsWith(".") || part.endsWith(" ")
      || BLOCKED_SEGMENTS.has(part.toLowerCase()) || WINDOWS_RESERVED.test(part))) return false;
  const name = path.split("/").at(-1)!.toLowerCase();
  if (name === ".env" || name.startsWith(".env.") || BLOCKED_NAMES.has(name)
    || [".pem", ".key", ".p12", ".pfx", ".jks", ".keystore", ".tfstate", ".tfstate.backup"]
      .some(suffix => name.endsWith(suffix))) return false;
  const extension = name.includes(".") ? name.split(".").at(-1)! : "";
  return !BINARY_EXTENSIONS.has(extension);
}

function downloadEncryptedBackup(backup: unknown, filename: string) {
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function KsVaultPanel({ project, onClose }: Props) {
  const [treeFiles, setTreeFiles] = useState<TreeFile[]>([]);
  const [branch, setBranch] = useState("");
  const [headSha, setHeadSha] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [verifiedFiles, setVerifiedFiles] = useState<string[]>([]);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [backupReviewContext, setBackupReviewContext] = useState<{project:string;branch:string;headSha:string;fileCount:number;totalBytes:number;paths:string[]}|null>(null);
  const [backupReview, setBackupReview] = useState<MultiAiResult|null>(null);
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewError, setReviewError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setMessage("");
    setTreeFiles([]);
    setSelected([]);
    setVerifiedFiles([]);
    setBackupReviewContext(null);
    setBackupReview(null);
    setReviewError("");
    setPassphrase("");
    setImportFile(null);
    void listGitHubTree(project).then(result => {
      if (!active) return;
      const pathCandidates = result.files.filter(file => file.type === "blob" && isBackupCandidate(file.path));
      const seen = new Set<string>();
      const candidates = pathCandidates.filter(file => {
        if (typeof file.size !== "number" || file.size < 0 || file.size > MAX_FILE_CHARS) return false;
        const key = file.path.normalize("NFC").toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      }).sort((a, b) => a.path.localeCompare(b.path));
      setTreeFiles(candidates.slice(0, MAX_VISIBLE_FILES));
      setBranch(result.branch);
      setHeadSha(result.headSha);
      setSelected(candidates.slice(0, Math.min(MAX_SELECTED_FILES, MAX_VISIBLE_FILES)).map(file => file.path));
      const omitted = pathCandidates.length - candidates.length;
      if (candidates.length > MAX_VISIBLE_FILES) {
        setMessage("O repositório possui " + candidates.length + " arquivos de texto elegíveis. A lista mostra os primeiros " + MAX_VISIBLE_FILES + "; selecione até " + MAX_SELECTED_FILES + " por backup." + (omitted ? " " + omitted + " arquivos grandes ou sem tamanho verificável foram omitidos." : ""));
      } else if (omitted > 0) {
        setMessage(omitted + " arquivos grandes ou sem tamanho verificável foram omitidos da seleção.");
      }
    }).catch(reason => {
      if (active) setError(reason instanceof Error ? reason.message : "Não foi possível carregar os arquivos do projeto.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [project]);

  const visibleFiles = useMemo(() => {
    const query = search.trim().toLowerCase();
    return query ? treeFiles.filter(file => file.path.toLowerCase().includes(query)) : treeFiles;
  }, [treeFiles, search]);

  function toggleFile(path: string) {
    setSelected(current => current.includes(path)
      ? current.filter(item => item !== path)
      : current.length >= MAX_SELECTED_FILES ? current : [...current, path]);
  }

  async function exportBackup() {
    if (selected.length === 0) { setError("Selecione pelo menos um arquivo."); return; }
    if (selected.length > MAX_SELECTED_FILES) { setError("O limite é de 100 arquivos por backup."); return; }
    if (passphrase.length < 16) { setError("A senha do backup precisa ter pelo menos 16 caracteres."); return; }
    setBusy(true);
    setError("");
    setMessage("Lendo arquivos da revisão " + headSha.slice(0, 12) + "...");
    setVerifiedFiles([]);
    try {
      const byPath = new Map(treeFiles.map(file => [file.path, file]));
      for (const path of selected) if (!byPath.has(path)) throw new Error("Arquivo fora da listagem original: " + path);
      const batch = await readGitHubFiles(project, selected, branch, headSha);
      if (batch.headSha !== headSha || batch.branch !== branch || batch.files.length !== selected.length) {
        throw new Error("A revisão do repositório mudou durante a leitura. Reinicie o backup para manter uma origem consistente.");
      }
      const files: VaultFile[] = [];
      let totalBytes = 0;
      for (const item of batch.files) {
        const expected = byPath.get(item.path);
        if (!expected || item.sha !== expected.sha) throw new Error("O SHA de um arquivo não corresponde à listagem inicial: " + item.path);
        if (item.truncated || item.content.length > MAX_FILE_CHARS) throw new Error("Arquivo excede o limite de leitura segura: " + item.path);
        if (redactSecurityText(item.content) !== item.content) throw new Error("Foi detectado conteúdo com formato de segredo em " + item.path + ". Remova esse arquivo da seleção antes de continuar.");
        totalBytes += new TextEncoder().encode(item.content).byteLength;
        if (totalBytes > MAX_TOTAL_BYTES) throw new Error("A seleção excede o limite total de 10 MiB.");
        files.push({ path: item.path, content: item.content });
      }
      const createdAt = new Date().toISOString();
      const backup = await encryptVaultBackup(files, passphrase, { project, branch, headSha, createdAt });
      const projectName = project.split("/").pop() || "ksi-project";
      const date = createdAt.slice(0, 10);
      downloadEncryptedBackup(backup, projectName + "-ksi-vault-" + date + ".json");
      setBackupReviewContext({ project, branch, headSha, fileCount: files.length, totalBytes, paths: files.map(file => file.path) });
      setBackupReview(null);
      setReviewError("");
      setMessage("Backup criptografado gerado: " + files.length + " arquivos · origem autenticada " + project + "@" + headSha.slice(0, 12) + ". A senha não foi armazenada.");
      setPassphrase("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Falha ao gerar backup criptografado.");
      setMessage("");
    } finally {
      setBusy(false);
    }
  }

  async function reviewBackupWithTeam() {
    if (!backupReviewContext) return;
    setReviewBusy(true);
    setReviewError("");
    setBackupReview(null);
    try {
      const result = await collaborateWithFixedTeam({
        component: "ks-v",
        prompt: "Faça uma revisão técnica dos metadados deste backup do KS-V. Avalie cobertura, rastreabilidade da origem, consistência da revisão Git, limites e riscos de restauração. Não peça nem tente inferir senha, chave, conteúdo dos arquivos ou dados ausentes. Separe fatos observados, riscos e recomendações; preserve divergências entre os modelos.",
        context: redactSensitiveValues(JSON.stringify(backupReviewContext)).slice(0, 12_000),
      });
      setBackupReview(result);
    } catch (reason) {
      setReviewError(reason instanceof Error ? redactSensitiveValues(reason.message) : "Não foi possível convocar a equipe fixa do KS-V.");
    } finally {
      setReviewBusy(false);
    }
  }

  async function verifyBackup() {
    if (!importFile) { setError("Selecione um arquivo de backup."); return; }
    if (importFile.size > 20 * 1024 * 1024) { setError("O arquivo de backup excede 20 MiB."); return; }
    if (passphrase.length < 16) { setError("Informe a senha usada na criação do backup."); return; }
    setBusy(true);
    setError("");
    setMessage("Descriptografando e verificando a integridade...");
    setVerifiedFiles([]);
    try {
      const payload = JSON.parse(await importFile.text()) as unknown;
      const restored = await decryptVaultBackup(payload, passphrase);
      setVerifiedFiles(restored.files.map(file => file.path));
      setMessage("Integridade confirmada. " + restored.files.length + " arquivos verificados. Nenhum arquivo foi gravado no repositório.");
      setPassphrase("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível verificar o backup.");
      setMessage("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="fixed right-4 top-20 z-[90] flex max-h-[calc(100vh-6rem)] w-[min(680px,calc(100vw-2rem))] flex-col overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-2xl">
      <header className="flex items-center justify-between border-b border-border px-4 py-3">
        <div>
          <div className="text-xs font-bold tracking-[0.18em] text-muted-foreground">KS-V · KSI VAULT</div>
          <h2 className="mt-1 text-base font-semibold">Backup e integridade do projeto</h2>
          <p className="mt-1 text-xs text-muted-foreground">{project} · {branch || "carregando branch"}</p>
        </div>
        <button type="button" onClick={onClose} disabled={busy} className="rounded-md p-2 hover:bg-accent disabled:opacity-40" aria-label="Fechar Vault">×</button>
      </header>

      <div className="space-y-4 overflow-y-auto p-4">
        <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
          A criptografia é feita localmente no navegador com AES-256-GCM e PBKDF2-SHA-256. A senha não é enviada ao servidor nem armazenada pela KSI. Arquivos de credenciais, chaves privadas e formatos binários são excluídos da seleção.
        </div>

        <section className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Criar backup criptografado</h3>
            <span className="text-xs text-muted-foreground">{selected.length}/{MAX_SELECTED_FILES} selecionados</span>
          </div>
          <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Filtrar arquivos..." className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" />
          <div className="max-h-52 space-y-1 overflow-y-auto rounded-md border border-border p-2">
            {loading && <p className="p-2 text-sm text-muted-foreground">Carregando arquivos do repositório...</p>}
            {!loading && visibleFiles.length === 0 && <p className="p-2 text-sm text-muted-foreground">Nenhum arquivo elegível encontrado.</p>}
            {visibleFiles.map(file => (
              <label key={file.path} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-xs hover:bg-accent">
                <input type="checkbox" checked={selected.includes(file.path)} onChange={() => toggleFile(file.path)} disabled={busy || (!selected.includes(file.path) && selected.length >= MAX_SELECTED_FILES)} />
                <span className="min-w-0 flex-1 truncate">{file.path}</span>
              </label>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">Limites atuais: 100 arquivos, 50 KB por arquivo e 10 MiB no total. O backup fica vinculado à revisão consultada: {headSha ? headSha.slice(0, 12) : "—"}.</p>
        </section>

        <section className="space-y-2 border-t border-border pt-3">
          <h3 className="text-sm font-semibold">Senha de criptografia</h3>
          <input type="password" autoComplete="new-password" value={passphrase} onChange={event => setPassphrase(event.target.value)} placeholder="Mínimo de 16 caracteres" className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm" />
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={exportBackup} disabled={busy || loading || selected.length === 0} className="rounded-md bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">
              {busy ? "Processando..." : "Gerar backup"}
            </button>
          </div>
        </section>

        <section className="space-y-2 border-t border-border pt-3">
          <h3 className="text-sm font-semibold">Verificar backup existente</h3>
          <input type="file" accept=".json,application/json" onChange={event => setImportFile(event.target.files?.[0] ?? null)} className="block w-full text-xs" />
          <button type="button" onClick={verifyBackup} disabled={busy || !importFile} className="rounded-md border border-border px-3 py-2 text-sm font-semibold hover:bg-accent disabled:opacity-50">
            Verificar integridade
          </button>
          {verifiedFiles.length > 0 && <div className="max-h-28 overflow-y-auto rounded-md border border-border p-2 text-xs text-muted-foreground">
            {verifiedFiles.map(path => <div key={path}>{path}</div>)}
          </div>}
        </section>

        {backupReviewContext && <section className="space-y-2 border-t border-border pt-3">
          <div>
            <h3 className="text-sm font-semibold">Revisão Multi-IA dos metadados do backup</h3>
            <p className="mt-1 text-xs text-muted-foreground">Convoca a equipe fixa do KS-V para revisar somente projeto, branch, SHA, quantidade, tamanho e caminhos. Conteúdo dos arquivos, backup criptografado e senha não são enviados.</p>
          </div>
          <button type="button" onClick={reviewBackupWithTeam} disabled={reviewBusy || busy} className="rounded-md border border-border px-3 py-2 text-sm font-semibold hover:bg-accent disabled:opacity-50">
            {reviewBusy ? "Convocando ChatGPT, Gemini e Claude..." : "Revisar metadados com equipe KS-V"}
          </button>
          {reviewError && <p role="alert" className="rounded-md border border-destructive/50 p-3 text-sm text-destructive">{reviewError}</p>}
          {backupReview && <div className="space-y-2 rounded-md border border-border p-3">
            <p className="text-xs font-semibold">{backupReview.complete ? "Equipe KS-V completa" : "Equipe KS-V incompleta"} · {backupReview.attempts.filter(item => item.phase === "independent" && item.status === "succeeded").length}/{backupReview.team.length} respostas iniciais</p>
            {Object.entries(backupReview.contributions).map(([provider, value]) => <article key={"vault-review-"+provider}>
              <h4 className="text-xs font-semibold">{provider.toUpperCase()} · contribuição</h4>
              <pre className="mt-1 whitespace-pre-wrap break-words font-sans text-xs">{value}</pre>
            </article>)}
            {Object.entries(backupReview.reviews).map(([provider, value]) => <article key={"vault-peer-"+provider}>
              <h4 className="text-xs font-semibold">{provider.toUpperCase()} · revisão cruzada</h4>
              <pre className="mt-1 whitespace-pre-wrap break-words font-sans text-xs">{value}</pre>
            </article>)}
            {!backupReview.complete && <p role="status" className="text-xs text-destructive">Participação incompleta. Não interprete esta revisão como validação integral.</p>}
          </div>}
        </section>}
        {message && <p role="status" className="rounded-md border border-border p-3 text-sm">{message}</p>}
        {error && <p role="alert" className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
        <p className="text-xs text-muted-foreground">A verificação não restaura arquivos automaticamente. A restauração no repositório exige uma operação separada, revisão e aprovação explícita do proprietário.</p>
      </div>
    </section>
  );
}
