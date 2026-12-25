"""Agenda do aluno."""

import uuid
from datetime import date, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy import and_, func, select
from sqlalchemy.orm import joinedload

from app import booking as rules_of
from app.booking import SEATED, monday, retry_deadlock
from app.clock import now, today
from app.models import (
    Booking,
    BookingStatus,
    ClassSession,
    Notification,
    Profile,
    Result,
    Role,
    Workout,
)
from app.schemas import (
    BookIn,
    BookingOut,
    DoneOut,
    HistoryOut,
    NotificationOut,
    OwnBookingOut,
    OwnResultOut,
    PastClassOut,
    StudentClassOut,
    WeekOut,
)
from app.security import Db, require

router = APIRouter(prefix="/me", tags=["agenda do aluno"])
Student = Annotated[Profile, Depends(require(Role.student))]


def class_fields(session: ClassSession, bookings: list[Booking]) -> dict:
    return {
        "id": session.id,
        "day": session.day,
        "starts_at": session.starts_at,
        "ends_at": session.ends_at,
        "coach_name": session.coach.name if session.coach else None,
        "capacity": session.capacity,
        "booked": sum(b.status in SEATED for b in bookings),
        "waiting": sum(b.status == BookingStatus.waitlisted for b in bookings),
        "status": session.status,
        "reason": session.reason,
    }


def bookings_by_session(db: Db, sessions: list[ClassSession]) -> dict[uuid.UUID, list[Booking]]:
    grouped: dict[uuid.UUID, list[Booking]] = {s.id: [] for s in sessions}
    active = (*SEATED, BookingStatus.waitlisted)
    query = select(Booking).where(Booking.session_id.in_(grouped), Booking.status.in_(active))
    for booking in db.scalars(query.order_by(Booking.queued_at, Booking.id)):
        grouped[booking.session_id].append(booking)
    return grouped


def position_of(booking: Booking, bookings: list[Booking]) -> int | None:
    waiting = [b.id for b in bookings if b.status == BookingStatus.waitlisted]
    return waiting.index(booking.id) + 1 if booking.id in waiting else None


def _view(db: Db, student: Profile, sessions: list[ClassSession]) -> list[StudentClassOut]:
    if not sessions:
        return []
    rules = rules_of.get_rules(db)
    grouped = bookings_by_session(db, sessions)
    memberships = rules_of.memberships_of(db, student.id)
    days = [s.day for s in sessions]
    used = rules_of.used_by_week(db, student.id, min(days), max(days))
    spent = {m.id: rules_of.spent_on(db, m) for m in memberships}
    out = []
    for session in sessions:
        bookings = grouped[session.id]
        fields = class_fields(session, bookings)
        own = next((b for b in bookings if b.student_id == student.id), None)
        action = refusal = None
        if not own:
            membership = rules_of.membership_on(memberships, session.day)
            refusal = rules_of.timing_refusal(rules, session) or rules_of.plan_refusal(
                membership, used[monday(session.day)], spent[membership.id] if membership else 0
            )
            if not refusal:
                action = "book" if fields["booked"] < session.capacity else "wait"
        out.append(
            StudentClassOut(
                **fields,
                booking=own
                and OwnBookingOut(
                    id=own.id,
                    status=own.status,
                    position=position_of(own, bookings),
                    cancel_costs=rules_of.cancel_costs(rules, session, own),
                ),
                action=action,
                blocked_code=refusal and refusal.code,
                blocked_reason=refusal and refusal.message,
            )
        )
    return out


def _week(db: Db, student: Profile, start: date, classes: list[StudentClassOut]) -> WeekOut:
    end = start + timedelta(days=6)
    memberships = rules_of.memberships_of(db, student.id)
    # Na semana em que o plano muda, vale o de hoje; fora dela, o do último dia coberto.
    days = [min(max(today(), start), end), end, start]
    membership = next(filter(None, (rules_of.membership_on(memberships, d) for d in days)), None)
    return WeekOut(
        week_start=start,
        limit=membership.weekly_limit if membership else 0,
        used=rules_of.used_by_week(db, student.id, start, end)[start],
        classes=classes,
    )


@router.get("/schedule")
def schedule(student: Student, db: Db, week: date | None = None) -> WeekOut:
    rules_of.ensure_sessions(db)
    start = monday(week or today())
    sessions = db.scalars(
        select(ClassSession)
        .options(joinedload(ClassSession.coach))
        .where(ClassSession.day.between(start, start + timedelta(days=6)))
        .order_by(ClassSession.starts_at)
    ).all()
    return _week(db, student, start, _view(db, student, list(sessions)))


