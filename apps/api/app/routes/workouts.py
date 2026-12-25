"""Treino do dia, resultados e ranking."""

import uuid
from collections import defaultdict
from datetime import date, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import joinedload

from app.booking import monday
from app.clock import BOX_TZ, now, today
from app.errors import AppError, not_found
from app.models import (
    Booking,
    BookingStatus,
    ClassSession,
    Consent,
    ConsentKind,
    Profile,
    Result,
    ResultKind,
    Role,
    Workout,
)
from app.routes.agenda import StaffUser
from app.schemas import (
    CopiedOut,
    CopyDayIn,
    CopyWeekIn,
    OwnResultOut,
    RankingOut,
    ResultIn,
    StaffResultOut,
    StaffWorkoutOut,
    WorkoutIn,
    WorkoutOut,
    WorkoutPageOut,
)
from app.security import Db, audit, require

Student = Annotated[Profile, Depends(require(Role.student))]
router = APIRouter(tags=["treinos"])

# Maior valor aceito: 10 horas, 100 mil repetições, 1.000 kg.
LIMITS = {ResultKind.time: 36_000, ResultKind.reps: 100_000, ResultKind.load: 1_000}


def _best_first(workout: Workout, result: Result) -> tuple:
    """Quem fez sem adaptar vem antes. Tempo: menor ganha. Repetições e carga: maior ganha."""
    value = result.value or 0
    return result.scaled, value if workout.kind == ResultKind.time else -value


# Aluno


def _short(name: str) -> str:
    first, *rest = name.split()
    return f"{first} {rest[-1][0]}." if rest and rest[-1][0].isalpha() else first


def _ranking(workout: Workout, results: list[Result], student: Profile) -> list[RankingOut]:
    groups = defaultdict(list)
    for result in results:
        if category := result.category or result.student.category:
            groups[category].append(result)
    rows = []
    for category, group in groups.items():
        group.sort(key=lambda r: _best_first(workout, r))
        keys = [_best_first(workout, r) for r in group]
        rows += [
            RankingOut(
                category=category,
                position=keys.index(key) + 1,  # empate divide a posição
                name=_short(result.student.name),
                value=result.value,
                scaled=result.scaled,
                mine=result.student_id == student.id,
            )
            for result, key in zip(group, keys, strict=True)
        ]
    return rows


def _trained_days(db: Db, student: Profile, first: date, last: date) -> set[date]:
    """Dias com aula já iniciada. Falta marcada pelo professor não conta."""
    return set(
        db.scalars(
            select(ClassSession.day)
            .join(Booking, Booking.session_id == ClassSession.id)
            .where(
                Booking.student_id == student.id,
                Booking.status.in_((BookingStatus.booked, BookingStatus.attended)),
                ClassSession.starts_at <= now(),
                ClassSession.day.between(first, last),
            )
        )
    )


@router.get("/me/workouts")
def my_workouts(student: Student, db: Db, week: date | None = None) -> list[WorkoutOut]:
    first = monday(week or today())
    last = first + timedelta(days=6)
    workouts = db.scalars(
        select(Workout)
        .where(Workout.day.between(first, last), Workout.publish_at <= now())
        .order_by(Workout.day)
    ).all()
    trained = _trained_days(db, student, first, last)
    in_ranking = select(Consent.profile_id).where(
        Consent.kind == ConsentKind.ranking, Consent.revoked_at.is_(None)
    )
    ranked = defaultdict(list)
    for result in db.scalars(
        select(Result)
        .join(Result.student)
        .options(joinedload(Result.student))
        .where(
            Result.workout_id.in_([w.id for w in workouts]),
            Result.value.is_not(None),
            Profile.active,
            Profile.id.in_(in_ranking),
        )
    ):
        ranked[result.workout_id].append(result)
    mine = {
        r.workout_id: r
        for r in db.scalars(
            select(Result).where(
                Result.student_id == student.id,
                Result.workout_id.in_([w.id for w in workouts]),
            )
        )
    }
    return [
        WorkoutOut(
            id=w.id,
            day=w.day,
            title=w.title,
            kind=w.kind,
            notes=w.notes,
            blocks=w.blocks,
            can_log=w.day in trained,
            result=OwnResultOut.model_validate(mine[w.id]) if w.id in mine else None,
            ranking=_ranking(w, ranked[w.id], student),
        )
        for w in workouts
    ]


