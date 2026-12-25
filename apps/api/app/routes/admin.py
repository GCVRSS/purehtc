import uuid
from datetime import date, datetime, timedelta

from fastapi import APIRouter, Depends
from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import selectinload

from app.booking import SEATED, monday, notify, release_future_bookings, retry_deadlock
from app.clock import BOX_TZ, now, today
from app.config import config
from app.errors import AppError, not_found
from app.models import (
    AuthSession,
    Booking,
    BookingStatus,
    ClassSession,
    Invite,
    Lead,
    LeadStatus,
    LinkKind,
    Membership,
    Plan,
    Profile,
    Role,
    SessionStatus,
    SiteSettings,
)
from app.routes.me import current_membership
from app.schemas import (
    AbsentOut,
    DayLoadOut,
    HourLoadOut,
    InviteIn,
    InviteOut,
    LeadOut,
    LeadStatusIn,
    LinkCreatedOut,
    NoticeIn,
    NoticeSentOut,
    OverviewOut,
    PersonIn,
    PersonOut,
    SettingsIn,
    SettingsOut,
)
from app.security import AdminUser, Db, audit, new_token, require

router = APIRouter(prefix="/admin", tags=["painel"], dependencies=[Depends(require(Role.admin))])

EXPIRING_DAYS = 7
ABSENT_DAYS = 7
METRIC_DAYS = 30


def _pending():
    return (
        Invite.kind == LinkKind.invite,
        Invite.accepted_at.is_(None),
        Invite.revoked_at.is_(None),
        Invite.expires_at > now(),
    )


def person_out(profile: Profile) -> PersonOut:
    membership = current_membership(profile)
    owes = membership and membership.ends_on >= today() and not membership.paid_on
    return PersonOut(
        id=profile.id,
        name=profile.name,
        email=profile.email,
        phone=profile.phone,
        role=profile.role,
        active=profile.active,
        plan_name=membership.plan.name if membership else None,
        ends_on=membership.ends_on if membership else None,
        trial=bool(membership and membership.class_limit),
        contract_id=membership.id if membership else None,
        owed_cents=membership.price_cents if owes else 0,
    )


def _people(db: Db) -> list[Profile]:
    return list(
        db.scalars(
            select(Profile)
            .where(Profile.erased_at.is_(None))
            .options(selectinload(Profile.memberships))
            .order_by(Profile.active.desc(), Profile.name)
        )
    )


def _create_link(db: Db, admin: Profile, valid_for: timedelta, **fields) -> LinkCreatedOut:
    """Só o link mais recente de cada tipo vale para o mesmo e-mail."""
    db.execute(
        update(Invite)
        .where(
            Invite.email == fields["email"],
            Invite.kind == fields["kind"],
            Invite.accepted_at.is_(None),
            Invite.revoked_at.is_(None),
        )
        .values(revoked_at=now())
    )
    token, token_hash = new_token()
    link = Invite(
        token_hash=token_hash, expires_at=now() + valid_for, created_by=admin.id, **fields
    )
    db.add(link)
    db.flush()
    audit(db, admin, f"{link.kind}.created", "invite", link.id, after={"email": link.email})
    db.commit()
    return LinkCreatedOut(url=f"{config.web_url}/convite/{token}", expires_at=link.expires_at)


def _absent(db: Db, students: list[Profile]) -> list[AbsentOut]:
    """Sem treinar há 7 dias ou mais. Aula sem chamada conta como presença, para não acusar
    ninguém por esquecimento do professor. Quem entrou há menos de 7 dias fica de fora."""
    last_day = dict(
        db.execute(
            select(Booking.student_id, func.max(ClassSession.day))
            .join(ClassSession, ClassSession.id == Booking.session_id)
            .where(
                Booking.status.in_((BookingStatus.attended, BookingStatus.booked)),
                ClassSession.starts_at <= now(),
            )
            .group_by(Booking.student_id)
        ).all()
    )
    limit = today() - timedelta(days=ABSENT_DAYS)
    absent = [
        AbsentOut(id=p.id, name=p.name, phone=p.phone, last_day=last_day.get(p.id))
        for p in students
        if last_day.get(p.id, p.created_at.astimezone(BOX_TZ).date()) <= limit
    ]
    return sorted(absent, key=lambda p: p.last_day or date.min)