@router.get("/bookings")
def my_bookings(student: Student, db: Db) -> WeekOut:
    """Próximas aulas e o saldo da semana atual."""
    sessions = db.scalars(
        select(ClassSession)
        .join(Booking, Booking.session_id == ClassSession.id)
        .options(joinedload(ClassSession.coach))
        .where(
            Booking.student_id == student.id,
            Booking.status.in_((*SEATED, BookingStatus.waitlisted)),
            ClassSession.ends_at > now(),
        )
        .order_by(ClassSession.starts_at)
    ).all()
    return _week(db, student, monday(today()), _view(db, student, list(sessions)))


@router.post("/bookings", status_code=201)
@retry_deadlock
def create_booking(data: BookIn, student: Student, db: Db) -> BookingOut:
    booking = rules_of.book(db, data.session_id, student.id, data.accept_waitlist)
    queue = [b.id for b in rules_of.waiting_list(db, booking.session_id)]
    db.commit()
    return BookingOut(
        id=booking.id,
        status=booking.status,
        counts=booking.counts,
        position=queue.index(booking.id) + 1 if booking.id in queue else None,
    )


@router.delete("/bookings/{booking_id}")
@retry_deadlock
def cancel_booking(booking_id: uuid.UUID, student: Student, db: Db) -> BookingOut:
    booking = rules_of.cancel_by_student(db, booking_id, student.id)
    db.commit()
    return BookingOut(id=booking.id, status=booking.status, counts=booking.counts)


def history_of(db: Db, student_id: uuid.UUID) -> HistoryOut:
    """Aulas que já terminaram. Cancelar no prazo não deixa registro aqui."""
    kept = (*SEATED, BookingStatus.late_cancelled)
    past = (Booking.student_id == student_id, ClassSession.ends_at <= now())
    totals = dict(
        db.execute(
            select(Booking.status, func.count())
            .join(ClassSession, ClassSession.id == Booking.session_id)
            .where(*past)
            .group_by(Booking.status)
        ).all()
    )
    this_month = db.scalar(
        select(func.count())
        .select_from(Booking)
        .join(ClassSession, ClassSession.id == Booking.session_id)
        .where(
            *past,
            Booking.status == BookingStatus.attended,
            ClassSession.day >= today().replace(day=1),
        )
    )
    recent = db.scalars(
        select(Booking)
        .join(ClassSession, ClassSession.id == Booking.session_id)
        .options(joinedload(Booking.session).joinedload(ClassSession.coach))
        .where(*past, Booking.status.in_(kept))
        .order_by(ClassSession.starts_at.desc())
        .limit(100)
    ).all()
    done = {
        workout.day: DoneOut(
            title=workout.title,
            kind=workout.kind,
            result=OwnResultOut.model_validate(result) if result else None,
        )
        for workout, result in db.execute(
            select(Workout, Result)
            .outerjoin(
                Result, and_(Result.workout_id == Workout.id, Result.student_id == student_id)
            )
            .where(Workout.day.in_({b.session.day for b in recent}), Workout.publish_at <= now())
        )
    }
    return HistoryOut(
        attended=totals.get(BookingStatus.attended, 0),
        this_month=this_month,
        missed=totals.get(BookingStatus.no_show, 0),
        classes=[
            PastClassOut(
                session_id=b.session_id,
                day=b.session.day,
                starts_at=b.session.starts_at,
                coach_name=b.session.coach.name if b.session.coach else None,
                status=b.status,
                workout=done.get(b.session.day),
            )
            for b in recent
        ],
    )


@router.get("/history")
def my_history(student: Student, db: Db) -> HistoryOut:
    return history_of(db, student.id)


@router.get("/notifications")
def notifications(student: Student, db: Db) -> list[NotificationOut]:
    unread = db.scalars(
        select(Notification)
        .where(Notification.profile_id == student.id, Notification.read_at.is_(None))
        .order_by(Notification.created_at.desc())
        .limit(20)
    )
    return [NotificationOut.model_validate(n) for n in unread]


@router.post("/notifications/{notification_id}/read", status_code=204)
def read_notification(notification_id: uuid.UUID, student: Student, db: Db) -> None:
    note = db.scalar(
        select(Notification).where(
            Notification.id == notification_id, Notification.profile_id == student.id
        )
    )
    if not note:
        raise rules_of.not_found()
    note.read_at = note.read_at or func.now()
    db.commit()
