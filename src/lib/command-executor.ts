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
    const executionKey = process.env["COMMAND_CENTER_EXECUTION_KEY"];
    if (!executionKey || data.accessKey !== executionKey) {
      throw new Error("Acesso negado. Informe a chave de execução configurada no servidor.");
    }
    const githubToken = process.env["GITHUB_TOKEN"];
    const geminiKey = process.env["GEMINI_API_KEY"];
    const openaiKey = process.env["OPENAI_API_KEY"];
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
    const executionKey = process.env["COMMAND_CENTER_EXECUTION_KEY"];
    if (!executionKey || data.accessKey !== executionKey) {
      throw new Error("Acesso negado. Informe a chave de execução configurada no servidor.");
    }
    const githubToken = process.env["GITHUB_TOKEN"];
    const openaiKey = process.env["OPENAI_API_KEY"];
    if (!githubToken) throw new Error("Configure GITHUB_TOKEN no servidor para permitir a leitura do repositório.");
    if (!openaiKey) throw new Error("Configure OPENAI_API_KEY no servidor para gerar o relatório de análise.");

    const repository = OWNER + "/" + data.project;
    const repo = await github<{ default_branch: string }>(githubToken, "/repos/" + repository);
    const ref = await github<{ object: { sha: string } }>(githubToken, "/repos/" + repository + "/git/ref/heads/" + encodeURIComponent(repo.default_branch));
    const commit = await github<{ tree: { sha: string } }>(githubToken, "/repos/" + repository + "/git/commits/" + ref.object.sha);
    const tree = await github<{ tree: GitHubTreeItem[]; truncated?: boolean }>(githubToken, "/repos/" + repository + "/git/trees/" + commit.tree.sha + "?recursive=1");
    if (tree.truncated) throw new Error("O GitHub truncou a árvore deste repositório. Não é possível garantir uma análise completa; tente novamente após reduzir arquivos gerados ou dependências versionadas.");

    const sourceExtensions = /\.(tsx?|jsx?|mjs|cjs|json|css|scss|html|md|ya?ml|toml|sql|prisma|sh|py|go|rs|java|kt|swift|vue|svelte)$/i;
    const excluded = /(^|\/)(node_modules|dist|build|coverage|\.git|\.next|\.turbo|vendor|target)(\/|$)|(^|\/)([^/]*\.lock|[^/]*\.min\.[^/]+)$/i;
    const candidates = tree.tree.filter(item =>
      item.type === "blob" &&
      (item.path.startsWith("src/") || item.path.startsWith("supabase/") ||
       /^(package\.json|README\.md|vite\.config\.[^/]+|tsconfig[^/]*\.json|\.env\.example|\.github\/workflows\/[^/]+)$/i.test(item.path)) &&
      sourceExtensions.test(item.path) &&
      !excluded.test(item.path)
    ).sort((a, b) => a.path.localeCompare(b.path));

    if (!candidates.length) throw new Error("Não encontrei arquivos de código ou configuração compatíveis para analisar neste repositório.");

    const CHUNK_CHARS = 14000;
    const BATCH_CHARS = 42000;
    const analysisUnits: Array<{ path: string; part: number; totalParts: number; content: string }> = [];
    const unreadable: string[] = [];
    const inventory: Array<{ path: string; characters: number; parts: number }> = [];

    for (const item of candidates) {
      try {
        const blob = await github<{ content: string; encoding: string }>(githubToken, "/repos/" + repository + "/git/blobs/" + item.sha);
        const content = blob.encoding === "base64"
          ? new TextDecoder().decode(Uint8Array.from(atob(blob.content.replace(/\n/g, "")), c => c.charCodeAt(0)))
          : blob.content;
        if (!content.length) {
          inventory.push({ path: item.path, characters: 0, parts: 1 });
          analysisUnits.push({ path: item.path, part: 1, totalParts: 1, content: "[Arquivo vazio]" });
          continue;
        }
        const totalParts = Math.ceil(content.length / CHUNK_CHARS);
        inventory.push({ path: item.path, characters: content.length, parts: totalParts });
        for (let offset = 0, part = 1; offset < content.length; offset += CHUNK_CHARS, part++) {
          analysisUnits.push({ path: item.path, part, totalParts, content: content.slice(offset, offset + CHUNK_CHARS) });
        }
      } catch (error) {
        unreadable.push(item.path + ": " + (error instanceof Error ? error.message : "erro desconhecido ao buscar arquivo"));
      }
    }

    if (!analysisUnits.length) {
      throw new Error("Nenhum conteúdo pôde ser lido. Arquivos inacessíveis: " + (unreadable.join("; ") || "nenhum detalhe disponível"));
    }

    const batches: typeof analysisUnits[] = [];
    let currentBatch: typeof analysisUnits = [];
    let currentChars = 0;
    for (const unit of analysisUnits) {
      if (currentBatch.length && currentChars + unit.content.length > BATCH_CHARS) {
        batches.push(currentBatch);
        currentBatch = [];
        currentChars = 0;
      }
      currentBatch.push(unit);
      currentChars += unit.content.length;
    }
    if (currentBatch.length) batches.push(currentBatch);

    async function askChatGPT(system: string, user: string, maxTokens: number): Promise<string> {
      const response = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: "Bearer " + openaiKey, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "gpt-4.1",
          temperature: 0.15,
          max_tokens: maxTokens,
          messages: [{ role: "system", content: system }, { role: "user", content: user }],
        }),
      });
      if (!response.ok) throw new Error("ChatGPT (" + response.status + "): " + (await response.text()).slice(0, 500));
      const result = await response.json() as { choices?: Array<{ message?: { content?: string } }> };
      const text = result.choices?.[0]?.message?.content?.trim();
      if (!text) throw new Error("O ChatGPT retornou uma análise vazia.");
      return text;
    }

    const batchReports: string[] = [];
    const batchSystem = "Você é um analista sênior de software. Analise profundamente o conteúdo real dos arquivos deste lote. Explique o que o código faz, identifique bugs e riscos com evidências concretas (arquivo, função, trecho ou símbolo), avalie segurança, desempenho, tratamento de erros, acessibilidade, UX, arquitetura, manutenção e testes. Relacione arquivos quando houver evidência neste lote. Separe fatos comprovados de hipóteses. Não invente testes nem afirme ter visto arquivos que não foram enviados. Arquivos em partes devem ser tratados como partes de um mesmo arquivo, sem concluir que o contexto ausente não existe. Responda em português brasileiro com achados específicos, impacto, gravidade e correção sugerida. Não altere código.";
    for (let index = 0; index < batches.length; index++) {
      const batch = batches[index] ?? [];
      const payload = batch.map(unit =>
        "===== ARQUIVO: " + unit.path + " | PARTE " + unit.part + "/" + unit.totalParts + " =====\n" + unit.content
      ).join("\n\n");
      const report = await askChatGPT(
        batchSystem,
        "Repositório: " + repository + "\nSolicitação do usuário: " + data.request + "\nLote " + (index + 1) + " de " + batches.length + ". Leia todo o conteúdo abaixo e produza achados técnicos específicos:\n\n" + payload,
        3500
      );
      batchReports.push("ANÁLISE DO LOTE " + (index + 1) + "/" + batches.length + "\n" + report);
    }

    const inventoryText = inventory.map(file =>
      "- " + file.path + ": " + file.characters + " caracteres, " + file.parts + " parte(s), conteúdo lido integralmente"
    ).join("\n");
    const unreadableText = unreadable.length
      ? unreadable.map(file => "- " + file).join("\n")
      : "- Nenhum arquivo candidato ficou inacessível.";

    let summaries = batchReports;
    while (summaries.join("\n\n").length > 30000) {
      const groups: string[][] = [];
      let group: string[] = [];
      let size = 0;
      for (const summary of summaries) {
        if (group.length && size + summary.length > 26000) {
          groups.push(group);
          group = [];
          size = 0;
        }
        group.push(summary);
        size += summary.length;
      }
      if (group.length) groups.push(group);
      const reduced: string[] = [];
      for (let i = 0; i < groups.length; i++) {
        reduced.push(await askChatGPT(
          "Você é um revisor técnico que consolida relatórios de auditoria de software. Preserve todos os achados distintos, caminhos, evidências, gravidades e recomendações. Remova apenas duplicações. Não invente fatos nem descarte problemas específicos. Escreva em português brasileiro.",
          "Consolide estes relatórios parciais do repositório " + repository + ", grupo " + (i + 1) + "/" + groups.length + ":\n\n" + (groups[i] ?? []).join("\n\n"),
          3500
        ));
      }
      summaries = reduced;
    }

    const finalReport = await askChatGPT(
      "Você é o analista sênior responsável pelo parecer final do Command Center. Produza uma análise técnica realmente útil, detalhada e crítica com base nos relatórios de leitura e no inventário fornecidos. Explique o comportamento e a arquitetura observados, cruze dependências e integrações entre arquivos quando os achados permitirem, destaque pontos positivos, bugs, riscos de segurança, desempenho, tratamento de erros, acessibilidade, UX, manutenção e testes. Para cada problema informe gravidade, evidência/caminho, impacto e correção recomendada. Priorize ações. Diferencie fatos comprovados de hipóteses. Não invente testes executados, arquivos lidos ou conclusões sem evidência. Se a leitura teve arquivos inacessíveis, destaque a limitação no parecer. Responda em português brasileiro, com as seções: 1. RESUMO DO PROJETO E DO PEDIDO; 2. ARQUIVOS LIDOS; 3. COMO O CÓDIGO FUNCIONA; 4. PONTOS POSITIVOS; 5. ERROS E RISCOS (gravidade e evidências); 6. MELHORIAS RECOMENDADAS (priorizadas); 7. PARECER FINAL. Deixe claro que nenhum arquivo foi alterado.",
      "Repositório: " + repository + "\nBranch: " + repo.default_branch + "\nPedido: " + data.request + "\n\nINVENTÁRIO DE ARQUIVOS CUJO CONTEÚDO FOI OBTIDO:\n" + inventoryText + "\n\nARQUIVOS NÃO ACESSÍVEIS:\n" + unreadableText + "\n\nACHADOS CONSOLIDADOS DAS ANÁLISES EM LOTES:\n" + summaries.join("\n\n"),
      7000
    );

    const footer = "\n\n---\n**Cobertura desta execução:** " + inventory.length + " arquivo(s) lido(s) integralmente, distribuídos em " + analysisUnits.length + " parte(s) de análise e " + batches.length + " lote(s). " + unreadable.length + " arquivo(s) candidato(s) não puderam ser acessados. A análise cobriu arquivos de código/configuração em src/, supabase/ e arquivos selecionados da raiz; dependências, builds, arquivos gerados e binários foram excluídos. Nenhum arquivo foi alterado.";
    return { report: finalReport + footer };
  });

export const listDailyAuditAlerts = createServerFn({ method: "GET" })
  .handler(async () => {
    const githubToken = process.env["GITHUB_TOKEN"];
    if (!githubToken) throw new Error("GITHUB_TOKEN não está configurado no servidor.");
    const issues = await github<Array<{
      number: number;
      title: string;
      body?: string | null;
      html_url: string;
      created_at: string;
      updated_at: string;
      state: "open" | "closed";
      pull_request?: unknown;
    }>>(
      githubToken,
      "/repos/" + OWNER + "/comando-master/issues?state=all&labels=daily-audit&per_page=100"
    );
    return {
      alerts: issues
        .filter(issue => !issue.pull_request)
        .map(({ number, title, body, html_url, created_at, updated_at, state }) => ({
          number, title, body: body ?? "", url: html_url, createdAt: created_at, updatedAt: updated_at, state,
        })),
    };
  });
