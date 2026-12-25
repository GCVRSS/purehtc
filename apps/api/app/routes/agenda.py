"""Agenda do dono e chamada do coach."""

import uuid
from datetime import date, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import joinedload

from app import booking as rules_of
from app.booking import OPEN, SEATED, at, label, monday, retry_deadlock
from app.clock import now, today
from app.errors import AppError, not_found
from app.models import (
    BlockedDate,
    Booking,
    BookingStatus,
    CancelOrigin,
    ClassSession,
    ClassTemplate,
    Profile,
    Role,
    SessionStatus,
)
from app.routes.me import membership_out
from app.routes.records import records_of
from app.routes.schedule import bookings_by_session, class_fields, history_of
from app.schemas import (
    AddStudentIn,
    AdminClassOut,
    AffectedOut,
    AttendanceIn,
    BlockedOut,
    BlockIn,
    BookingOut,
    CancelIn,
    ClassIn,
    FromDayIn,
    MoveIn,
    RosterOut,
    RosterRowOut,
    RulesIn,
    RulesOut,
    SessionEditIn,
    SessionIn,
    StudentOut,
    TemplateEditIn,
    TemplateEndIn,
    TemplateIn,
    TemplateOut,
)
from app.security import AdminUser, Db, audit, require

StaffUser = Annotated[Profile, Depends(require(Role.admin, Role.coach))]
router = APIRouter(
    prefix="/admin", tags=["agenda"], dependencies=[Depends(require(Role.admin, Role.coach))]
)


def _check_coach(db: Db, coach_id: uuid.UUID | None) -> None:
    coach = coach_id and db.get(Profile, coach_id)
    if coach_id and (not coach or not coach.active or coach.role == Role.student):
        raise AppError("INVALID_COACH", "Escolha um coach com acesso ativo.", 422)


def _not_past(day: date) -> None:
    if day < today():
        raise AppError("PAST_DATE", "Escolha uma data de hoje em diante.", 422)


def _confirm(affected: int, confirmed: bool) -> None:
    if affected and not confirmed:
        people = (
            "1 reserva será afetada" if affected == 1 else f"{affected} reservas serão afetadas"
        )
        raise AppError("CONFIRM_REQUIRED", f"{people}. Confirme para continuar.", 409)


def _booking_out(booking: Booking) -> BookingOut:
    return BookingOut(id=booking.id, status=booking.status, counts=booking.counts)


def _class_out(session: ClassSession, bookings: list[Booking]) -> AdminClassOut:
    return AdminClassOut(
        **class_fields(session, bookings),
        coach_id=session.coach_id,
        template_id=session.template_id,
    )


def _reload(db: Db, session: ClassSession) -> AdminClassOut:
    db.refresh(session)
    return _class_out(session, bookings_by_session(db, [session])[session.id])


# Regras


@router.get("/booking-rules")
def read_rules(_: AdminUser, db: Db) -> RulesOut:
    return RulesOut.model_validate(rules_of.get_rules(db))


@router.put("/booking-rules")
def update_rules(data: RulesIn, admin: AdminUser, db: Db) -> RulesOut:
    rules = rules_of.get_rules(db, lock=True)
    before = RulesOut.model_validate(rules).model_dump()
    for field, value in data.model_dump().items():
        setattr(rules, field, value)
    audit(db, admin, "booking_rules.updated", "settings", rules.id, before, data.model_dump())
    db.commit()
    return RulesOut.model_validate(rules)


# Grade


def _template_out(template: ClassTemplate) -> TemplateOut:
    return TemplateOut(
        id=template.id,
        weekday=template.weekday,
        start_time=template.start_time,
        duration_min=template.duration_min,
        capacity=template.capacity,
        coach_id=template.coach_id,
        coach_name=template.coach.name if template.coach else None,
        valid_from=template.valid_from,
        valid_until=template.valid_until,
    )


def _template(db: Db, template_id: uuid.UUID) -> ClassTemplate:
    """Trava também a geração de aulas, para nada nascer com os dados antigos."""
    rules_of.ensure_sessions(db)
    rules_of.get_rules(db, lock=True)
    template = db.get(ClassTemplate, template_id)
    if not template or (template.valid_until and template.valid_until < today()):
        raise not_found("Este horário não está mais na grade.")
    return template


