export type BrowserStep =
  | { action: "click"; selector: string }
  | { action: "fill"; selector: string; value: string }
  | { action: "select"; selector: string; value: string }
  | { action: "download"; selector: string }
  | { action: "upload"; selector: string; filename: string; mimeType: string; base64: string }
  | { action: "wait"; milliseconds: number }
  | { action: "screenshot" }
  | { action: "read" };

export type BrowserTask = { url: string; steps: BrowserStep[] };

export function validateBrowserTask(input: unknown): BrowserTask {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Tarefa de navegador inválida.");
  const task = input as Record<string, unknown>;
  if (typeof task.url !== "string" || task.url.length > 2048) throw new Error("Informe uma URL HTTPS válida.");
  let url: URL;
  try { url = new URL(task.url); } catch { throw new Error("URL inválida."); }
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\\.$/, "");
  const ipv4 = host.split(".").map(Number);
  const isIpv4Literal = ipv4.length === 4 && ipv4.every(part => Number.isInteger(part) && part >= 0 && part <= 255);
  const [a, b, c] = ipv4;
  const blockedIpv4Literal = isIpv4Literal && (
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 0 || b === 168)) ||
    (a === 192 && b === 0 && (c === 0 || c === 2)) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113)
  );
  const reservedHost = host === "metadata" || [".localhost", ".local", ".internal", ".home", ".lan", ".test", ".invalid", ".example", ".arpa"]
    .some(suffix => host === suffix.slice(1) || host.endsWith(suffix));
  if (url.protocol !== "https:" || url.username || url.password || reservedHost ||
      blockedIpv4Literal || /^[0-9.]+$/.test(host) || host.includes(":")) {
    throw new Error("O navegador aceita somente endereços HTTPS públicos, sem credenciais embutidas.");
  }
  if (!Array.isArray(task.steps) || task.steps.length > 20) throw new Error("Informe até 20 etapas de navegação.");
  const steps = task.steps.map((raw): BrowserStep => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Etapa de navegador inválida.");
    const step = raw as Record<string, unknown>;
    if (step.action === "read" || step.action === "screenshot") return { action: step.action };
    if (step.action === "wait") {
      if (typeof step.milliseconds !== "number" || !Number.isInteger(step.milliseconds) || step.milliseconds < 0 || step.milliseconds > 5000) throw new Error("Espera limitada a 5 segundos.");
      return { action: "wait", milliseconds: step.milliseconds };
    }
    if (!["click", "fill", "select", "download", "upload"].includes(String(step.action)) || typeof step.selector !== "string" || !step.selector.trim() || step.selector.length > 300) {
      throw new Error("Ação ou seletor de navegador inválido.");
    }
    if (step.action === "download") return { action: "download", selector: step.selector };
    if (step.action === "upload") {
      if (typeof step.filename !== "string" || !/^[^\\/]{1,120}$/.test(step.filename) || step.filename.includes("..") ||
          typeof step.mimeType !== "string" || !["image/png","image/jpeg","image/webp","application/pdf","text/plain","text/csv","application/json","application/zip","application/vnd.openxmlformats-officedocument.wordprocessingml.document","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"].includes(step.mimeType) ||
          typeof step.base64 !== "string" || step.base64.length > 5_600_000 || !/^[A-Za-z0-9+/]*={0,2}$/.test(step.base64)) {
        throw new Error("Arquivo de upload inválido ou excede 4 MB.");
      }
      const size = atob(step.base64).length;
      if (size > 4 * 1024 * 1024) throw new Error("Arquivo de upload excede 4 MB.");
      return { action: "upload", selector: step.selector, filename: step.filename, mimeType: step.mimeType, base64: step.base64 };
    }
    if (step.action === "click") return { action: "click", selector: step.selector };
    if (typeof step.value !== "string" || step.value.length > 2000) throw new Error("Valor de formulário inválido.");
    return { action: step.action as "fill" | "select", selector: step.selector, value: step.value };
  });
  if (steps.filter(step => step.action === "upload").length > 1) throw new Error("Uma sessão aceita no máximo um arquivo de upload.");
  if (steps.filter(step => step.action === "download").length > 1) throw new Error("Uma sessão aceita no máximo um arquivo de download.");
  return { url: url.toString(), steps };
}

