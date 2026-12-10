export type StingerPluginId =
  | "openai" | "gemini" | "nvidia-nemotron" | "github" | "supabase" | "image-generation" | "vercel" | "render" | "web-search" | "browser-automation" | "file-processing" | "image-vision"
  | "ks-bt" | "ks-t" | "ks-3d" | "ks-s" | "ks-v" | "ks-i" | "ks-n" | "ks-ts" | "ks-db" | "ks-f";
export type StingerPluginDefinition = { id: StingerPluginId; name: string; description: string; credentialProvider?: "openai" | "gemini" | "nvidia-nemotron" | "github" | "supabase" | "tavily" | "vercel" | "render" | "browserless"; requiresConfirmation: "never" | "critical-actions-only"; availability: "implemented" | "planned" };
export const STINGER_PLUGIN_CATALOG: readonly StingerPluginDefinition[] = [
  { id:"openai", name:"OpenAI", description:"Raciocínio principal e geração de imagens", credentialProvider:"openai", requiresConfirmation:"critical-actions-only", availability:"implemented" },
  { id:"gemini", name:"Google Gemini", description:"Modelo auxiliar e contingência", credentialProvider:"gemini", requiresConfirmation:"critical-actions-only", availability:"implemented" },
  { id:"nvidia-nemotron", name:"NVIDIA Nemotron 3 Ultra", description:"Inferência auxiliar e contingência; requer chave NVIDIA válida", credentialProvider:"nvidia-nemotron", requiresConfirmation:"critical-actions-only", availability:"implemented" },
  { id:"github", name:"GitHub", description:"Repositórios, arquivos, Pull Requests e CI", credentialProvider:"github", requiresConfirmation:"critical-actions-only", availability:"implemented" },
  { id:"supabase", name:"Supabase", description:"Cofre criptografado e integração de projetos", credentialProvider:"supabase", requiresConfirmation:"critical-actions-only", availability:"implemented" },
  { id:"image-generation", name:"Geração de imagens", description:"Criação de imagens usando OpenAI", credentialProvider:"openai", requiresConfirmation:"critical-actions-only", availability:"implemented" },
  { id:"vercel", name:"Vercel", description:"Consulta de projetos e deploys", credentialProvider:"vercel", requiresConfirmation:"critical-actions-only", availability:"implemented" },
  { id:"render", name:"Render", description:"Consulta e gerenciamento de serviços", credentialProvider:"render", requiresConfirmation:"critical-actions-only", availability:"implemented" },
  { id:"web-search", name:"Pesquisa na web", description:"Pesquisa externa e fontes HTTPS", credentialProvider:"tavily", requiresConfirmation:"never", availability:"implemented" },
  { id:"browser-automation", name:"Navegador automatizado", description:"Navegação e automação web", credentialProvider:"browserless", requiresConfirmation:"critical-actions-only", availability:"implemented" },
  { id:"file-processing", name:"Arquivos", description:"Inspeção e processamento de documentos", requiresConfirmation:"never", availability:"implemented" },
  { id:"image-vision", name:"Visão de imagens", description:"Análise de screenshots e imagens", credentialProvider:"openai", requiresConfirmation:"never", availability:"implemented" },
  { id:"ks-bt", name:"KS-BT — KSI Bot Tester", description:"Planeja e analisa testes; execução exige runner autorizado", requiresConfirmation:"critical-actions-only", availability:"implemented" },
  { id:"ks-t", name:"KS-T — KSI Transformium", description:"Pesquisa e avalia tecnologias antes de integração", requiresConfirmation:"critical-actions-only", availability:"implemented" },
  { id:"ks-3d", name:"KS-3D — KSI 3D Generative Engine", description:"Cria e processa geometria tridimensional", requiresConfirmation:"critical-actions-only", availability:"implemented" },
  { id:"ks-s", name:"KS-S — KSI Sentinel", description:"Monitora e audita evidências de segurança", requiresConfirmation:"critical-actions-only", availability:"implemented" },
  { id:"ks-v", name:"KS-V — KSI Vault", description:"Protege arquivos, integridade e planos de restauração", requiresConfirmation:"critical-actions-only", availability:"implemented" },
  {id:"ks-i",name:"KS-I — KSI Intelligence",description:"Analisa métricas e desempenho operacional",requiresConfirmation:"critical-actions-only",availability:"implemented"},
  {id:"ks-n",name:"KS-N — KSI Nexus",description:"Gerencia conexões e integrações tecnológicas",requiresConfirmation:"critical-actions-only",availability:"implemented"},
  {id:"ks-ts",name:"KS-Ts — KSI Treasury",description:"Gerencia registros e análises financeiras locais",requiresConfirmation:"critical-actions-only",availability:"implemented"},
  {id:"ks-db",name:"KS-DB — KSI Database",description:"KS-DB em desenvolvimento; desativado até existir infraestrutura e driver autorizado",requiresConfirmation:"critical-actions-only",availability:"planned"},
  {id:"ks-f",name:"KS-F — KSI Forge",description:"KS-F em desenvolvimento; desativado até existir ambiente Git isolado e recursos autorizados",requiresConfirmation:"critical-actions-only",availability:"planned"},
] as const;
export function isStingerPluginConnected(plugin: StingerPluginDefinition, connectedProviders: readonly string[]): boolean {
  if (plugin.availability !== "implemented") return false;
  if (!plugin.credentialProvider) return true;
  return connectedProviders.includes(plugin.credentialProvider);
}
export type StingerCredentialProvider = NonNullable<StingerPluginDefinition["credentialProvider"]>;
export const STINGER_PROVIDER_SETUP: Record<StingerCredentialProvider, {name:string;url:string;instruction:string;pasteFormat:string}> = {
  openai:{name:"OpenAI",url:"https://platform.openai.com/api-keys",instruction:"Crie uma chave secreta e guarde-a no cofre.",pasteFormat:"OPENAI_API_KEY=sua_chave"},
  "nvidia-nemotron":{name:"NVIDIA API Catalog",url:"https://build.nvidia.com/",instruction:"Gere uma chave NVIDIA para Nemotron.",pasteFormat:"NVIDIA_NEMOTRON_API_KEY=sua_chave"},
  gemini:{name:"Google AI Studio",url:"https://aistudio.google.com/app/apikey",instruction:"Crie uma chave de API.",pasteFormat:"GEMINI_API_KEY=sua_chave"},
  github:{name:"GitHub",url:"https://github.com/settings/personal-access-tokens/new",instruction:"Crie um token com permissões mínimas.",pasteFormat:"GITHUB_TOKEN=seu_token"},
  supabase:{name:"Supabase",url:"https://supabase.com/dashboard/projects",instruction:"Consulte as credenciais do projeto.",pasteFormat:"SUPABASE_URL=https://seu-projeto.supabase.co\nSUPABASE_PUBLISHABLE_KEY=sua_chave_publica\nSUPABASE_SECRET_KEY=sua_chave_secreta"},
  tavily:{name:"Tavily",url:"https://app.tavily.com/home",instruction:"Consulte as chaves disponíveis na sua conta.",pasteFormat:"TAVILY_API_KEY=sua_chave"},
  vercel:{name:"Vercel",url:"https://vercel.com/account/tokens",instruction:"Crie um token com escopo mínimo.",pasteFormat:"VERCEL_TOKEN=seu_token"},
  render:{name:"Render",url:"https://dashboard.render.com/u/settings#api-keys",instruction:"Crie uma chave de API.",pasteFormat:"RENDER_API_KEY=sua_chave"},
  browserless:{name:"Browserless",url:"https://www.browserless.io/",instruction:"Configure um token se utilizar esse provedor.",pasteFormat:"BROWSERLESS_API_KEY=seu_token"},
};
export function detectStingerCredentialNeed(request:string):StingerCredentialProvider|null {
  const imageIntent=/\b(?:gerar|gere|criar|crie|produzir|produza|editar|edite|modificar|modifique|desenhar|desenhe|fazer|faça)\b[\s\S]{0,40}\b(?:imagem|ilustra[cç][aã]o|foto|arte)\b|\b(?:imagem|ilustra[cç][aã]o|foto)\b[\s\S]{0,40}\b(?:gerar|gere|criar|crie|produzir|produza|editar|edite|modificar|modifique|desenhar|desenhe|fazer|faça)\b/i;
  if(imageIntent.test(request))return "openai";
  if(/\b(?:nemotron|nvidia)\b/i.test(request)&&/\b(?:usar|use|conectar|integrar|modelo|api|chave)\b/i.test(request))return "nvidia-nemotron";
  if(/\bvercel\b/i.test(request)&&/\b(?:deploy|projeto|projetos|hosped|dom[ií]nio|deployment|listar|consult)\b/i.test(request))return "vercel";
  if(/\brender\b/i.test(request)&&/\b(?:deploy|servi[cç]o|servi[cç]os|hosped|listar|consult|infraestrutura)\b/i.test(request))return "render";
  if(/\b(?:github|reposit[oó]rio|pull request|workflow|branch|commit)\b/i.test(request))return "github";
  if(/\bsupabase\b/i.test(request)&&/\b(?:conect|configur|integra|consult|banco|tabela|database|projeto|chave|api)\w*/i.test(request))return "supabase";
  if(/\b(?:navegue|navegar|abra|abrir|acesse|acessar|clique|preencha|formul[aá]rio|browser|upload|download|baixe|baixar|envie|enviar|anexe|anexar)\b/i.test(request)&&/https:\/\//i.test(request))return "browserless";
  if(/\b(?:pesquis|buscar|busque|procure|internet|web|not[ií]cia|fontes|site oficial)\b/i.test(request))return "tavily";
  if(/\b(?:usar|use|com|via|modelo)\s+(?:o\s+)?(?:gemini|google ai)\b|\b(?:gemini|google ai)\s+(?:api|modelo|integração|chave)\b/i.test(request))return "gemini";
  return null;
}
