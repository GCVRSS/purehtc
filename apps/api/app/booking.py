"""Regras de agendamento. Toda mudança em uma reserva passa por aqui, com a aula travada."""

import uuid
from collections import Counter
from collections.abc import Callable, Iterable
from datetime import date, datetime, time, timedelta
from functools import wraps

from psycopg.errors import DeadlockDetected
from sqlalchemy import func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from app.clock import BOX_TZ, now, today
from app.errors import AppError, not_found
from app.models import (
    BlockedDate,
    Booking,
    BookingStatus,
    CancelOrigin,
    ClassSession,
    ClassTemplate,
    Membership,
    Notification,
    Profile,
    Role,
    SessionStatus,
    SiteSettings,
)

HORIZON_DAYS = 35
SEATED = (BookingStatus.booked, BookingStatus.attended, BookingStatus.no_show)
OPEN = (BookingStatus.booked, BookingStatus.waitlisted)
WEEKDAYS = ("segunda", "terça", "quarta", "quinta", "sexta", "sábado", "domingo")


def retry_deadlock[**P, R](route: Callable[P, R]) -> Callable[P, R]:
    """Se o banco desfizer a transação por impasse, tenta de novo."""

    @wraps(route)
    def run(*args: P.args, **kwargs: P.kwargs) -> R:
        for left in (3, 2, 1, 0):
            try:
                return route(*args, **kwargs)
            except OperationalError as error:
                if not isinstance(error.orig, DeadlockDetected) or not left:
                    raise
                kwargs["db"].rollback()

    return run


# Datas


def monday(day: date) -> date:
    return day - timedelta(days=day.weekday())


def at(day: date, hour: time) -> datetime:
    return datetime.combine(day, hour.replace(tzinfo=None), BOX_TZ)


def label(moment: datetime) -> str:
    local = moment.astimezone(BOX_TZ)
    return f"{WEEKDAYS[local.weekday()]}, {local:%d/%m} às {local:%H:%M}"


# Leitura e travas


def get_rules(db: Session, lock: bool = False) -> SiteSettings:
    query = select(SiteSettings).execution_options(populate_existing=True)
    rules = db.scalar(query.with_for_update() if lock else query)
    if not rules:
        raise not_found("O box ainda não foi configurado.")
    return rules


