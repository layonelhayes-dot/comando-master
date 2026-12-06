export type BrowserStep =
  | { action: "click"; selector: string }
  | { action: "fill"; selector: string; value: string }
  | { action: "select"; selector: string; value: string }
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
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const privateIpv4 = /^(?:0|10|127|169\.254|192\.168|172\.(?:1[6-9]|2\d|3[01]))\./;
  if (url.protocol !== "https:" || url.username || url.password || host === "localhost" ||
      host.endsWith(".localhost") || host.endsWith(".local") || privateIpv4.test(host) ||
      /^[0-9.]+$/.test(host) || host.includes(":")) {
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
    if (!["click", "fill", "select"].includes(String(step.action)) || typeof step.selector !== "string" || !step.selector.trim() || step.selector.length > 300) {
      throw new Error("Ação ou seletor de navegador inválido.");
    }
    if (step.action === "click") return { action: "click", selector: step.selector };
    if (typeof step.value !== "string" || step.value.length > 2000) throw new Error("Valor de formulário inválido.");
    return { action: step.action as "fill" | "select", selector: step.selector, value: step.value };
  });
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
        const hostname = target.hostname.toLowerCase();
        const privateAddress = hostname === "localhost" || hostname.endsWith(".localhost") ||
          hostname.endsWith(".local") || /^[0-9.]+$/.test(hostname) || hostname.includes(":") ||
          /^(?:0|10|127|169\.254|192\.168|172\.(?:1[6-9]|2\d|3[01]))\./.test(hostname);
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