def _published(db: Db, workout_id: uuid.UUID) -> Workout:
    # Trava o treino: o tipo de resultado não muda enquanto alguém registra.
    workout = db.get(Workout, workout_id, with_for_update=True)
    if not workout or not workout.publish_at or workout.publish_at > now():
        raise not_found("Treino não encontrado.")
    return workout


@router.put("/me/workouts/{workout_id}/result")
def save_result(workout_id: uuid.UUID, data: ResultIn, student: Student, db: Db) -> OwnResultOut:
    workout = _published(db, workout_id)
    if not _trained_days(db, student, workout.day, workout.day):
        raise AppError("NOT_IN_CLASS", "O resultado abre quando a sua aula deste dia começar.", 409)
    if workout.kind == ResultKind.none:
        data.value = None
    else:
        value = data.value or 0
        whole = workout.kind == ResultKind.load or value == int(value)
        if not whole or not 0 < value <= LIMITS[workout.kind]:
            raise AppError("INVALID_RESULT", "Confira o resultado informado.", 422)
    result = db.scalar(
        select(Result).where(Result.workout_id == workout.id, Result.student_id == student.id)
    )
    if not result:
        # A categoria é a do dia: mudar o perfil depois não mexe no ranking antigo.
        result = Result(workout_id=workout.id, student_id=student.id, category=student.category)
        db.add(result)
    for field, value in data.model_dump().items():
        setattr(result, field, value)
    db.commit()
    return OwnResultOut.model_validate(result)


@router.delete("/me/workouts/{workout_id}/result", status_code=204)
def delete_result(workout_id: uuid.UUID, student: Student, db: Db) -> None:
    result = db.scalar(
        select(Result).where(Result.workout_id == workout_id, Result.student_id == student.id)
    )
    if result:
        db.delete(result)
        db.commit()


# Professor e dono


def _staff_out(workout: Workout, results: int) -> StaffWorkoutOut:
    publish_at = workout.publish_at
    status = "draft" if not publish_at else "published" if publish_at <= now() else "scheduled"
    return StaffWorkoutOut(
        id=workout.id,
        day=workout.day,
        title=workout.title,
        kind=workout.kind,
        notes=workout.notes,
        blocks=workout.blocks,
        status=status,
        publish_at=publish_at,
        results=results,
    )


def _find(db: Db, workout_id: uuid.UUID, lock: bool = False) -> Workout:
    workout = db.get(Workout, workout_id, with_for_update=lock)
    if not workout:
        raise not_found("Treino não encontrado.")
    return workout


def _count(db: Db, workout: Workout) -> int:
    return db.scalar(
        select(func.count()).select_from(Result).where(Result.workout_id == workout.id)
    )


def _flush(db: Db) -> None:
    try:
        db.flush()
    except IntegrityError:
        raise AppError("DAY_TAKEN", "Já existe um treino neste dia.", 409) from None


def _fill(workout: Workout, data: WorkoutIn) -> None:
    workout.day = data.day
    workout.title = data.title
    workout.kind = data.kind
    workout.notes = data.notes
    workout.blocks = [block.model_dump(mode="json") for block in data.blocks]
    if data.status == "draft":
        workout.publish_at = None
    elif data.status == "scheduled":
        if not data.publish_at:
            raise AppError("INVALID_INPUT", "Escolha quando o treino será publicado.", 422)
        workout.publish_at = data.publish_at.replace(tzinfo=BOX_TZ)
    elif not workout.publish_at or workout.publish_at > now():
        workout.publish_at = now()


@router.get("/admin/workouts")
def list_workouts(user: StaffUser, db: Db, week: date | None = None) -> list[StaffWorkoutOut]:
    first = monday(week or today())
    rows = db.execute(
        select(Workout, func.count(Result.id))
        .outerjoin(Result, Result.workout_id == Workout.id)
        .where(Workout.day.between(first, first + timedelta(days=6)))
        .group_by(Workout.id)
        .order_by(Workout.day)
    )
    return [_staff_out(workout, count) for workout, count in rows]


