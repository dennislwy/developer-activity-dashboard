"""Glob-based file exclusion engine and unified diff line counter."""

from __future__ import annotations

import json
import re
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Literal, Protocol

FileExclusionMode = Literal["inherit", "extend", "override"]

VALID_FILE_EXCLUSION_MODES: frozenset[str] = frozenset({"inherit", "extend", "override"})

DEFAULT_FILE_EXCLUSION_PATTERNS: tuple[str, ...] = (
    # Lockfiles
    "**/packages.lock.json",
    "**/package-lock.json",
    "**/pnpm-lock.yaml",
    "**/yarn.lock",
    "**/uv.lock",
    "**/poetry.lock",
    "**/Cargo.lock",
    "**/composer.lock",
    "**/Gemfile.lock",
    "**/pubspec.lock",
    "**/go.sum",
    # Database migrations & generated C# designer/source files
    "**/*Migrations/*.cs",
    "**/*.Designer.cs",
    "**/*.g.cs",
    "**/*.g.i.cs",
    "**/alembic/versions/*.py",
    # Generated API specifications
    "**/openapi.json",
    "**/openapi.yaml",
    "**/openapi.yml",
    "**/swagger.json",
    "**/swagger.yaml",
    "**/swagger.yml",
    # Minified, source-map, and generated/environment/cache/build folders
    "**/*.min.js",
    "**/*.min.css",
    "**/*.map",
    ".gitignore",
    ".gitattributes",
    ".dockerignore",
    ".venv/",
    "venv/",
    "__pycache__/",
    ".pytest_cache/",
    ".mypy_cache/",
    ".ruff_cache/",
    "node_modules/",
    "vendor/",
    "dist/",
    "build/",
    ".next/",
    "bin/",
    "obj/",
)


class FileStatLike(Protocol):
    """Minimal per-file stat interface needed to compute effective commit totals."""

    file_path: str
    old_path: str | None
    additions: int
    deletions: int
    is_generated: bool
    too_large: bool


def normalize_repo_path(path: str | None) -> str:
    """Normalize a Git repository-relative file path to POSIX form without leading './' or '/'."""
    if not path:
        return ""
    cleaned = path.strip().replace("\\", "/")
    while cleaned.startswith("./"):
        cleaned = cleaned[2:]
    return cleaned.lstrip("/")


def normalize_patterns(patterns: Sequence[str]) -> list[str]:
    """Clean, normalize, and deduplicate glob exclusion patterns while preserving order."""
    seen: set[str] = set()
    normalized: list[str] = []
    for raw in patterns:
        cleaned = raw.strip().replace("\\", "/")
        if not cleaned or cleaned.startswith("#"):
            continue
        while cleaned.startswith("./"):
            cleaned = cleaned[2:]
        if cleaned and cleaned not in seen:
            seen.add(cleaned)
            normalized.append(cleaned)
    return normalized


def parse_patterns_json(raw_json: str | None) -> list[str]:
    """Safely deserialize a JSON array of glob pattern strings."""
    if not raw_json:
        return []
    try:
        parsed = json.loads(raw_json)
    except ValueError:
        return []
    if not isinstance(parsed, list):
        return []
    return normalize_patterns([str(item) for item in parsed if isinstance(item, str)])


def serialize_patterns_json(patterns: Sequence[str]) -> str:
    """Serialize normalized glob patterns as a compact JSON string."""
    return json.dumps(normalize_patterns(patterns))


def _glob_body_to_regex(pattern: str) -> str:
    """Translate a POSIX glob body (supporting '**', '*', and '?') into a regex body."""
    parts: list[str] = []
    i = 0
    length = len(pattern)
    while i < length:
        if pattern.startswith("**/", i):
            parts.append("(?:.*/)?")
            i += 3
        elif pattern.startswith("/**", i):
            parts.append("(?:/.*)?")
            i += 3
        elif pattern.startswith("**", i):
            parts.append(".*")
            i += 2
        elif pattern[i] == "*":
            parts.append("[^/]*")
            i += 1
        elif pattern[i] == "?":
            parts.append("[^/]")
            i += 1
        else:
            parts.append(re.escape(pattern[i]))
            i += 1
    return "".join(parts)