def lock_session(db: Session, session_id: uuid.UUID) -> ClassSession:
    session = db.scalar(
        select(ClassSession)
        .where(ClassSession.id == session_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if not session:
        raise not_found("Esta aula não existe mais.")
    return session


def lock_student(db: Session, student_id: uuid.UUID) -> Profile:
    student = db.scalar(
        select(Profile)
        .where(Profile.id == student_id, Profile.role == Role.student)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if not student:
        raise not_found("Aluno não encontrado.")
    return student


def lock_booking(db: Session, booking_id: uuid.UUID) -> Booking:
    """Trava a aula primeiro e só então lê a reserva."""
    session_id = db.scalar(select(Booking.session_id).where(Booking.id == booking_id))
    if not session_id:
        raise not_found("Reserva não encontrada.")
    lock_session(db, session_id)
    return db.scalar(
        select(Booking).where(Booking.id == booking_id).execution_options(populate_existing=True)
    )


def seats_taken(db: Session, session_id: uuid.UUID) -> int:
    return db.scalar(
        select(func.count())
        .select_from(Booking)
        .where(Booking.session_id == session_id, Booking.status.in_(SEATED))
    )


def waiting_list(db: Session, session_id: uuid.UUID) -> list[Booking]:
    return list(
        db.scalars(
            select(Booking)
            .where(Booking.session_id == session_id, Booking.status == BookingStatus.waitlisted)
            .order_by(Booking.queued_at, Booking.id)
        )
    )


def memberships_of(db: Session, student_id: uuid.UUID) -> list[Membership]:
    return list(db.scalars(select(Membership).where(Membership.student_id == student_id)))


def membership_on(memberships: Iterable[Membership], day: date) -> Membership | None:
    return next((m for m in memberships if m.starts_on <= day <= m.ends_on), None)


def used_by_week(
    db: Session, student_id: uuid.UUID, first: date, last: date, ignore: uuid.UUID | None = None
) -> Counter[date]:
    """Aulas que contam no limite, por semana (chave: segunda-feira)."""
    days = db.scalars(
        select(ClassSession.day)
        .join(Booking, Booking.session_id == ClassSession.id)
        .where(
            Booking.student_id == student_id,
            Booking.counts,
            ClassSession.day.between(monday(first), monday(last) + timedelta(days=6)),
            ClassSession.id != ignore if ignore else True,
        )
    )
    return Counter(monday(day) for day in days)


def spent_on(db: Session, membership: Membership | None, ignore: uuid.UUID | None = None) -> int:
    """Aulas já usadas em um contrato com total fixo (treino experimental)."""
    if not membership or membership.class_limit is None:
        return 0
    return db.scalar(
        select(func.count())
        .select_from(Booking)
        .join(ClassSession, ClassSession.id == Booking.session_id)
        .where(
            Booking.student_id == membership.student_id,
            Booking.counts,
            ClassSession.day.between(membership.starts_on, membership.ends_on),
            ClassSession.id != ignore if ignore else True,
        )
    )


# Regras


def closes_at(rules: SiteSettings, session: ClassSession) -> datetime:
    return session.starts_at - timedelta(minutes=rules.close_minutes)


def timing_refusal(rules: SiteSettings, session: ClassSession) -> AppError | None:
    if session.status == SessionStatus.cancelled:
        return AppError("CLASS_CANCELLED", "Esta aula foi cancelada.", 409)
    if now() >= session.starts_at:
        return AppError("BOOKING_CLOSED", "Esta aula já começou.", 409)
    if now() >= closes_at(rules, session):
        return AppError("BOOKING_CLOSED", "O prazo para agendar esta aula terminou.", 409)
    opens_at = session.starts_at - timedelta(days=rules.opens_days)
    if now() < opens_at:
        return AppError("BOOKING_NOT_OPEN", f"Abre {label(opens_at)}.", 409)
    return None


def plan_refusal(membership: Membership | None, used: int, spent: int) -> AppError | None:
    """O plano é o que vale na data da aula, e o limite é o da semana da aula."""
    if not membership:
        return AppError("MEMBERSHIP_EXPIRED", "O plano não cobre a data desta aula.", 409)
    if membership.class_limit is not None and spent >= membership.class_limit:
        return AppError("TRIAL_USED", "O treino experimental já está marcado ou já foi usado.", 409)
    limit = membership.weekly_limit
    if limit is not None and used >= limit:
        plural = "aula" if limit == 1 else "aulas"
        return AppError(
            "WEEKLY_LIMIT_REACHED", f"O limite do plano é {limit} {plural} por semana.", 409
        )
    return None


def _student_refusal(db: Session, session: ClassSession, student: Profile) -> AppError | None:
    if not student.active:
        return AppError("STUDENT_INACTIVE", "Este aluno está sem acesso.", 409)
    used = used_by_week(db, student.id, session.day, session.day, ignore=session.id)
    membership = membership_on(memberships_of(db, student.id), session.day)
    spent = spent_on(db, membership, ignore=session.id)
    return plan_refusal(membership, used[monday(session.day)], spent)


def cancel_costs(rules: SiteSettings, session: ClassSession, booking: Booking) -> bool:
    """Cancelar agora consome a aula? Não, se a vaga só chegou depois do prazo."""
    deadline = session.starts_at - timedelta(minutes=rules.cancel_minutes)
    return (
        booking.status == BookingStatus.booked
        and rules.late_counts
        and now() > deadline
        and not (booking.promoted_at and booking.promoted_at > deadline)
    )


# Mudanças


def notify(db: Session, profile_id: uuid.UUID, text: str) -> None:
    db.add(Notification(profile_id=profile_id, text=text))


def fill(db: Session, session: ClassSession, rules: SiteSettings) -> None:
    """Chama a fila para as vagas livres. Quem não cumpre as regras é pulado e continua nela."""
    if timing_refusal(rules, session):
        return
    free = session.capacity - seats_taken(db, session.id)
    if free <= 0:
        return
    for booking in waiting_list(db, session.id):
        student = lock_student(db, booking.student_id)
        if _student_refusal(db, session, student):
            continue
        booking.status, booking.counts, booking.promoted_at = BookingStatus.booked, True, now()
        notify(
            db, student.id, f"Abriu uma vaga e você entrou na aula de {label(session.starts_at)}."
        )
        db.flush()
        free -= 1
        if not free:
            return


def _seat(db: Session, session: ClassSession, student: Profile, status: BookingStatus) -> Booking:
    # Quem cancelou tarde e voltou para a mesma aula não paga por ela duas vezes.
    db.execute(
        update(Booking)
        .where(Booking.session_id == session.id, Booking.student_id == student.id)
        .values(counts=False)
    )
    waiting = status == BookingStatus.waitlisted
    booking = Booking(
        session_id=session.id,
        student_id=student.id,
        status=status,
        counts=not waiting,
        queued_at=now() if waiting else None,
    )
    db.add(booking)
    db.flush()
    return booking


def _current(db: Session, session: ClassSession, student: Profile) -> Booking | None:
    return db.scalar(
        select(Booking)
        .where(
            Booking.session_id == session.id,
            Booking.student_id == student.id,
            Booking.status.in_((*SEATED, BookingStatus.waitlisted)),
        )
        .execution_options(populate_existing=True)
    )


def book(db: Session, session_id: uuid.UUID, student_id: uuid.UUID, accept_wait: bool) -> Booking:
    rules = get_rules(db)
    session = lock_session(db, session_id)
    student = lock_student(db, student_id)
    refusal = timing_refusal(rules, session) or _student_refusal(db, session, student)
    if refusal:
        raise refusal
    if _current(db, session, student):
        raise AppError("ALREADY_BOOKED", "Você já está nesta aula.", 409)
    fill(db, session, rules)  # a fila tem preferência sobre quem chega agora
    if seats_taken(db, session.id) < session.capacity:
        return _seat(db, session, student, BookingStatus.booked)
    if not accept_wait:
        raise AppError("CLASS_FULL", "A aula lotou. Você pode entrar na lista de espera.", 409)
    return _seat(db, session, student, BookingStatus.waitlisted)


def add_by_owner(
    db: Session, session: ClassSession, student_id: uuid.UUID, force: bool
) -> tuple[Booking, str | None]:
    """O dono ignora prazos e, se confirmar, também vagas e plano. Devolve o que foi ignorado."""
    student = lock_student(db, student_id)
    if session.status == SessionStatus.cancelled:
        raise AppError("CLASS_CANCELLED", "Esta aula foi cancelada.", 409)
    if not student.active:
        raise AppError("STUDENT_INACTIVE", "Este aluno está sem acesso.", 409)
    current = _current(db, session, student)
    if current and current.status != BookingStatus.waitlisted:
        raise AppError("ALREADY_BOOKED", "Este aluno já está na aula.", 409)
    refusal = _student_refusal(db, session, student)
    if not refusal and seats_taken(db, session.id) >= session.capacity:
        refusal = AppError("CLASS_FULL", "A aula está lotada.", 409)
    if refusal and not force:
        raise refusal
    if current:
        current.status, current.counts, current.promoted_at = BookingStatus.booked, True, now()
        db.flush()
    else:
        current = _seat(db, session, student, BookingStatus.booked)
    return current, refusal.code if refusal else None


def release(
    db: Session, booking: Booking, origin: CancelOrigin, *, late: bool = False, costs: bool = False
) -> None:
    booking.status = BookingStatus.late_cancelled if late else BookingStatus.cancelled
    booking.counts = costs
    booking.cancel_origin = origin
    db.flush()


def refill_after(db: Session, booking: Booking) -> None:
    """A vaga vai para a fila. O crédito devolvido pode liberar outra fila do mesmo aluno."""
    rules = get_rules(db)
    session = booking.session
    fill(db, session, rules)
    week = monday(session.day)
    others = db.scalars(
        select(ClassSession.id)
        .join(Booking, Booking.session_id == ClassSession.id)
        .where(
            Booking.student_id == booking.student_id,
            Booking.status == BookingStatus.waitlisted,
            ClassSession.id != session.id,
            ClassSession.day.between(week, week + timedelta(days=6)),
        )
        .order_by(ClassSession.starts_at)
    ).all()
    for other in others:
        fill(db, lock_session(db, other), rules)


def cancel_by_student(db: Session, booking_id: uuid.UUID, student_id: uuid.UUID) -> Booking:
    booking = lock_booking(db, booking_id)
    if booking.student_id != student_id:
        raise not_found("Reserva não encontrada.")
    if booking.status not in OPEN:
        raise AppError("ALREADY_CANCELLED", "Esta reserva não está mais ativa.", 409)
    if now() >= booking.session.starts_at:
        raise AppError("BOOKING_CLOSED", "Esta aula já começou.", 409)
    costs = cancel_costs(get_rules(db), booking.session, booking)
    release(db, booking, CancelOrigin.student, late=costs, costs=costs)
    refill_after(db, booking)
    return booking


def cancel_session(
    db: Session, session: ClassSession, reason: str, blocked_id: uuid.UUID | None = None
) -> int:
    """Cancela a aula, devolve o crédito a todos e avisa. A aula já vem travada."""
    session.status, session.reason, session.blocked_id = (
        SessionStatus.cancelled,
        reason,
        blocked_id,
    )
    bookings = db.scalars(
        select(Booking).where(Booking.session_id == session.id, Booking.status.in_(OPEN))
    ).all()
    for booking in bookings:
        release(db, booking, CancelOrigin.class_cancelled)
        notify(
            db,
            booking.student_id,
            f"A aula de {label(session.starts_at)} foi cancelada: {reason}. "
            "Ela não conta no seu limite.",
        )
    return len(bookings)


def release_future_bookings(db: Session, student_id: uuid.UUID) -> None:
    """Aluno desativado: libera as vagas dele e faz as filas andarem."""
    ids = db.scalars(
        select(Booking.id)
        .join(ClassSession, ClassSession.id == Booking.session_id)
        .where(
            Booking.student_id == student_id,
            Booking.status.in_(OPEN),
            ClassSession.starts_at > now(),
        )
        .order_by(ClassSession.starts_at)
    ).all()
    for booking_id in ids:
        booking = lock_booking(db, booking_id)
        if booking.status in OPEN:
            release(db, booking, CancelOrigin.box)
            fill(db, booking.session, get_rules(db))


# Grade


def generate(db: Session, templates: Iterable[ClassTemplate], first: date, last: date) -> None:
    """Cria as aulas que faltam. Em data bloqueada, a aula já nasce cancelada com o motivo."""
    blocked = {
        b.day: b
        for b in db.scalars(select(BlockedDate).where(BlockedDate.day.between(first, last)))
    }
    rows = []
    for template in templates:
        start = max(first, template.valid_from)
        end = min(last, template.valid_until or last)
        day = start + timedelta(days=(template.weekday - start.weekday()) % 7)
        while day <= end:
            starts_at, block = at(day, template.start_time), blocked.get(day)
            rows.append(
                {
                    "id": uuid.uuid4(),
                    "template_id": template.id,
                    "day": day,
                    "starts_at": starts_at,
                    "ends_at": starts_at + timedelta(minutes=template.duration_min),
                    "capacity": template.capacity,
                    "coach_id": template.coach_id,
                    "status": SessionStatus.cancelled if block else SessionStatus.scheduled,
                    "reason": block.reason if block else None,
                    "blocked_id": block.id if block else None,
                    "customized": False,
                }
            )
            day += timedelta(days=7)
    if rows:
        db.execute(insert(ClassSession).values(rows).on_conflict_do_nothing())


def ensure_sessions(db: Session) -> None:
    """Mantém a agenda criada algumas semanas à frente. Só escreve quando falta."""
    goal = today() + timedelta(days=HORIZON_DAYS)
    done = db.scalar(select(SiteSettings.generated_until))
    # A folga de uma semana evita escrever todo dia.
    if done and done >= goal - timedelta(days=6):
        return
    rules = get_rules(db, lock=True)
    first = max(today(), rules.generated_until or today())
    generate(db, db.scalars(select(ClassTemplate)), first, goal)
    rules.generated_until = goal
    db.commit()
