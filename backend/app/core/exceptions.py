"""Domain exceptions and FastAPI exception handlers."""

import logging
from typing import Any

from fastapi import FastAPI, Request, status
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

logger = logging.getLogger(__name__)


class AppError(Exception):
    """Base application error translated into a structured JSON response."""

    def __init__(
        self,
        code: str,
        message: str,
        status_code: int = status.HTTP_400_BAD_REQUEST,
        details: dict[str, Any] | None = None,
    ) -> None:
        """Initialize an application error.

        Args:
            code: Stable machine-readable error code.
            message: Human-readable description of the error.
            status_code: HTTP status code to return.
            details: Optional structured diagnostic metadata.
        """
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code
        self.details = details or {}


class NotFoundError(AppError):
    """Raised when a requested resource does not exist."""

    def __init__(self, message: str = "Resource not found", code: str = "not_found") -> None:
        super().__init__(code=code, message=message, status_code=status.HTTP_404_NOT_FOUND)


class ConflictError(AppError):
    """Raised when an operation violates a uniqueness or state constraint."""

    def __init__(self, message: str = "Resource conflict", code: str = "conflict") -> None:
        super().__init__(code=code, message=message, status_code=status.HTTP_409_CONFLICT)


class UnauthorizedError(AppError):
    """Raised when authentication credentials are missing or invalid."""

    def __init__(
        self,
        message: str = "Authentication required",
        code: str = "unauthorized",
    ) -> None:
        super().__init__(code=code, message=message, status_code=status.HTTP_401_UNAUTHORIZED)


class ForbiddenError(AppError):
    """Raised when an authenticated user lacks permission for an action."""

    def __init__(
        self,
        message: str = "Insufficient permissions",
        code: str = "forbidden",
    ) -> None:
        super().__init__(code=code, message=message, status_code=status.HTTP_403_FORBIDDEN)


class ValidationAppError(AppError):
    """Raised when domain-level input validation fails."""

    def __init__(
        self,
        message: str,
        code: str = "validation_error",
        details: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(
            code=code,
            message=message,
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            details=details,
        )


class UpstreamError(AppError):
    """Raised when an upstream provider such as GitLab returns an error."""

    def __init__(
        self,
        message: str,
        code: str = "upstream_error",
        status_code: int = status.HTTP_502_BAD_GATEWAY,
        details: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(code=code, message=message, status_code=status_code, details=details)


def register_exception_handlers(app: FastAPI) -> None:
    """Attach consistent JSON exception handlers to the FastAPI application."""

    @app.exception_handler(AppError)
    async def handle_app_error(request: Request, exc: AppError) -> JSONResponse:
        if exc.status_code >= status.HTTP_500_INTERNAL_SERVER_ERROR:
            from app.domains.logs.service import extract_client_ip, record_system_log_safely

            session_factory = getattr(request.app.state, "session_factory", None)
            await record_system_log_safely(
                session_factory,
                level="ERROR",
                category="system",
                event=f"api.{exc.code}",
                message=exc.message,
                request_method=request.method,
                request_path=request.url.path,
                status_code=exc.status_code,
                ip_address=extract_client_ip(request),
                details={"error_code": exc.code, **exc.details},
            )
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "error": {
                    "code": exc.code,
                    "message": exc.message,
                    "details": exc.details,
                }
            },
        )

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(
        _request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            content={
                "error": {
                    "code": "validation_error",
                    "message": "Invalid request parameters or payload",
                    "details": {"errors": jsonable_encoder(exc.errors())},
                }
            },
        )

    @app.exception_handler(Exception)
    async def handle_unexpected_error(request: Request, exc: Exception) -> JSONResponse:
        from app.core.logging import redact_secrets
        from app.domains.logs.service import extract_client_ip, record_system_log_safely

        logger.exception("Unhandled server error on %s %s", request.method, request.url.path)
        session_factory = getattr(request.app.state, "session_factory", None)
        sanitized = redact_secrets(str(exc)) or type(exc).__name__
        await record_system_log_safely(
            session_factory,
            level="ERROR",
            category="system",
            event="system.unhandled_exception",
            message=f"Unhandled error: {sanitized}",
            request_method=request.method,
            request_path=request.url.path,
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            ip_address=extract_client_ip(request),
            details={"error_type": type(exc).__name__},
        )
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={
                "error": {
                    "code": "internal_error",
                    "message": "Internal server error",
                    "details": {},
                }
            },
        )
