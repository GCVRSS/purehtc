from datetime import timedelta

from fastapi import APIRouter
from sqlalchemy import func, select, text
from sqlalchemy.exc import IntegrityError

from app import booking as rules_of
from app.booking import retry_deadlock
from app.clock import now, today
from app.errors import AppError, not_found
from app.models import (
    ClassSession,
    Consent,
    ConsentKind,
    Lead,
    Membership,
    Plan,
    Profile,
    Role,
    SessionStatus,
    SiteSettings,
    Workout,
)
from app.routes.auth import TERMS_VERSION, session_out
from app.routes.schedule import bookings_by_session, class_fields
from app.schemas import (
    PlanOut,
    SessionOut,
    SettingsOut,
    SiteOut,
    TrialClassOut,
    TrialIn,
    WorkoutPreviewOut,
)
from app.security import Db, audit, hash_password

router = APIRouter(tags=["público"])

MAX_SIGNUPS_PER_HOUR = 60
TRIAL_PLAN = "Treino experimental"
TRIAL_DAYS = 14


@router.get("/health")
def health(db: Db) -> dict[str, str]:
    db.execute(text("SELECT 1"))
    return {"status": "ok"}


@router.get("/public/site")
def site(db: Db) -> SiteOut:
    settings = db.scalar(select(SiteSettings))
    if not settings:
        raise not_found("O box ainda não foi configurado.")
    plans = db.scalars(
        select(Plan).where(Plan.active, Plan.show_on_site).order_by(Plan.price_cents)
    )
    return SiteOut(
        **SettingsOut.model_validate(settings).model_dump(),
        plans=[PlanOut.model_validate(p) for p in plans],
    )


@router.get("/public/workout-today")
def workout_today(db: Db) -> WorkoutPreviewOut | None:
    """Só o treino já publicado, sem cargas nem observações do professor."""
    workout = db.scalar(select(Workout).where(Workout.day == today(), Workout.publish_at <= now()))
    return workout and WorkoutPreviewOut.model_validate(workout)


@router.get("/public/classes")
def trial_classes(db: Db) -> list[TrialClassOut]:
    """Aulas com vaga que um visitante pode escolher agora."""
    rules_of.ensure_sessions(db)
    rules = rules_of.get_rules(db)
    last = now() + timedelta(days=rules.opens_days)
    sessions = list(
        db.scalars(
            select(ClassSession)
            .where(
                ClassSession.starts_at.between(now(), last),
                ClassSession.status == SessionStatus.scheduled,
            )
            .order_by(ClassSession.starts_at)
        )
    )
    grouped = bookings_by_session(db, sessions)
    out = []
    for session in sessions:
        fields = class_fields(session, grouped[session.id])
        free = session.capacity - fields["booked"]
        if free > 0 and not fields["waiting"] and not rules_of.timing_refusal(rules, session):
            out.append(
                TrialClassOut(
                    id=session.id, day=session.day, starts_at=session.starts_at, free=free
                )
            )
    return out


def _trial_plan(db: Db) -> Plan:
    """Plano oculto. Quem chama já travou as configurações, então não há criação dupla."""
    plan = db.scalar(select(Plan).where(Plan.name == TRIAL_PLAN))
    if not plan:
        plan = Plan(
            name=TRIAL_PLAN, weekly_limit=1, price_cents=0, active=False, show_on_site=False
        )
        db.add(plan)
        db.flush()
    return plan


@router.post("/public/trial", status_code=201)
@retry_deadlock
def start_trial(data: TrialIn, db: Db) -> SessionOut:
    """Cria a conta e, se a pessoa escolheu um horário, já marca o treino.

    Com horário, os dois valem juntos: se a aula lotar, a conta não é criada.
    """
    if not data.accept_terms:
        raise AppError("TERMS_REQUIRED", "Aceite os termos para criar a conta.", 422)
    password_hash = hash_password(data.password)
    rules_of.get_rules(db, lock=True)

    hour_ago = now() - timedelta(hours=1)
    recent = select(func.count()).select_from(Lead).where(Lead.created_at > hour_ago)
    if db.scalar(recent) >= MAX_SIGNUPS_PER_HOUR:
        raise AppError("TOO_MANY_REQUESTS", "Muitos cadastros agora. Chame no WhatsApp.", 429)
    known = (Profile.email == data.email) | (Profile.phone == data.whatsapp)
    if db.scalar(select(Profile.id).where(known).limit(1)):
        raise AppError(
            "ALREADY_REGISTERED", "Este e-mail ou WhatsApp já tem conta. Use Entrar.", 409
        )
    session = db.get(ClassSession, data.session_id) if data.session_id else None
    if data.session_id and not session:
        raise not_found("Esta aula não existe mais. Escolha outra.")

    plan = _trial_plan(db)
    profile = Profile(
        name=data.name,
        email=data.email,
        phone=data.whatsapp,
        role=Role.student,
        password_hash=password_hash,
    )
    db.add(profile)
    try:
        db.flush()
    except IntegrityError:
        # Um convite para o mesmo e-mail foi aceito neste instante.
        raise AppError("ALREADY_REGISTERED", "Este e-mail já tem conta. Use Entrar.", 409) from None
    limit = today() + timedelta(days=TRIAL_DAYS)
    db.add(
        Membership(
            student_id=profile.id,
            plan_id=plan.id,
            starts_on=today(),
            ends_on=max(session.day, limit) if session else limit,
            weekly_limit=1,
            class_limit=1,
            price_cents=0,
        )
    )
    db.add(Consent(profile_id=profile.id, kind=ConsentKind.terms, text_version=TERMS_VERSION))
    db.add(
        Lead(
            name=data.name,
            whatsapp=data.whatsapp,
            preferred_time=rules_of.label(session.starts_at) if session else None,
        )
    )
    db.flush()
    if session:
        rules_of.book(db, session.id, profile.id, accept_wait=False)
    audit(db, profile, "trial.started", "profile", profile.id)
    out = session_out(db, profile)
    db.commit()
    return out
