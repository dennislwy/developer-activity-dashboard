import { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileX2,
  Loader2,
  RefreshCw,
  RotateCcw,
} from "lucide-react";
import {
  useFileExclusionSettings,
  useRecalculateFileExclusions,
  useUpdateFileExclusionSettings,
} from "@/hooks/useIntegrations";
import { ApiError } from "@/lib/api";
import { cn, formatNumber } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";

function parsePatternLines(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"));
}

/**
 * Collapsible admin card on the Sync page for editing global file-exclusion glob patterns
 * and recalculating historical commit line counts locally without re-fetching GitLab diffs.
 *
 * @returns Card component managing global file-exclusion rules.
 */
export function FileExclusionRulesCard() {
  const settingsQuery = useFileExclusionSettings(true);
  const updateSettings = useUpdateFileExclusionSettings();
  const recalculate = useRecalculateFileExclusions();

  const [expanded, setExpanded] = useState(false);
  const [patternsText, setPatternsText] = useState("");
  const [excludeGenerated, setExcludeGenerated] = useState(true);
  const [initialized, setInitialized] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);

  const data =
    settingsQuery.data && Array.isArray(settingsQuery.data.patterns)
      ? settingsQuery.data
      : undefined;

  useEffect(() => {
    if (!data || initialized) {
      return;
    }
    setPatternsText(data.patterns.join("\n"));
    setExcludeGenerated(data.exclude_gitlab_generated);
    setInitialized(true);
  }, [data, initialized]);

  const activePatternCount = data ? data.patterns.length : 0;
  const indexedCommits = data?.indexed_commits ?? 0;
  const totalCommits = data?.total_commits ?? 0;
  const unindexedCommits = Math.max(0, totalCommits - indexedCommits);

  async function handleSave() {
    setStatusMessage(null);
    const patterns = parsePatternLines(patternsText);
    try {
      const updated = await updateSettings.mutateAsync({
        patterns,
        exclude_gitlab_generated: excludeGenerated,
        recalculate: true,
      });
      setPatternsText(updated.patterns.join("\n"));
      setExcludeGenerated(updated.exclude_gitlab_generated);
      setStatusMessage({
        tone: "success",
        text: `Saved ${formatNumber(updated.patterns.length)} global ${updated.patterns.length === 1 ? "pattern" : "patterns"} and recalculated ${formatNumber(updated.recalculated_commits)} indexed ${updated.recalculated_commits === 1 ? "commit" : "commits"} (${formatNumber(updated.updated_commits)} updated).`,
      });
    } catch (err) {
      setStatusMessage({
        tone: "error",
        text: err instanceof ApiError ? err.message : "Could not save file exclusion rules.",
      });
    }
  }

  async function handleRecalculateOnly() {
    setStatusMessage(null);
    try {
      const result = await recalculate.mutateAsync(undefined);
      setStatusMessage({
        tone: "success",
        text: `Recalculated ${formatNumber(result.recalculated_commits)} indexed ${result.recalculated_commits === 1 ? "commit" : "commits"} locally (${formatNumber(result.updated_commits)} updated).`,
      });
    } catch (err) {
      setStatusMessage({
        tone: "error",
        text: err instanceof ApiError ? err.message : "Could not recalculate commit statistics.",
      });
    }
  }

  function handleResetDefaults() {
    if (!data) {
      return;
    }
    setPatternsText(data.default_patterns.join("\n"));
    setExcludeGenerated(true);
    setStatusMessage(null);
  }

  const busy = updateSettings.isPending || recalculate.isPending;

  return (
    <section aria-label="File exclusion rules" className="surface-card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#f2f3ff] text-[#4d15c9]">
            <FileX2 className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[16px] font-bold tracking-[-0.015em] text-[#191c21]">
                File exclusion rules
              </h2>
              {data && (
                <>
                  <span className="rounded-full bg-[#f2f3ff] px-2.5 py-0.5 text-[11px] font-semibold text-[#4d15c9] tabular-nums">
                    {formatNumber(activePatternCount)}{" "}
                    {activePatternCount === 1 ? "pattern" : "patterns"}
                  </span>
                  <span className="rounded-full bg-[#f1f2f9] px-2.5 py-0.5 text-[11px] font-semibold text-[#5e5f6a] tabular-nums">
                    {formatNumber(indexedCommits)} / {formatNumber(totalCommits)} commits indexed
                  </span>
                </>
              )}
            </div>
            <p className="mt-0.5 text-xs text-[#5e5f6a]">
              Exclude tool-generated files (migrations, lockfiles, OpenAPI specs, build folders)
              from line-change metrics. Project groups and individual repositories can also extend
              or override these rules.
            </p>
          </div>
        </div>

        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          className="h-9 gap-1.5 text-xs"
        >
          {expanded ? (
            <>
              Hide rules
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            </>
          ) : (
            <>
              Configure rules
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            </>
          )}
        </Button>
      </div>

      {expanded && (
        <div className="space-y-4 border-t border-[#eceef7] px-5 py-4">
          {statusMessage && (
            <div
              role={statusMessage.tone === "error" ? "alert" : "status"}
              className={cn(
                "flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs",
                statusMessage.tone === "success"
                  ? "border-[#b6e4cf] bg-[#e6f5ee] text-[#0e6746]"
                  : "border-[#f5c2be] bg-[#ffdad6]/70 text-[#93000a]",
              )}
            >
              {statusMessage.tone === "success" ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              <span>{statusMessage.text}</span>
            </div>
          )}

          {settingsQuery.error && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-xl border border-[#f5c2be] bg-[#ffdad6]/70 px-3.5 py-2.5 text-xs text-[#93000a]"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Could not load file exclusion rules: {settingsQuery.error.message}</span>
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="global-file-exclusion-patterns"
              className="block text-xs font-semibold text-[#191c21]"
            >
              Global glob patterns (one per line)
            </label>
            <textarea
              id="global-file-exclusion-patterns"
              value={patternsText}
              onChange={(e) => setPatternsText(e.target.value)}
              rows={8}
              placeholder={"**/*Migrations/*.cs\n**/openapi.json\n**/docs/show-me-html/*.html\n**/packages.lock.json"}
              className="w-full rounded-lg border border-[#d6d7e4] bg-white px-3 py-2 font-mono text-xs leading-relaxed text-[#191c21] placeholder:text-[#8c8d9b] focus:border-[#4d15c9] focus:outline-none"
            />
            <p className="text-[11px] text-[#777886]">
              Supports <code className="font-mono">**</code>, <code className="font-mono">*</code>,{" "}
              <code className="font-mono">?</code>, and <code className="font-mono">.gitignore</code>
              -style folder shorthand like <code className="font-mono">.venv/</code> or{" "}
              <code className="font-mono">__pycache__/</code>. Bare filenames like{" "}
              <code className="font-mono">openapi.json</code> match at any folder depth. Lines
              starting with <code className="font-mono">#</code> are ignored.
            </p>
          </div>

          <div className="rounded-xl border border-[#e6e7f2] bg-[#f8f8fd] p-3">
            <label
              htmlFor="global-exclude-gitlab-generated"
              className="flex cursor-pointer items-start gap-2.5 text-xs"
            >
              <Checkbox
                id="global-exclude-gitlab-generated"
                checked={excludeGenerated}
                onCheckedChange={(checked) => setExcludeGenerated(checked === true)}
                className="mt-0.5"
              />
              <span>
                <span className="block font-semibold text-[#191c21]">
                  Exclude files flagged as generated by GitLab
                </span>
                <span className="mt-0.5 block text-[11px] text-[#5e5f6a]">
                  Automatically exclude diff files where GitLab reports{" "}
                  <code className="font-mono">generated_file: true</code> (for example via{" "}
                  <code className="font-mono">.gitattributes</code>{" "}
                  <code className="font-mono">linguist-generated=true</code>).
                </span>
              </span>
            </label>
          </div>

          {unindexedCommits > 0 && (
            <div className="rounded-xl border border-[#e6e7f2] bg-[#f8f8fd] px-3.5 py-2.5 text-xs text-[#5e5f6a]">
              <strong className="font-semibold text-[#191c21]">
                {formatNumber(unindexedCommits)}
              </strong>{" "}
              existing {unindexedCommits === 1 ? "commit does" : "commits do"} not have per-file
              diff stats yet. Queue a <strong className="font-semibold text-[#191c21]">Backfill</strong>{" "}
              sync above to index their changed files from GitLab once; future rule edits recalculate
              locally in seconds.
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={busy || !data}
                onClick={handleResetDefaults}
                className="h-9 gap-1.5 text-xs"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Load defaults
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={busy}
                onClick={() => void handleRecalculateOnly()}
                className="h-9 gap-1.5 text-xs"
              >
                {recalculate.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                Recalculate now
              </Button>
            </div>

            <Button
              type="button"
              size="sm"
              disabled={busy}
              onClick={() => void handleSave()}
              className="h-9 gap-1.5 text-xs"
            >
              {updateSettings.isPending && (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              )}
              Save &amp; recalculate
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
