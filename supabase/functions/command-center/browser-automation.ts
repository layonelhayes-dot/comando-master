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

const RESERVED_HOST_SUFFIXES = [".localhost", ".local", ".internal", ".test", ".example", ".invalid", ".onion", ".home.arpa", ".lan"];

export function isDisallowedBrowserHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\\[|\\]$/g, "").replace(/\\.$/, "");
  return !host || host === "localhost" || !host.includes(".") ||
    RESERVED_HOST_SUFFIXES.some(suffix => host.endsWith(suffix)) ||
    /^(?:0|10|127|169\\.254|192\\.168|172\\.(?:1[6-9]|2\\d|3[01]))\\./.test(host) ||
    /^[0-9.]+$/.test(host) || host.includes(":");
}

export function validateBrowserTask(input: unknown): BrowserTask {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Tarefa de navegador inválida.");
  const task = input as Record<string, unknown>;
  if (typeof task.url !== "string" || task.url.length > 2048) throw new Error("Informe uma URL HTTPS válida.");
  let url: URL;
  try { url = new URL(task.url); } catch { throw new Error("URL inválida."); }
  const host = url.hostname.toLowerCase().replace(/^\\[|\\]$/g, "").replace(/\\.$/, "");
  if (url.protocol !== "https:" || url.username || url.password || isDisallowedBrowserHost(host)) {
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
    await page.setRequestInterception(true);
    page.on("request", request => {
      try {
        const target = new URL(request.url());
        const hostname = target.hostname.toLowerCase().replace(/\\.$/, "");
        const reservedSuffix = [".localhost", ".local", ".internal", ".test", ".example", ".invalid", ".onion", ".home.arpa", ".lan"];
        const privateAddress = !hostname.includes(".") || hostname === "localhost" ||
          reservedSuffix.some(suffix => hostname.endsWith(suffix)) ||
          /^(?:0|10|127|169\\.254|192\\.168|172\\.(?:1[6-9]|2\\d|3[01]))\\./.test(hostname) ||
          /^[0-9.]+$/.test(hostname) || hostname.includes(":");
        if (target.protocol !== "https:" || privateAddress) return void request.abort();
        void request.continue();
      } catch {
        void request.abort();
      }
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
