/**
 * Format a semantic version paired with an optional 7-character git commit SHA.
 *
 * @param version - Semantic version string (e.g. `"0.9.1"`).
 * @param gitSha - Optional git SHA from build-time env/git metadata.
 * @returns Combined `<semver>-<short-sha>` label when a valid SHA is present, otherwise `version`.
 */
export function formatBuildVersion(version: string, gitSha?: string | null): string {
  const cleanVersion = version.trim();
  const cleanSha = (gitSha ?? "").trim();
  if (!cleanSha || cleanSha.toLowerCase() === "unknown") {
    return cleanVersion;
  }
  return `${cleanVersion}-${cleanSha.slice(0, 7)}`;
}

/** Build-time frontend version string injected by Vite (e.g. `0.9.1-593a55a`). */
export const FRONTEND_VERSION = formatBuildVersion(__APP_VERSION__, __APP_GIT_SHA__);