def _attendance(db: Db) -> int | None:
    """De cada 100 chamadas feitas, quantas presenças."""
    marked = dict(
        db.execute(
            select(Booking.status, func.count())
            .join(ClassSession, ClassSession.id == Booking.session_id)
            .where(
                Booking.status.in_((BookingStatus.attended, BookingStatus.no_show)),
                ClassSession.day > today() - timedelta(days=METRIC_DAYS),
            )
            .group_by(Booking.status)
        ).all()
    )
    total = sum(marked.values())
    return round(100 * marked.get(BookingStatus.attended, 0) / total) if total else None


def _load(db: Db, first: date, last: date) -> list[tuple[datetime, int, int]]:
    """Início, vagas ocupadas e capacidade de cada aula que não foi cancelada."""
    return db.execute(
        select(ClassSession.starts_at, func.count(Booking.id), ClassSession.capacity)
        .outerjoin(Booking, (Booking.session_id == ClassSession.id) & Booking.status.in_(SEATED))
        .where(
            ClassSession.day.between(first, last),
            ClassSession.status == SessionStatus.scheduled,
        )
        .group_by(ClassSession.id)
    ).all()


def _week_load(db: Db) -> list[DayLoadOut]:
    first = monday(today())
    week = [DayLoadOut(day=first + timedelta(days=n), booked=0, capacity=0) for n in range(7)]
    for starts_at, booked, capacity in _load(db, first, first + timedelta(days=6)):
        day = week[starts_at.astimezone(BOX_TZ).weekday()]
        day.booked += booked
        day.capacity += capacity
    return week


def _hour_load(db: Db) -> list[HourLoadOut]:
    """Quanto cada horário encheu, em média, até hoje."""
    hours: dict[str, list[int]] = {}
    for starts_at, booked, capacity in _load(db, today() - timedelta(days=METRIC_DAYS), today()):
        total = hours.setdefault(f"{starts_at.astimezone(BOX_TZ):%H:%M}", [0, 0])
        total[0] += booked
        total[1] += capacity
    return [
        HourLoadOut(hour=hour, percent=round(100 * booked / capacity))
        for hour, (booked, capacity) in sorted(hours.items())
    ]


@router.get("/overview")
def overview(db: Db) -> OverviewOut:
    profiles = [p for p in _people(db) if p.role == Role.student and p.active]
    contracts = {p.id: current_membership(p) for p in profiles}
    # Quem está só no treino experimental aparece em Interessados.
    students = [p for p in profiles if not (contracts[p.id] and contracts[p.id].class_limit)]
    limit = today() + timedelta(days=EXPIRING_DAYS)
    # memberships vem do fim mais distante para o mais próximo: já renovado não entra.
    expiring = [p for p in students if p.memberships and p.memberships[0].ends_on <= limit]
    unpaid = [out for out in map(person_out, students) if out.owed_cents]
    return OverviewOut(
        active_students=len(students),
        received_cents=db.scalar(
            select(func.coalesce(func.sum(Membership.price_cents), 0)).where(
                Membership.paid_on > today() - timedelta(days=METRIC_DAYS)
            )
        ),
        owed_cents=sum(p.owed_cents for p in unpaid),
        attendance_percent=_attendance(db),
        week=_week_load(db),
        hours=_hour_load(db),
        pending_invites=db.scalar(select(func.count()).select_from(Invite).where(*_pending())),
        new_leads=db.scalar(
            select(func.count()).select_from(Lead).where(Lead.status == LeadStatus.new)
        ),
        expiring=sorted(map(person_out, expiring), key=lambda p: p.ends_on),
        unpaid=unpaid,
        absent=_absent(
            db,
            [p for p in students if (c := contracts[p.id]) and c.ends_on >= today()],
        ),
    )


@router.get("/people")
def list_people(db: Db) -> list[PersonOut]:
    return [person_out(p) for p in _people(db)]


@router.patch("/people/{person_id}")
@retry_deadlock
def update_person(person_id: uuid.UUID, data: PersonIn, admin: AdminUser, db: Db) -> PersonOut:
    person = db.get(Profile, person_id)
    if not person or person.erased_at:
        raise not_found()
    if person.id == admin.id:
        raise AppError("OWN_ACCOUNT", "Você não pode desativar a sua própria conta.", 409)
    audit(
        db,
        admin,
        "person.active_changed",
        "profile",
        person.id,
        before={"active": person.active},
        after={"active": data.active},
    )
    person.active = data.active
    if not data.active:
        db.execute(delete(AuthSession).where(AuthSession.profile_id == person.id))
        db.flush()
        release_future_bookings(db, person.id)
    db.commit()
    return person_out(person)


