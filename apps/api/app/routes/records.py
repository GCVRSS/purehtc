"""Tempos do aluno em cada estação da prova. Alimentam a previsão de tempo."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert

from app.clock import today
from app.errors import AppError, not_found
from app.models import Profile, Role, Station, StationResult
from app.race import predict
from app.schemas import PredictionOut, RecordOut, StationTimeIn, StationTimeOut
from app.security import Db, require

Student = Annotated[Profile, Depends(require(Role.student))]
router = APIRouter(prefix="/me/records", tags=["recordes"])


def records_of(db: Db, student_id: uuid.UUID) -> list[RecordOut]:
    """Só estações com tempo, na ordem da prova. O empate fica com o tempo mais antigo."""
    times = db.scalars(
        select(StationResult)
        .where(StationResult.student_id == student_id)
        .order_by(StationResult.day.desc(), StationResult.created_at.desc())
    ).all()
    out = []
    for station in Station:
        own = [t for t in times if t.station == station]
        if own:
            best = min(own, key=lambda t: (t.seconds, t.day))
            out.append(
                RecordOut(
                    station=station,
                    best=best.seconds,
                    best_day=best.day,
                    times=[StationTimeOut.model_validate(t) for t in own],
                )
            )
    return out


@router.get("")
def my_records(student: Student, db: Db) -> list[RecordOut]:
    return records_of(db, student.id)


@router.get("/prediction")
def prediction(student: Student, db: Db) -> PredictionOut:
    times = db.scalars(select(StationResult).where(StationResult.student_id == student.id)).all()
    return predict(list(times), student.category)


@router.post("", status_code=201)
def save_time(data: StationTimeIn, student: Student, db: Db) -> list[RecordOut]:
    if data.day > today():
        raise AppError("INVALID_INPUT", "A data não pode ser no futuro.", 422)
    # Mesma estação, dia e origem é correção do tempo, não um tempo novo.
    db.execute(
        insert(StationResult)
        .values(id=uuid.uuid4(), student_id=student.id, **data.model_dump())
        .on_conflict_do_update(constraint="uq_station_results_day", set_={"seconds": data.seconds})
    )
    db.commit()
    return records_of(db, student.id)


@router.delete("/{time_id}", status_code=204)
def delete_time(time_id: uuid.UUID, student: Student, db: Db) -> None:
    time = db.get(StationResult, time_id)
    if not time or time.student_id != student.id:
        raise not_found("Tempo não encontrado.")
    db.delete(time)
    db.commit()
