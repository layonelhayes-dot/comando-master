import { describe, expect, it } from "vitest";
import {
  KSI_BRAND_SUBTITLE,
  KSI_ECOSYSTEM_DESCRIPTION,
  KS_C_ROLE_LABEL,
  STINGER_ROLE_LABEL,
} from "../lib/ksi-architecture";

describe("KSI ecosystem architecture language", () => {
  it("identifies KSI as the complete technology ecosystem", () => {
    expect(KSI_BRAND_SUBTITLE).toBe("TECHNOLOGY ECOSYSTEM");
    expect(KSI_ECOSYSTEM_DESCRIPTION).toContain("ecossistema tecnológico");
  });

  it("identifies STINGER as the central operator inside KSI", () => {
    expect(STINGER_ROLE_LABEL).toBe("STINGER · CENTRAL OPERATOR");
  });

  it("identifies KS-C as the native packaging and integration component", () => {
    expect(KS_C_ROLE_LABEL).toBe("KS-C · NATIVE PACKAGING");
  });
});
