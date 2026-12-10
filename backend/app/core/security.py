"""Password hashing, JWT issuance/verification, and credential encryption."""

import base64
import hashlib
from datetime import UTC, datetime, timedelta
from typing import Any

import jwt
from cryptography.fernet import Fernet, InvalidToken
from pwdlib import PasswordHash

from app.core.config import (
    DEFAULT_JWT_SECRET_KEY,
    MIN_PRODUCTION_JWT_SECRET_LENGTH,
    Settings,
)
from app.core.exceptions import AppError, UnauthorizedError

_password_hasher = PasswordHash.recommended()


def hash_password(password: str) -> str:
    """Hash a plaintext password using Argon2id."""
    return _password_hasher.hash(password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Verify a plaintext password against a stored hash."""
    return _password_hasher.verify(plain_password, password_hash)


def resolve_jwt_secret_key(settings: Settings) -> str:
    """Validate and return the signing key used for HS256 JWT tokens.

    Args:
        settings: Application settings containing `app_env` and `jwt_secret_key`.

    Returns:
        Validated JWT signing secret.

    Raises:
        AppError: When `JWT_SECRET_KEY` is missing, or in `APP_ENV=production` when it
            still uses the development placeholder or is shorter than 32 characters.
    """
    secret = settings.jwt_secret_key.strip()
    if settings.app_env == "production":
        if (
            not secret
            or secret == DEFAULT_JWT_SECRET_KEY
            or len(secret) < MIN_PRODUCTION_JWT_SECRET_LENGTH
        ):
            raise AppError(
                code="invalid_jwt_secret_key",
                message=(
                    "JWT_SECRET_KEY must be set to a random secret of at least "
                    f"{MIN_PRODUCTION_JWT_SECRET_LENGTH} characters in production"
                ),
                status_code=500,
            )
    elif not secret:
        raise AppError(
            code="invalid_jwt_secret_key",
            message="JWT_SECRET_KEY must not be empty",
            status_code=500,
        )
    return secret


def create_access_token(
    subject: str,
    role: str,
    settings: Settings,
    expires_delta: timedelta | None = None,
) -> tuple[str, datetime]:
    """Create a signed JWT access token.

    Args:
        subject: User identifier stored in the JWT `sub` claim.
        role: Authorization role embedded in the token.
        settings: Application settings holding signing key and lifetime.
        expires_delta: Optional explicit expiration override.

    Returns:
        Tuple of the encoded JWT string and its UTC expiration timestamp.
    """
    signing_key = resolve_jwt_secret_key(settings)
    now = datetime.now(UTC)
    expire_at = now + (expires_delta or timedelta(minutes=settings.jwt_access_token_expire_minutes))
    payload: dict[str, Any] = {
        "sub": subject,
        "role": role,
        "iat": int(now.timestamp()),
        "exp": int(expire_at.timestamp()),
    }
    token = jwt.encode(payload, signing_key, algorithm=settings.jwt_algorithm)
    return token, expire_at


def decode_access_token(token: str, settings: Settings) -> dict[str, Any]:
    """Decode and validate a signed JWT access token.

    Args:
        token: Encoded JWT string.
        settings: Application settings holding signing key and algorithm.

    Returns:
        Decoded JWT claims dictionary.

    Raises:
        UnauthorizedError: If the token is invalid or expired.
    """
    signing_key = resolve_jwt_secret_key(settings)
    try:
        payload: dict[str, Any] = jwt.decode(
            token,
            signing_key,
            algorithms=[settings.jwt_algorithm],
        )
    except jwt.PyJWTError as exc:
        raise UnauthorizedError("Invalid or expired authentication token") from exc

    if not payload.get("sub"):
        raise UnauthorizedError("Malformed authentication token")
    return payload


class CredentialCipher:
    """Symmetric Fernet cipher for encrypting integration tokens at rest."""

    def __init__(self, settings: Settings) -> None:
        """Initialize the Fernet cipher from environment configuration.

        Args:
            settings: Application settings providing CREDENTIAL_ENCRYPTION_KEY.
        """
        raw_key = settings.credential_encryption_key.strip()
        if raw_key:
            key_bytes = raw_key.encode("utf-8")
        else:
            if settings.app_env == "production":
                raise AppError(
                    code="missing_encryption_key",
                    message="CREDENTIAL_ENCRYPTION_KEY must be set in production",
                    status_code=500,
                )
            # Derive a deterministic dev/test Fernet key from jwt_secret_key when none is set.
            digest = hashlib.sha256(settings.jwt_secret_key.encode("utf-8")).digest()
            key_bytes = base64.urlsafe_b64encode(digest)
        self._fernet = Fernet(key_bytes)

    def encrypt(self, plaintext: str) -> str:
        """Encrypt a secret string for database storage."""
        return self._fernet.encrypt(plaintext.encode("utf-8")).decode("utf-8")

    def decrypt(self, ciphertext: str) -> str:
        """Decrypt a stored integration credential.

        Raises:
            AppError: If decryption fails due to key mismatch or corruption.
        """
        try:
            return self._fernet.decrypt(ciphertext.encode("utf-8")).decode("utf-8")
        except InvalidToken as exc:
            raise AppError(
                code="credential_decryption_failed",
                message="Unable to decrypt stored integration credential",
                status_code=500,
            ) from exc
