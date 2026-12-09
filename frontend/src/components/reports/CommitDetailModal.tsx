import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Check,
  Copy,
  ExternalLink,
  GitBranch,
  GitCommitHorizontal,
  Loader2,
  UserPlus,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useDevelopers } from "@/hooks/useCatalog";
import { useAddDeveloperIdentity } from "@/hooks/useDevelopersAdmin";
import { useCommitDetail } from "@/hooks/useCommits";
import { ApiError } from "@/lib/api";
import { formatNumber, formatTimestampParts } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Props accepted by `CommitDetailModal`.
 */
export interface CommitDetailModalProps {
  /** Selected commit project UUID, or `null` when closed. */
  projectId: string | null;
  /** Selected full commit SHA, or `null` when closed. */
  sha: string | null;
  /** Callback invoked to close the modal. */
  onClose: () => void;
}

/**
 * Modal displaying full backend commit metadata, copyable SHA, branch tags, and GitLab link.
 *
 * @param props - Target project ID, commit SHA, and close handler.
 * @returns Dialog modal loaded from `GET /api/v1/projects/{project_id}/commits/{sha}`.
 */
export function CommitDetailModal({ projectId, sha, onClose }: CommitDetailModalProps) {
  const open = Boolean(projectId && sha);
  const { isAdmin } = useAuth();
  const { data: detail, isLoading, error } = useCommitDetail(projectId, sha);
  const developersQuery = useDevelopers(false);
  const addIdentityMutation = useAddDeveloperIdentity();
  const [copied, setCopied] = useState(false);
  const [mappingOpen, setMappingOpen] = useState(false);
  const [selectedDevId, setSelectedDevId] = useState("");
  const [mapError, setMapError] = useState<string | null>(null);

  const activeDevelopers = developersQuery.data ?? [];

  useEffect(() => {
    setMappingOpen(false);
    setMapError(null);
  }, [projectId, sha]);

  async function handleMapAuthor() {
    if (!detail?.author_email) {
      return;
    }
    const targetDevId = selectedDevId || activeDevelopers[0]?.id;
    if (!targetDevId) {
      setMapError("No active developers available to map to.");
      return;
    }
    setMapError(null);
    try {
      await addIdentityMutation.mutateAsync({
        developerId: targetDevId,
        payload: { email: detail.author_email },
      });
      setMappingOpen(false);
    } catch (err) {
      setMapError(err instanceof ApiError ? err.message : "Could not map author email.");
    }
  }

  async function handleCopySha() {
    if (!detail?.sha) {
      return;
    }
    try {
      await navigator.clipboard.writeText(detail.sha);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API may be unavailable in insecure contexts.
    }
  }

  const committedTs = detail ? formatTimestampParts(detail.committed_at) : null;
  const authoredTs = detail ? formatTimestampParts(detail.authored_at) : null;

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => !nextOpen && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 pr-6">
            <GitCommitHorizontal className="h-5 w-5 shrink-0 text-[#4d15c9]" aria-hidden="true" />
            <span className="truncate">{detail?.title ?? "Commit details"}</span>
          </DialogTitle>
          <DialogDescription>
            {detail ? (
              <>
                <Link
                  to={`/projects/${detail.project_id}`}
                  onClick={onClose}
                  className="font-semibold text-[#4d15c9] hover:underline"
                >
                  {detail.project_name}
                </Link>{" "}
                ({detail.repository_path})
              </>
            ) : (
              "Loading commit metadata from repository history…"
            )}
          </DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <div className="space-y-3 py-2">
            <Skeleton className="h-10 w-full rounded-lg" />
            <Skeleton className="h-24 w-full rounded-lg" />
            <Skeleton className="h-20 w-full rounded-lg" />
          </div>
        ) : error ? (
          <div className="rounded-xl border border-[#f5c2be] bg-[#ffdad6]/60 p-4 text-sm text-[#93000a]">
            Could not load commit details. {error.message}
          </div>
        ) : detail ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#eceef7] bg-[#f8f8fd] px-3.5 py-2.5">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold tracking-wider text-[#777886] uppercase">
                  Commit SHA
                </div>
                <div className="truncate font-mono text-xs font-semibold text-[#191c21]">
                  {detail.sha}
                </div>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleCopySha}
                className="h-8 gap-1.5"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#0e6746]" aria-hidden="true" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    Copy SHA
                  </>
                )}
              </Button>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-xl border border-[#eceef7] bg-white p-3 text-center">
                <div className="text-[11px] font-semibold text-[#777886] uppercase">Added</div>
                <div className="mt-1 text-lg font-bold text-[#0e6746] tabular-nums">
                  +{formatNumber(detail.added)}
                </div>
              </div>
              <div className="rounded-xl border border-[#eceef7] bg-white p-3 text-center">
                <div className="text-[11px] font-semibold text-[#777886] uppercase">Removed</div>
                <div className="mt-1 text-lg font-bold text-[#93000a] tabular-nums">
                  −{formatNumber(detail.removed)}
                </div>
              </div>
              <div className="rounded-xl border border-[#eceef7] bg-white p-3 text-center">
                <div className="text-[11px] font-semibold text-[#777886] uppercase">
                  Total lines
                </div>
                <div className="mt-1 text-lg font-bold text-[#191c21] tabular-nums">
                  {formatNumber(detail.total_lines)}
                </div>
              </div>
            </div>

            <dl className="grid grid-cols-1 gap-x-6 gap-y-2.5 rounded-xl border border-[#eceef7] bg-white p-4 text-xs sm:grid-cols-2">
              <div>
                <dt className="font-semibold text-[#777886]">Author</dt>
                <dd className="mt-0.5 text-[#191c21]">
                  {detail.author_name}{" "}
                  <span className="text-[#5e5f6a]">&lt;{detail.author_email}&gt;</span>
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-[#777886]">Mapped developer</dt>
                <dd className="mt-0.5">
                  {detail.developer_id && detail.developer_name ? (
                    <Link
                      to={`/developers/${detail.developer_id}`}
                      onClick={onClose}
                      className="font-semibold text-[#4d15c9] hover:underline"
                    >
                      {detail.developer_name}
                    </Link>
                  ) : (
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[#777886]">Unmapped</span>
                        {isAdmin && activeDevelopers.length > 0 && !mappingOpen && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedDevId(activeDevelopers[0]?.id ?? "");
                              setMapError(null);
                              setMappingOpen(true);
                            }}
                            className="inline-flex items-center gap-1 font-semibold text-[#4d15c9] hover:underline"
                          >
                            <UserPlus className="h-3 w-3" aria-hidden="true" />
                            Map author
                          </button>
                        )}
                      </div>
                      {isAdmin && mappingOpen && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          <select
                            aria-label="Select developer for author mapping"
                            value={selectedDevId || activeDevelopers[0]?.id || ""}
                            onChange={(e) => setSelectedDevId(e.target.value)}
                            className="h-7 rounded-md border border-[#d6d7e4] bg-white px-2 text-xs text-[#191c21] focus:border-[#4d15c9] focus:outline-none"
                          >
                            {activeDevelopers.map((dev) => (
                              <option key={dev.id} value={dev.id}>
                                {dev.display_name}
                              </option>
                            ))}
                          </select>
                          <Button
                            type="button"
                            size="sm"
                            disabled={addIdentityMutation.isPending}
                            onClick={() => void handleMapAuthor()}
                            className="h-7 gap-1 px-2 text-[11px]"
                          >
                            {addIdentityMutation.isPending && (
                              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                            )}
                            Save
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setMappingOpen(false)}
                            className="h-7 px-2 text-[11px]"
                          >
                            Cancel
                          </Button>
                        </div>
                      )}
                      {mapError && <div className="text-[11px] text-[#93000a]">{mapError}</div>}
                    </div>
                  )}
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-[#777886]">Committed</dt>
                <dd className="mt-0.5 text-[#191c21] tabular-nums">
                  {committedTs ? `${committedTs.date} · ${committedTs.time}` : "—"}
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-[#777886]">Authored</dt>
                <dd className="mt-0.5 text-[#191c21] tabular-nums">
                  {authoredTs ? `${authoredTs.date} · ${authoredTs.time}` : "—"}
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-[#777886]">Parents</dt>
                <dd className="mt-0.5 text-[#191c21]">
                  {detail.parent_count} {detail.parent_count > 1 ? "(merge commit)" : ""}
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-[#777886]">Branches</dt>
                <dd className="mt-1 flex flex-wrap gap-1">
                  {detail.branches.length > 0 ? (
                    detail.branches.map((branch) => (
                      <span
                        key={branch}
                        className="inline-flex items-center gap-1 rounded bg-[#f2f3ff] px-1.5 py-0.5 font-mono text-[11px] text-[#4d15c9]"
                      >
                        <GitBranch className="h-2.5 w-2.5" aria-hidden="true" />
                        {branch}
                      </span>
                    ))
                  ) : (
                    <span className="text-[#777886]">—</span>
                  )}
                </dd>
              </div>
            </dl>

            {detail.message && detail.message.trim() !== detail.title.trim() && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold tracking-wider text-[#777886] uppercase">
                  Full commit message
                </div>
                <pre className="max-h-40 overflow-auto rounded-xl border border-[#eceef7] bg-[#f8f8fd] p-3 font-mono text-xs whitespace-pre-wrap text-[#191c21]">
                  {detail.message}
                </pre>
              </div>
            )}
          </div>
        ) : null}

        <DialogFooter className="gap-2 sm:justify-between">
          {detail?.web_url ? (
            <a
              href={detail.web_url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#d9d2f7] bg-[#f8f8fd] px-3.5 text-xs font-semibold text-[#4d15c9] transition-colors hover:bg-[#f2f3ff]"
            >
              Open in GitLab
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          ) : (
            <span />
          )}
          <Button type="button" variant="secondary" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
