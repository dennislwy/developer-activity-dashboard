import { describe, expect, it } from "vitest";
import { buildGitLabDiscoveryTree } from "@/lib/gitlabDiscoveryTree";
import type { GitLabDiscoveredGroup, GitLabDiscoveredProject, Project } from "@/types/api";

const GROUPS: GitLabDiscoveredGroup[] = [
  {
    gitlab_group_id: 1,
    parent_gitlab_group_id: null,
    name: "GSFTech",
    path: "gsftech",
    full_path: "gsftech",
    description: null,
    web_url: "https://gitlab.com/groups/gsftech",
    tracked_project_count: 2,
  },
  {
    gitlab_group_id: 10,
    parent_gitlab_group_id: 1,
    name: "GSF",
    path: "gsf",
    full_path: "gsftech/gsf",
    description: null,
    web_url: "https://gitlab.com/groups/gsftech/gsf",
    tracked_project_count: 1,
  },
  {
    gitlab_group_id: 11,
    parent_gitlab_group_id: 10,
    name: "AspNetCore",
    path: "aspnetcore",
    full_path: "gsftech/gsf/aspnetcore",
    description: null,
    web_url: "https://gitlab.com/groups/gsftech/gsf/aspnetcore",
    tracked_project_count: 1,
  },
  {
    gitlab_group_id: 20,
    parent_gitlab_group_id: 1,
    name: "Unified Security Platform",
    path: "unified-security-platform",
    full_path: "gsftech/unified-security-platform",
    description: null,
    web_url: "https://gitlab.com/groups/gsftech/unified-security-platform",
    tracked_project_count: 1,
  },
];

const PROJECTS: GitLabDiscoveredProject[] = [
  {
    gitlab_project_id: 101,
    gitlab_group_id: 11,
    name: "Gsf.AspNetCore.Utils",
    repository_path: "gsftech/gsf/aspnetcore/Gsf.AspNetCore.Utils",
    description: null,
    web_url: "https://gitlab.com/gsftech/gsf/aspnetcore/Gsf.AspNetCore.Utils",
    default_branch: "main",
    archived: false,
    marked_for_deletion: false,
    already_tracked: true,
  },
  {
    gitlab_project_id: 201,
    gitlab_group_id: 20,
    name: "Usp.Auth",
    repository_path: "gsftech/unified-security-platform/Usp.Auth",
    description: null,
    web_url: "https://gitlab.com/gsftech/unified-security-platform/Usp.Auth",
    default_branch: "main",
    archived: false,
    marked_for_deletion: false,
    already_tracked: true,
  },
  {
    gitlab_project_id: 202,
    gitlab_group_id: 20,
    name: "Usp.NewService",
    repository_path: "gsftech/unified-security-platform/Usp.NewService",
    description: null,
    web_url: "https://gitlab.com/gsftech/unified-security-platform/Usp.NewService",
    default_branch: "main",
    archived: false,
    marked_for_deletion: false,
    already_tracked: false,
  },
  {
    gitlab_project_id: 203,
    gitlab_group_id: 20,
    name: "Usp.LegacyArchived",
    repository_path: "gsftech/unified-security-platform/Usp.LegacyArchived",
    description: null,
    web_url: "https://gitlab.com/gsftech/unified-security-platform/Usp.LegacyArchived",
    default_branch: "main",
    archived: true,
    marked_for_deletion: false,
    already_tracked: false,
  },
];

describe("buildGitLabDiscoveryTree", () => {
  it("unwraps a single empty workspace root, nests subgroups and repos, and counts totals", () => {
    const result = buildGitLabDiscoveryTree({
      connectionId: "conn-1",
      groups: GROUPS,
      projects: PROJECTS,
      trackedByGitLabId: new Map<string, Project>(),
      search: "",
      includeSubgroups: true,
      skipInactiveRemote: true,
      hideTracked: false,
    });

    // Unwraps gsftech -> top-level GSF and Unified Security Platform.
    expect(result.nodes.map((n) => n.name)).toEqual(["GSF", "Unified Security Platform"]);
    expect(result.totalGroupCount).toBe(3); // GSF, AspNetCore, Unified Security Platform
    expect(result.totalRepoCount).toBe(4);
    expect(result.visibleGroupCount).toBe(3);
    // Usp.LegacyArchived is excluded when skipInactiveRemote=true -> 3 visible repos.
    expect(result.visibleRepoCount).toBe(3);

    const gsf = result.nodes[0]!;
    expect(gsf.shortPath).toBe("gsf");
    expect(gsf.subgroupCount).toBe(1);
    expect(gsf.trackedAllCount).toBe(1);
    expect(gsf.totalAllCount).toBe(1);
    expect(gsf.children[0]?.name).toBe("AspNetCore");
    expect(gsf.children[0]?.shortPath).toBe("gsf / aspnetcore");
    expect(gsf.children[0]?.directRepos.map((r) => r.repo.name)).toEqual(["Gsf.AspNetCore.Utils"]);

    const usp = result.nodes[1]!;
    expect(usp.trackedAllCount).toBe(1);
    expect(usp.totalAllCount).toBe(2); // Auth (tracked) + NewService (untracked), archived skipped
    expect(usp.inactiveCount).toBe(1);
  });

  it("hides fully tracked groups and tracked repos when hideTracked is enabled", () => {
    const result = buildGitLabDiscoveryTree({
      connectionId: "conn-1",
      groups: GROUPS,
      projects: PROJECTS,
      trackedByGitLabId: new Map<string, Project>(),
      search: "",
      includeSubgroups: true,
      skipInactiveRemote: true,
      hideTracked: true,
    });

    // GSF and AspNetCore are 1/1 fully tracked -> hidden.
    // Unified Security Platform still has Usp.NewService untracked -> visible with only NewService.
    expect(result.nodes.map((n) => n.name)).toEqual(["Unified Security Platform"]);
    expect(result.visibleGroupCount).toBe(1);
    expect(result.visibleRepoCount).toBe(1);
    expect(result.nodes[0]?.directRepos.map((r) => r.repo.name)).toEqual(["Usp.NewService"]);
  });

  it("includes archived repos when skipInactiveRemote is disabled and supports search", () => {
    const result = buildGitLabDiscoveryTree({
      connectionId: "conn-1",
      groups: GROUPS,
      projects: PROJECTS,
      trackedByGitLabId: new Map<string, Project>(),
      search: "legacy",
      includeSubgroups: true,
      skipInactiveRemote: false,
      hideTracked: false,
    });

    expect(result.visibleGroupCount).toBe(1);
    expect(result.visibleRepoCount).toBe(1);
    expect(result.nodes[0]?.name).toBe("Unified Security Platform");
    expect(result.nodes[0]?.directRepos[0]?.repo.name).toBe("Usp.LegacyArchived");
  });
});