def _future_ids(db: Db, template: ClassTemplate, from_day: date, *extra) -> list[uuid.UUID]:
    return list(
        db.scalars(
            select(ClassSession.id)
            .where(
                ClassSession.template_id == template.id,
                ClassSession.day >= from_day,
                ClassSession.starts_at > now(),
                ClassSession.status == SessionStatus.scheduled,
                *extra,
            )
            .order_by(ClassSession.starts_at)
        )
    )


def _open_bookings(db: Db, session_ids: list[uuid.UUID]) -> list[Booking]:
    return list(
        db.scalars(
            select(Booking)
            .join(ClassSession, ClassSession.id == Booking.session_id)
            .options(joinedload(Booking.student), joinedload(Booking.session))
            .where(Booking.session_id.in_(session_ids), Booking.status.in_(OPEN))
            .order_by(ClassSession.starts_at)
        )
    )


def _apply(db: Db, session: ClassSession, data: ClassIn) -> None:
    """Muda uma aula já travada. Quem está nela continua, e é avisado se o horário mudar."""
    before = session.starts_at
    session.starts_at = at(session.day, data.start_time)
    session.ends_at = session.starts_at + timedelta(minutes=data.duration_min)
    session.capacity, session.coach_id = data.capacity, data.coach_id
    if session.starts_at != before:
        if session.starts_at <= now():
            raise AppError("PAST_DATE", "Este horário já passou.", 422)
        for booking in _open_bookings(db, [session.id]):
            rules_of.notify(
                db,
                booking.student_id,
                f"A aula de {label(before)} mudou para {label(session.starts_at)}.",
            )
    db.flush()
    rules_of.fill(db, session, rules_of.get_rules(db))


@router.get("/class-templates")
def list_templates(_: AdminUser, db: Db) -> list[TemplateOut]:
    templates = db.scalars(
        select(ClassTemplate)
        .options(joinedload(ClassTemplate.coach))
        .where(ClassTemplate.valid_until.is_(None) | (ClassTemplate.valid_until >= today()))
        .order_by(ClassTemplate.weekday, ClassTemplate.start_time)
    )
    return [_template_out(t) for t in templates]


@router.post("/class-templates", status_code=201)
def create_templates(data: TemplateIn, admin: AdminUser, db: Db) -> list[TemplateOut]:
    _not_past(data.valid_from)
    _check_coach(db, data.coach_id)
    rules_of.ensure_sessions(db)
    rules = rules_of.get_rules(db, lock=True)
    fields = data.model_dump(exclude={"weekdays"})
    templates = [ClassTemplate(weekday=day, **fields) for day in sorted(set(data.weekdays))]
    db.add_all(templates)
    db.flush()
    rules_of.generate(db, templates, today(), rules.generated_until)
    for template in templates:
        audit(
            db,
            admin,
            "class_template.created",
            "class_template",
            template.id,
            after=data.model_dump(mode="json"),
        )
    db.commit()
    return [_template_out(t) for t in templates]


@router.post("/class-templates/{template_id}/preview")
def preview_template(
    template_id: uuid.UUID, data: FromDayIn, _: AdminUser, db: Db
) -> list[AffectedOut]:
    """Reservas que seriam afetadas por uma mudança a partir desta data."""
    template = _template(db, template_id)
    bookings = _open_bookings(db, _future_ids(db, template, data.from_day))
    return [
        AffectedOut(student_name=b.student.name, starts_at=b.session.starts_at) for b in bookings
    ]


@router.patch("/class-templates/{template_id}")
@retry_deadlock
def update_template(
    template_id: uuid.UUID, data: TemplateEditIn, admin: AdminUser, db: Db
) -> TemplateOut:
    _not_past(data.from_day)
    _check_coach(db, data.coach_id)
    template = _template(db, template_id)
    if data.from_day > rules_of.get_rules(db).generated_until:
        raise AppError("DATE_TOO_FAR", "Escolha uma data nas próximas quatro semanas.", 422)
    ids = _future_ids(db, template, data.from_day, ClassSession.customized.is_(False))
    if data.start_time.replace(tzinfo=None) != template.start_time:
        _confirm(len(_open_bookings(db, ids)), data.confirmed)
    before = _template_out(template).model_dump(mode="json")
    for field in ClassIn.model_fields:
        setattr(template, field, getattr(data, field))
    for session_id in ids:
        session = rules_of.lock_session(db, session_id)
        # Se o novo horário de hoje já passou, a mudança começa na próxima semana.
        if at(session.day, data.start_time) > now():
            _apply(db, session, data)
    audit(
        db,
        admin,
        "class_template.updated",
        "class_template",
        template.id,
        before,
        data.model_dump(mode="json"),
    )
    db.commit()
    db.refresh(template)
    return _template_out(template)


