import { Fragment, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { Navigate } from "react-router-dom";
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  Blocks,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Folder,
  FolderGit2,
  Loader2,
  Pencil,
  Plug,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  Trash2,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useProjects } from "@/hooks/useCatalog";
import {
  useCreateGitLabConnection,
  useDeleteGitLabConnection,
  useDeleteProject,
  useDeleteProjectsBatch,
  useGitLabConnections,
  useGitLabDiscoveredGroups,
  useGitLabDiscoveredProjects,
  useIntegrationProviders,
  useSyncGitLabMetadata,
  useSyncStatus,
  useTestGitLabConnection,
  useTrackGitLabGroup,
  useTrackProject,
  useTriggerSyncRun,
  useUpdateGitLabConnection,
} from "@/hooks/useIntegrations";
import { ApiError } from "@/lib/api";
import { buildGitLabDiscoveryTree, type DiscoveryGroupNode } from "@/lib/gitlabDiscoveryTree";
import { cn, formatNumber, formatTimestampParts } from "@/lib/utils";
import type {
  GitLabConnection,
  GitLabDiscoveredGroup,
  GitLabDiscoveredProject,
  ProjectSyncStatusItem,
} from "@/types/api";
import { GitLabLogo } from "@/components/icons/GitLabLogo";
import { SortableTableHead, type SortDirection } from "@/components/reports/SortableTableHead";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";

const PROJECT_COLOR_PALETTE = [
  "#4d15c9",
  "#2f6fed",
  "#0e8a6d",
  "#d96b27",
  "#c63876",
  "#5a43d6",
  "#0f766e",
  "#b45309",
] as const;

function pickProjectColor(gitlabProjectId: number): string {
  return PROJECT_COLOR_PALETTE[Math.abs(gitlabProjectId) % PROJECT_COLOR_PALETTE.length];
}

type TrackedRepoSortColumn = "repository" | "status" | "lastSynced" | "latestError";

function getSyncHealthRank(item: ProjectSyncStatusItem): number {
  const isFailed = item.latest_run_status === "failed" || Boolean(item.latest_error);
  if (isFailed) return 0;
  const runStatus = item.latest_run_status?.toLowerCase() ?? "";
  if (runStatus === "running") return 1;
  if (runStatus === "queued") return 2;
  if (item.last_success_at) return 3;
  return 4;
}

function statusBadgeStyle(status: string): { label: string; className: string } {
  switch (status.toLowerCase()) {
    case "connected":
      return {
        label: "Connected",
        className: "bg-[#e6f5ee] text-[#0e6746]",
      };
    case "error":
    case "failed":
      return {
        label: "Error",
        className: "bg-[#ffdad6] text-[#93000a]",
      };
    case "configured":
      return {
        label: "Configured",
        className: "bg-[#f2f3ff] text-[#4d15c9]",
      };
    default:
      return {
        label: "Not tested",
        className: "bg-[#f1f2f9] text-[#5e5f6a]",
      };
  }
}

/**
 * Admin-only Integrations route managing GitLab connections, repository tracking, and manual sync runs.
 *
 * @returns Integrations catalog and configuration modal, or redirect for non-admin accounts.
 */
