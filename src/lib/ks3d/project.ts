import { parseAnimationStore, type KS3DKeyframe } from "./animation";

export type KS3DProjectDocument = {
  format: "ksi-3d-project";
  version: 1;
  scene: string;
  animations: Record<string, KS3DKeyframe[]>;
  timelineDuration: number;
};

export type ParsedKS3DProject = {
  scene: string;
  animations: Record<string, KS3DKeyframe[]>;
  timelineDuration: number;
};

function parseScene(serialized: string): { data: Record<string, unknown>; ids: Set<string> } {
  const parsed: unknown = JSON.parse(serialized);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Documento de projeto inválido.");
  }
  const data = parsed as Record<string, unknown>;
  if (data.format !== "ksi-3d-scene" || data.version !== 1 || !Array.isArray(data.objects)) {
    throw new Error("A cena não está no formato KS-3D suportado.");
  }
  const ids = new Set<string>();
  for (const object of data.objects) {
    if (!object || typeof object !== "object" || Array.isArray(object)) continue;
    const id = (object as Record<string, unknown>).id;
    if (typeof id === "string" && id) ids.add(id);
  }
  return { data, ids };
}

export function serializeKS3DProject(
  sceneSerialized: string,
  animations: Record<string, KS3DKeyframe[]>,
  timelineDuration = 5,
): string {
  const { data, ids } = parseScene(sceneSerialized);
  const safeAnimations: Record<string, KS3DKeyframe[]> = {};
  for (const [objectId, frames] of Object.entries(animations)) {
    if (!ids.has(objectId) || !Array.isArray(frames) || frames.length > 10000) continue;
    const parsed = parseAnimationStore(JSON.stringify({ [objectId]: frames }));
    if (parsed[objectId]?.length) safeAnimations[objectId] = parsed[objectId]!;
  }
  const document: KS3DProjectDocument = {
    format: "ksi-3d-project",
    version: 1,
    scene: JSON.stringify(data),
    animations: safeAnimations,
    timelineDuration: Number.isFinite(timelineDuration) ? Math.max(1, Math.min(30, timelineDuration)) : 5,
  };
  return JSON.stringify(document);
}

export function parseKS3DProject(serialized: string): ParsedKS3DProject {
  const parsed: unknown = JSON.parse(serialized);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Documento de projeto inválido.");
  }
  const data = parsed as Record<string, unknown>;
  // Backward compatibility: older exports contain only the scene document.
  if (data.format === "ksi-3d-scene") {
    const { data: scene } = parseScene(serialized);
    return { scene: JSON.stringify(scene), animations: {}, timelineDuration: 5 };
  }
  if (data.format !== "ksi-3d-project" || data.version !== 1 || typeof data.scene !== "string") {
    throw new Error("Formato de projeto KS-3D não reconhecido.");
  }
  const { data: scene, ids } = parseScene(data.scene);
  const parsedAnimations = parseAnimationStore(
    JSON.stringify(data.animations && typeof data.animations === "object" && !Array.isArray(data.animations)
      ? data.animations
      : {}),
  );
  const animations: Record<string, KS3DKeyframe[]> = {};
  for (const [objectId, frames] of Object.entries(parsedAnimations)) {
    if (ids.has(objectId)) animations[objectId] = frames;
  }
  const rawDuration = data.timelineDuration;
  const timelineDuration = typeof rawDuration === "number" && Number.isFinite(rawDuration)
    ? Math.max(1, Math.min(30, rawDuration)) : 5;
  return { scene: JSON.stringify(scene), animations, timelineDuration };
}
