import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const OWNER = "layonelhayes-dot";
const MAX_CONTEXT_CHARS = 18_000;
const MAX_CHANGED_FILES = 8;

type GitHubTreeItem = { path: string; mode: string; type: string; sha: string; size?: number };
type FileChange = { path: string; content: string };

async function github<T>(token: string, path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...init.headers,
    },
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`GitHub (${response.status}): ${detail.slice(0, 500)}`);
  }
  return response.json() as Promise<T>;
}

async function runGemini(apiKey: string, request: string, project: string, tree: string[]) {
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text:
          `Você é o agente de análise do Command Center. Analise o pedido para o repositório ${OWNER}/${project}. Não altere arquivos. Identifique riscos, arquivos provavelmente envolvidos e critérios de conclusão. Seja objetivo.\n\nArquivos disponíveis:\n${tree.slice(0, 100).join("\n")}\n\nSolicitação:\n${request}`
        }] }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 1200 },
      }),
    },
  );
  if (!response.ok) throw new Error(`Gemini (${response.status}): ${(await response.text()).slice(0, 400)}`);
  const data = await response.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
  return data.candidates?.[0]?.content?.parts?.map(part => part.text ?? "").join("\n") ?? "";
}

async function runChatGPT(apiKey: string, request: string, project: string, analysis: string, files: Array<{ path: string; content: string }>) {
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "gpt-4.1",
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content:
          "Você é o agente implementador de um sistema de desenvolvimento. Retorne SOMENTE um JSON válido no formato {summary:string, files:[{path:string,content:string}]}. Edite apenas arquivos necessários. Preserve funcionalidades existentes. Nunca inclua segredos, binários, arquivos de dependências ou arquivos gerados. Se não for possível implementar com segurança, retorne files vazio e explique em summary."
        },
        { role: "user", content: JSON.stringify({
          repository: `${OWNER}/${project}`,
          request,
          geminiAnalysis: analysis,
          currentFiles: files,
          constraints: [
            "Aplique a alteração solicitada no código existente.",
            "Não invente integrações, credenciais ou resultados de testes.",
            "Não modifique package-lock, pnpm-lock, yarn.lock, dist, .env ou arquivos de segredo.",
            "Responda com conteúdo completo de cada arquivo modificado.",
          ],
        }) },
      ],
    }),
  });
  if (!response.ok) throw new Error(`ChatGPT (${response.status}): ${(await response.text()).slice(0, 400)}`);
  const data = await response.json() as { choices?: Array<{ message?: { content?: string } }> };
  const raw = data.choices?.[0]?.message?.content;
  if (!raw) throw new Error("ChatGPT não retornou um plano de alterações.");
  const parsed = JSON.parse(raw) as { summary?: string; files?: FileChange[] };
  if (!Array.isArray(parsed.files)) throw new Error("Resposta de implementação inválida.");
  return { summary: parsed.summary ?? "Alterações preparadas.", files: parsed.files };
}

