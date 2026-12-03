import { describe, expect, it } from "vitest";
import { wrapAxisLabel } from "@/lib/utils";

describe("wrapAxisLabel", () => {
  it("keeps short names on a single line", () => {
    expect(wrapAxisLabel("Core API")).toEqual(["Core API"]);
    expect(wrapAxisLabel("Calvin Ong")).toEqual(["Calvin Ong"]);
  });

  it("wraps long dotted repository names cleanly onto multiple lines", () => {
    expect(wrapAxisLabel("Gsf.Usp.Auth.Backend")).toEqual(["Gsf.Usp.Auth.", "Backend"]);
    expect(wrapAxisLabel("Gsf.Usp.IntegrationHub.Backend")).toEqual([
      "Gsf.Usp.",
      "IntegrationHub.",
      "Backend",
    ]);
    expect(wrapAxisLabel("Gsf.Usp.DeviceManagement.Backend")).toEqual([
      "Gsf.Usp.",
      "DeviceManagement.",
      "Backend",
    ]);
  });

  it("caps very long names at maxLines with an ellipsis", () => {
    const lines = wrapAxisLabel("Org.Division.SubSystem.VeryLongModuleName.Service.Backend", 17, 3);
    expect(lines.length).toBeLessThanOrEqual(3);
    expect(lines[lines.length - 1].endsWith("…")).toBe(true);
    for (const line of lines) {
      expect(line.length).toBeLessThanOrEqual(17);
    }
  });
});
