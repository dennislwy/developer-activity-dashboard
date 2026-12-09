import { describe, expect, it } from "vitest";
import {
  buildProjectGroupTree,
  getGroupBreadcrumbs,
  type ProjectMetricsRow,
} from "@/lib/projectGroups";
import type { Project, ProjectGroup } from "@/types/api";

function makeProject(partial: Partial<Project> & { id: string; name: string; repository_path: string }): Project {
  return {
    connection_id: "conn-1",
    gitlab_project_id: 100,
    gitlab_group_id: null,
    description: null,
    web_url: `https://gitlab.com/${partial.repository_path}`,
    default_branch: "main",
    color: "#4d15c9",
    is_active: true,
    archived: false,
    marked_for_deletion: false,
    created_at: "2026-11-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
    ...partial,
  };
}

describe("projectGroups tree builder", () => {
  it("unwraps a single empty root container and rolls up 3-level nested subgroup totals", () => {
    const syncedGroups: ProjectGroup[] = [
      {
        id: "uuid-root",
        connection_id: "conn-1",
        gitlab_group_id: 1,
        parent_gitlab_group_id: null,
        name: "GSFTech",
        path: "gsftech",
        full_path: "gsftech",
        description: null,
        web_url: "https://gitlab.com/groups/gsftech",
      },
      {
        id: "uuid-macula",
        connection_id: "conn-1",
        gitlab_group_id: 10,
        parent_gitlab_group_id: 1,
        name: "Macula",
        path: "macula",
        full_path: "gsftech/macula",
        description: null,
        web_url: "https://gitlab.com/groups/gsftech/macula",
      },
      {
        id: "uuid-vds",
        connection_id: "conn-1",
        gitlab_group_id: 11,
        parent_gitlab_group_id: 10,
        name: "Visual Data Solutions (VDS)",
        path: "vds",
        full_path: "gsftech/macula/vds",
        description: null,
        web_url: "https://gitlab.com/groups/gsftech/macula/vds",
      },
      {
        id: "uuid-aou",
        connection_id: "conn-1",
        gitlab_group_id: 12,
        parent_gitlab_group_id: 11,
        name: "AOU",
        path: "aou",
        full_path: "gsftech/macula/vds/aou",
        description: null,
        web_url: "https://gitlab.com/groups/gsftech/macula/vds/aou",
      },
      {
        id: "uuid-usp",
        connection_id: "conn-1",
        gitlab_group_id: 20,
        parent_gitlab_group_id: 1,
        name: "Unified Security Platform",
        path: "unified-security-platform",
        full_path: "gsftech/unified-security-platform",
        description: null,
        web_url: "https://gitlab.com/groups/gsftech/unified-security-platform",
      },
    ];

    const rows: ProjectMetricsRow[] = [
      {
        project: makeProject({
          id: "p1",
          gitlab_project_id: 101,
          gitlab_group_id: 12,
          name: "AOU Service",
          repository_path: "gsftech/macula/vds/aou/service",
        }),
        added: 300,
        removed: 50,
        totalLines: 350,
        commits: 3,
        activeDevelopers: 2,
        lastActivityAt: "2026-12-08T10:00:00Z",
      },
      {
        project: makeProject({
          id: "p2",
          gitlab_project_id: 102,
          gitlab_group_id: 20,
          name: "USP Core",
          repository_path: "gsftech/unified-security-platform/core",
        }),
        added: 700,
        removed: 100,
        totalLines: 800,
        commits: 5,
        activeDevelopers: 3,
        lastActivityAt: "2026-12-09T09:00:00Z",
      },
    ];

    const tree = buildProjectGroupTree(rows, syncedGroups);
    expect(tree.commonRoot).toBe("gsftech");
    expect(tree.distinctGroupCount).toBe(2);
    // Unwrapped gsftech -> USP (800) and Macula (350) sit at top level.
    expect(tree.roots.map((n) => n.name)).toEqual(["Unified Security Platform", "Macula"]);
    expect(tree.roots[1].totalLines).toBe(350);
    expect(tree.roots[1].children[0].name).toBe("Visual Data Solutions (VDS)");
    expect(tree.roots[1].children[0].children[0].name).toBe("AOU");

    const aouNode = tree.byKey.get("g-12");
    expect(aouNode).toBeDefined();
    const crumbs = getGroupBreadcrumbs(aouNode!, tree.byPath, tree.commonRoot);
    expect(crumbs.map((c) => c.name)).toEqual(["Macula", "Visual Data Solutions (VDS)", "AOU"]);
  });

  it("falls back to repository_path segments when gitlab_groups is empty", () => {
    const rows: ProjectMetricsRow[] = [
      {
        project: makeProject({
          id: "p1",
          name: "Core",
          repository_path: "gsftech/cloud/ecacentral/core",
        }),
        added: 100,
        removed: 20,
        totalLines: 120,
        commits: 2,
        activeDevelopers: 1,
        lastActivityAt: "2026-12-08T08:00:00Z",
      },
      {
        project: makeProject({
          id: "p2",
          name: "Backend",
          repository_path: "gsftech/attendance/backend",
        }),
        added: 200,
        removed: 0,
        totalLines: 200,
        commits: 4,
        activeDevelopers: 2,
        lastActivityAt: "2026-12-08T09:00:00Z",
      },
    ];

    const tree = buildProjectGroupTree(rows, []);
    expect(tree.distinctGroupCount).toBe(2);
    expect(tree.roots.map((r) => r.name)).toEqual(["Attendance", "Cloud"]);
    expect(tree.roots[1].children[0].shortPath).toBe("cloud / ecacentral");
  });
});
