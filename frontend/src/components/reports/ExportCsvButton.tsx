import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { ApiError, downloadCommitsCsv } from "@/lib/api";
import { getBrowserTimeZone } from "@/lib/utils";
import { Button } from "@/components/ui/button";

/**
 * Props accepted by `ExportCsvButton`.
 */
export interface ExportCsvButtonProps {
  /** Active filter and optional search query parameters sent to `/commits/export.csv`. */
  params: Record<string, string | number | boolean | undefined>;
  /** Fallback download filename when `Content-Disposition` is not returned. */
  fallbackFilename: string;
  /** Optional button label override (defaults to `Export CSV`). */
  label?: string;
}

/**
 * Authenticated button that downloads filtered commits from `GET /api/v1/commits/export.csv`.
 *
 * @param props - Query parameters, fallback filename, and optional button text.
 * @returns Secondary action button with loading spinner and inline error feedback.
 */
export function ExportCsvButton({
  params,
  fallbackFilename,
  label = "Export CSV",
}: ExportCsvButtonProps) {
  const [downloading, setDownloading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleExport() {
    setDownloading(true);
    setErrorMessage(null);
    try {
      await downloadCommitsCsv(
        {
          ...params,
          tz: params.tz ?? getBrowserTimeZone(),
        },
        fallbackFilename,
      );
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError ? err.message : "Could not export commits to CSV.",
      );
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        type="button"
        variant="secondary"
        size="sm"
        disabled={downloading}
        onClick={handleExport}
        className="h-9 gap-1.5 px-3.5 text-xs font-semibold"
      >
        {downloading ? (
          <>
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            Exporting…
          </>
        ) : (
          <>
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            {label}
          </>
        )}
      </Button>
      {errorMessage && <span className="text-[11px] text-[#93000a]">{errorMessage}</span>}
    </div>
  );
}
