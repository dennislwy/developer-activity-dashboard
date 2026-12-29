"""Deterministic language/file-type classification and directory bucketing for commit files."""

from pathlib import PurePosixPath

_LANGUAGE_COLORS: dict[str, str] = {
    "TypeScript": "#3178c6",
    "JavaScript": "#d99b00",
    "Python": "#3776ab",
    "Dart": "#0175c2",
    "Go": "#00add8",
    "Rust": "#b7410e",
    "Java": "#c75d2c",
    "Kotlin": "#7f52ff",
    "Swift": "#f05138",
    "C#": "#68217a",
    "C / C++": "#5c6bc0",
    "Ruby": "#cc342d",
    "PHP": "#6c7eb7",
    "SQL": "#0e8a6d",
    "HTML": "#e34f26",
    "CSS / Styles": "#7e57c2",
    "Vue": "#42b883",
    "Svelte": "#ff3e00",
    "JSON": "#6b7280",
    "YAML": "#cb171e",
    "TOML": "#9c4121",
    "XML / SVG": "#e67e22",
    "Markdown": "#4d15c9",
    "Shell": "#2e7d32",
    "Docker": "#2496ed",
    "Terraform": "#7b42bc",
    "GraphQL": "#e10098",
    "Protobuf": "#455a64",
    "Prisma": "#2d3748",
    "Makefile": "#546e7a",
    "Config": "#64748b",
    "Other": "#777886",
}

_FALLBACK_PALETTE: tuple[str, ...] = (
    "#4d15c9",
    "#0e8a6d",
    "#2f6fed",
    "#d97706",
    "#be185d",
    "#0284c7",
    "#7c3aed",
    "#059669",
)

_EXTENSION_TO_LANGUAGE: dict[str, str] = {
    ".ts": "TypeScript",
    ".tsx": "TypeScript",
    ".mts": "TypeScript",
    ".cts": "TypeScript",
    ".js": "JavaScript",
    ".jsx": "JavaScript",
    ".mjs": "JavaScript",
    ".cjs": "JavaScript",
    ".py": "Python",
    ".pyi": "Python",
    ".dart": "Dart",
    ".go": "Go",
    ".rs": "Rust",
    ".java": "Java",
    ".kt": "Kotlin",
    ".kts": "Kotlin",
    ".swift": "Swift",
    ".cs": "C#",
    ".c": "C / C++",
    ".h": "C / C++",
    ".cpp": "C / C++",
    ".cc": "C / C++",
    ".cxx": "C / C++",
    ".hpp": "C / C++",
    ".hh": "C / C++",
    ".rb": "Ruby",
    ".php": "PHP",
    ".sql": "SQL",
    ".html": "HTML",
    ".htm": "HTML",
    ".css": "CSS / Styles",
    ".scss": "CSS / Styles",
    ".sass": "CSS / Styles",
    ".less": "CSS / Styles",
    ".vue": "Vue",
    ".svelte": "Svelte",
    ".json": "JSON",
    ".jsonc": "JSON",
    ".yaml": "YAML",
    ".yml": "YAML",
    ".toml": "TOML",
    ".xml": "XML / SVG",
    ".svg": "XML / SVG",
    ".md": "Markdown",
    ".mdx": "Markdown",
    ".sh": "Shell",
    ".bash": "Shell",
    ".zsh": "Shell",
    ".fish": "Shell",
    ".ps1": "Shell",
    ".bat": "Shell",
    ".cmd": "Shell",
    ".tf": "Terraform",
    ".tfvars": "Terraform",
    ".hcl": "Terraform",
    ".graphql": "GraphQL",
    ".gql": "GraphQL",
    ".proto": "Protobuf",
    ".prisma": "Prisma",
    ".ini": "Config",
    ".cfg": "Config",
    ".conf": "Config",
    ".properties": "Config",
    ".env": "Config",
}

_SPECIAL_BASENAMES: dict[str, tuple[str, str]] = {
    "dockerfile": ("Docker", "Dockerfile"),
    "containerfile": ("Docker", "Containerfile"),
    "makefile": ("Makefile", "Makefile"),
    "gnumakefile": ("Makefile", "Makefile"),
    "cmakelists.txt": ("C / C++", "CMakeLists.txt"),
    "jenkinsfile": ("Config", "Jenkinsfile"),
    "procfile": ("Config", "Procfile"),
    ".gitignore": ("Config", ".gitignore"),
    ".gitattributes": ("Config", ".gitattributes"),
    ".dockerignore": ("Docker", ".dockerignore"),
    ".editorconfig": ("Config", ".editorconfig"),
}


def _fallback_color_for(label: str) -> str:
    """Return a deterministic accessible hex color for an unmapped language label."""
    checksum = sum(ord(ch) * (idx + 1) for idx, ch in enumerate(label))
    return _FALLBACK_PALETTE[checksum % len(_FALLBACK_PALETTE)]


def classify_file_language(file_path: str) -> tuple[str, str, str]:
    """Classify a repository-relative file path into ``(language, extension_tag, hex_color)``.

    Args:
        file_path: POSIX repository-relative file path (for example, ``src/pages/App.tsx``).

    Returns:
        Tuple of human-readable language name, normalized extension or basename tag, and hex color.
    """
    normalized = file_path.replace("\\", "/").strip("/")
    path = PurePosixPath(normalized)
    basename = path.name
    lower_name = basename.lower()

    if lower_name in _SPECIAL_BASENAMES:
        language, tag = _SPECIAL_BASENAMES[lower_name]
        return language, tag, _LANGUAGE_COLORS.get(language, _fallback_color_for(language))

    if lower_name.startswith("dockerfile."):
        return "Docker", "Dockerfile", _LANGUAGE_COLORS["Docker"]

    if lower_name.startswith(".env.") or lower_name == ".env":
        return "Config", ".env", _LANGUAGE_COLORS["Config"]

    suffix = path.suffix.lower()
    if suffix:
        mapped = _EXTENSION_TO_LANGUAGE.get(suffix)
        if mapped is not None:
            return mapped, suffix, _LANGUAGE_COLORS.get(mapped, _fallback_color_for(mapped))
        label = suffix.lstrip(".").upper()
        return label, suffix, _fallback_color_for(label)

    return "Other", "(no ext)", _LANGUAGE_COLORS["Other"]


def extract_directory_bucket(file_path: str, *, max_depth: int = 2) -> str:
    """Return a normalized repository directory bucket up to ``max_depth`` segments deep.

    Args:
        file_path: Repository-relative POSIX file path.
        max_depth: Maximum folder segments to keep (defaults to 2, e.g. ``backend/app``).

    Returns:
        Directory path such as ``frontend/src`` or ``/`` for root-level files.
    """
    normalized = file_path.replace("\\", "/").strip("/")
    parts = [segment for segment in normalized.split("/") if segment]
    if len(parts) <= 1:
        return "/"
    folder_parts = parts[:-1]
    return "/".join(folder_parts[:max_depth])
