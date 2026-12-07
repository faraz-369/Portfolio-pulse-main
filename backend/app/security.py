"""Authentication primitives: password hashing, JWT issuing, and role checks.

Threat model notes (see docs/SECURITY.md):

* Passwords are hashed with Argon2 through ``pwdlib``. Plaintext is never
  stored, logged, or returned.
* Access tokens are short-lived HS256 JWTs. The signature and expiry are the
  only claims trusted for authentication; the current user is always reloaded
  from the database so a role change, deactivation, or tenant move takes
  effect on the next request.
* Email addresses are matched case-insensitively and are unique across the
  whole installation, because the login endpoint identifies an account by
  email alone.
"""

from datetime import UTC, datetime, timedelta

import jwt
from fastapi import Depends, HTTPException
from fastapi.security import OAuth2PasswordBearer
from pwdlib import PasswordHash
from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.session import get_db
from app.models import User

password_hash = PasswordHash.recommended()
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/login")

CREDENTIALS_ERROR = "Invalid or expired authentication token"


def normalize_email(email: str) -> str:
    """Emails are compared case-insensitively everywhere in the application."""
    return email.strip().lower()


def find_user_by_email(db: Session, email: str) -> User | None:
    return db.scalar(select(User).where(func.lower(User.email) == normalize_email(email)))


def hash_password(password: str) -> str:
    return password_hash.hash(password)


def verify_password(password: str, hashed: str) -> bool:
    """Verify a password, treating a malformed stored hash as a failed login."""
    try:
        return password_hash.verify(password, hashed)
    except Exception:  # noqa: BLE001 - a corrupt hash must not raise a 500
        return False


def create_access_token(user: User) -> str:
    now = datetime.now(UTC)
    payload = {
        "sub": user.id,
        "org": user.organization_id,
        "role": user.role,
        "iat": now,
        "exp": now + timedelta(minutes=settings.access_token_expire_minutes),
    }
    return jwt.encode(payload, settings.secret_key, algorithm="HS256")


def get_current_user(
    token: str = Depends(oauth2_scheme), db: Session = Depends(get_db)
) -> User:
    try:
        payload = jwt.decode(token, settings.secret_key, algorithms=["HS256"])
    except jwt.PyJWTError:
        raise HTTPException(status_code=401, detail=CREDENTIALS_ERROR) from None

    user_id = payload.get("sub")
    organization_id = payload.get("org")
    if not isinstance(user_id, str) or not isinstance(organization_id, str):
        raise HTTPException(status_code=401, detail=CREDENTIALS_ERROR)

    try:
        user = db.get(User, user_id)
        organization_active = bool(user and user.organization and user.organization.is_active)
    except SQLAlchemyError:
        # An unavailable database is an availability problem, not a bad token.
        raise HTTPException(status_code=503, detail="Database unavailable") from None

    if (
        user is None
        or not user.is_active
        or user.organization_id != organization_id
        or not organization_active
    ):
        raise HTTPException(status_code=401, detail=CREDENTIALS_ERROR)
    return user


def require_roles(*roles: str):
    """Dependency factory: allow only the listed roles."""

    def dependency(user: User = Depends(get_current_user)) -> User:
        if user.role not in roles:
            raise HTTPException(status_code=403, detail="Insufficient permissions")
        return user

    return dependency
