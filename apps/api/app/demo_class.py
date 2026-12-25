"""Turma fictícia: alunos, reservas, chamadas e resultados. Só para o banco local.

Pode rodar de novo: completa a semana atual e a próxima, e não mexe no que já existe.
"""

from datetime import date, time, timedelta
from random import Random

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.booking import SEATED, at, ensure_sessions, monday
from app.clock import now, today
from app.models import (
    Booking,
    BookingStatus,
    Category,
    ClassSession,
    Consent,
    ConsentKind,
    Membership,
    Plan,
    Profile,
    Result,
    ResultKind,
    Role,
    SessionStatus,
    Workout,
)
from app.routes.auth import DEMO_LOGINS, TERMS_VERSION

WOMEN = (
    "Amanda Beatriz Bruna Camila Carolina Daniela Eduarda Fernanda Gabriela Helena Isabela "
    "Jéssica Juliana Karina Larissa Letícia Lívia Luana Manuela Mariana Marina Melissa Natália "
    "Patrícia Paula Priscila Rafaela Renata Sabrina Sofia Tatiane Thaís Vanessa Vitória Yasmin"
).split()
MEN = (
    "André Antônio Bruno Caio Carlos Daniel Diego Eduardo Felipe Fábio Gabriel Gustavo Henrique "
    "Igor João Jorge José Leandro Leonardo Lucas Luís Marcelo Marcos Mateus Murilo Otávio Paulo "
    "Pedro Rafael Renan Ricardo Rodrigo Thiago Vinícius Wesley"
).split()
SURNAMES = (
    "Almeida Barbosa Cardoso Dias Esteves Ferraz Gomes Lopes Martins Nogueira Oliveira Prado "
    "Ramos Santana Teixeira Vieira Zanetti"
).split()

# Quantos alunos treinam sempre em cada horário. A turma das 18h de segunda, quarta e sexta
# passa das 12 vagas, para mostrar a lista de espera.
MON_WED_FRI = {18: 14, 6: 7, 19: 7, 17: 6, 16: 5, 7: 5, 8: 4, 5: 4}
TUE_THU = {18: 8, 6: 7, 19: 6, 17: 5, 16: 4, 7: 5, 8: 3, 5: 3}
SATURDAY = 9  # quantos da turma de terça e quinta também vão no sábado
AWAY = 3  # quantos pararam de vir, para o dono ver quem chamar de volta
WEEKS_BACK = 3
NO_ACCENT = str.maketrans("áâãéêíóôõúç", "aaaeeiooouc")


def demo_class(db: Session, password_hash: str) -> None:
    ensure_sessions(db)
    coach = db.scalar(select(Profile.id).where(Profile.email == DEMO_LOGINS[Role.coach]))
    plans = {p.weekly_limit: p for p in db.scalars(select(Plan).where(Plan.active))}
    if not coach or not {2, 3} <= plans.keys():
        return
    routines = _routines()
    for number, (days, hour) in enumerate(routines):
        limit = 3 if len(days) == 3 else 2
        student = _student(db, number, plans[limit], password_hash)
        away = number >= len(routines) - AWAY
        for week in range(-WEEKS_BACK, -1 if away else 2):
            for weekday in days:
                day = monday(today()) + timedelta(weeks=week, days=weekday)
                _book(db, student, day, time(7 if weekday == 5 else hour), coach)
    db.flush()


def _routines() -> list[tuple[tuple[int, ...], int]]:
    first = [((0, 2, 4), hour) for hour, people in MON_WED_FRI.items() for _ in range(people)]
    second = [((1, 3), hour) for hour, people in TUE_THU.items() for _ in range(people)]
    second[:SATURDAY] = [((*days, 5), hour) for days, hour in second[:SATURDAY]]
    return [*first, *second, *[((1, 3), 18)] * AWAY]


