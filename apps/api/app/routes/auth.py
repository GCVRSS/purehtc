from datetime import date, timedelta

from fastapi import APIRouter
from sqlalchemy import delete, func, select

from app.clock import now, today
from app.config import config
from app.errors import AppError, not_found
from app.models import (
    AuthSession,
    Consent,
    ConsentKind,
    Invite,
    LinkKind,
    LoginFailure,
    Membership,
    Plan,
    Profile,
    Role,
)
from app.schemas import AcceptIn, DemoIn, LinkOut, LoginIn, SessionOut
from app.security import (
    CurrentSession,
    Db,
    audit,
    check_password,
    hash_password,
    hash_token,
    start_session,
)

router = APIRouter(tags=["acesso"])

TERMS_VERSION = "2026-12-minuta"
MAX_FAILURES = 8
FAILURE_WINDOW = timedelta(minutes=15)
MEMBERSHIP_DAYS = 30

# Contas fictícias do seed que entram sem senha, só com ENVIRONMENT=local.
DEMO_LOGINS = {
    Role.student: "aluno@example.com",
    Role.coach: "coach@example.com",
    Role.admin: "dono@example.com",
}


def start_membership(db: Db, student: Profile, plan: Plan, starts_on: date | None = None) -> None:
    starts_on = starts_on or today()
    db.add(
        Membership(
            student_id=student.id,
            plan_id=plan.id,
            starts_on=starts_on,
            ends_on=starts_on + timedelta(days=MEMBERSHIP_DAYS),
            weekly_limit=plan.weekly_limit,
            price_cents=plan.price_cents,
        )
    )


def session_out(db: Db, profile: Profile) -> SessionOut:
    return SessionOut(
        token=start_session(db, profile),
        role=profile.role,
        expires_in=config.session_days * 86400,
    )


@router.post("/auth/login")
def login(data: LoginIn, db: Db) -> SessionOut:
    failures = db.scalar(
        select(func.count())
        .select_from(LoginFailure)
        .where(LoginFailure.email == data.email, LoginFailure.created_at > now() - FAILURE_WINDOW)
    )
    if failures >= MAX_FAILURES:
        raise AppError(
            "TOO_MANY_ATTEMPTS", "Muitas tentativas. Aguarde 15 minutos e tente de novo.", 429
        )

    profile = db.scalar(select(Profile).where(Profile.email == data.email))
    valid = check_password(data.password, profile.password_hash if profile else None)
    if not valid or not profile.active:
        db.add(LoginFailure(email=data.email))
        db.commit()
        raise AppError("INVALID_LOGIN", "E-mail ou senha incorretos.", 401)

    db.execute(delete(LoginFailure).where(LoginFailure.email == data.email))
    db.execute(delete(AuthSession).where(AuthSession.expires_at < now()))
    out = session_out(db, profile)
    db.commit()
    return out


def _demo_profiles(db: Db) -> dict[Role, Profile]:
    if config.environment != "local":
        return {}
    people = db.scalars(
        select(Profile).where(Profile.email.in_(DEMO_LOGINS.values()), Profile.active)
    )
    return {p.role: p for p in people if DEMO_LOGINS[p.role] == p.email}


@router.get("/auth/demo")
def demo_roles(db: Db) -> list[Role]:
    """Perfis com entrada rápida na demonstração. Em produção, nenhum."""
    found = _demo_profiles(db)
    return [role for role in DEMO_LOGINS if role in found]


@router.post("/auth/demo")
def demo_login(data: DemoIn, db: Db) -> SessionOut:
    profile = _demo_profiles(db).get(data.role)
    if not profile:
        raise not_found("A entrada de demonstração não está disponível.")
    out = session_out(db, profile)
    db.commit()
    return out


@router.post("/auth/logout", status_code=204)
def logout(session: CurrentSession, db: Db) -> None:
    db.delete(session)
    db.commit()


def _open_link(db: Db, token: str, lock: bool = False) -> Invite:
    query = select(Invite).where(
        Invite.token_hash == hash_token(token),
        Invite.accepted_at.is_(None),
        Invite.revoked_at.is_(None),
        Invite.expires_at > now(),
    )
    link = db.scalar(query.with_for_update() if lock else query)
    if not link:
        raise AppError(
            "LINK_INVALID", "Este link expirou ou já foi usado. Peça um novo ao box.", 404
        )
    return link


@router.get("/invites/{token}")
def read_link(token: str, db: Db) -> LinkOut:
    link = _open_link(db, token)
    return LinkOut(
        kind=link.kind,
        name=link.name,
        email=link.email,
        role=link.role,
        plan_name=link.plan.name if link.plan else None,
    )


@router.post("/invites/{token}/accept")
def accept_link(token: str, data: AcceptIn, db: Db) -> SessionOut:
    link = _open_link(db, token, lock=True)
    profile = db.scalar(select(Profile).where(Profile.email == link.email))

    if link.kind == LinkKind.reset:
        if not profile or not profile.active:
            raise AppError("LINK_INVALID", "Esta conta não está ativa. Fale com o box.", 404)
        profile.password_hash = hash_password(data.password)
        db.execute(delete(AuthSession).where(AuthSession.profile_id == profile.id))
        db.execute(delete(LoginFailure).where(LoginFailure.email == profile.email))
    else:
        if profile:
            raise AppError("EMAIL_IN_USE", "Já existe uma conta com este e-mail.", 409)
        if not data.accept_terms:
            raise AppError("TERMS_REQUIRED", "Aceite os termos para criar o acesso.", 422)
        profile = Profile(
            name=link.name,
            email=link.email,
            role=link.role,
            password_hash=hash_password(data.password),
        )
        db.add(profile)
        db.flush()
        accepted = {
            ConsentKind.terms: True,
            ConsentKind.ranking: data.accept_ranking,
            ConsentKind.image: data.accept_image,
        }
        for kind, given in accepted.items():
            if given:
                db.add(Consent(profile_id=profile.id, kind=kind, text_version=TERMS_VERSION))
        if link.plan:
            start_membership(db, profile, link.plan)

    link.accepted_at = now()
    audit(db, profile, f"{link.kind}.accepted", "profile", profile.id)
    out = session_out(db, profile)
    db.commit()
    return out
