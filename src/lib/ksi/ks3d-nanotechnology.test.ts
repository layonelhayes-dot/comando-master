import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("KS-3D nanotecnologia conceitual e remoção do MCS", () => {
  const route = readFileSync(`${process.cwd()}/src/routes/ks-3d.tsx`, "utf8");
  const app = readFileSync(`${process.cwd()}/src/routes/index.tsx`, "utf8");
  const styles = readFileSync(`${process.cwd()}/src/styles.css`, "utf8");

  it("mantém o laboratório de fabricação nanotecnológica dentro do KS-3D", () => {
    expect(route).toContain("Fabricação Nanotecnológica");
    expect(route).toContain("buildMolecularFabricationGeometry");
    expect(route).toContain("buildNanofabricatedPrimitiveGeometry(kind)");
    expect(route).toContain("resolveNanofabricationPrimitiveKind(value)");
    expect(route).toContain("setMolecularLabOpen(true)");
    expect(route).toContain("KS3DMeshMolecularCanvas");
    expect(route).toContain("Fabricar e adicionar à cena");
  });

  it("explica que nanotecnologia é uma simulação conceitual, não fabricação física", () => {
    expect(route).toContain("NÃO REPRESENTA FABRICAÇÃO FÍSICA REAL");
    expect(route).toContain("organização molecular simulada");
  });

  it("não monta o MCS nem carrega seus componentes na interface principal", () => {
    expect(app).not.toContain("MolecularConstructionOverlay");
    expect(app).not.toContain("MolecularAssembly");
    expect(route).not.toContain("MolecularAssembly");
    expect(route).not.toContain("MCS //");
  });

  it("remove camadas e animações MCS do CSS global sem interferir nos controles", () => {
    expect(styles).not.toContain(".mcs-construction-overlay");
    expect(styles).not.toContain(".mcs-region-field");
    expect(styles).not.toContain("@keyframes mcs-");
    expect(styles).toContain("button, input, textarea, select { touch-action: manipulation; }");
  });
});