@router.post("/class-templates/{template_id}/end", status_code=204)
@retry_deadlock
def end_template(template_id: uuid.UUID, data: TemplateEndIn, admin: AdminUser, db: Db) -> None:
    """Tira o horário da grade a partir da data. As aulas passadas ficam no histórico."""
    _not_past(data.from_day)
    template = _template(db, template_id)
    ids = _future_ids(db, template, data.from_day)
    _confirm(len(_open_bookings(db, ids)), data.confirmed)
    template.valid_until = data.from_day - timedelta(days=1)
    for session_id in ids:
        session = rules_of.lock_session(db, session_id)
        rules_of.cancel_session(db, session, "horário retirado da grade")
    audit(
        db,
        admin,
        "class_template.ended",
        "class_template",
        template.id,
        after=data.model_dump(mode="json"),
    )
    db.commit()


# Aulas


@router.get("/sessions")
def list_sessions(db: Db, week: date | None = None) -> list[AdminClassOut]:
    rules_of.ensure_sessions(db)
    start = monday(week or today())
    sessions = list(
        db.scalars(
            select(ClassSession)
            .options(joinedload(ClassSession.coach))
            .where(ClassSession.day.between(start, start + timedelta(days=6)))
            .order_by(ClassSession.starts_at)
        )
    )
    grouped = bookings_by_session(db, sessions)
    return [_class_out(s, grouped[s.id]) for s in sessions]


@router.post("/sessions", status_code=201)
def create_session(data: SessionIn, admin: AdminUser, db: Db) -> AdminClassOut:
    """Aula avulsa, fora da grade."""
    _check_coach(db, data.coach_id)
    starts_at = at(data.day, data.start_time)
    if starts_at <= now():
        raise AppError("PAST_DATE", "Escolha um horário que ainda não passou.", 422)
    if db.scalar(select(BlockedDate.id).where(BlockedDate.day == data.day)):
        raise AppError("DATE_BLOCKED", "Esta data está bloqueada.", 409)
    session = ClassSession(
        day=data.day,
        starts_at=starts_at,
        ends_at=starts_at + timedelta(minutes=data.duration_min),
        capacity=data.capacity,
        coach_id=data.coach_id,
        customized=True,
    )
    db.add(session)
    db.flush()
    audit(
        db, admin, "class.created", "class_session", session.id, after=data.model_dump(mode="json")
    )
    db.commit()
    return _reload(db, session)


@router.patch("/sessions/{session_id}")
@retry_deadlock
def update_session(
    session_id: uuid.UUID, data: SessionEditIn, admin: AdminUser, db: Db
) -> AdminClassOut:
    _check_coach(db, data.coach_id)
    session = rules_of.lock_session(db, session_id)
    if session.status == SessionStatus.cancelled or session.starts_at <= now():
        raise AppError("CLASS_CLOSED", "Só dá para alterar aulas que ainda vão acontecer.", 409)
    if at(session.day, data.start_time) != session.starts_at:
        _confirm(len(_open_bookings(db, [session.id])), data.confirmed)
    before = {"starts_at": session.starts_at.isoformat(), "capacity": session.capacity}
    session.customized = True
    _apply(db, session, data)
    audit(
        db,
        admin,
        "class.updated",
        "class_session",
        session.id,
        before,
        data.model_dump(mode="json"),
    )
    db.commit()
    return _reload(db, session)


@router.post("/sessions/{session_id}/cancel")
@retry_deadlock
def cancel_session(
    session_id: uuid.UUID, data: CancelIn, admin: AdminUser, db: Db
) -> AdminClassOut:
    session = rules_of.lock_session(db, session_id)
    if session.status == SessionStatus.cancelled or session.ends_at <= now():
        raise AppError("CLASS_CLOSED", "Esta aula já terminou ou já foi cancelada.", 409)
    released = rules_of.cancel_session(db, session, data.reason)
    audit(
        db,
        admin,
        "class.cancelled",
        "class_session",
        session.id,
        after={"reason": data.reason, "bookings": released},
    )
    db.commit()
    return _reload(db, session)


