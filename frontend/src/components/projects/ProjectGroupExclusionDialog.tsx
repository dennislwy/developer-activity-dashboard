import { useEffect, useState, type FormEvent } from "react";
import { AlertCircle, FileX2, Loader2 } from "lucide-react";
import { useUpdateProjectGroup } from "@/hooks/useIntegrations";
import { ApiError } from "@/lib/api";
import { formatNumber } from "@/lib/utils";
import type {
  FileExclusionMode,
  ProjectGroup,
  ProjectGroupUpdateResponse,
} from "@/types/api";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Select } from "@/components/ui/select";

/**
 * Props accepted by `ProjectGroupExclusionDialog`.
 */
export interface ProjectGroupExclusionDialogProps {
  /** Synced GitLab group currently being configured, or `null` when closed. */
  group: ProjectGroup | null;
  /** Number of tracked repositories in this group and its nested subgroups. */
  repositoryCount: number;
  /** Callback invoked when the dialog closes. */
  onClose: () => void;
  /** Callback invoked with the updated group and recalculation counters after saving. */
  onSaved: (updated: ProjectGroupUpdateResponse) => void;
}

/**
 * Admin modal dialog for configuring per-group file exclusion rules that cascade to
 * descendant subgroups and repositories.
 *
 * @param props - Target group, repo count, and dialog lifecycle callbacks.
 * @returns Accessible Radix dialog with mode selector, glob editor, and generated-file override.
 */
export function ProjectGroupExclusionDialog({
  group,
  repositoryCount,
  onClose,
  onSaved,
}: ProjectGroupExclusionDialogProps) {
  const updateGroup = useUpdateProjectGroup();

  const [mode, setMode] = useState<FileExclusionMode>("inherit");
  const [patternsText, setPatternsText] = useState("");
  const [excludeGeneratedOverride, setExcludeGeneratedOverride] = useState<
    "inherit" | "true" | "false"
  >("inherit");
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!group) {
      return;
    }
    setMode(group.file_exclusion_mode ?? "inherit");
    setPatternsText((group.file_exclusion_patterns ?? []).join("\n"));
    setExcludeGeneratedOverride(
      group.exclude_gitlab_generated_override === true
        ? "true"
        : group.exclude_gitlab_generated_override === false
          ? "false"
          : "inherit",
    );
    setFormError(null);
  }, [group]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!group) {
      return;
    }

    const parsedPatterns = patternsText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !line.startsWith("#"));
    const resolvedGeneratedOverride =
      mode === "inherit"
        ? null
        : excludeGeneratedOverride === "true"
          ? true
          : excludeGeneratedOverride === "false"
            ? false
            : null;

    setFormError(null);
    try {
      const updated = await updateGroup.mutateAsync({
        groupId: group.id,
        payload: {
          file_exclusion_mode: mode,
          file_exclusion_patterns: parsedPatterns,
          exclude_gitlab_generated_override: resolvedGeneratedOverride,
        },
      });
      onSaved(updated);
      onClose();
    } catch (err) {
      setFormError(
        err instanceof ApiError ? err.message : "Could not update group file exclusion rules.",
      );
    }
  }

  return (
    <Dialog
      open={Boolean(group)}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !updateGroup.isPending) {
          onClose();
        }
      }}
    >
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileX2 className="h-4 w-4 text-[#4d15c9]" aria-hidden="true" />
            Group file exclusion rules
          </DialogTitle>
          <DialogDescription>
            {group ? (
              <>
                <span className="font-semibold text-[#191c21]">{group.name}</span>{" "}
                <span className="font-mono text-xs text-[#5e5f6a]">({group.full_path})</span>
              </>
            ) : (
              "Configure file exclusion rules for this project group."
            )}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-xl border border-[#f5c2be] bg-[#ffdad6]/70 px-3 py-2 text-xs text-[#93000a]"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{formError}</span>
            </div>
          )}

          <div className="rounded-xl border border-[#e6e7f2] bg-[#f8f8fd] px-3.5 py-2.5 text-xs text-[#5e5f6a]">
            Rules cascade from <strong className="font-semibold text-[#191c21]">Global</strong> →{" "}
            <strong className="font-semibold text-[#191c21]">Group / Subgroup</strong> →{" "}
            <strong className="font-semibold text-[#191c21]">Project</strong>. Saving immediately
            recalculates indexed commits across{" "}
            <strong className="font-semibold text-[#191c21] tabular-nums">
              {formatNumber(repositoryCount)}
            </strong>{" "}
            {repositoryCount === 1 ? "repository" : "repositories"} in this group locally.
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="group-exclusion-mode"
              className="block text-xs font-semibold text-[#191c21]"
            >
              Inheritance mode
            </label>
            <Select
              id="group-exclusion-mode"
              value={mode}
              onChange={(e) => setMode(e.target.value as FileExclusionMode)}
            >
              <option value="inherit">Inherit parent rules (parent group or global)</option>
              <option value="extend">Extend parent rules (inherited + group patterns)</option>
              <option value="override">Override parent rules (group patterns only)</option>
            </Select>
          </div>

          {mode !== "inherit" && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="group-exclusion-patterns"
                  className="block text-xs font-semibold text-[#191c21]"
                >
                  {mode === "extend"
                    ? "Additional group glob patterns (one per line)"
                    : "Group glob patterns (one per line)"}
                </label>
                <textarea
                  id="group-exclusion-patterns"
                  value={patternsText}
                  onChange={(e) => setPatternsText(e.target.value)}
                  rows={6}
                  placeholder={"**/*Migrations/*.cs\n**/*.g.dart\n.venv/"}
                  className="w-full rounded-lg border border-[#d6d7e4] bg-white px-3 py-2 font-mono text-xs leading-relaxed text-[#191c21] placeholder:text-[#8c8d9b] focus:border-[#4d15c9] focus:outline-none"
                />
                <p className="text-[11px] text-[#777886]">
                  Supports <code className="font-mono">**</code>,{" "}
                  <code className="font-mono">*</code>, <code className="font-mono">?</code>, and
                  trailing-slash folders like <code className="font-mono">.venv/</code> or{" "}
                  <code className="font-mono">__pycache__/</code>.
                </p>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="group-exclude-generated"
                  className="block text-xs font-semibold text-[#191c21]"
                >
                  GitLab generated-file flag (.gitattributes)
                </label>
                <Select
                  id="group-exclude-generated"
                  value={excludeGeneratedOverride}
                  onChange={(e) =>
                    setExcludeGeneratedOverride(e.target.value as "inherit" | "true" | "false")
                  }
                >
                  <option value="inherit">Inherit parent setting</option>
                  <option value="true">Always exclude GitLab generated files</option>
                  <option value="false">Do not auto-exclude GitLab generated files</option>
                </Select>
              </div>
            </div>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              disabled={updateGroup.isPending}
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={updateGroup.isPending} className="gap-1.5">
              {updateGroup.isPending && (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              )}
              Save &amp; recalculate
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
