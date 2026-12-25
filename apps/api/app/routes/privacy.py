"""Cópia e exclusão dos dados do aluno (LGPD)."""

import secrets
import uuid
from datetime import date, datetime

from fastapi import APIRouter
from sqlalchemy import delete, inspect, select, update

from app.booking import release_future_bookings, retry_deadlock
from app.clock import now
from app.errors import AppError, not_found
from app.models import (
    AuditLog,
    AuthSession,
    Base,
    Booking,
    ChatUsage,
    ClassSession,
    Consent,
    Invite,
    Lead,
    LoginFailure,
    Membership,
    Notification,
    NutritionFile,
    Plan,
    Profile,
    Result,
    Role,
    StationResult,
    Workout,
)
from app.schemas import EraseIn
from app.security import AdminUser, CurrentUser, Db, audit, hash_password

router = APIRouter(tags=["privacidade"])

ERASED_NAME = "Aluno removido"


def _row(item: Base, *hidden: str) -> dict:
    """Colunas simples, sem ids internos nem arquivos."""
    skip = {"id", "updated_at", "student_id", "profile_id", *hidden}
    out = {}
    for column in inspect(type(item)).column_attrs:
        if column.key in skip:
            continue
        value = getattr(item, column.key)
        out[column.key] = value.isoformat() if isinstance(value, date | datetime) else value
    return out


def export_of(db: Db, person: Profile) -> dict:
    own = Booking.student_id == person.id
    classes = db.execute(
        select(ClassSession.starts_at, Booking.status)
        .join(Booking, Booking.session_id == ClassSession.id)
        .where(own)
        .order_by(ClassSession.starts_at)
    )
    contracts = db.execute(
        select(Membership, Plan.name)
        .join(Plan)
        .where(Membership.student_id == person.id)
        .order_by(Membership.starts_on)
    )
    results = db.execute(
        select(Result, Workout.day, Workout.title)
        .join(Workout)
        .where(Result.student_id == person.id)
        .order_by(Workout.day)
    )

    def rows(model, column, *hidden: str) -> list[dict]:
        found = db.scalars(select(model).where(column == person.id).order_by(model.created_at))
        return [_row(item, *hidden) for item in found]

    return {
        "gerado_em": now().isoformat(),
        "cadastro": _row(person, "password_hash", "erased_at"),
        "planos": [{"plano": name} | _row(c, "plan_id") for c, name in contracts],
        "aulas": [{"inicio": start.isoformat(), "situacao": status} for start, status in classes],
        "resultados": [
            {"dia": day.isoformat(), "treino": title} | _row(r, "workout_id")
            for r, day, title in results
        ],
        "tempos_por_estacao": rows(StationResult, StationResult.student_id),
        "autorizacoes": rows(Consent, Consent.profile_id),
        "avisos": rows(Notification, Notification.profile_id),
        "planos_alimentares": rows(NutritionFile, NutritionFile.student_id, "content"),
        "uso_do_assistente": rows(ChatUsage, ChatUsage.student_id),
    }


@router.get("/me/export")
def export_mine(user: CurrentUser, db: Db) -> dict:
    return export_of(db, user)


def _student(db: Db, person_id: uuid.UUID) -> Profile:
    person = db.get(Profile, person_id)
    if not person or person.role != Role.student or person.erased_at:
        raise not_found("Aluno não encontrado.")
    return person


@router.get("/admin/people/{person_id}/export")
def export_person(person_id: uuid.UUID, admin: AdminUser, db: Db) -> dict:
    person = _student(db, person_id)
    audit(db, admin, "person.exported", "profile", person.id)
    db.commit()
    return export_of(db, person)


@router.post("/admin/people/{person_id}/erase", status_code=204)
@retry_deadlock
def erase_person(person_id: uuid.UUID, data: EraseIn, admin: AdminUser, db: Db) -> None:
    """Apaga o que identifica a pessoa. Aulas e contratos ficam sem nome, para as contas do box."""
    person = _student(db, person_id)
    if data.confirm_name.casefold() != person.name.casefold():
        raise AppError("NAME_MISMATCH", "O nome digitado não confere.", 422)
    email, phone = person.email, person.phone
    release_future_bookings(db, person.id)
    for model, column in (
        (Result, Result.student_id),
        (StationResult, StationResult.student_id),
        (NutritionFile, NutritionFile.student_id),
        (ChatUsage, ChatUsage.student_id),
        (Consent, Consent.profile_id),
        (Notification, Notification.profile_id),
        (AuthSession, AuthSession.profile_id),
    ):
        db.execute(delete(model).where(column == person.id))
    db.execute(delete(Invite).where(Invite.email == email))
    db.execute(delete(LoginFailure).where(LoginFailure.email == email))
    if phone:
        db.execute(delete(Lead).where(Lead.whatsapp == phone))
    db.execute(update(AuditLog).where(AuditLog.after["email"].astext == email).values(after=None))
    person.name = ERASED_NAME
    person.email = f"{person.id}@removido.invalid"
    person.password_hash = hash_password(secrets.token_urlsafe(32))
    person.phone = person.birth_date = person.category = person.goal = None
    person.active = False
    person.erased_at = now()
    audit(db, admin, "person.erased", "profile", person.id)
    db.commit()
