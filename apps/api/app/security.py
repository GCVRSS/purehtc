import hashlib
import secrets
import uuid
from datetime import timedelta
from typing import Annotated

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.clock import now
from app.config import config
from app.db import get_db
from app.errors import AppError
from app.models import AuditLog, AuthSession, Profile, Role

_hasher = PasswordHasher()
_DUMMY_HASH = _hasher.hash(secrets.token_urlsafe(16))


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def check_password(password: str, password_hash: str | None) -> bool:
    """Sem usuário, confere um hash falso: o tempo não revela se o e-mail existe."""
    try:
        _hasher.verify(password_hash or _DUMMY_HASH, password)
    except (VerificationError, InvalidHashError):
        return False
    return password_hash is not None


def new_token() -> tuple[str, str]:
    """Devolve (token, hash). Só o hash vai para o banco."""
    token = secrets.token_urlsafe(32)
    return token, hash_token(token)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def start_session(db: Session, profile: Profile) -> str:
    token, token_hash = new_token()
    db.add(
        AuthSession(
            profile_id=profile.id,
            token_hash=token_hash,
            expires_at=now() + timedelta(days=config.session_days),
        )
    )
    return token


bearer = HTTPBearer(auto_error=False)
Db = Annotated[Session, Depends(get_db)]


def current_session(
    db: Db, credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]
) -> AuthSession:
    session = credentials and db.scalar(
        select(AuthSession)
        .join(Profile)
        .where(
            AuthSession.token_hash == hash_token(credentials.credentials),
            AuthSession.expires_at > now(),
            Profile.active,
        )
    )
    if not session:
        raise AppError("NOT_AUTHENTICATED", "Entre na sua conta para continuar.", 401)
    return session


CurrentSession = Annotated[AuthSession, Depends(current_session)]


def current_user(session: CurrentSession) -> Profile:
    return session.profile


CurrentUser = Annotated[Profile, Depends(current_user)]


def require(*roles: Role):
    def check(user: CurrentUser) -> Profile:
        if user.role not in roles:
            raise AppError("FORBIDDEN", "Você não tem acesso a esta área.", 403)
        return user

    return check


AdminUser = Annotated[Profile, Depends(require(Role.admin))]


def audit(
    db: Session,
    actor: Profile | None,
    action: str,
    entity: str,
    entity_id: uuid.UUID | None,
    before: dict | None = None,
    after: dict | None = None,
) -> None:
    db.add(
        AuditLog(
            actor_id=actor.id if actor else None,
            action=action,
            entity=entity,
            entity_id=entity_id,
            before=before,
            after=after,
        )
    )