# Lista e chamada


@router.get("/sessions/{session_id}/roster")
def roster(session_id: uuid.UUID, user: StaffUser, db: Db) -> RosterOut:
    session = db.get(ClassSession, session_id)
    if not session:
        raise not_found("Esta aula não existe mais.")
    bookings = db.scalars(
        select(Booking)
        .options(joinedload(Booking.student))
        .where(Booking.session_id == session.id)
        .order_by(Booking.queued_at, Booking.created_at)
    ).all()

    def rows(selected) -> list[RosterRowOut]:
        return [
            RosterRowOut(
                booking_id=b.id,
                student_id=b.student_id,
                name=b.student.name,
                # O contato é do dono: o coach só precisa da lista.
                phone=b.student.phone if user.role == Role.admin else None,
                status=b.status,
            )
            for b in selected
        ]

    seated = sorted((b for b in bookings if b.status in SEATED), key=lambda b: b.student.name)
    waiting = [b for b in bookings if b.status == BookingStatus.waitlisted]
    return RosterOut(
        session=_class_out(session, [*seated, *waiting]),
        booked=rows(seated),
        waiting=rows(waiting),
        to_warn=rows(b for b in bookings if b.cancel_origin == CancelOrigin.class_cancelled),
    )


@router.get("/students/{student_id}")
def read_student(student_id: uuid.UUID, user: StaffUser, db: Db) -> StudentOut:
    """Ficha do aluno. Contato e nascimento são só do dono."""
    student = db.get(Profile, student_id)
    if not student or student.role != Role.student or student.erased_at:
        raise not_found("Aluno não encontrado.")
    owner = user.role == Role.admin
    return StudentOut(
        id=student.id,
        name=student.name,
        email=student.email if owner else None,
        phone=student.phone if owner else None,
        birth_date=student.birth_date if owner else None,
        active=student.active,
        category=student.category,
        goal=student.goal,
        since=student.created_at,
        membership=membership_out(student),
        history=history_of(db, student.id),
        records=records_of(db, student.id),
    )


@router.put("/sessions/{session_id}/attendance", status_code=204)
def attendance(session_id: uuid.UUID, data: list[AttendanceIn], user: StaffUser, db: Db) -> None:
    session = rules_of.lock_session(db, session_id)
    if session.status == SessionStatus.cancelled:
        raise AppError("CLASS_CANCELLED", "Esta aula foi cancelada.", 409)
    if session.day > today():
        raise AppError("TOO_EARLY", "A chamada abre no dia da aula.", 409)
    late_counts = rules_of.get_rules(db).late_counts
    for entry in data:
        booking = db.get(Booking, entry.booking_id, populate_existing=True)
        if not booking or booking.session_id != session.id or booking.status not in SEATED:
            raise AppError("LIST_CHANGED", "A lista mudou. Atualize a página.", 409)
        if booking.status == entry.status:
            continue
        audit(
            db,
            user,
            "booking.attendance",
            "booking",
            booking.id,
            before={"status": booking.status},
            after={"status": entry.status},
        )
        booking.status = BookingStatus(entry.status)
        booking.counts = booking.status != BookingStatus.no_show or late_counts
    db.commit()


@router.post("/sessions/{session_id}/bookings", status_code=201)
@retry_deadlock
def add_student(session_id: uuid.UUID, data: AddStudentIn, admin: AdminUser, db: Db) -> BookingOut:
    session = rules_of.lock_session(db, session_id)
    booking, ignored = rules_of.add_by_owner(db, session, data.student_id, data.force)
    audit(
        db,
        admin,
        "booking.added",
        "booking",
        booking.id,
        after={"student_id": str(data.student_id), "ignored_rule": ignored},
    )
    rules_of.notify(
        db, data.student_id, f"O box colocou você na aula de {label(session.starts_at)}."
    )
    db.commit()
    return _booking_out(booking)


def _open_booking(db: Db, booking_id: uuid.UUID) -> Booking:
    booking = rules_of.lock_booking(db, booking_id)
    if booking.status not in OPEN:
        raise AppError("ALREADY_CANCELLED", "Esta reserva não está mais ativa.", 409)
    return booking


