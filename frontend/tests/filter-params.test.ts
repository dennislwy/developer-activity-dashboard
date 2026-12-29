import { describe, expect, it } from "vitest";
import { buildReportFilterParams } from "@/context/FilterContext";
import { buildQueryString } from "@/lib/api";
import { getBrowserTimeZone } from "@/lib/utils";

describe("report filter query parameter serialization", () => {
  const allDevs = ["dev-1", "dev-2", "dev-3"];
  const allProjects = ["proj-1", "proj-2"];

  it("omits entity parameters when all items are selected", () => {
    const params = buildReportFilterParams({
      from: "2026-11-26",
      to: "2026-12-02",
      selectedDeveloperIds: null,
      selectedProjectIds: ["proj-1", "proj-2"],
      allDeveloperIds: allDevs,
      allProjectIds: allProjects,
    });

    expect(params.developer_ids).toBeUndefined();
    expect(params.project_ids).toBeUndefined();
    expect(buildQueryString({ ...params })).toBe("?from=2026-11-26&to=2026-12-02");
  });

  it("preserves explicit empty strings when zero items are selected", () => {
    const params = buildReportFilterParams({
      from: "2026-11-26",
      to: "2026-12-02",
      selectedDeveloperIds: [],
      selectedProjectIds: [],
      allDeveloperIds: allDevs,
      allProjectIds: allProjects,
    });

    expect(params.developer_ids).toBe("");
    expect(params.project_ids).toBe("");
    expect(buildQueryString({ ...params })).toBe(
      "?from=2026-11-26&to=2026-12-02&developer_ids=&project_ids=",
    );
  });

  it("serializes partial selections as comma-separated IDs", () => {
    const params = buildReportFilterParams({
      from: "2026-11-26",
      to: "2026-12-02",
      selectedDeveloperIds: ["dev-1", "dev-3"],
      selectedProjectIds: ["proj-2"],
      allDeveloperIds: allDevs,
      allProjectIds: allProjects,
    });

    expect(params.developer_ids).toBe("dev-1,dev-3");
    expect(params.project_ids).toBe("proj-2");
  });

  it("applies locked project or developer overrides on detail views", () => {
    const params = buildReportFilterParams({
      from: "2026-11-26",
      to: "2026-12-02",
      selectedDeveloperIds: [],
      selectedProjectIds: [],
      allDeveloperIds: allDevs,
      allProjectIds: allProjects,
      fixedProjectId: "proj-locked",
    });

    expect(params.project_ids).toBe("proj-locked");
    expect(params.developer_ids).toBe("");
  });

  it("serializes optional browser IANA timezone when provided", () => {
    const params = buildReportFilterParams({
      from: "2026-11-26",
      to: "2026-12-02",
      selectedDeveloperIds: null,
      selectedProjectIds: null,
      allDeveloperIds: allDevs,
      allProjectIds: allProjects,
      tz: "America/New_York",
    });

    expect(params.tz).toBe("America/New_York");
    expect(buildQueryString({ ...params })).toBe(
      "?from=2026-11-26&to=2026-12-02&tz=America%2FNew_York",
    );
    expect(getBrowserTimeZone().length).toBeGreaterThan(0);
  });

  it("serializes optional maxCommitLines outlier cap when provided", () => {
    const params = buildReportFilterParams({
      from: "2026-11-26",
      to: "2026-12-02",
      selectedDeveloperIds: null,
      selectedProjectIds: null,
      allDeveloperIds: allDevs,
      allProjectIds: allProjects,
      maxCommitLines: 2000,
    });

    expect(params.max_commit_lines).toBe(2000);
    expect(buildQueryString({ ...params })).toBe(
      "?from=2026-11-26&to=2026-12-02&max_commit_lines=2000",
    );
  });
});
