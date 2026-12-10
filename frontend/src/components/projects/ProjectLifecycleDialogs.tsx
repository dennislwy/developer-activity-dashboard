import { useEffect, useState, type FormEvent } from "react";
import { AlertCircle, AlertTriangle, Loader2 } from "lucide-react";
import { useDeleteProject, useUpdateProject } from "@/hooks/useIntegrations";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { FileExclusionMode, Project } from "@/types/api";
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

const COLOR_PRESETS = [
  "#4d15c9",
  "#2f6fed",
  "#0e8a6d",
  "#d96b27",
  "#c63876",
  "#5a43d6",
  "#0f766e",
  "#b45309",
] as const;

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

/**
 * Props accepted by `ProjectEditDialog`.
 */
export interface ProjectEditDialogProps {
  /** Project currently being edited, or `null` when the dialog is closed. */
  project: Project | null;
  /** Callback invoked when the dialog closes. */
  onClose: () => void;
  /** Callback invoked with the updated project record after saving succeeds. */
  onSaved: (updated: Project) => void;
}

/**
 * Provider-neutral modal dialog for editing a tracked project's metadata, chart colour, and active state.
 *
 * @param props - Target project and lifecycle callbacks.
 * @returns Accessible Radix dialog containing the project edit form.
 */
export function ProjectEditDialog({ project, onClose, onSaved }: ProjectEditDialogProps) {
  const updateProject = useUpdateProject();

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [defaultBranch, setDefaultBranch] = useState("");
  const [color, setColor] = useState("#4d15c9");
  const [isActive, setIsActive] = useState(true);
  const [exclusionMode, setExclusionMode] = useState<FileExclusionMode>("inherit");
  const [exclusionPatternsText, setExclusionPatternsText] = useState("");
  const [excludeGeneratedOverride, setExcludeGeneratedOverride] = useState<
    "inherit" | "true" | "false"
  >("inherit");
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!project) {
      return;
    }
    setName(project.name);
    setDescription(project.description ?? "");
    setDefaultBranch(project.default_branch);
    setColor(project.color);
    setIsActive(project.is_active);
    setExclusionMode(project.file_exclusion_mode ?? "inherit");
    setExclusionPatternsText((project.file_exclusion_patterns ?? []).join("\n"));
    setExcludeGeneratedOverride(
      project.exclude_gitlab_generated_override === true
        ? "true"
        : project.exclude_gitlab_generated_override === false
          ? "false"
          : "inherit",
    );
    setFormError(null);
  }, [project]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!project) {
      return;
    }

    const trimmedName = name.trim();
    const trimmedBranch = defaultBranch.trim();
    const trimmedColor = color.trim();

    if (!trimmedName) {
      setFormError("Project display name is required.");
      return;
    }
    if (!trimmedBranch) {
      setFormError("Default branch is required.");
      return;
    }
    if (!HEX_COLOR_RE.test(trimmedColor)) {
      setFormError("Chart colour must be a valid 6-digit hex code (for example #4d15c9).");
      return;
    }

    setFormError(null);
    const parsedPatterns = exclusionPatternsText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !line.startsWith("#"));
    const resolvedGeneratedOverride =
      exclusionMode === "inherit"
        ? null
        : excludeGeneratedOverride === "true"
          ? true
          : excludeGeneratedOverride === "false"
            ? false
            : null;
    try {
      const updated = await updateProject.mutateAsync({
        id: project.id,
        payload: {
          name: trimmedName,
          description: description.trim(),
          default_branch: trimmedBranch,
          color: trimmedColor,
          is_active: isActive,
          file_exclusion_mode: exclusionMode,
          file_exclusion_patterns: parsedPatterns,
          exclude_gitlab_generated_override: resolvedGeneratedOverride,
        },
      });
      onSaved(updated);
      onClose();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Could not update project.");
    }
  }

  return (
    <Dialog
      open={Boolean(project)}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !updateProject.isPending) {
          onClose();
        }
      }}
    >
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit project</DialogTitle>
          <DialogDescription>
            {project ? (
              <span className="font-mono text-xs text-[#5e5f6a]">{project.repository_path}</span>
            ) : (
              "Update tracked project metadata and active state."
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

          <div className="space-y-1">
            <label htmlFor="project-edit-name" className="block text-xs font-medium text-[#191c21]">
              Display name
            </label>
            <Input
              id="project-edit-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={150}
              placeholder="Core API"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="project-edit-description"
              className="block text-xs font-medium text-[#191c21]"
            >
              Description
            </label>
            <textarea
              id="project-edit-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={500}
              rows={3}
              placeholder="Short summary of this repository"
              className="w-full rounded-lg border border-[#d6d7e4] bg-white px-3 py-2 text-sm text-[#191c21] placeholder:text-[#8c8d9b] focus:border-[#4d15c9] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <label
                htmlFor="project-edit-branch"
                className="block text-xs font-medium text-[#191c21]"
              >
                Default branch
              </label>
              <Input
                id="project-edit-branch"
                value={defaultBranch}
                onChange={(e) => setDefaultBranch(e.target.value)}
                maxLength={120}
                placeholder="main"
                className="font-mono text-xs"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="project-edit-color"
                className="block text-xs font-medium text-[#191c21]"
              >
                Chart colour
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  aria-label="Pick chart colour"
                  value={HEX_COLOR_RE.test(color) ? color : "#4d15c9"}
                  onChange={(e) => setColor(e.target.value)}
                  className="h-10 w-10 shrink-0 cursor-pointer rounded-lg border border-[#d6d7e4] bg-white p-1"
                />
                <Input
                  id="project-edit-color"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  maxLength={7}
                  placeholder="#4d15c9"
                  className="font-mono text-xs"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-medium text-[#777886]">Presets:</span>
            {COLOR_PRESETS.map((preset) => {
              const selected = color.toLowerCase() === preset.toLowerCase();
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setColor(preset)}
                  aria-label={`Select colour ${preset}`}
                  className={cn(
                    "h-6 w-6 rounded-full border-2 transition-transform hover:scale-105",
                    selected ? "border-[#191c21] scale-105" : "border-white shadow-sm",
                  )}
                  style={{ backgroundColor: preset }}
                />
              );
            })}
          </div>

          <div className="rounded-xl border border-[#e6e7f2] bg-[#f8f8fd] p-3">
            <label
              htmlFor="project-edit-active"
              className="flex cursor-pointer items-start gap-2.5 text-xs"
            >
              <Checkbox
                id="project-edit-active"
                checked={isActive}
                onCheckedChange={(checked) => setIsActive(checked === true)}
                className="mt-0.5"
              />
              <span>
                <span className="block font-semibold text-[#191c21]">Project is active</span>
                <span className="mt-0.5 block text-[11px] leading-relaxed text-[#5e5f6a]">
                  Uncheck to pause scheduled syncs and hide this project from default filters while
                  keeping all historical commits intact.
                </span>
              </span>
            </label>
          </div>

          <div className="space-y-3 rounded-xl border border-[#e6e7f2] bg-[#f8f8fd] p-3.5">
            <div className="space-y-1">
              <label
                htmlFor="project-exclusion-mode"
                className="block text-xs font-semibold text-[#191c21]"
              >
                File exclusion rules
              </label>
              <p className="text-[11px] text-[#5e5f6a]">
                Control which auto-generated files are excluded from line counts in this repository.
                Saving recalculates indexed commits immediately.
              </p>
              <select
                id="project-exclusion-mode"
                value={exclusionMode}
                onChange={(e) => setExclusionMode(e.target.value as FileExclusionMode)}
                className="mt-1 h-9 w-full rounded-lg border border-[#d6d7e4] bg-white px-2.5 text-xs text-[#191c21] focus:border-[#4d15c9] focus:outline-none"
              >
                <option value="inherit">Inherit global rules</option>
                <option value="extend">Extend global rules (global + repository patterns)</option>
                <option value="override">Override global rules (repository patterns only)</option>
              </select>
            </div>

            {exclusionMode !== "inherit" && (
              <div className="space-y-2.5 pt-0.5">
                <div className="space-y-1">
                  <label
                    htmlFor="project-exclusion-patterns"
                    className="block text-[11px] font-medium text-[#191c21]"
                  >
                    {exclusionMode === "extend"
                      ? "Additional glob patterns (one per line)"
                      : "Repository glob patterns (one per line)"}
                  </label>
                  <textarea
                    id="project-exclusion-patterns"
                    value={exclusionPatternsText}
                    onChange={(e) => setExclusionPatternsText(e.target.value)}
                    rows={4}
                    placeholder={"**/*Migrations/*.cs\n**/Generated/**"}
                    className="w-full rounded-lg border border-[#d6d7e4] bg-white px-2.5 py-1.5 font-mono text-xs text-[#191c21] placeholder:text-[#8c8d9b] focus:border-[#4d15c9] focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="project-exclude-generated"
                    className="block text-[11px] font-medium text-[#191c21]"
                  >
                    GitLab generated-file flag (.gitattributes)
                  </label>
                  <select
                    id="project-exclude-generated"
                    value={excludeGeneratedOverride}
                    onChange={(e) =>
                      setExcludeGeneratedOverride(e.target.value as "inherit" | "true" | "false")
                    }
                    className="h-9 w-full rounded-lg border border-[#d6d7e4] bg-white px-2.5 text-xs text-[#191c21] focus:border-[#4d15c9] focus:outline-none"
                  >
                    <option value="inherit">Inherit global setting</option>
                    <option value="true">Always exclude GitLab generated files</option>
                    <option value="false">Do not auto-exclude GitLab generated files</option>
                  </select>
                </div>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              disabled={updateProject.isPending}
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={updateProject.isPending} className="gap-1.5">
              {updateProject.isPending && (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              )}
              Save changes
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Props accepted by `ProjectDeleteDialog`.
 */
export interface ProjectDeleteDialogProps {
  /** Project pending permanent deletion, or `null` when the dialog is closed. */
  project: Project | null;
  /** Callback invoked when the dialog closes. */
  onClose: () => void;
  /** Callback invoked after the project is permanently deleted. */
  onDeleted: (deleted: Project) => void;
}

/**
 * Destructive confirmation dialog permanently removing a tracked project and its ingested commits.
 *
 * @param props - Target project and completion callbacks.
 * @returns Accessible Radix confirmation dialog.
 */
export function ProjectDeleteDialog({ project, onClose, onDeleted }: ProjectDeleteDialogProps) {
  const deleteProject = useDeleteProject();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    setErrorMessage(null);
  }, [project]);

  async function handleConfirmDelete() {
    if (!project) {
      return;
    }
    setErrorMessage(null);
    try {
      await deleteProject.mutateAsync(project.id);
      onDeleted(project);
      onClose();
    } catch (err) {
      setErrorMessage(err instanceof ApiError ? err.message : "Could not delete project.");
    }
  }

  return (
    <Dialog
      open={Boolean(project)}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !deleteProject.isPending) {
          onClose();
        }
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-[#93000a]">
            <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
            Delete project
          </DialogTitle>
          <DialogDescription>
            This permanently deletes{" "}
            <strong className="font-semibold text-[#191c21]">{project?.name}</strong> (
            <span className="font-mono text-xs">{project?.repository_path}</span>), all ingested
            commits, and its sync history.
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-xl border border-[#e6e7f2] bg-[#f8f8fd] px-3.5 py-2.5 text-xs text-[#5e5f6a]">
          Want to keep historical metrics? Close this dialog and{" "}
          <strong className="font-semibold text-[#191c21]">Pause</strong> the project instead.
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-xl border border-[#f5c2be] bg-[#ffdad6]/70 px-3 py-2 text-xs text-[#93000a]"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        )}

        <DialogFooter>
          <Button
            type="button"
            variant="secondary"
            disabled={deleteProject.isPending}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={deleteProject.isPending}
            onClick={handleConfirmDelete}
            className="gap-1.5 bg-[#b42318] text-white hover:bg-[#93000a]"
          >
            {deleteProject.isPending && (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            )}
            Delete permanently
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