export const executeProjectChanges = createServerFn({ method: "POST" })
  .inputValidator(z.object({
    project: z.enum(["comando-master", "Controle", "molde-master", "pdv-loja-paqueta"]),
    request: z.string().min(3).max(8000),
    accessKey: z.string().min(1).max(256),
  }))
  .handler(async ({ data }) => {
    const executionKey = process.env.COMMAND_CENTER_EXECUTION_KEY;
    if (!executionKey || data.accessKey !== executionKey) {
      throw new Error("Acesso negado. Informe a chave de execução configurada no servidor.");
    }
    const githubToken = process.env.GITHUB_TOKEN;
    const geminiKey = process.env.GEMINI_API_KEY;
    const openaiKey = process.env.OPENAI_API_KEY;
    const missing = [
      ...(!githubToken ? ["GITHUB_TOKEN"] : []),
      ...(!geminiKey ? ["GEMINI_API_KEY"] : []),
      ...(!openaiKey ? ["OPENAI_API_KEY"] : []),
    ];
    if (missing.length) {
      throw new Error(`Configure os segredos no servidor: ${missing.join(", ")}.`);
    }

    const repository = `${OWNER}/${data.project}`;
    const repo = await github<{ default_branch: string }>(githubToken!, `/repos/${repository}`);
    const branch = repo.default_branch;
    const ref = await github<{ object: { sha: string } }>(githubToken!, `/repos/${repository}/git/ref/heads/${encodeURIComponent(branch)}`);
    const headSha = ref.object.sha;
    const commit = await github<{ tree: { sha: string } }>(githubToken!, `/repos/${repository}/git/commits/${headSha}`);
    const tree = await github<{ tree: GitHubTreeItem[]; truncated?: boolean }>(githubToken!, `/repos/${repository}/git/trees/${commit.tree.sha}?recursive=1`);
    if (tree.truncated) throw new Error("O repositório é grande demais para análise automática nesta execução.");

    const candidates = tree.tree.filter(item =>
      item.type === "blob" &&
      (item.path === "package.json" || item.path.startsWith("src/")) &&
      /\.(tsx?|jsx?|json|css|html)$/.test(item.path) &&
      !/(node_modules|dist|build|\.lock|\.min\.)/.test(item.path)
    ).slice(0, 18);

    const currentFiles: Array<{ path: string; content: string }> = [];
    let usedChars = 0;
    for (const item of candidates) {
      if (usedChars >= MAX_CONTEXT_CHARS) break;
      const blob = await github<{ content: string; encoding: string }>(githubToken!, `/repos/${repository}/git/blobs/${item.sha}`);
      const content = blob.encoding === "base64"
        ? decodeURIComponent(escape(atob(blob.content.replace(/\n/g, ""))))
        : blob.content;
      const clipped = content.slice(0, Math.min(7000, MAX_CONTEXT_CHARS - usedChars));
      currentFiles.push({ path: item.path, content: clipped });
      usedChars += clipped.length;
    }

    const analysis = await runGemini(geminiKey!, data.request, data.project, tree.tree.map(item => item.path));
    const result = await runChatGPT(openaiKey!, data.request, data.project, analysis, currentFiles);
    if (!result.files.length) throw new Error(result.summary || "Nenhum arquivo foi alterado.");
    if (result.files.length > MAX_CHANGED_FILES) throw new Error(`A implementação excedeu o limite de ${MAX_CHANGED_FILES} arquivos por execução.`);

    const existingPaths = new Set(tree.tree.map(item => item.path));
    const blobs: Array<{ path: string; mode: "100644"; type: "blob"; sha: string }> = [];
    for (const file of result.files) {
      if (!file.path || file.path.startsWith("/") || file.path.split("/").includes("..") ||
          /(^|\/)(\.env[^/]*|node_modules|dist|\.git)(\/|$)/i.test(file.path) ||
          /(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock)$/.test(file.path) ||
          typeof file.content !== "string" || file.content.length > 100_000) {
        throw new Error(`Caminho ou conteúdo não permitido: ${file.path || "(vazio)"}`);
      }
      if (!existingPaths.has(file.path)) {
        throw new Error(`O agente tentou criar um arquivo novo (${file.path}). Por segurança, esta versão só atualiza arquivos existentes.`);
      }
      const blob = await github<{ sha: string }>(githubToken!, `/repos/${repository}/git/blobs`, {
        method: "POST",
        body: JSON.stringify({ content: file.content, encoding: "utf-8" }),
      });
      blobs.push({ path: file.path, mode: "100644", type: "blob", sha: blob.sha });
    }

    const nextTree = await github<{ sha: string }>(githubToken!, `/repos/${repository}/git/trees`, {
      method: "POST",
      body: JSON.stringify({ base_tree: commit.tree.sha, tree: blobs }),
    });
    const nextCommit = await github<{ sha: string }>(githubToken!, `/repos/${repository}/git/commits`, {
      method: "POST",
      body: JSON.stringify({
        message: `Command Center: ${result.summary.slice(0, 60)}`,
        tree: nextTree.sha,
        parents: [headSha],
      }),
    });
    await github(githubToken!, `/repos/${repository}/git/refs/heads/${encodeURIComponent(branch)}`, {
      method: "PATCH",
      body: JSON.stringify({ sha: nextCommit.sha, force: false }),
    });

    return {
      success: true,
      summary: result.summary,
      analysis,
      changedFiles: result.files.map(file => file.path),
      commitSha: nextCommit.sha,
      commitUrl: `https://github.com/${repository}/commit/${nextCommit.sha}`,
      note: "Commit enviado ao GitHub. A compilação e o deploy dependem do workflow configurado no repositório.",
    };
  });