export function IntegrationsPage() {
  const { isAdmin } = useAuth();
  const providersQuery = useIntegrationProviders(isAdmin);
  const connectionsQuery = useGitLabConnections(isAdmin);
  const projectsQuery = useProjects(true);
  const syncStatusQuery = useSyncStatus(isAdmin);

  const createConnection = useCreateGitLabConnection();
  const updateConnection = useUpdateGitLabConnection();
  const deleteConnection = useDeleteGitLabConnection();
  const testConnection = useTestGitLabConnection();
  const syncMetadata = useSyncGitLabMetadata();
  const trackProject = useTrackProject();
  const trackGroup = useTrackGitLabGroup();
  const deleteProject = useDeleteProject();
  const deleteProjectsBatch = useDeleteProjectsBatch();
  const triggerSync = useTriggerSyncRun();

  const [gitlabModalOpen, setGitlabModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"connections" | "tracking">("connections");

  // Connection form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formName, setFormName] = useState("");
  const [formBaseUrl, setFormBaseUrl] = useState("https://gitlab.com");
  const [formToken, setFormToken] = useState("");
  const [formIsActive, setFormIsActive] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [syncingMetaId, setSyncingMetaId] = useState<string | null>(null);
  const [trackingGroupId, setTrackingGroupId] = useState<number | null>(null);
  const [removingGroupKey, setRemovingGroupKey] = useState<string | null>(null);
  const [confirmRemoveGroupKey, setConfirmRemoveGroupKey] = useState<string | null>(null);

  // Repository and group discovery state
  const connections = useMemo(() => connectionsQuery.data ?? [], [connectionsQuery.data]);
  const [selectedConnectionId, setSelectedConnectionId] = useState<string | null>(null);
  const [discoverySearch, setDiscoverySearch] = useState("");
  const [includeSubgroups, setIncludeSubgroups] = useState(true);
  const [skipInactiveRemote, setSkipInactiveRemote] = useState(true);
  const [hideTracked, setHideTracked] = useState(false);
  const [expandedDiscoveryGroups, setExpandedDiscoveryGroups] = useState<Set<string>>(
    () => new Set(),
  );
  const [trackedSearch, setTrackedSearch] = useState("");
  const [trackedSortColumn, setTrackedSortColumn] = useState<TrackedRepoSortColumn>("repository");
  const [trackedSortDir, setTrackedSortDir] = useState<SortDirection>("asc");
  const [syncBanner, setSyncBanner] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!selectedConnectionId && connections.length > 0) {
      setSelectedConnectionId(connections[0].id);
    } else if (
      selectedConnectionId &&
      connections.length > 0 &&
      !connections.some((c) => c.id === selectedConnectionId)
    ) {
      setSelectedConnectionId(connections[0].id);
    }
  }, [connections, selectedConnectionId]);

  const discoveryEnabled = gitlabModalOpen && activeTab === "tracking";
  const discoveredQuery = useGitLabDiscoveredProjects(
    discoveryEnabled ? selectedConnectionId : null,
  );
  const discoveredGroupsQuery = useGitLabDiscoveredGroups(
    discoveryEnabled ? selectedConnectionId : null,
  );

  const trackedProjects = useMemo(() => projectsQuery.data ?? [], [projectsQuery.data]);
  const trackedByGitLabId = useMemo(
    () =>
      new Map(
        trackedProjects.map((project) => [
          `${project.connection_id}:${project.gitlab_project_id}`,
          project,
        ]),
      ),
    [trackedProjects],
  );

  const discoveryTree = useMemo(
    () =>
      buildGitLabDiscoveryTree({
        connectionId: selectedConnectionId,
        groups: discoveredGroupsQuery.data ?? [],
        projects: discoveredQuery.data ?? [],
        trackedByGitLabId,
        search: discoverySearch,
        includeSubgroups,
        skipInactiveRemote,
        hideTracked,
      }),
    [
      selectedConnectionId,
      discoveredGroupsQuery.data,
      discoveredQuery.data,
      trackedByGitLabId,
      discoverySearch,
      includeSubgroups,
      skipInactiveRemote,
      hideTracked,
    ],
  );

  const forceExpandDiscovery = discoverySearch.trim().length > 0;
  const allDiscoveryExpanded =
    discoveryTree.allVisibleGroupKeys.length > 0 &&
    discoveryTree.allVisibleGroupKeys.every((key) => expandedDiscoveryGroups.has(key));

  function toggleDiscoveryGroup(key: string) {
    setExpandedDiscoveryGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  }

  function handleToggleExpandAllDiscovery() {
    if (allDiscoveryExpanded) {
      setExpandedDiscoveryGroups(new Set());
    } else {
      setExpandedDiscoveryGroups(new Set(discoveryTree.allVisibleGroupKeys));
    }
  }

  const syncItems = useMemo(() => syncStatusQuery.data ?? [], [syncStatusQuery.data]);

  const filteredSyncItems = useMemo(() => {
    const query = trackedSearch.trim().toLowerCase();
    const filtered = query
      ? syncItems.filter(
          (item) =>
            item.project_name.toLowerCase().includes(query) ||
            item.repository_path.toLowerCase().includes(query) ||
            (item.latest_error?.toLowerCase().includes(query) ?? false) ||
            (item.latest_run_status?.toLowerCase().includes(query) ?? false),
        )
      : syncItems;

    const factor = trackedSortDir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      let cmp = 0;
      switch (trackedSortColumn) {
        case "repository":
          cmp = a.project_name.localeCompare(b.project_name);
          break;
        case "status":
          cmp = getSyncHealthRank(a) - getSyncHealthRank(b);
          break;
        case "lastSynced": {
          const aTime = a.last_success_at ? Date.parse(a.last_success_at) : -1;
          const bTime = b.last_success_at ? Date.parse(b.last_success_at) : -1;
          cmp = aTime - bTime;
          break;
        }
        case "latestError": {
          const aHasErr = Boolean(a.latest_error);
          const bHasErr = Boolean(b.latest_error);
          if (aHasErr !== bHasErr) {
            cmp = aHasErr ? 1 : -1;
          } else {
            cmp = (a.latest_error ?? "").localeCompare(b.latest_error ?? "");
          }
          break;
        }
      }
      if (cmp !== 0) {
        return cmp * factor;
      }
      return a.project_name.localeCompare(b.project_name);
    });
  }, [syncItems, trackedSearch, trackedSortColumn, trackedSortDir]);

  if (!isAdmin) {
    return <Navigate to="/dashboard" replace />;
  }

  function resetConnectionForm() {
    setEditingId(null);
    setFormName("");
    setFormBaseUrl("https://gitlab.com");
    setFormToken("");
    setFormIsActive(true);
    setFormError(null);
  }

  function startEditConnection(conn: GitLabConnection) {
    setEditingId(conn.id);
    setFormName(conn.name);
    setFormBaseUrl(conn.base_url);
    setFormToken("");
    setFormIsActive(conn.is_active);
    setFormError(null);
    setActionNotice(null);
  }

  async function handleSaveConnection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedName = formName.trim();
    const trimmedUrl = formBaseUrl.trim();
    const trimmedToken = formToken.trim();

    if (!trimmedName || !trimmedUrl) {
      setFormError("Connection name and GitLab URL are required.");
      return;
    }
    if (!editingId && !trimmedToken) {
      setFormError("A GitLab personal access token is required for new connections.");
      return;
    }

    setFormError(null);
    setActionNotice(null);

    try {
      if (editingId) {
        // Omitting access_token when blank preserves the encrypted token stored on the backend.
        await updateConnection.mutateAsync({
          id: editingId,
          payload: {
            name: trimmedName,
            base_url: trimmedUrl,
            is_active: formIsActive,
            ...(trimmedToken ? { access_token: trimmedToken } : {}),
          },
        });
        setActionNotice({ tone: "success", text: `Updated connection "${trimmedName}".` });
      } else {
        const created = await createConnection.mutateAsync({
          name: trimmedName,
          base_url: trimmedUrl,
          access_token: trimmedToken,
          is_active: formIsActive,
        });
        setSelectedConnectionId(created.id);
        setActionNotice({ tone: "success", text: `Added connection "${created.name}".` });
      }
      resetConnectionForm();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Could not save GitLab connection.");
    }
  }

  async function handleTestConnection(conn: GitLabConnection) {
    setTestingId(conn.id);
    setActionNotice(null);
    try {
      const result = await testConnection.mutateAsync(conn.id);
      if (result.ok) {
        setActionNotice({
          tone: "success",
          text: `${conn.name} verified${result.gitlab_version ? ` (GitLab ${result.gitlab_version})` : ""}.`,
        });
      } else {
        setActionNotice({
          tone: "error",
          text: `${conn.name} test failed: ${result.error ?? "Unable to reach GitLab."}`,
        });
      }
    } catch (err) {
      setActionNotice({
        tone: "error",
        text: err instanceof ApiError ? err.message : "Connection test failed.",
      });
    } finally {
      setTestingId(null);
    }
  }

  async function handleDeleteConnection(conn: GitLabConnection) {
    setActionNotice(null);
    try {
      await deleteConnection.mutateAsync(conn.id);
      if (editingId === conn.id) {
        resetConnectionForm();
      }
      setActionNotice({ tone: "success", text: `Deleted connection "${conn.name}".` });
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setActionNotice({
          tone: "error",
          text: `${conn.name} is linked to tracked projects. Remove those projects first before deleting this connection.`,
        });
      } else {
        setActionNotice({
          tone: "error",
          text: err instanceof ApiError ? err.message : "Could not delete connection.",
        });
      }
    }
  }

  async function handleSyncConnectionMetadata(conn: GitLabConnection) {
    setSyncingMetaId(conn.id);
    setActionNotice(null);
    try {
      const result = await syncMetadata.mutateAsync(conn.id);
      setActionNotice({
        tone: "success",
        text: `Synced ${result.groups_synced} group(s) for ${conn.name}: ${result.projects_updated} project(s) updated (${result.projects_moved} moved).`,
      });
    } catch (err) {
      setActionNotice({
        tone: "error",
        text: err instanceof ApiError ? err.message : "Could not sync GitLab metadata.",
      });
    } finally {
      setSyncingMetaId(null);
    }
  }

  async function handleTrackGroup(group: GitLabDiscoveredGroup) {
    if (!selectedConnectionId) {
      return;
    }
    setTrackingGroupId(group.gitlab_group_id);
    setActionNotice(null);
    try {
      const result = await trackGroup.mutateAsync({
        connectionId: selectedConnectionId,
        gitlabGroupId: group.gitlab_group_id,
        payload: {
          include_subgroups: includeSubgroups,
          exclude_archived: skipInactiveRemote,
          exclude_marked_for_deletion: skipInactiveRemote,
        },
      });
      setActionNotice({
        tone: "success",
        text: `Tracked ${result.tracked_count} new ${result.tracked_count === 1 ? "repository" : "repositories"} from ${group.full_path} (${result.already_tracked_count} already tracked, ${result.skipped_count} skipped).`,
      });
    } catch (err) {
      setActionNotice({
        tone: "error",
        text: err instanceof ApiError ? err.message : "Could not track GitLab group.",
      });
    } finally {
      setTrackingGroupId(null);
    }
  }

  async function handleTrackRepo(repo: GitLabDiscoveredProject) {
    if (!selectedConnectionId) {
      return;
    }
    setActionNotice(null);
    try {
      await trackProject.mutateAsync({
        connection_id: selectedConnectionId,
        gitlab_project_id: repo.gitlab_project_id,
        gitlab_group_id: repo.gitlab_group_id,
        name: repo.name,
        repository_path: repo.repository_path,
        description: repo.description,
        web_url: repo.web_url,
        default_branch: repo.default_branch,
        color: pickProjectColor(repo.gitlab_project_id),
        is_active: true,
        archived: repo.archived,
        marked_for_deletion: repo.marked_for_deletion,
      });
      setActionNotice({ tone: "success", text: `Now tracking ${repo.repository_path}.` });
    } catch (err) {
      setActionNotice({
        tone: "error",
        text: err instanceof ApiError ? err.message : "Could not track repository.",
      });
    }
  }

  async function handleUntrackRepo(projectId: string, repoPath: string) {
    setActionNotice(null);
    try {
      await deleteProject.mutateAsync(projectId);
      setActionNotice({ tone: "success", text: `Removed ${repoPath} from tracked projects.` });
    } catch (err) {
      setActionNotice({
        tone: "error",
        text: err instanceof ApiError ? err.message : "Could not remove tracked project.",
      });
    }
  }

  function getRemovableProjectIdsForGroup(node: DiscoveryGroupNode): string[] {
    if (!selectedConnectionId) {
      return [];
    }
    const prefix = `${node.fullPath.toLowerCase()}/`;
    const ids: string[] = [];
    for (const project of trackedProjects) {
      if (project.connection_id !== selectedConnectionId) {
        continue;
      }
      const lowerPath = project.repository_path.toLowerCase();
      if (!lowerPath.startsWith(prefix)) {
        continue;
      }
      if (!includeSubgroups && lowerPath.slice(prefix.length).includes("/")) {
        continue;
      }
      ids.push(project.id);
    }
    return ids;
  }

  async function handleUntrackGroup(node: DiscoveryGroupNode, projectIds: string[]) {
    if (projectIds.length === 0) {
      return;
    }
    setRemovingGroupKey(node.key);
    setConfirmRemoveGroupKey(null);
    setActionNotice(null);
    try {
      const result = await deleteProjectsBatch.mutateAsync(projectIds);
      setActionNotice({
        tone: "success",
        text: `Removed ${result.removedCount} tracked ${result.removedCount === 1 ? "repository" : "repositories"} from ${node.fullPath}.`,
      });
    } catch (err) {
      setActionNotice({
        tone: "error",
        text: err instanceof ApiError ? err.message : "Could not remove tracked group.",
      });
    } finally {
      setRemovingGroupKey(null);
    }
  }

  async function handleTriggerSync(projectIds?: string[]) {
    setSyncBanner(null);
    try {
      const response = await triggerSync.mutateAsync({
        project_ids: projectIds,
        trigger: "manual",
      });
      setSyncBanner({
        tone: "success",
        text: `Queued ${response.runs.length} sync ${response.runs.length === 1 ? "run" : "runs"}. The background sync worker will process them shortly.`,
      });
    } catch (err) {
      setSyncBanner({
        tone: "error",
        text: err instanceof ApiError ? err.message : "Could not queue sync run.",
      });
    }
  }

  function handleTrackedSort(column: TrackedRepoSortColumn) {
    if (trackedSortColumn === column) {
      setTrackedSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setTrackedSortColumn(column);
      setTrackedSortDir(column === "repository" || column === "status" ? "asc" : "desc");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-[-0.025em] text-[#191c21]">Integrations</h1>
          <p className="mt-1 text-sm text-[#5e5f6a]">
            Connect source control providers, select tracked repositories, and monitor background
            commit synchronization.
          </p>
        </div>

        <Button
          type="button"
          variant="secondary"
          disabled={triggerSync.isPending || trackedProjects.length === 0}
          onClick={() => handleTriggerSync()}
          className="h-10 gap-2"
        >
          {triggerSync.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
          )}
          Sync all projects
        </Button>
      </div>

      {syncBanner && (
        <div
          role={syncBanner.tone === "error" ? "alert" : "status"}
          className={cn(
            "flex items-center gap-2.5 rounded-xl border px-4 py-3 text-sm",
            syncBanner.tone === "success"
              ? "border-[#b6e4cf] bg-[#e6f5ee] text-[#0e6746]"
              : "border-[#f5c2be] bg-[#ffdad6]/70 text-[#93000a]",
          )}
        >
          {syncBanner.tone === "success" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          <span>{syncBanner.text}</span>
        </div>
      )}

      {providersQuery.error && (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-xl border border-[#f5c2be] bg-[#ffdad6]/70 px-4 py-3 text-sm text-[#93000a]"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Failed to load integration providers: {providersQuery.error.message}</span>
        </div>
      )}

      <section aria-label="Integration providers">
        {providersQuery.isLoading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            <Skeleton className="h-52 w-full rounded-2xl" />
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {(providersQuery.data ?? []).map((provider) => {
              const badge = statusBadgeStyle(provider.status);
              const isGitLab = provider.provider === "gitlab";
              return (
                <article
                  key={provider.provider}
                  className="surface-card flex flex-col justify-between p-5"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div
                          className={cn(
                            "flex h-11 w-11 items-center justify-center rounded-xl",
                            isGitLab
                              ? "border border-[#eceef7] bg-[#f8f8fd]"
                              : "bg-[#f2f3ff] text-[#4d15c9]",
                          )}
                        >
                          {isGitLab ? (
                            <GitLabLogo className="h-6 w-6" />
                          ) : (
                            <Blocks className="h-5 w-5" aria-hidden="true" />
                          )}
                        </div>
                        <div>
                          <h2 className="text-base font-bold text-[#191c21]">{provider.name}</h2>
                          <span className="text-xs text-[#777886]">{provider.category}</span>
                        </div>
                      </div>
                      <span
                        className={cn(
                          "rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                          badge.className,
                        )}
                      >
                        {badge.label}
                      </span>
                    </div>

                    <p className="mt-3 text-xs leading-relaxed text-[#5e5f6a]">
                      {provider.description}
                    </p>
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-[#f0f1f8] pt-4">
                    <div className="text-xs text-[#5e5f6a]">
                      <strong className="font-semibold text-[#191c21]">
                        {provider.connected_count}
                      </strong>{" "}
                      connected ·{" "}
                      <strong className="font-semibold text-[#191c21]">
                        {provider.configured_count}
                      </strong>{" "}
                      configured
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      disabled={!isGitLab}
                      onClick={() => {
                        setActionNotice(null);
                        setActiveTab("connections");
                        setGitlabModalOpen(true);
                      }}
                      className="gap-1.5"
                    >
                      <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Configure
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="surface-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#eceef7] px-5 py-4">
          <div>
            <h2 className="text-[16px] font-bold tracking-[-0.015em] text-[#191c21]">
              Tracked repositories &amp; sync health
            </h2>
            <p className="mt-0.5 text-xs text-[#5e5f6a]">
              Latest watermark and background sync status per tracked repository
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative w-full sm:w-[260px]">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#777886]"
                aria-hidden="true"
              />
              <Input
                type="search"
                aria-label="Search tracked repositories"
                placeholder="Search repository, path, or error…"
                value={trackedSearch}
                onChange={(e) => setTrackedSearch(e.target.value)}
                className="h-9 pr-9 pl-9 text-xs"
              />
              {trackedSearch && (
                <button
                  type="button"
                  aria-label="Clear tracked repository search"
                  onClick={() => setTrackedSearch("")}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-0.5 text-[#777886] hover:bg-[#f2f3ff] hover:text-[#4d15c9]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setActionNotice(null);
                setActiveTab("tracking");
                setGitlabModalOpen(true);
              }}
              className="h-9 gap-1.5"
            >
              <FolderGit2 className="h-3.5 w-3.5" aria-hidden="true" />
              Manage repositories
            </Button>
          </div>
        </div>

        {syncStatusQuery.isLoading ? (
          <div className="space-y-2.5 p-5">
            {Array.from({ length: 4 }, (_, idx) => (
              <Skeleton key={idx} className="h-11 w-full rounded-lg" />
            ))}
          </div>
        ) : syncItems.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-[#5e5f6a]">
            No repositories are tracked yet. Configure GitLab to discover and track repositories.
          </div>
        ) : filteredSyncItems.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-[#5e5f6a]">
            No tracked repositories match "{trackedSearch.trim()}".
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-[#eceef7] bg-[#f8f8fd] text-[11px] font-semibold tracking-[0.06em] text-[#777886] uppercase">
                  <SortableTableHead
                    column="repository"
                    label="Repository"
                    activeColumn={trackedSortColumn}
                    direction={trackedSortDir}
                    onSort={handleTrackedSort}
                    align="left"
                    className="py-3 pr-3 pl-5"
                  />
                  <SortableTableHead
                    column="status"
                    label="Status"
                    activeColumn={trackedSortColumn}
                    direction={trackedSortDir}
                    onSort={handleTrackedSort}
                    align="left"
                    className="px-3 py-3"
                  />
                  <SortableTableHead
                    column="lastSynced"
                    label="Last synced"
                    activeColumn={trackedSortColumn}
                    direction={trackedSortDir}
                    onSort={handleTrackedSort}
                    align="left"
                    className="px-3 py-3"
                  />
                  <SortableTableHead
                    column="latestError"
                    label="Latest error"
                    activeColumn={trackedSortColumn}
                    direction={trackedSortDir}
                    onSort={handleTrackedSort}
                    align="left"
                    className="px-3 py-3"
                  />
                  <th className="py-3 pr-5 pl-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f0f1f8]">
                {filteredSyncItems.map((item) => {
                  const lastTs = formatTimestampParts(item.last_success_at);
                  const isFailed =
                    item.latest_run_status === "failed" || Boolean(item.latest_error);
                  const isSynced = Boolean(item.last_success_at) && !isFailed;
                  return (
                    <tr key={item.project_id} className="hover:bg-[#f8f8fd]">
                      <td className="py-3 pr-3 pl-5">
                        <div className="font-semibold text-[#191c21]">{item.project_name}</div>
                        <div className="font-mono text-[11px] text-[#777886]">
                          {item.repository_path}
                        </div>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        {isFailed ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#ffdad6] px-2.5 py-0.5 text-[11px] font-semibold text-[#93000a]">
                            <AlertCircle className="h-3 w-3" aria-hidden="true" />
                            Failed
                          </span>
                        ) : isSynced ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#e6f5ee] px-2.5 py-0.5 text-[11px] font-semibold text-[#0e6746]">
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                            Synced
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#f1f2f9] px-2.5 py-0.5 text-[11px] font-semibold text-[#5e5f6a]">
                            <Clock className="h-3 w-3" aria-hidden="true" />
                            {item.latest_run_status ?? "Pending"}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-xs whitespace-nowrap text-[#5e5f6a] tabular-nums">
                        {item.last_success_at ? `${lastTs.date} · ${lastTs.time}` : "Never"}
                      </td>
                      <td className="max-w-[260px] truncate px-3 py-3 text-xs text-[#93000a]">
                        {item.latest_error ?? "—"}
                      </td>
                      <td className="py-3 pr-5 pl-3 text-right whitespace-nowrap">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={triggerSync.isPending}
                          onClick={() => handleTriggerSync([item.project_id])}
                          className="h-8 gap-1.5 text-xs"
                        >
                          <RefreshCw className="h-3 w-3" aria-hidden="true" />
                          Sync now
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Dialog
        open={gitlabModalOpen}
        onOpenChange={(nextOpen) => {
          setGitlabModalOpen(nextOpen);
          if (!nextOpen) {
            resetConnectionForm();
            setActionNotice(null);
          }
        }}
      >
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Configure GitLab</DialogTitle>
            <DialogDescription>
              Manage encrypted GitLab credentials, test connectivity, and choose repositories to
              track.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-wrap gap-2 border-b border-[#eceef7] pb-2">
            <button
              type="button"
              onClick={() => setActiveTab("connections")}
              className={cn(
                "rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors",
                activeTab === "connections"
                  ? "bg-[#dfe0ff] text-[#4d15c9]"
                  : "text-[#5e5f6a] hover:bg-[#f2f3ff]",
              )}
            >
              Connections ({connections.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("tracking")}
              className={cn(
                "rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors",
                activeTab === "tracking"
                  ? "bg-[#dfe0ff] text-[#4d15c9]"
                  : "text-[#5e5f6a] hover:bg-[#f2f3ff]",
              )}
            >
              Group &amp; repositories tracking
            </button>
          </div>

          {actionNotice && (
            <div
              role={actionNotice.tone === "error" ? "alert" : "status"}
              className={cn(
                "flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium",
                actionNotice.tone === "success"
                  ? "border-[#b6e4cf] bg-[#e6f5ee] text-[#0e6746]"
                  : "border-[#f5c2be] bg-[#ffdad6]/70 text-[#93000a]",
              )}
            >
              {actionNotice.tone === "success" ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              <span>{actionNotice.text}</span>
            </div>
          )}

          {activeTab === "connections" ? (
            <div className="space-y-5">
              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold tracking-wider text-[#777886] uppercase">
                  Saved connections
                </h3>
                {connections.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#e2e3ef] bg-[#f8f8fd] p-4 text-xs text-[#5e5f6a]">
                    No GitLab connections configured yet. Add one below to begin discovering
                    repositories.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {connections.map((conn) => {
                      const badge = statusBadgeStyle(conn.status);
                      const verifiedTs = formatTimestampParts(conn.last_verified_at);
                      const isTesting = testingId === conn.id;
                      return (
                        <div
                          key={conn.id}
                          className="rounded-xl border border-[#e6e7f2] bg-[#f8f8fd] p-3.5"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-bold text-[#191c21]">
                                  {conn.name}
                                </span>
                                <span
                                  className={cn(
                                    "rounded-full px-2 py-0.5 text-[10px] font-semibold",
                                    badge.className,
                                  )}
                                >
                                  {badge.label}
                                </span>
                                {!conn.is_active && (
                                  <span className="rounded-full bg-[#eceef7] px-2 py-0.5 text-[10px] font-semibold text-[#5e5f6a]">
                                    Inactive
                                  </span>
                                )}
                              </div>
                              <div className="mt-0.5 font-mono text-xs text-[#5e5f6a]">
                                {conn.base_url}
                              </div>
                              <div className="mt-1 text-[11px] text-[#777886]">
                                {conn.last_verified_at
                                  ? `Last verified ${verifiedTs.date} · ${verifiedTs.time}`
                                  : "Not verified yet"}
                              </div>
                              {conn.last_error && (
                                <div className="mt-1 text-[11px] font-medium text-[#93000a]">
                                  {conn.last_error}
                                </div>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                disabled={isTesting}
                                onClick={() => handleTestConnection(conn)}
                                className="h-8 gap-1.5 text-xs"
                              >
                                {isTesting ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                                ) : (
                                  <Plug className="h-3.5 w-3.5" aria-hidden="true" />
                                )}
                                Test
                              </Button>
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                disabled={syncingMetaId === conn.id}
                                onClick={() => handleSyncConnectionMetadata(conn)}
                                className="h-8 gap-1.5 text-xs"
                              >
                                {syncingMetaId === conn.id ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                                ) : (
                                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                                )}
                                Sync groups
                              </Button>
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => startEditConnection(conn)}
                                className="h-8 gap-1 text-xs"
                              >
                                <Pencil className="h-3 w-3" aria-hidden="true" />
                                Edit
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={deleteConnection.isPending}
                                onClick={() => handleDeleteConnection(conn)}
                                aria-label={`Delete ${conn.name}`}
                                className="h-8 px-2 text-[#93000a] hover:bg-[#ffdad6]/50 hover:text-[#93000a]"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </Button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <form
                onSubmit={handleSaveConnection}
                className="space-y-3.5 rounded-xl border border-[#e6e7f2] bg-white p-4"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-[#191c21]">
                    {editingId ? "Edit GitLab connection" : "Add GitLab connection"}
                  </h3>
                  {editingId && (
                    <button
                      type="button"
                      onClick={resetConnectionForm}
                      className="text-xs font-semibold text-[#4d15c9] hover:underline"
                    >
                      Cancel edit
                    </button>
                  )}
                </div>

                {formError && (
                  <div
                    role="alert"
                    className="rounded-lg border border-[#f5c2be] bg-[#ffdad6]/70 px-3 py-2 text-xs text-[#93000a]"
                  >
                    {formError}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label
                      htmlFor="gl-conn-name"
                      className="block text-xs font-medium text-[#191c21]"
                    >
                      Connection name
                    </label>
                    <Input
                      id="gl-conn-name"
                      placeholder="GitLab Cloud"
                      value={formName}
                      onChange={(e) => setFormName(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <label
                      htmlFor="gl-conn-url"
                      className="block text-xs font-medium text-[#191c21]"
                    >
                      GitLab base URL
                    </label>
                    <Input
                      id="gl-conn-url"
                      placeholder="https://gitlab.com"
                      value={formBaseUrl}
                      onChange={(e) => setFormBaseUrl(e.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="gl-conn-token"
                    className="block text-xs font-medium text-[#191c21]"
                  >
                    Personal access token{" "}
                    {editingId && (
                      <span className="font-normal text-[#777886]">
                        (leave blank to keep existing token)
                      </span>
                    )}
                  </label>
                  <Input
                    id="gl-conn-token"
                    type="password"
                    autoComplete="off"
                    placeholder={editingId ? "•••••••• (unchanged)" : "glpat-xxxxxxxxxxxxxxxxxxxx"}
                    value={formToken}
                    onChange={(e) => setFormToken(e.target.value)}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <label
                    htmlFor="gl-conn-active"
                    className="flex cursor-pointer items-center gap-2 text-xs text-[#5e5f6a]"
                  >
                    <Checkbox
                      id="gl-conn-active"
                      checked={formIsActive}
                      onCheckedChange={(checked) => setFormIsActive(checked === true)}
                    />
                    <span>Connection is active</span>
                  </label>

                  <Button
                    type="submit"
                    size="sm"
                    disabled={createConnection.isPending || updateConnection.isPending}
                    className="gap-1.5"
                  >
                    {createConnection.isPending || updateConnection.isPending ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {editingId ? "Save changes" : "Add connection"}
                  </Button>
                </div>
              </form>
            </div>
          ) : (
            <div className="space-y-3.5">
              {connections.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#e2e3ef] bg-[#f8f8fd] p-6 text-center text-xs text-[#5e5f6a]">
                  Add a GitLab connection first to browse accessible groups and repositories.
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="min-w-[200px] flex-1">
                      <label
                        htmlFor="gl-tracking-conn"
                        className="mb-1 block text-[11px] font-semibold text-[#777886] uppercase"
                      >
                        Connection
                      </label>
                      <Select
                        id="gl-tracking-conn"
                        value={selectedConnectionId ?? ""}
                        onChange={(e) => {
                          setSelectedConnectionId(e.target.value);
                          setExpandedDiscoveryGroups(new Set());
                        }}
                        className="h-10 text-sm"
                      >
                        {connections.map((conn) => (
                          <option key={conn.id} value={conn.id}>
                            {conn.name} ({conn.base_url})
                          </option>
                        ))}
                      </Select>
                    </div>

                    <div className="min-w-[220px] flex-1">
                      <label
                        htmlFor="gl-tracking-search"
                        className="mb-1 block text-[11px] font-semibold text-[#777886] uppercase"
                      >
                        Filter groups or repositories
                      </label>
                      <div className="relative">
                        <Search
                          className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#777886]"
                          aria-hidden="true"
                        />
                        <Input
                          id="gl-tracking-search"
                          placeholder="Search group, subgroup, or repository…"
                          value={discoverySearch}
                          onChange={(e) => setDiscoverySearch(e.target.value)}
                          className="pl-9"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-[#eceef7] bg-[#f8f8fd] px-3.5 py-2.5 text-xs text-[#5e5f6a]">
                    <label
                      htmlFor="gl-include-subgroups"
                      className="flex cursor-pointer items-center gap-2"
                    >
                      <Checkbox
                        id="gl-include-subgroups"
                        checked={includeSubgroups}
                        onCheckedChange={(checked) => setIncludeSubgroups(checked === true)}
                      />
                      <span>Include nested subgroups</span>
                    </label>
                    <label
                      htmlFor="gl-skip-inactive"
                      className="flex cursor-pointer items-center gap-2"
                    >
                      <Checkbox
                        id="gl-skip-inactive"
                        checked={skipInactiveRemote}
                        onCheckedChange={(checked) => setSkipInactiveRemote(checked === true)}
                      />
                      <span>Skip archived &amp; deletion-scheduled repositories</span>
                    </label>
                    <label
                      htmlFor="gl-hide-tracked"
                      className="flex cursor-pointer items-center gap-2"
                    >
                      <Checkbox
                        id="gl-hide-tracked"
                        checked={hideTracked}
                        onCheckedChange={(checked) => setHideTracked(checked === true)}
                      />
                      <span>Hide tracked groups &amp; repos</span>
                    </label>
                  </div>

                  {discoveredGroupsQuery.isLoading || discoveredQuery.isLoading ? (
                    <div className="space-y-2">
                      {Array.from({ length: 5 }, (_, idx) => (
                        <Skeleton key={idx} className="h-12 w-full rounded-lg" />
                      ))}
                    </div>
                  ) : discoveredGroupsQuery.error || discoveredQuery.error ? (
                    <div className="rounded-xl border border-[#f5c2be] bg-[#ffdad6]/70 p-3.5 text-xs text-[#93000a]">
                      Could not discover GitLab groups or repositories:{" "}
                      {(discoveredGroupsQuery.error ?? discoveredQuery.error)?.message}
                    </div>
                  ) : discoveryTree.nodes.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[#e2e3ef] bg-[#f8f8fd] p-6 text-center text-xs text-[#5e5f6a]">
                      {hideTracked
                        ? "All matching groups and repositories are already tracked."
                        : "No matching GitLab groups or repositories found."}
                    </div>
                  ) : (
                    <div className="max-h-[400px] divide-y divide-[#eceef7] overflow-y-auto rounded-xl border border-[#e6e7f2]">
                      {(() => {
                        const renderNodes = (
                          nodes: DiscoveryGroupNode[],
                          depth: number,
                        ): ReactNode =>
                          nodes.map((node) => {
                            const hasChildren =
                              node.children.length > 0 || node.directRepos.length > 0;
                            const isExpanded =
                              forceExpandDiscovery || expandedDiscoveryGroups.has(node.key);
                            const scopeTracked = includeSubgroups
                              ? node.trackedAllCount
                              : node.trackedDirectCount;
                            const scopeTotal = includeSubgroups
                              ? node.totalAllCount
                              : node.totalDirectCount;
                            const remainingCount = Math.max(0, scopeTotal - scopeTracked);
                            const isFullyTracked =
                              scopeTotal > 0
                                ? scopeTracked >= scopeTotal
                                : node.fallbackTrackedCount > 0;
                            const isTracking =
                              node.gitlabGroupId !== null &&
                              trackingGroupId === node.gitlabGroupId;
                            const removableProjectIds = getRemovableProjectIdsForGroup(node);
                            const isRemovingGroup = removingGroupKey === node.key;
                            const isConfirmingRemove = confirmRemoveGroupKey === node.key;
                            const groupActionBusy =
                              isTracking ||
                              isRemovingGroup ||
                              trackGroup.isPending ||
                              deleteProjectsBatch.isPending;

                            return (
                              <Fragment key={node.key}>
                                <div
                                  style={{ paddingLeft: `${12 + depth * 22}px` }}
                                  className="flex flex-wrap items-center justify-between gap-3 py-2.5 pr-3.5 text-xs hover:bg-[#f8f8fd]"
                                >
                                  <div className="flex min-w-0 flex-1 items-center gap-2">
                                    {hasChildren ? (
                                      <button
                                        type="button"
                                        onClick={() => toggleDiscoveryGroup(node.key)}
                                        aria-expanded={isExpanded}
                                        aria-label={`${isExpanded ? "Collapse" : "Expand"} ${node.name}`}
                                        className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-[#5e5f6a] hover:bg-[#eceef7] hover:text-[#191c21]"
                                      >
                                        {isExpanded ? (
                                          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                                        ) : (
                                          <ChevronRight
                                            className="h-3.5 w-3.5"
                                            aria-hidden="true"
                                          />
                                        )}
                                      </button>
                                    ) : (
                                      <span className="h-5 w-5 shrink-0" aria-hidden="true" />
                                    )}

                                    <Folder
                                      className="h-4 w-4 shrink-0 text-[#4d15c9]"
                                      aria-hidden="true"
                                    />

                                    <div className="min-w-0">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="truncate font-semibold text-[#191c21]">
                                          {node.name}
                                        </span>
                                        {scopeTotal > 0 ? (
                                          <span className="rounded-full bg-[#eceef7] px-2 py-0.5 text-[10px] font-semibold text-[#5e5f6a] tabular-nums">
                                            {scopeTracked}/{scopeTotal}{" "}
                                            {scopeTotal === 1 ? "repo" : "repos"}
                                          </span>
                                        ) : node.fallbackTrackedCount > 0 ? (
                                          <span className="rounded-full bg-[#e6f5ee] px-2 py-0.5 text-[10px] font-semibold text-[#0e6746] tabular-nums">
                                            {node.fallbackTrackedCount} tracked
                                          </span>
                                        ) : null}
                                        {node.subgroupCount > 0 && (
                                          <span className="rounded-full bg-[#f2f3ff] px-2 py-0.5 text-[10px] font-semibold text-[#4d15c9] tabular-nums">
                                            {node.subgroupCount}{" "}
                                            {node.subgroupCount === 1 ? "subgroup" : "subgroups"}
                                          </span>
                                        )}
                                      </div>
                                      <div className="truncate font-mono text-[11px] text-[#777886]">
                                        {node.shortPath}
                                      </div>
                                    </div>
                                  </div>

                                  {(node.group || removableProjectIds.length > 0) && (
                                    <div className="flex shrink-0 items-center gap-2">
                                      {isConfirmingRemove ? (
                                        <>
                                          <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            disabled={groupActionBusy}
                                            onClick={() =>
                                              handleUntrackGroup(node, removableProjectIds)
                                            }
                                            className="h-7 px-2 text-xs font-semibold text-[#93000a] hover:bg-[#ffdad6]/70"
                                          >
                                            Confirm remove ({removableProjectIds.length})
                                          </Button>
                                          <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            disabled={groupActionBusy}
                                            onClick={() => setConfirmRemoveGroupKey(null)}
                                            className="h-7 px-2 text-xs text-[#5e5f6a]"
                                          >
                                            Cancel
                                          </Button>
                                        </>
                                      ) : (
                                        <>
                                          {node.group &&
                                            (isFullyTracked ? (
                                              <>
                                                <span className="inline-flex items-center gap-1 rounded-full bg-[#e6f5ee] px-2.5 py-0.5 text-[11px] font-semibold text-[#0e6746]">
                                                  <CheckCircle2
                                                    className="h-3 w-3"
                                                    aria-hidden="true"
                                                  />
                                                  Tracked
                                                </span>
                                                {scopeTotal === 0 && (
                                                  <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="sm"
                                                    title="Check GitLab for newly added repositories in this group"
                                                    disabled={groupActionBusy}
                                                    onClick={() => handleTrackGroup(node.group!)}
                                                    className="h-7 gap-1 px-2 text-xs text-[#4d15c9] hover:bg-[#f2f3ff]"
                                                  >
                                                    {isTracking ? (
                                                      <Loader2
                                                        className="h-3 w-3 animate-spin"
                                                        aria-hidden="true"
                                                      />
                                                    ) : (
                                                      <RefreshCw
                                                        className="h-3 w-3"
                                                        aria-hidden="true"
                                                      />
                                                    )}
                                                    Track new
                                                  </Button>
                                                )}
                                              </>
                                            ) : scopeTracked > 0 && remainingCount > 0 ? (
                                              <Button
                                                type="button"
                                                variant="secondary"
                                                size="sm"
                                                disabled={groupActionBusy}
                                                onClick={() => handleTrackGroup(node.group!)}
                                                className="h-8 gap-1.5 text-xs"
                                              >
                                                {isTracking ? (
                                                  <Loader2
                                                    className="h-3.5 w-3.5 animate-spin"
                                                    aria-hidden="true"
                                                  />
                                                ) : (
                                                  <Plus
                                                    className="h-3.5 w-3.5"
                                                    aria-hidden="true"
                                                  />
                                                )}
                                                Track remaining ({remainingCount})
                                              </Button>
                                            ) : (
                                              <Button
                                                type="button"
                                                variant="secondary"
                                                size="sm"
                                                disabled={groupActionBusy}
                                                onClick={() => handleTrackGroup(node.group!)}
                                                className="h-8 gap-1.5 text-xs"
                                              >
                                                {isTracking ? (
                                                  <Loader2
                                                    className="h-3.5 w-3.5 animate-spin"
                                                    aria-hidden="true"
                                                  />
                                                ) : (
                                                  <Plus
                                                    className="h-3.5 w-3.5"
                                                    aria-hidden="true"
                                                  />
                                                )}
                                                Track group
                                              </Button>
                                            ))}

                                          {removableProjectIds.length > 0 && (
                                            <Button
                                              type="button"
                                              variant="ghost"
                                              size="sm"
                                              disabled={groupActionBusy}
                                              onClick={() => setConfirmRemoveGroupKey(node.key)}
                                              aria-label={`Remove tracked repositories from ${node.name}`}
                                              className="h-7 gap-1 px-2 text-xs text-[#93000a] hover:bg-[#ffdad6]/50"
                                            >
                                              {isRemovingGroup && (
                                                <Loader2
                                                  className="h-3 w-3 animate-spin"
                                                  aria-hidden="true"
                                                />
                                              )}
                                              Remove
                                            </Button>
                                          )}
                                        </>
                                      )}
                                    </div>
                                  )}
                                </div>

                                {isExpanded && (
                                  <>
                                    {renderNodes(node.children, depth + 1)}
                                    {node.directRepos.map((item) => {
                                      const { repo, trackedProject, isTracked } = item;
                                      const dotColor =
                                        trackedProject?.color ??
                                        pickProjectColor(repo.gitlab_project_id);
                                      return (
                                        <div
                                          key={repo.gitlab_project_id}
                                          style={{
                                            paddingLeft: `${12 + (depth + 1) * 22 + 10}px`,
                                          }}
                                          className="flex flex-wrap items-center justify-between gap-3 py-2.5 pr-3.5 text-xs hover:bg-[#f8f8fd]"
                                        >
                                          <div className="flex min-w-0 flex-1 items-center gap-2.5">
                                            <span
                                              className="h-2.5 w-2.5 shrink-0 rounded-full"
                                              style={{ backgroundColor: dotColor }}
                                              aria-hidden="true"
                                            />
                                            <div className="min-w-0">
                                              <div className="flex flex-wrap items-center gap-1.5">
                                                <span className="truncate font-semibold text-[#191c21]">
                                                  {repo.name}
                                                </span>
                                                {repo.archived && (
                                                  <span className="inline-flex items-center gap-0.5 rounded-full bg-[#eceef7] px-1.5 py-0.5 text-[10px] font-semibold text-[#5e5f6a]">
                                                    <Archive
                                                      className="h-2.5 w-2.5"
                                                      aria-hidden="true"
                                                    />
                                                    Archived
                                                  </span>
                                                )}
                                                {repo.marked_for_deletion && (
                                                  <span className="inline-flex items-center gap-0.5 rounded-full bg-[#ffdad6]/80 px-1.5 py-0.5 text-[10px] font-semibold text-[#93000a]">
                                                    <AlertTriangle
                                                      className="h-2.5 w-2.5"
                                                      aria-hidden="true"
                                                    />
                                                    Deletion scheduled
                                                  </span>
                                                )}
                                              </div>
                                              <div className="truncate font-mono text-[11px] text-[#777886]">
                                                {repo.repository_path} · {repo.default_branch}
                                              </div>
                                            </div>
                                          </div>

                                          {isTracked ? (
                                            <div className="flex shrink-0 items-center gap-2">
                                              <span className="rounded-full bg-[#e6f5ee] px-2.5 py-0.5 text-[11px] font-semibold text-[#0e6746]">
                                                Tracked
                                              </span>
                                              {trackedProject && (
                                                <Button
                                                  type="button"
                                                  variant="ghost"
                                                  size="sm"
                                                  disabled={deleteProject.isPending}
                                                  onClick={() =>
                                                    handleUntrackRepo(
                                                      trackedProject.id,
                                                      repo.repository_path,
                                                    )
                                                  }
                                                  className="h-7 px-2 text-xs text-[#93000a] hover:bg-[#ffdad6]/50"
                                                >
                                                  Remove
                                                </Button>
                                              )}
                                            </div>
                                          ) : (
                                            <Button
                                              type="button"
                                              variant="secondary"
                                              size="sm"
                                              disabled={trackProject.isPending}
                                              onClick={() => handleTrackRepo(repo)}
                                              className="h-8 shrink-0 gap-1 text-xs"
                                            >
                                              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                                              Track
                                            </Button>
                                          )}
                                        </div>
                                      );
                                    })}
                                  </>
                                )}
                              </Fragment>
                            );
                          });

                        return renderNodes(discoveryTree.nodes, 0);
                      })()}
                    </div>
                  )}

                  {!discoveredGroupsQuery.isLoading &&
                    !discoveredQuery.isLoading &&
                    !discoveredGroupsQuery.error &&
                    !discoveredQuery.error && (
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5e5f6a]">
                        <span className="tabular-nums">
                          {discoveryTree.visibleGroupCount !== discoveryTree.totalGroupCount ||
                          discoveryTree.visibleRepoCount !== discoveryTree.totalRepoCount ? (
                            <>
                              Showing{" "}
                              <strong className="font-semibold text-[#191c21]">
                                {formatNumber(discoveryTree.visibleGroupCount)}
                              </strong>{" "}
                              of {formatNumber(discoveryTree.totalGroupCount)}{" "}
                              {discoveryTree.totalGroupCount === 1 ? "group" : "groups"} ·{" "}
                              <strong className="font-semibold text-[#191c21]">
                                {formatNumber(discoveryTree.visibleRepoCount)}
                              </strong>{" "}
                              of {formatNumber(discoveryTree.totalRepoCount)}{" "}
                              {discoveryTree.totalRepoCount === 1 ? "repository" : "repositories"}
                            </>
                          ) : (
                            <>
                              <strong className="font-semibold text-[#191c21]">
                                {formatNumber(discoveryTree.totalGroupCount)}
                              </strong>{" "}
                              {discoveryTree.totalGroupCount === 1 ? "group" : "groups"} ·{" "}
                              <strong className="font-semibold text-[#191c21]">
                                {formatNumber(discoveryTree.totalRepoCount)}
                              </strong>{" "}
                              {discoveryTree.totalRepoCount === 1 ? "repository" : "repositories"}
                            </>
                          )}
                        </span>

                        {discoveryTree.allVisibleGroupKeys.length > 0 && !forceExpandDiscovery && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={handleToggleExpandAllDiscovery}
                            className="h-7 px-2 text-xs text-[#4d15c9] hover:bg-[#f2f3ff]"
                          >
                            {allDiscoveryExpanded ? "Collapse all" : "Expand all"}
                          </Button>
                        )}
                      </div>
                    )}
                </>
              )}
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => setGitlabModalOpen(false)}>
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