/** Fixed Puppeteer program: callers can choose bounded selectors/actions, never execute arbitrary JavaScript. */
export function buildBrowserlessFunction(task: BrowserTask): string {
  const encoded = JSON.stringify(task);
  return `export default async ({ page }) => {
    const task = ${encoded};
    await page.setDefaultTimeout(8000);
    const { lookup } = await import("node:dns/promises");
    const { isIP } = await import("node:net");
    const isPublicAddress = (address) => {
      const family = isIP(address);
      if (family === 4) {
        const [a, b, c, d] = address.split(".").map(Number);
        if (![a,b,c,d].every(value => Number.isInteger(value) && value >= 0 && value <= 255)) return false;
        return !(
          a === 0 || a === 10 || a === 127 || a >= 224 ||
          (a === 100 && b >= 64 && b <= 127) ||
          (a === 169 && b === 254) ||
          (a === 172 && b >= 16 && b <= 31) ||
          (a === 192 && (b === 0 || b === 168)) ||
          (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
          (a === 203 && b === 0 && c === 113)
        );
      }
      if (family === 6) {
        const normalized = address.toLowerCase().split("%")[0];
        const firstGroup = parseInt(normalized.split(":")[0] || "0", 16);
        return firstGroup >= 0x2000 && firstGroup <= 0x3fff &&
          !normalized.startsWith("2001:db8:") &&
          !normalized.startsWith("2001:0:") &&
          !normalized.startsWith("2002:");
      }
      return false;
    };
    await page.setRequestInterception(true);
    page.on("request", request => {
      void (async () => {
        try {
          const target = new URL(request.url());
          if (target.protocol !== "https:") return await request.abort();
          const hostname = target.hostname.toLowerCase().replace(/[.]$/, "");
          if (hostname === "metadata" || [".localhost", ".local", ".internal", ".home", ".lan", ".test", ".invalid", ".example", ".arpa"]
            .some(suffix => hostname === suffix.slice(1) || hostname.endsWith(suffix))) {
            return await request.abort();
          }
          const addresses = isIP(hostname)
            ? [{ address: hostname }]
            : await lookup(hostname, { all: true, verbatim: true });
          if (!addresses.length || addresses.some(({ address }) => !isPublicAddress(address))) {
            return await request.abort();
          }
          await request.continue();
        } catch {
          try { await request.abort(); } catch { /* Request may already be handled. */ }
        }
      })();
    });
    await page.setViewport({ width: 1365, height: 900, deviceScaleFactor: 1 });
    await page.goto(task.url, { waitUntil: "domcontentloaded", timeout: 20000 });
    const results = [];
    let screenshot = null;
    for (const step of task.steps) {
      if (step.action === "click") {
        const element = await page.$(step.selector);
        if (!element) throw new Error("Seletor não encontrado: " + step.selector);
        await element.click();
        results.push({ action: "click", ok: true });
      } else if (step.action === "fill") {
        const element = await page.$(step.selector);
        if (!element) throw new Error("Seletor não encontrado: " + step.selector);
        await element.click();
        await element.evaluate((node) => {
          if (node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement) {
            node.value = "";
            node.dispatchEvent(new Event("input", { bubbles: true }));
          } else if (node.isContentEditable) {
            node.textContent = "";
          }
        });
        await element.type(step.value);
        results.push({ action: "fill", ok: true });
      } else if (step.action === "select") {
        const element = await page.$(step.selector);
        if (!element) throw new Error("Seletor não encontrado: " + step.selector);
        await element.select(step.value);
        results.push({ action: "select", ok: true });
      } else if (step.action === "download") {
        const file = await page.evaluate(async selector => {
          const element = document.querySelector(selector);
          if (!element) throw new Error("Link de download não encontrado.");
          const href = element instanceof HTMLAnchorElement ? element.href : element.getAttribute("href");
          if (!href) throw new Error("O elemento selecionado não possui um link de download.");
          const target = new URL(href, location.href);
          if (target.origin !== location.origin) throw new Error("Downloads externos não autenticados são bloqueados nesta sessão.");
          const response = await fetch(target.href, { credentials: "same-origin" });
          if (!response.ok) throw new Error("Download respondeu com HTTP " + response.status + ".");
          const blob = await response.blob();
          if (blob.size > 3 * 1024 * 1024) throw new Error("Download excede 3 MB.");
          const bytes = new Uint8Array(await blob.arrayBuffer());
          let binary = "";
          for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
          return { filename: (element instanceof HTMLAnchorElement && element.download) || target.pathname.split("/").pop() || "download.bin", mimeType: response.headers.get("content-type") || "application/octet-stream", base64: btoa(binary) };
        }, step.selector);
        results.push({ action: "download", file });
      } else if (step.action === "upload") {
        const element = await page.$(step.selector);
        if (!element) throw new Error("Campo de upload não encontrado: " + step.selector);
        const fs = await import("node:fs/promises");
        const directory = await fs.mkdtemp("/tmp/stinger-upload-");
        const path = directory + "/" + step.filename;
        try {
          await fs.writeFile(path, Buffer.from(step.base64, "base64"));
          await element.uploadFile(path);
        } finally {
          await fs.rm(directory, { recursive: true, force: true });
        }
        results.push({ action: "upload", filename: step.filename, ok: true });
      } else if (step.action === "wait") {
        await new Promise(resolve => setTimeout(resolve, step.milliseconds));
        results.push({ action: "wait", ok: true });
      } else if (step.action === "screenshot") {
        screenshot = await page.screenshot({ encoding: "base64", fullPage: false });
        results.push({ action: "screenshot", ok: true });
      } else if (step.action === "read") {
        const content = await page.evaluate(() => ({
          title: document.title.slice(0, 300),
          url: location.href,
          text: (document.body?.innerText || "").slice(0, 12000),
          links: Array.from(document.querySelectorAll("a[href]")).slice(0, 40).map(a => ({ text: (a.textContent || "").trim().slice(0, 120), href: a.href }))
        }));
        results.push({ action: "read", content });
      }
    }
    return { finalUrl: page.url(), title: await page.title(), results, screenshot };
  };`;
}