export const analyzeProjectIdea = createServerFn({ method: "POST" })
  .inputValidator(z.object({
    project: z.enum(["comando-master", "Controle", "molde-master", "pdv-loja-paqueta"]),
    request: z.string().min(3).max(8000),
    accessKey: z.string().min(1).max(256),
  }))
  .handler(async ({ data }) => {
    const executionKey = process.env.COMMAND_CENTER_EXECUTION_KEY;
    if (!executionKey || data.accessKey !== executionKey) {
      throw new Error("Acesso negado. Informe a chave de execução configurada no servidor.");
    }
    const githubToken = process.env.GITHUB_TOKEN;
    const geminiKey = process.env.GEMINI_API_KEY;
    const openaiKey = process.env.OPENAI_API_KEY;
    const missing = [
      ...(!githubToken ? ["GITHUB_TOKEN"] : []),
      ...(!geminiKey ? ["GEMINI_API_KEY"] : []),
      ...(!openaiKey ? ["OPENAI_API_KEY"] : []),
    ];
    if (missing.length) throw new Error(`Configure os segredos no servidor para habilitar a análise conjunta: ${missing.join(", ")}.`);

    const repository = `${OWNER}/${data.project}`;
    const repo = await github<{ default_branch: string }>(githubToken!, `/repos/${repository}`);
    const ref = await github<{ object: { sha: string } }>(githubToken!, `/repos/${repository}/git/ref/heads/${encodeURIComponent(repo.default_branch)}`);
    const commit = await github<{ tree: { sha: string } }>(githubToken!, `/repos/${repository}/git/commits/${ref.object.sha}`);
    const tree = await github<{ tree: GitHubTreeItem[]; truncated?: boolean }>(githubToken!, `/repos/${repository}/git/trees/${commit.tree.sha}?recursive=1`);
    if (tree.truncated) throw new Error("O repositório é grande demais para análise automática nesta execução.");

    const relevantPaths = tree.tree.filter(item =>
      item.type === "blob" &&
      (item.path === "package.json" || item.path.startsWith("src/")) &&
      /\.(tsx?|jsx?|json|css|html)$/.test(item.path) &&
      !/(node_modules|dist|build|\.lock|\.min\.)/.test(item.path)
    ).slice(0, 12);
    const context: Array<{ path: string; content: string }> = [];
    let used = 0;
    for (const item of relevantPaths) {
      if (used >= 10000) break;
      const blob = await github<{ content: string; encoding: string }>(githubToken!, `/repos/${repository}/git/blobs/${item.sha}`);
      const content = blob.encoding === "base64"
        ? new TextDecoder().decode(Uint8Array.from(atob(blob.content.replace(/\n/g, "")), c => c.charCodeAt(0)))
        : blob.content;
      const excerpt = content.slice(0, Math.min(2500, 10000 - used));
      context.push({ path: item.path, content: excerpt });
      used += excerpt.length;
    }

    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${openaiKey!}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "gpt-4.1",
        temperature: 0.2,
        messages: [
          { role: "system", content: "Você é o agente ChatGPT responsável pelo modo Analisar do Command Center. Leia de verdade os conteúdos dos arquivos fornecidos; não responda apenas que a análise foi concluída. Baseie cada observação nos arquivos lidos, cite os caminhos dos arquivos e, quando possível, explique trechos, dependências, fluxo de execução e consequências. Se o pedido envolver um arquivo específico que não esteja no contexto, informe isso claramente e não finja tê-lo lido. Identifique problemas concretos, evidências, riscos técnicos/de segurança/dados/UX/manutenção e recomendações priorizadas. Não implemente nada nem proponha um commit. Entregue em português brasileiro, com as seções: RESUMO DO PEDIDO; ARQUIVOS LIDOS; O QUE ENCONTREI; PROBLEMAS E EVIDÊNCIAS; RECOMENDAÇÕES; CONCLUSÃO. Diferencie fatos observados de hipóteses. Termine dizendo que nenhum arquivo foi alterado." },
          { role: "user", content: JSON.stringify({ repository, request: data.request, filesRead: context }) }
        ],
      }),
    });
    if (!response.ok) throw new Error(`ChatGPT (${response.status}): ${(await response.text()).slice(0, 400)}`);
    const result = await response.json() as { choices?: Array<{ message?: { content?: string } }> };
    const report = result.choices?.[0]?.message?.content?.trim();
    if (!report) throw new Error("Não foi possível gerar o parecer consolidado.");
    return { report, geminiAnalysis };
  });
