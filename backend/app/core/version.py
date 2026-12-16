"""Application version and build metadata helpers."""

import os
import subprocess
import tomllib
from functools import lru_cache
from pathlib import Path

_FALLBACK_VERSION = "0.9.1"
_BACKEND_ROOT = Path(__file__).resolve().parents[2]


@lru_cache(maxsize=1)
def get_app_version() -> str:
    """Read the backend package version from pyproject.toml with a safe fallback."""
    pyproject_path = _BACKEND_ROOT / "pyproject.toml"
    try:
        with pyproject_path.open("rb") as fp:
            data = tomllib.load(fp)
        project = data.get("project")
        if isinstance(project, dict):
            version = project.get("version")
            if isinstance(version, str) and version.strip():
                return version.strip()
    except OSError:
        pass
    return _FALLBACK_VERSION


@lru_cache(maxsize=1)
def _read_git_short_sha() -> str | None:
    """Return the 7-character HEAD commit SHA when running inside a git checkout."""
    try:
        completed = subprocess.run(
            ["git", "rev-parse", "--short=7", "HEAD"],
            cwd=_BACKEND_ROOT,
            capture_output=True,
            text=True,
            timeout=2,
            check=False,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    if completed.returncode != 0:
        return None
    sha = completed.stdout.strip()
    return sha[:7] if sha else None


def get_git_commit_sha() -> str | None:
    """Return the build-time git short SHA from APP_GIT_SHA or local git metadata."""
    env_sha = os.getenv("APP_GIT_SHA", "").strip()
    if env_sha:
        if env_sha.casefold() == "unknown":
            return None
        return env_sha[:7]
    return _read_git_short_sha()


def get_build_version() -> str:
    """Return `<semver>-<short-sha>` when a git SHA is available, or `<semver>` otherwise."""
    version = get_app_version()
    sha = get_git_commit_sha()
    return f"{version}-{sha}" if sha else version
