"""Structured logging configuration with secret redaction."""

import logging
import re
from typing import Any

_SECRET_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(r"(PRIVATE-TOKEN\s*[:=]\s*)([^\s,;'\"]+)", re.IGNORECASE),
    re.compile(r"(Authorization\s*[:=]\s*Bearer\s+)([^\s,;'\"]+)", re.IGNORECASE),
    re.compile(r"(glpat-[A-Za-z0-9_\-]+)"),
)


def redact_secrets(text: str) -> str:
    """Mask known GitLab and bearer token patterns in log or error strings.

    Args:
        text: Raw message or exception string.

    Returns:
        Sanitized string with sensitive tokens replaced by [REDACTED].
    """
    sanitized = text
    for pattern in _SECRET_PATTERNS:
        if pattern.groups >= 2:
            sanitized = pattern.sub(r"\1[REDACTED]", sanitized)
        else:
            sanitized = pattern.sub("[REDACTED]", sanitized)
    return sanitized


class SecretRedactingFilter(logging.Filter):
    """Logging filter that redacts credentials before records are emitted."""

    def filter(self, record: logging.LogRecord) -> bool:
        """Sanitize the formatted message and arguments on the log record."""
        if isinstance(record.msg, str):
            record.msg = redact_secrets(record.msg)
        if isinstance(record.args, tuple):
            record.args = tuple(
                redact_secrets(arg) if isinstance(arg, str) else arg for arg in record.args
            )
        elif isinstance(record.args, dict):
            record.args = {
                key: redact_secrets(val) if isinstance(val, str) else val
                for key, val in record.args.items()
            }
        return True


def configure_logging(level: str = "INFO") -> None:
    """Configure root logging with secret redaction.

    Args:
        level: Standard Python logging level name.
    """
    log_level: Any = getattr(logging, level.upper(), logging.INFO)
    logging.basicConfig(
        level=log_level,
        format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
        force=True,
    )
    redactor = SecretRedactingFilter()
    for handler in logging.getLogger().handlers:
        handler.addFilter(redactor)
