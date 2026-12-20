import {
  Box, BrainCircuit, Cable, Database, FlaskConical, FolderGit2, Puzzle, ShieldAlert,
  Telescope, Vault, Wallet, type LucideIcon,
} from "lucide-react";

export type ModuleAvailability = "development" | "disabled";

export type KsiModule = {
  id: string;
  name: string;
  role: string;
  availability: ModuleAvailability;
  note?: string;
  icon: LucideIcon;
};

/**
 * Navigation entries only. None of these modules has a screen or an action in this
 * interface yet, so every entry is shown as unavailable and opens an information panel.
 */
export const KSI_MODULES: readonly KsiModule[] = [
  { id: "plugins", name: "Plugins", role: "Catálogo de ferramentas", availability: "development", note: "É um catálogo de ferramentas, não o cofre de credenciais.", icon: Puzzle },
  // Keep the legacy internal ID until backend contracts and historical branches are migrated.
  { id: "ks-3d", name: "KS-O", role: "Estúdio integrado de criação digital 2D/3D, animação, áudio, vídeo e experiências interativas", availability: "development", icon: Box },
  { id: "ks-ts", name: "KS-Ts", role: "Finanças", availability: "development", icon: Wallet },
  { id: "ks-f", name: "Projetos / KS-F", role: "Repositórios e versionamento", availability: "disabled", note: "Permanece restrito a desenvolvimento até haver autorização específica.", icon: FolderGit2 },
  { id: "ks-s", name: "KS-S", role: "Segurança", availability: "development", icon: ShieldAlert },
  { id: "ks-v", name: "KS-V", role: "Proteção de ativos e recuperação", availability: "development", icon: Vault },
  { id: "ks-i", name: "KS-I", role: "Inteligência", availability: "development", icon: BrainCircuit },
  { id: "ks-n", name: "KS-N", role: "Integrações", availability: "development", icon: Cable },
  { id: "ks-db", name: "KS-DB", role: "Dados", availability: "disabled", note: "Permanece restrito a desenvolvimento até haver autorização específica.", icon: Database },
  { id: "ks-bt", name: "KS-BT", role: "Testes e validação", availability: "development", icon: FlaskConical },
  { id: "ks-t", name: "KS-T", role: "Pesquisa e avaliação tecnológica", availability: "development", icon: Telescope },
];

export const availabilityLabel: Record<ModuleAvailability, string> = {
  development: "Em desenvolvimento",
  disabled: "Desativado",
};

export const availabilityTag: Record<ModuleAvailability, string> = {
  development: "DEV",
  disabled: "OFF",
};
