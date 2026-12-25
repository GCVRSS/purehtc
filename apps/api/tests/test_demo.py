from datetime import time, timedelta

from sqlalchemy import func, select

from app.booking import SEATED, at, monday
from app.cli import seed
from app.clock import now, today
from app.models import Booking, BookingStatus, ClassSession, Membership, Profile, Result, Role


def counts(db):
    return [
        db.scalar(select(func.count()).select_from(table))
        for table in (Profile, Membership, ClassSession, Booking, Result)
    ]


def test_sample_class_respects_the_rules_and_can_run_again(db):
    seed()
    first = counts(db)
    seed()
    db.expire_all()
    assert counts(db) == first
    assert first[0] > 60

    seated = (
        select(ClassSession.id, func.count(Booking.id))
        .join(Booking, Booking.session_id == ClassSession.id)
        .where(Booking.status.in_(SEATED))
        .group_by(ClassSession.id, ClassSession.capacity)
        .having(func.count(Booking.id) > ClassSession.capacity)
    )
    assert db.execute(seated).all() == []

    week = func.date_trunc("week", ClassSession.day)
    over_limit = (
        select(Booking.student_id)
        .join(ClassSession, ClassSession.id == Booking.session_id)
        .where(Booking.counts)
        .group_by(Booking.student_id, week)
        .having(func.count() > 3)
    )
    assert db.execute(over_limit).all() == []

    not_yet = (
        select(Booking.id)
        .join(ClassSession)
        .where(
            ClassSession.starts_at > now(),
            Booking.status.in_((BookingStatus.attended, BookingStatus.no_show)),
        )
    )
    assert db.execute(not_yet).all() == []

    # A segunda-feira que vem, às 18h, está lotada e com fila.
    day = monday(today()) + timedelta(days=7)
    full = db.scalar(select(ClassSession).where(ClassSession.starts_at == at(day, time(18))))
    statuses = db.scalars(select(Booking.status).where(Booking.session_id == full.id)).all()
    assert statuses.count(BookingStatus.booked) == full.capacity
    assert BookingStatus.waitlisted in statuses
    assert db.scalar(select(func.count()).where(Profile.role == Role.coach)) == 1