@router.post("/people/{person_id}/reset-link", status_code=201)
def create_reset_link(person_id: uuid.UUID, admin: AdminUser, db: Db) -> LinkCreatedOut:
    person = db.get(Profile, person_id)
    if not person or not person.active:
        raise not_found()
    return _create_link(
        db,
        admin,
        timedelta(hours=config.reset_hours),
        kind=LinkKind.reset,
        name=person.name,
        email=person.email,
        role=person.role,
    )


@router.get("/invites")
def list_invites(db: Db) -> list[InviteOut]:
    invites = db.scalars(select(Invite).where(*_pending()).order_by(Invite.created_at.desc()))
    return [
        InviteOut(
            id=i.id,
            name=i.name,
            email=i.email,
            role=i.role,
            plan_name=i.plan.name if i.plan else None,
            expires_at=i.expires_at,
        )
        for i in invites
    ]


@router.post("/invites", status_code=201)
def create_invite(data: InviteIn, admin: AdminUser, db: Db) -> LinkCreatedOut:
    if db.scalar(select(Profile.id).where(Profile.email == data.email)):
        raise AppError("EMAIL_IN_USE", "Já existe uma conta com este e-mail.", 409)
    if data.role == Role.student:
        plan = data.plan_id and db.get(Plan, data.plan_id)
        if not plan or not plan.active:
            raise AppError("PLAN_REQUIRED", "Escolha o plano do aluno.", 422)
    elif data.plan_id:
        raise AppError("PLAN_NOT_ALLOWED", "Só alunos têm plano.", 422)
    return _create_link(
        db,
        admin,
        timedelta(days=config.invite_days),
        kind=LinkKind.invite,
        **data.model_dump(),
    )


@router.post("/invites/{invite_id}/revoke", status_code=204)
def revoke_invite(invite_id: uuid.UUID, admin: AdminUser, db: Db) -> None:
    invite = db.scalar(select(Invite).where(Invite.id == invite_id, *_pending()).with_for_update())
    if not invite:
        raise not_found("Este convite não está mais pendente.")
    invite.revoked_at = now()
    audit(db, admin, "invite.revoked", "invite", invite.id)
    db.commit()


@router.get("/settings")
def read_settings(db: Db) -> SettingsOut:
    settings = db.scalar(select(SiteSettings))
    if not settings:
        raise not_found("O box ainda não foi configurado.")
    return SettingsOut.model_validate(settings)


@router.put("/settings")
def update_settings(data: SettingsIn, admin: AdminUser, db: Db) -> SettingsOut:
    settings = db.scalar(select(SiteSettings).with_for_update())
    before = SettingsOut.model_validate(settings).model_dump() if settings else None
    if not settings:
        settings = SiteSettings()
        db.add(settings)
    for field, value in data.model_dump().items():
        setattr(settings, field, value)
    db.flush()
    audit(db, admin, "settings.updated", "settings", settings.id, before, data.model_dump())
    db.commit()
    return SettingsOut.model_validate(settings)


@router.post("/notices", status_code=201)
def send_notice(data: NoticeIn, admin: AdminUser, db: Db) -> NoticeSentOut:
    """Aviso na tela inicial de todos os alunos ativos, até cada um marcar que leu."""
    students = db.scalars(
        select(Profile.id).where(Profile.role == Role.student, Profile.active)
    ).all()
    for student_id in students:
        notify(db, student_id, data.text)
    audit(db, admin, "notice.sent", "notification", None, after=data.model_dump())
    db.commit()
    return NoticeSentOut(sent=len(students))


@router.get("/leads")
def list_leads(db: Db) -> list[LeadOut]:
    leads = db.scalars(select(Lead).order_by(Lead.created_at.desc()).limit(200))
    return [LeadOut.model_validate(lead) for lead in leads]


@router.patch("/leads/{lead_id}")
def update_lead(lead_id: uuid.UUID, data: LeadStatusIn, admin: AdminUser, db: Db) -> LeadOut:
    lead = db.get(Lead, lead_id)
    if not lead:
        raise not_found()
    lead.status = data.status
    audit(db, admin, "lead.status_changed", "lead", lead.id, after={"status": data.status})
    db.commit()
    return LeadOut.model_validate(lead)
