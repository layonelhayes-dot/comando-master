export type StingerPluginId =
  | "openai"
  | "gemini"
  | "github"
  | "supabase"
  | "image-generation"
  | "vercel"
  | "render"
  | "web-search";

export type StingerPluginDefinition = {
  id: StingerPluginId;
  name: string;
  description: string;
  credentialProvider?: "openai" | "gemini" | "github" | "supabase" | "tavily" | "vercel" | "render";
  requiresConfirmation: "never" | "critical-actions-only";
  availability: "implemented" | "planned";
};

export const STINGER_PLUGIN_CATALOG: readonly StingerPluginDefinition[] = [
  { id:"openai", name:"OpenAI", description:"Raciocínio principal e geração de imagens", credentialProvider:"openai", requiresConfirmation:"critical-actions-only", availability:"implemented" },
  { id:"gemini", name:"Google Gemini", description:"Modelo auxiliar e contingência", credentialProvider:"gemini", requiresConfirmation:"critical-actions-only", availability:"implemented" },
  { id:"github", name:"GitHub", description:"Repositórios, arquivos, Pull Requests e CI", credentialProvider:"github", requiresConfirmation:"critical-actions-only", availability:"implemented" },
  { id:"supabase", name:"Supabase", description:"Cofre criptografado e integração de projetos", credentialProvider:"supabase", requiresConfirmation:"critical-actions-only", availability:"implemented" },
  { id:"image-generation", name:"Geração de imagens", description:"Criação de imagens no próprio chat usando OpenAI", credentialProvider:"openai", requiresConfirmation:"critical-actions-only", availability:"implemented" },
  { id:"vercel", name:"Vercel", description:"Consulta de projetos e estado de conexão; ações de deploy ficam sob confirmação crítica", credentialProvider:"vercel", requiresConfirmation:"critical-actions-only", availability:"implemented" },
  { id:"render", name:"Render", description:"Consulta de serviços e estado de conexão; alterações ficam sob confirmação crítica", credentialProvider:"render", requiresConfirmation:"critical-actions-only", availability:"implemented" },
  { id:"web-search", name:"Pesquisa na web", description:"Pesquisa externa e links direcionados com fontes HTTPS", credentialProvider:"tavily", requiresConfirmation:"never", availability:"implemented" },
] as const;

export function isStingerPluginConnected(
  plugin: StingerPluginDefinition,
  connectedProviders: readonly string[],
): boolean {
  if (plugin.availability !== "implemented") return false;
  if (!plugin.credentialProvider) return true;
  return connectedProviders.includes(plugin.credentialProvider);
}