def compile_glob_pattern(pattern: str) -> re.Pattern[str]:
    """Compile a gitignore-style POSIX glob pattern into a full-path regular expression.

    Rules:
    - Patterns ending with ``/`` (e.g. ``.venv/``, ``__pycache__/``, ``/build/``) exclude all
      files inside that directory (at any depth when no other ``/`` is present, or anchored
      from the repository root when starting with ``/`` or containing an internal ``/``).
    - Patterns starting with ``/`` are anchored to the repository root.
    - Patterns with no ``/`` (e.g. ``openapi.json``, ``*.min.js``) match at any directory depth.
    - Patterns containing ``/`` (e.g. ``docs/show-me-html/*.html``, ``**/*Migrations/*.cs``)
      match from the repository root, where ``**/`` matches zero or more directories.
    """
    cleaned = pattern.strip().replace("\\", "/")
    anchored_root = cleaned.startswith("/")
    if anchored_root:
        cleaned = cleaned.lstrip("/")
    while cleaned.startswith("./"):
        cleaned = cleaned[2:]

    dir_only = cleaned.endswith("/")
    if dir_only:
        cleaned = cleaned.rstrip("/")
        if not cleaned:
            return re.compile(r"(?!)")
        body = _glob_body_to_regex(cleaned)
        if not anchored_root and "/" not in cleaned:
            return re.compile(f"^(?:.*/)?{body}/.*$")
        return re.compile(f"^{body}/.*$")

    body = _glob_body_to_regex(cleaned)
    if not anchored_root and "/" not in cleaned:
        return re.compile(f"^(?:.*/)?{body}$")
    return re.compile(f"^{body}$")


@dataclass(frozen=True)
class FileExclusionMatcher:
    """Compiled matcher evaluating whether a repository file should be excluded from line counts."""

    patterns: tuple[str, ...]
    exclude_gitlab_generated: bool
    _regexes: tuple[re.Pattern[str], ...]

    @classmethod
    def build(
        cls,
        patterns: Sequence[str],
        *,
        exclude_gitlab_generated: bool = True,
    ) -> FileExclusionMatcher:
        """Compile a matcher from normalized glob patterns and generated-file policy."""
        cleaned = tuple(normalize_patterns(patterns))
        regexes = tuple(compile_glob_pattern(pattern) for pattern in cleaned)
        return cls(
            patterns=cleaned,
            exclude_gitlab_generated=exclude_gitlab_generated,
            _regexes=regexes,
        )

    def is_excluded(
        self,
        file_path: str,
        *,
        old_path: str | None = None,
        is_generated: bool = False,
    ) -> bool:
        """Return True when the file should be excluded from counted line statistics."""
        if self.exclude_gitlab_generated and is_generated:
            return True

        primary = normalize_repo_path(file_path)
        previous = normalize_repo_path(old_path)
        candidates = [p for p in (primary, previous) if p]
        if not candidates:
            return False

        for candidate in candidates:
            for regex in self._regexes:
                if regex.match(candidate):
                    return True
        return False


@dataclass(frozen=True)
class FileExclusionLayer:
    """Single inheritance layer (group, subgroup, or project) applied over global rules."""

    mode: str = "inherit"
    patterns: Sequence[str] = ()
    exclude_gitlab_generated_override: bool | None = None