@router.post("/bookings/{booking_id}/move", status_code=201)
@retry_deadlock
def move_booking(booking_id: uuid.UUID, data: MoveIn, admin: AdminUser, db: Db) -> BookingOut:
    old = _open_booking(db, booking_id)
    target = rules_of.lock_session(db, data.session_id)
    if target.id == old.session_id:
        raise AppError("SAME_CLASS", "O aluno já está nesta aula.", 409)
    # Sai primeiro: assim a aula antiga não pesa no limite da semana.
    rules_of.release(db, old, CancelOrigin.box)
    booking, ignored = rules_of.add_by_owner(db, target, old.student_id, data.force)
    audit(
        db,
        admin,
        "booking.moved",
        "booking",
        booking.id,
        before={"session_id": str(old.session_id)},
        after={"session_id": str(target.id), "ignored_rule": ignored},
    )
    rules_of.notify(
        db,
        old.student_id,
        f"O box mudou você da aula de {label(old.session.starts_at)} "
        f"para a de {label(target.starts_at)}.",
    )
    rules_of.refill_after(db, old)
    db.commit()
    return _booking_out(booking)


@router.delete("/bookings/{booking_id}")
@retry_deadlock
def remove_booking(booking_id: uuid.UUID, admin: AdminUser, db: Db) -> BookingOut:
    booking = _open_booking(db, booking_id)
    before = {"status": booking.status, "student_id": str(booking.student_id)}
    rules_of.release(db, booking, CancelOrigin.box)
    audit(db, admin, "booking.removed", "booking", booking.id, before)
    rules_of.notify(
        db,
        booking.student_id,
        f"O box tirou você da aula de {label(booking.session.starts_at)}. "
        "Ela não conta no seu limite.",
    )
    rules_of.refill_after(db, booking)
    db.commit()
    return _booking_out(booking)


# Datas bloqueadas


@router.get("/blocked-dates")
def list_blocked(_: AdminUser, db: Db) -> list[BlockedOut]:
    dates = db.scalars(
        select(BlockedDate).where(BlockedDate.day >= today()).order_by(BlockedDate.day)
    )
    return [BlockedOut.model_validate(d) for d in dates]


@router.post("/blocked-dates", status_code=201)
@retry_deadlock
def block_date(data: BlockIn, admin: AdminUser, db: Db) -> BlockedOut:
    _not_past(data.day)
    rules_of.ensure_sessions(db)
    rules_of.get_rules(db, lock=True)
    if db.scalar(select(BlockedDate.id).where(BlockedDate.day == data.day)):
        raise AppError("DATE_BLOCKED", "Esta data já está bloqueada.", 409)
    ids = db.scalars(
        select(ClassSession.id)
        .where(
            ClassSession.day == data.day,
            ClassSession.starts_at > now(),
            ClassSession.status == SessionStatus.scheduled,
        )
        .order_by(ClassSession.starts_at)
    ).all()
    _confirm(len(_open_bookings(db, list(ids))), data.confirmed)
    blocked = BlockedDate(day=data.day, reason=data.reason)
    db.add(blocked)
    db.flush()
    for session_id in ids:
        rules_of.cancel_session(db, rules_of.lock_session(db, session_id), data.reason, blocked.id)
    audit(
        db,
        admin,
        "date.blocked",
        "blocked_date",
        blocked.id,
        after=data.model_dump(mode="json"),
    )
    db.commit()
    return BlockedOut.model_validate(blocked)


@router.delete("/blocked-dates/{blocked_id}", status_code=204)
def unblock_date(blocked_id: uuid.UUID, admin: AdminUser, db: Db) -> None:
    """Reabre as aulas do dia. As reservas canceladas não voltam."""
    rules_of.get_rules(db, lock=True)
    blocked = db.get(BlockedDate, blocked_id)
    if not blocked:
        raise not_found()
    ended = select(ClassTemplate.id).where(ClassTemplate.valid_until < blocked.day)
    for session in db.scalars(
        select(ClassSession).where(
            ClassSession.blocked_id == blocked.id,
            ClassSession.template_id.is_(None) | ClassSession.template_id.not_in(ended),
        )
    ):
        session.status, session.reason, session.blocked_id = SessionStatus.scheduled, None, None
    audit(
        db,
        admin,
        "date.unblocked",
        "blocked_date",
        blocked.id,
        before={"day": blocked.day.isoformat(), "reason": blocked.reason},
    )
    db.flush()
    db.delete(blocked)
    db.commit()
