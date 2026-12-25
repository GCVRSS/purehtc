from fastapi import APIRouter
from sqlalchemy import select

from app.clock import now, today
from app.errors import AppError
from app.models import Consent, ConsentKind, Membership, Profile
from app.routes.auth import TERMS_VERSION
from app.schemas import ConsentIn, MeIn, MembershipOut, MeOut
from app.security import CurrentUser, Db

router = APIRouter(prefix="/me", tags=["aluno"])


def current_membership(profile: Profile) -> Membership | None:
    """O contrato vigente; se não houver, o mais recente (já vencido)."""
    day = today()
    active = (m for m in profile.memberships if m.starts_on <= day <= m.ends_on)
    past = (m for m in profile.memberships if m.ends_on < day)
    return next(active, None) or next(past, None)


def membership_out(profile: Profile) -> MembershipOut | None:
    membership = current_membership(profile)
    return membership and MembershipOut(
        plan_name=membership.plan.name,
        weekly_limit=membership.weekly_limit,
        class_limit=membership.class_limit,
        starts_on=membership.starts_on,
        ends_on=membership.ends_on,
    )


def _me(db: Db, user: Profile) -> MeOut:
    consents = db.scalars(
        select(Consent.kind).where(Consent.profile_id == user.id, Consent.revoked_at.is_(None))
    )
    return MeOut(
        id=user.id,
        name=user.name,
        email=user.email,
        phone=user.phone,
        birth_date=user.birth_date,
        role=user.role,
        category=user.category,
        goal=user.goal,
        membership=membership_out(user),
        consents=list(consents),
    )


@router.get("")
def read_me(user: CurrentUser, db: Db) -> MeOut:
    return _me(db, user)


@router.patch("")
def update_me(data: MeIn, user: CurrentUser, db: Db) -> MeOut:
    if data.birth_date and data.birth_date >= today():
        raise AppError("INVALID_INPUT", "Confira a data de nascimento.", 422)
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(user, field, value or None)
    db.commit()
    return _me(db, user)


@router.put("/consents/{kind}")
def set_consent(kind: ConsentKind, data: ConsentIn, user: CurrentUser, db: Db) -> MeOut:
    if kind == ConsentKind.terms and not data.accepted:
        raise AppError("TERMS_REQUIRED", "Para encerrar a conta, fale com o box.", 422)
    # Trava o perfil para dois toques seguidos não criarem dois registros.
    db.scalar(select(Profile.id).where(Profile.id == user.id).with_for_update())
    active = db.scalar(
        select(Consent).where(
            Consent.profile_id == user.id, Consent.kind == kind, Consent.revoked_at.is_(None)
        )
    )
    if data.accepted and not active:
        db.add(Consent(profile_id=user.id, kind=kind, text_version=TERMS_VERSION))
    elif not data.accepted and active:
        active.revoked_at = now()
    db.commit()
    return _me(db, user)
