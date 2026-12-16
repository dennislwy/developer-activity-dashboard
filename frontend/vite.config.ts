import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

function resolvePackageVersion(): string {
  try {
    const raw = readFileSync(path.resolve(__dirname, "./package.json"), "utf-8");
    const parsed = JSON.parse(raw) as { version?: unknown };
    if (typeof parsed.version === "string" && parsed.version.trim()) {
      return parsed.version.trim();
    }
  } catch {
    // Fall back to default package version if package.json is unavailable.
  }
  return "0.9.1";
}

function resolveGitShortSha(): string {
  const envSha = (process.env.VITE_GIT_SHA ?? "").trim();
  if (envSha) {
    return envSha.toLowerCase() === "unknown" ? "" : envSha.slice(0, 7);
  }
  try {
    const sha = execSync("git rev-parse --short=7 HEAD", {
      cwd: __dirname,
      stdio: ["ignore", "pipe", "ignore"],
    })
      .toString("utf-8")
      .trim();
    return sha.slice(0, 7);
  } catch {
    return "";
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: {
    __APP_VERSION__: JSON.stringify(resolvePackageVersion()),
    __APP_GIT_SHA__: JSON.stringify(resolveGitShortSha()),
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8000",
        changeOrigin: true,
      },
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    testTimeout: 15000,
    setupFiles: ["./tests/setup.ts"],
    include: ["tests/**/*.test.{ts,tsx}"],
  },
});