def resolve_effective_matcher_chain(
    *,
    global_patterns: Sequence[str],
    global_exclude_generated: bool,
    layers: Sequence[FileExclusionLayer] = (),
) -> FileExclusionMatcher:
    """Resolve an ordered Global -> Group(s) -> Project cascade into an effective matcher.

    Each layer is evaluated top-down:
    - ``inherit``: keeps patterns from the parent layer unchanged.
    - ``extend``: appends the layer's patterns to the inherited patterns.
    - ``override``: replaces inherited patterns with the layer's patterns.
    - ``exclude_gitlab_generated_override``: when non-None, overrides the inherited flag.
    """
    effective_patterns: list[str] = normalize_patterns(global_patterns)
    exclude_generated = global_exclude_generated

    for layer in layers:
        mode = layer.mode if layer.mode in VALID_FILE_EXCLUSION_MODES else "inherit"
        if mode == "override":
            effective_patterns = normalize_patterns(layer.patterns)
        elif mode == "extend":
            effective_patterns = normalize_patterns([*effective_patterns, *layer.patterns])

        if layer.exclude_gitlab_generated_override is not None:
            exclude_generated = layer.exclude_gitlab_generated_override

    return FileExclusionMatcher.build(
        effective_patterns,
        exclude_gitlab_generated=exclude_generated,
    )


def resolve_effective_matcher(
    *,
    global_patterns: Sequence[str],
    global_exclude_generated: bool,
    project_mode: str = "inherit",
    project_patterns: Sequence[str] = (),
    project_exclude_generated_override: bool | None = None,
) -> FileExclusionMatcher:
    """Combine global settings and optional per-project override into an effective matcher."""
    return resolve_effective_matcher_chain(
        global_patterns=global_patterns,
        global_exclude_generated=global_exclude_generated,
        layers=(
            FileExclusionLayer(
                mode=project_mode,
                patterns=project_patterns,
                exclude_gitlab_generated_override=project_exclude_generated_override,
            ),
        ),
    )


def parse_unified_diff_counts(diff_text: str | None) -> tuple[int, int]:
    """Count added and removed lines from a GitLab unified diff hunk payload.

    Only lines inside unified diff hunks (after the first ``@@ `` header) are counted so
    file headers (``--- a/...``, ``+++ b/...``) are ignored while content lines that begin
    with ``++`` or ``--`` inside hunks are counted accurately.
    """
    if not diff_text:
        return 0, 0

    additions = 0
    deletions = 0
    in_hunk = False

    for line in diff_text.splitlines():
        if line.startswith("@@ "):
            in_hunk = True
            continue
        if not in_hunk:
            continue
        if line.startswith("+"):
            additions += 1
        elif line.startswith("-"):
            deletions += 1

    return additions, deletions


def compute_effective_commit_stats(
    files: Sequence[FileStatLike],
    *,
    raw_additions: int,
    raw_deletions: int,
    matcher: FileExclusionMatcher,
) -> tuple[int, int, list[bool]]:
    """Evaluate per-file exclusions and compute effective commit additions and deletions.

    Summing non-excluded files ensures huge excluded files truncated by GitLab
    (``too_large=True``) cleanly contribute zero lines. If no files are excluded at all
    but a real non-excluded file was truncated by GitLab, falls back to GitLab's raw
    commit statistics so legitimate changes are not undercounted.
    """
    if not files:
        return max(0, raw_additions), max(0, raw_deletions), []

    excluded_flags = [
        matcher.is_excluded(
            item.file_path,
            old_path=item.old_path,
            is_generated=item.is_generated,
        )
        for item in files
    ]

    any_excluded = any(excluded_flags)
    any_included_too_large = any(
        item.too_large and not is_excl for item, is_excl in zip(files, excluded_flags, strict=True)
    )
    if not any_excluded and any_included_too_large:
        return max(0, raw_additions), max(0, raw_deletions), excluded_flags

    effective_additions = sum(
        max(0, item.additions)
        for item, is_excl in zip(files, excluded_flags, strict=True)
        if not is_excl
    )
    effective_deletions = sum(
        max(0, item.deletions)
        for item, is_excl in zip(files, excluded_flags, strict=True)
        if not is_excl
    )
    return effective_additions, effective_deletions, excluded_flags