def _student(db: Session, number: int, plan: Plan, password_hash: str) -> Profile:
    woman = number % 2 == 0
    first = (WOMEN if woman else MEN)[number // 2 % 35]
    surname = SURNAMES[number * 5 % len(SURNAMES)]
    email = f"{first}.{surname}@example.com".lower().translate(NO_ACCENT)
    student = db.scalar(select(Profile).where(Profile.email == email))
    if not student:
        pro = number % 9 == 0
        if woman:
            category = Category.women_pro if pro else Category.women_open
        else:
            category = Category.men_pro if pro else Category.men_open
        student = Profile(
            name=f"{first} {surname}",
            email=email,
            phone=f"199000001{number:02}",
            role=Role.student,
            category=category,
            password_hash=password_hash,
            created_at=now() - timedelta(days=35 + number * 37 % 400),
        )
        db.add(student)
        db.flush()
        for kind in (ConsentKind.terms, ConsentKind.ranking):
            db.add(Consent(profile_id=student.id, kind=kind, text_version=TERMS_VERSION))
    _renew(db, student, plan, number)
    return student


def _renew(db: Session, student: Profile, plan: Plan, number: int) -> None:
    """Mantém um contrato valendo da primeira aula de exemplo até a próxima semana."""
    last = db.scalar(
        select(Membership.ends_on)
        .where(Membership.student_id == student.id)
        .order_by(Membership.ends_on.desc())
        .limit(1)
    )
    if last and last >= today() + timedelta(days=14):
        return
    start = monday(today()) - timedelta(weeks=WEEKS_BACK)
    if last:
        start = max(start, last + timedelta(days=1))
    db.add(
        Membership(
            student_id=student.id,
            plan_id=plan.id,
            starts_on=start,
            ends_on=today() + timedelta(days=15 + number % 14),
            weekly_limit=plan.weekly_limit,
            price_cents=plan.price_cents,
            paid_on=None if number % 13 == 5 else min(start + timedelta(days=number % 4), today()),
        )
    )


def _book(db: Session, student: Profile, day: date, hour: time, coach) -> None:
    starts_at = at(day, hour)
    ends_at = starts_at + timedelta(minutes=90 if day.weekday() == 5 else 60)
    over = ends_at <= now()
    session = db.scalar(
        select(ClassSession).where(ClassSession.starts_at == starts_at).order_by(ClassSession.id)
    )
    if not session:
        if not over:  # a grade não tem mais este horário
            return
        session = ClassSession(
            day=day, starts_at=starts_at, ends_at=ends_at, capacity=12, coach_id=coach
        )
        db.add(session)
        db.flush()
    if session.status == SessionStatus.cancelled:
        return

    chance = Random(f"{student.email} {day}")
    outcome = BookingStatus.no_show if chance.random() < 0.08 else BookingStatus.attended
    bookings = db.scalars(select(Booking).where(Booking.session_id == session.id)).all()
    booking = next((b for b in bookings if b.student_id == student.id), None)
    if booking:
        if not over or booking.status != BookingStatus.booked:
            return
        booking.status = outcome
    else:
        full = sum(b.status in SEATED for b in bookings) >= session.capacity
        if full and over:
            return
        status = BookingStatus.waitlisted if full else BookingStatus.booked
        db.add(
            Booking(
                session_id=session.id,
                student_id=student.id,
                status=outcome if over else status,
                counts=not full,
                queued_at=now() if full else None,
            )
        )
    db.flush()
    if over and outcome == BookingStatus.attended and chance.random() < 0.75:
        _result(db, student, day, chance)


def _result(db: Session, student: Profile, day: date, chance: Random) -> None:
    workout = db.scalar(select(Workout).where(Workout.day == day))
    if not workout or db.scalar(
        select(Result.id).where(Result.workout_id == workout.id, Result.student_id == student.id)
    ):
        return
    woman = student.category in (Category.women_open, Category.women_pro)
    value = {
        ResultKind.time: chance.randint(1560, 2280),
        ResultKind.reps: chance.randint(130, 240),
        ResultKind.load: chance.randrange(35, 70, 5) if woman else chance.randrange(60, 120, 5),
        ResultKind.none: None,
    }[workout.kind]
    db.add(
        Result(
            workout_id=workout.id,
            student_id=student.id,
            value=value,
            effort=chance.randint(6, 10),
            scaled=chance.random() < 0.15,
            category=student.category,
        )
    )
