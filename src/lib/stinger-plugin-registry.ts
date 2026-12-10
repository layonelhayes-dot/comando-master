export type StingerPluginId =
  | "openai"
  | "gemini"
  | "nvidia-nemotron"
  | "github"
  | "supabase"
  | "image-generation"
  | "vercel"
  | "render"
  | "web-search"
  | "browser-automation"
  | "file-processing"
  | "image-vision"\n  | "ks-bt"\n  | "ks-t"\n  | "ks-3d"\n  | "ks-s"\n  | "ks-v"\n  | "ks-i"\n  | "ks-n"\n  | "ks-ts";

export type StingerPluginDefinition = {
  id: StingerPluginId;
  name: string;
  description: string;
  credentialProvider?: "openai" | "gemini" | "nvidia-nemotron" | "github" | "supabase" | "tavily" | "vercel" | "render" | "browserless";
  requiresConfirmation: "never" | "critical-actions-only";
  availability: "implemented" | "planned";
};

export const STINGER_PLUGIN_CATALOG: readonly StingerPluginDefinition[] = [
  { id:"openai", name:"OpenAI", description:"Raciocínio principal e geração de imagens", credentialProvider:"openai", requiresConfirmation:"critical-actions-only", availability:"implemented" },
  { id:"gemini", name:"Google Gemini", description:"Modelo auxiliar e contingência", credentialProvider:"gemini", requiresConfirmation:"critical-actions-only", availability:"implemented" },
  { id:"nvidia-nemotron", name:"NVIDIA Nemotron 3 Ultra", description:"Inferência integrada ao roteamento STINGER como contingência e revisor técnico opcional; requer chave NVIDIA válida e ativação pelo owner", credentialProvider:"nvidia-nemotron", requiresConfirmation:"critical-actions-only", availability:"implemented" },
  { id:"github", name:"GitHub", description:"Criar e consultar repositórios, ler arquivos, Pull Requests e CI", credentialProvider:"github", requiresConfirmation:"critical-actions-only", availability:"implemented" },
  { id:"supabase", name:"Supabase", description:"Cofre criptografado e integração de projetos", credentialProvider:"supabase", requiresConfirmation:"critical-actions-only", availability:"implemented" },
  { id:"image-generation", name:"Geração de imagens", description:"Criação de imagens no próprio chat usando OpenAI", credentialProvider:"openai", requiresConfirmation:"critical-actions-only", availability:"implemented" },
  { id:"vercel", name:"Vercel", description:"Consulta de projetos e estado de conexão; ações de deploy ficam sob confirmação crítica", credentialProvider:"vercel", requiresConfirmation:"critical-actions-only", availability:"implemented" },
  { id:"render", name:"Render", description:"Consulta de serviços e estado de conexão; alterações ficam sob confirmação crítica", credentialProvider:"render", requiresConfirmation:"critical-actions-only", availability:"implemented" },
  { id:"web-search", name:"Pesquisa na web", description:"Pesquisa externa e links direcionados com fontes HTTPS", credentialProvider:"tavily", requiresConfirmation:"never", availability:"implemented" },
  { id:"browser-automation", name:"Navegador automatizado", description:"Navegar, clicar, preencher formulários, ler páginas e capturar screenshots via Browserless", credentialProvider:"browserless", requiresConfirmation:"critical-actions-only", availability:"implemented" },
  { id:"file-processing", name:"Arquivos", description:"Inspecionar e criar ZIP, extrair texto de PDF/DOCX/XLSX e converter CSV/JSON", requiresConfirmation:"never", availability:"implemented" },
  { id:"image-vision", name:"Visão de imagens", description:"Analisar screenshots e imagens com visão computacional", credentialProvider:"openai", requiresConfirmation:"never", availability:"implemented" },\n  { id:"ks-bt", name:"KS-BT — KSI Bot Tester", description:"Planejamento e análise de testes com execução somente em runner autorizado", requiresConfirmation:"critical-actions-only", availability:"implemented" },\n  { id:"ks-t", name:"KS-T — KSI Transformium", description:"Avaliação gratuita de tecnologias; integração depende de aprovação do proprietário", requiresConfirmation:"critical-actions-only", availability:"implemented" },\n  { id:"ks-3d", name:"KS-3D — KSI 3D Generative Engine", description:"Geometria procedural offline e exportação OBJ/ASCII STL", requiresConfirmation:"critical-actions-only", availability:"implemented" },\n  { id:"ks-s", name:"KS-S — KSI Sentinel", description:"Auditoria e normalização de evidências de segurança", requiresConfirmation:"critical-actions-only", availability:"implemented" },\n  { id:"ks-v", name:"KS-V — KSI Vault", description:"Integridade SHA-256 e pré-validação de restauração", requiresConfirmation:"critical-actions-only", availability:"implemented" },\n  { id:"ks-i", name:"KS-I — KSI Intelligence", description:"Métricas operacionais e análise determinística", requiresConfirmation:"critical-actions-only", availability:"implemented" },\n  { id:"ks-n", name:"KS-N — KSI Nexus", description:"Governança de integrações e resiliência", requiresConfirmation:"critical-actions-only", availability:"implemented" },\n  { id:"ks-ts", name:"KS-Ts — KSI Treasury", description:"Livro-caixa local e análise de orçamento sem movimentação financeira", requiresConfirmation:"critical-actions-only", availability:"implemented" },
] as const;