@router.post("/admin/workouts", status_code=201)
def create_workout(data: WorkoutIn, user: StaffUser, db: Db) -> StaffWorkoutOut:
    workout = Workout()
    _fill(workout, data)
    db.add(workout)
    _flush(db)
    audit(db, user, "workout.created", "workout", workout.id)
    db.commit()
    return _staff_out(workout, 0)


@router.post("/admin/workouts/copy-week")
def copy_week(data: CopyWeekIn, user: StaffUser, db: Db) -> CopiedOut:
    """As cópias entram como rascunho. Dia que já tem treino fica como está."""
    source, target = monday(data.source), monday(data.target)
    if source == target:
        raise AppError("SAME_WEEK", "Escolha outra semana.", 422)
    taken = set(
        db.scalars(
            select(Workout.day).where(Workout.day.between(target, target + timedelta(days=6)))
        )
    )
    copied = skipped = 0
    for workout in db.scalars(
        select(Workout).where(Workout.day.between(source, source + timedelta(days=6)))
    ).all():
        day = target + (workout.day - source)
        if day in taken:
            skipped += 1
            continue
        db.add(_copy(workout, day))
        copied += 1
    _flush(db)
    audit(db, user, "workout.week_copied", "workout", None, after={"target": str(target)})
    db.commit()
    return CopiedOut(copied=copied, skipped=skipped)


def _copy(workout: Workout, day: date) -> Workout:
    return Workout(
        day=day,
        title=workout.title,
        kind=workout.kind,
        notes=workout.notes,
        blocks=workout.blocks,
    )


@router.get("/admin/workouts/{workout_id}")
def read_workout(workout_id: uuid.UUID, user: StaffUser, db: Db) -> WorkoutPageOut:
    workout = _find(db, workout_id)
    results = list(
        db.scalars(
            select(Result)
            .options(joinedload(Result.student))
            .where(Result.workout_id == workout.id)
        )
    )
    results.sort(key=lambda r: _best_first(workout, r))
    return WorkoutPageOut(
        **_staff_out(workout, len(results)).model_dump(),
        entries=[
            StaffResultOut(
                student_id=r.student_id,
                name=r.student.name,
                category=r.category or r.student.category,
                **OwnResultOut.model_validate(r).model_dump(),
            )
            for r in results
        ],
    )


@router.put("/admin/workouts/{workout_id}")
def update_workout(
    workout_id: uuid.UUID, data: WorkoutIn, user: StaffUser, db: Db
) -> StaffWorkoutOut:
    workout = _find(db, workout_id, lock=True)
    before = (workout.day, workout.kind)
    results = _count(db, workout)
    _fill(workout, data)
    visible = workout.publish_at and workout.publish_at <= now()
    if results and (not visible or before != (workout.day, workout.kind)):
        raise AppError(
            "HAS_RESULTS",
            "Alunos já registraram resultado. O dia, o tipo de resultado e a publicação "
            "não mudam mais.",
            409,
        )
    _flush(db)
    audit(db, user, "workout.updated", "workout", workout.id)
    db.commit()
    return _staff_out(workout, results)


@router.post("/admin/workouts/{workout_id}/copy", status_code=201)
def copy_workout(
    workout_id: uuid.UUID, data: CopyDayIn, user: StaffUser, db: Db
) -> StaffWorkoutOut:
    copy = _copy(_find(db, workout_id), data.day)
    db.add(copy)
    _flush(db)
    audit(db, user, "workout.created", "workout", copy.id)
    db.commit()
    return _staff_out(copy, 0)


@router.delete("/admin/workouts/{workout_id}", status_code=204)
def delete_workout(workout_id: uuid.UUID, user: StaffUser, db: Db) -> None:
    workout = _find(db, workout_id, lock=True)
    if _count(db, workout):
        raise AppError(
            "HAS_RESULTS", "Alunos já registraram resultado neste treino. Ele não pode sair.", 409
        )
    audit(db, user, "workout.deleted", "workout", workout.id, before={"title": workout.title})
    db.delete(workout)
    db.commit()
