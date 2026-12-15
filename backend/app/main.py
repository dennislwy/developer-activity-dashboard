"""FastAPI application factory, lifespan management, CORS, and error handlers."""

import tomllib
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.openapi.docs import get_swagger_ui_html
from fastapi.responses import HTMLResponse
from scalar_fastapi import add_scalar_reference

from app.api.router import api_v1_router
from app.core.config import Settings, get_settings
from app.core.exceptions import register_exception_handlers
from app.core.logging import configure_logging
from app.core.security import resolve_jwt_secret_key
from app.db import models as _models  # noqa: F401
from app.db.session import create_engine_from_url, create_session_factory
from app.domains.integrations.service import GitLabClientFactory


def _resolve_app_version() -> str:
    """Read the backend package version from pyproject.toml with a safe fallback."""
    pyproject_path = Path(__file__).resolve().parents[1] / "pyproject.toml"
    try:
        with pyproject_path.open("rb") as fp:
            data = tomllib.load(fp)
        project = data.get("project")
        if isinstance(project, dict):
            version = project.get("version")
            if isinstance(version, str) and version:
                return version
    except OSError:
        pass
    return "0.9.1"


def create_app(
    settings: Settings | None = None,
    *,
    gitlab_client_factory: GitLabClientFactory | None = None,
) -> FastAPI:
    """Create and configure a FastAPI application instance.

    Args:
        settings: Optional Settings override (primarily for tests).
        gitlab_client_factory: Optional GitLabClient factory override for mocked tests.

    Returns:
        Configured FastAPI application.
    """
    resolved_settings = settings or get_settings()
    configure_logging(resolved_settings.log_level)
    if resolved_settings.app_env == "production":
        resolve_jwt_secret_key(resolved_settings)

    engine = create_engine_from_url(
        resolved_settings.database_url,
        echo=resolved_settings.db_echo,
    )
    session_factory = create_session_factory(engine)

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncGenerator[None]:
        try:
            yield
        finally:
            await engine.dispose()

    application = FastAPI(
        title=resolved_settings.app_name,
        version=_resolve_app_version(),
        lifespan=lifespan,
        openapi_url="/openapi.json" if resolved_settings.enable_api_docs else None,
        docs_url="/docs" if resolved_settings.enable_api_docs else None,
        redoc_url="/redoc" if resolved_settings.enable_api_docs else None,
    )
    application.state.settings = resolved_settings
    application.state.engine = engine
    application.state.session_factory = session_factory
    application.state.gitlab_client_factory = gitlab_client_factory

    application.add_middleware(
        CORSMiddleware,
        allow_origins=resolved_settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    register_exception_handlers(application)
    application.include_router(api_v1_router, prefix=resolved_settings.api_v1_prefix)

    if resolved_settings.enable_api_docs:

        @application.get("/api/openapi.json", include_in_schema=False)
        async def api_prefixed_openapi() -> dict[str, object]:
            """Serve the OpenAPI schema under `/api/openapi.json` for reverse-proxied docs."""
            return application.openapi()

        @application.get("/api/docs", include_in_schema=False)
        async def api_prefixed_swagger_ui() -> HTMLResponse:
            """Serve Swagger UI under `/api/docs` wired to `/api/openapi.json`."""
            return get_swagger_ui_html(
                openapi_url="/api/openapi.json",
                title=f"{application.title} - Swagger UI",
                swagger_ui_parameters=application.swagger_ui_parameters,
            )

        add_scalar_reference(application, persist_auth=True)
        add_scalar_reference(
            application,
            route="/api/scalar",
            openapi_url="/api/openapi.json",
            persist_auth=True,
        )
    return application


app = create_app()