export function isStingerPluginConnected(
  plugin: StingerPluginDefinition,
  connectedProviders: readonly string[],
): boolean {
  if (plugin.availability !== "implemented") return false;
  if (!plugin.credentialProvider) return true;
  return connectedProviders.includes(plugin.credentialProvider);
}

export type StingerCredentialProvider = NonNullable<StingerPluginDefinition["credentialProvider"]>;

export const STINGER_PROVIDER_SETUP: Record<StingerCredentialProvider, {
  name: string;
  url: string;
  instruction: string;
  pasteFormat: string;
}> = {
  openai: { name:"OpenAI", url:"https://platform.openai.com/api-keys", instruction:"Entre na sua conta, selecione Create new secret key e copie a chave.", pasteFormat:"OPENAI_API_KEY=sua_chave" },
  "nvidia-nemotron": { name:"NVIDIA API Catalog", url:"https://build.nvidia.com/", instruction:"No catálogo NVIDIA, gere uma API key para o serviço Nemotron e copie-a. A KSI apenas guardará a chave; o modelo não será ativado automaticamente.", pasteFormat:"NVIDIA_NEMOTRON_API_KEY=sua_chave" },
  gemini: { name:"Google AI Studio", url:"https://aistudio.google.com/app/apikey", instruction:"Selecione Create API key, escolha um projeto e copie a chave.", pasteFormat:"GEMINI_API_KEY=sua_chave" },
  github: { name:"GitHub", url:"https://github.com/settings/personal-access-tokens/new", instruction:"Crie um fine-grained personal access token e conceda somente as permissões necessárias ao repositório.", pasteFormat:"GITHUB_TOKEN=seu_token" },
  supabase: { name:"Supabase", url:"https://supabase.com/dashboard/projects", instruction:"Abra o projeto, entre em Project Settings → API e copie a URL e as chaves necessárias. As credenciais Supabase são vinculadas ao projeto.", pasteFormat:"SUPABASE_URL=https://seu-projeto.supabase.co\nSUPABASE_PUBLISHABLE_KEY=sua_chave_publica\nSUPABASE_SECRET_KEY=sua_chave_secreta" },
  tavily: { name:"Tavily", url:"https://app.tavily.com/home", instruction:"Abra a área de API keys no painel e copie sua chave.", pasteFormat:"TAVILY_API_KEY=sua_chave" },
  vercel: { name:"Vercel", url:"https://vercel.com/account/tokens", instruction:"Selecione Create Token, defina um nome e o escopo mínimo necessário e copie o token.", pasteFormat:"VERCEL_TOKEN=seu_token" },
  render: { name:"Render", url:"https://dashboard.render.com/u/settings#api-keys", instruction:"Na seção API Keys, crie uma chave e copie-a.", pasteFormat:"RENDER_API_KEY=sua_chave" },
  browserless: { name:"Browserless", url:"https://www.browserless.io/", instruction:"Crie uma conta Browserless e copie o token de API. O token será armazenado criptografado.", pasteFormat:"BROWSERLESS_API_KEY=seu_token" },
};

export function detectStingerCredentialNeed(request: string): StingerCredentialProvider | null {
  const imageIntent = /\b(?:gerar|gere|criar|crie|produzir|produza|editar|edite|modificar|modifique|desenhar|desenhe|fazer|faça)\b[\s\S]{0,40}\b(?:imagem|ilustra[cç][aã]o|foto|arte)\b|\b(?:imagem|ilustra[cç][aã]o|foto)\b[\s\S]{0,40}\b(?:gerar|gere|criar|crie|produzir|produza|editar|edite|modificar|modifique|desenhar|desenhe|fazer|faça)\b/i;
  if (imageIntent.test(request)) return "openai";
  if (/\b(?:nemotron|nvidia)\b/i.test(request) && /\b(?:usar|use|conectar|integrar|modelo|api|chave)\b/i.test(request)) return "nvidia-nemotron";
  if (/\bvercel\b/i.test(request) && /\b(?:deploy|projeto|projetos|hosped|dom[ií]nio|deployment|listar|consult)\b/i.test(request)) return "vercel";
  if (/\brender\b/i.test(request) && /\b(?:deploy|servi[cç]o|servi[cç]os|hosped|listar|consult|infraestrutura)\b/i.test(request)) return "render";
  if (/\b(?:github|reposit[oó]rio|pull request|workflow|branch|commit)\b/i.test(request)) return "github";
  if (/\bsupabase\b/i.test(request) && /\b(?:conect|configur|integra|consult|banco|tabela|database|projeto|chave|api)\w*/i.test(request)) return "supabase";
  if (/\b(?:navegue|navegar|abra|abrir|acesse|acessar|clique|preencha|formul[aá]rio|browser|upload|download|baixe|baixar|envie|enviar|anexe|anexar)\b/i.test(request) && /https:\/\//i.test(request)) return "browserless";
  if (/\b(?:pesquis|buscar|busque|procure|internet|web|not[ií]cia|fontes|site oficial)\b/i.test(request)) return "tavily";
  if (/\b(?:usar|use|com|via|modelo)\s+(?:o\s+)?(?:gemini|google ai)\b|\b(?:gemini|google ai)\s+(?:api|modelo|integração|chave)\b/i.test(request)) return "gemini";
  return null;
}
