"""Application settings loaded from environment variables and .env files."""

from functools import lru_cache
from typing import Literal
from zoneinfo import ZoneInfo

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

DEFAULT_JWT_SECRET_KEY = "change-me-in-production-use-a-long-random-secret"
MIN_PRODUCTION_JWT_SECRET_LENGTH = 32


class Settings(BaseSettings):
    """Typed configuration for the FastAPI API and GitLab sync worker."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_name: str = "Developer Activity Dashboard API"
    app_env: Literal["development", "test", "production"] = "development"
    api_v1_prefix: str = "/api/v1"
    enable_api_docs: bool = True
    log_level: str = "INFO"
    cors_origins: list[str] = Field(
        default_factory=lambda: ["http://localhost:5173", "http://127.0.0.1:5173"]
    )

    # Database
    database_url: str = "sqlite+aiosqlite:///./data/app.db"
    db_echo: bool = False

    # Security and authentication
    jwt_secret_key: str = DEFAULT_JWT_SECRET_KEY
    jwt_algorithm: str = "HS256"
    jwt_access_token_expire_minutes: int = 480
    credential_encryption_key: str = ""

    # Default seed admin
    seed_admin_email: str = "admin@acme.com"
    seed_admin_username: str = "acmeadmin"
    seed_admin_password: str = "changeme123"
    seed_admin_display_name: str = "System Administrator"

    # Reporting policy
    reporting_timezone: str = "Asia/Kuala_Lumpur"
    exclude_merge_commits: bool = True
    unknown_author_policy: Literal["exclude", "include_unknown"] = "exclude"
    max_report_days: int = 366

    # GitLab ingestion and worker policy
    gitlab_sync_all_refs: bool = True
    gitlab_collect_branch_refs: bool = True
    gitlab_collect_file_diffs: bool = True
    gitlab_request_timeout_seconds: float = 30.0
    gitlab_max_concurrency_per_host: int = 4
    gitlab_max_retries: int = 4
    gitlab_min_request_interval_seconds: float = Field(default=0.05, ge=0.0)
    sync_interval_seconds: int = 900
    sync_overlap_seconds: int = 3600
    sync_initial_backfill_days: int = 90
    worker_poll_interval_seconds: int = 5
    system_log_retention_days: int = Field(default=90, ge=1)

    @field_validator("reporting_timezone")
    @classmethod
    def validate_timezone(cls, value: str) -> str:
        """Ensure the configured reporting timezone is a valid IANA zone."""
        ZoneInfo(value)
        return value

    @property
    def timezone(self) -> ZoneInfo:
        """Return the resolved IANA ZoneInfo instance for reporting."""
        return ZoneInfo(self.reporting_timezone)

    @property
    def is_sqlite(self) -> bool:
        """Return True when the configured database URL targets SQLite."""
        return self.database_url.startswith("sqlite")


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return a cached Settings instance."""
    return Settings()
