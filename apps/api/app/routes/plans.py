"""Planos, contratos e pagamentos. Só o dono."""

import uuid
from datetime import timedelta

from fastapi import APIRouter, Depends
from sqlalchemy import delete, func, select, update
from sqlalchemy.exc import IntegrityError

from app.booking import lock_student, notify
from app.clock import today
from app.errors import AppError, not_found
from app.models import Lead, LeadStatus, Membership, Plan, Role
from app.routes.admin import person_out
from app.routes.auth import start_membership
from app.routes.me import current_membership
from app.routes.public import TRIAL_PLAN
from app.schemas import (
    AdminPlanOut,
    ContractIn,
    ContractOut,
    PersonOut,
    PlanChoiceIn,
    PlanIn,
)
from app.security import AdminUser, Db, audit, require

router = APIRouter(prefix="/admin", tags=["planos"], dependencies=[Depends(require(Role.admin))])


def _flush(db: Db, code: str, message: str) -> None:
    try:
        db.flush()
    except IntegrityError:
        raise AppError(code, message, 409) from None


# Planos


@router.get("/plans")
def list_plans(db: Db) -> list[AdminPlanOut]:
    in_force = (
        select(Membership.plan_id, func.count().label("students"))
        .where(Membership.starts_on <= today(), Membership.ends_on >= today())
        .group_by(Membership.plan_id)
        .subquery()
    )
    rows = db.execute(
        select(Plan, func.coalesce(in_force.c.students, 0))
        .outerjoin(in_force, in_force.c.plan_id == Plan.id)
        .where(Plan.name != TRIAL_PLAN)
        .order_by(Plan.active.desc(), Plan.price_cents)
    )
    return [_plan_out(plan, students) for plan, students in rows]


def _plan_out(plan: Plan, students: int) -> AdminPlanOut:
    return AdminPlanOut(
        id=plan.id,
        name=plan.name,
        weekly_limit=plan.weekly_limit,
        price_cents=plan.price_cents,
        active=plan.active,
        show_on_site=plan.show_on_site,
        students=students,
    )


def _save_plan(db: Db, admin: AdminUser, plan: Plan, data: PlanIn, action: str) -> None:
    if data.name.casefold() == TRIAL_PLAN.casefold():
        raise AppError("PLAN_NAME_TAKEN", "Já existe um plano com este nome.", 409)
    before = plan.id and {"name": plan.name, "price_cents": plan.price_cents}
    for field, value in data.model_dump().items():
        setattr(plan, field, value)
    db.add(plan)
    _flush(db, "PLAN_NAME_TAKEN", "Já existe um plano com este nome.")
    audit(db, admin, action, "plan", plan.id, before or None, data.model_dump())
    db.commit()


@router.post("/plans", status_code=201)
def create_plan(data: PlanIn, admin: AdminUser, db: Db) -> AdminPlanOut:
    plan = Plan()
    _save_plan(db, admin, plan, data, "plan.created")
    return _plan_out(plan, 0)


@router.put("/plans/{plan_id}")
def update_plan(plan_id: uuid.UUID, data: PlanIn, admin: AdminUser, db: Db) -> AdminPlanOut:
    """Vale para novos contratos. Quem já contratou mantém preço e limite até o fim."""
    plan = db.get(Plan, plan_id, with_for_update=True)
    if not plan or plan.name == TRIAL_PLAN:
        raise not_found("Plano não encontrado.")
    _save_plan(db, admin, plan, data, "plan.updated")
    return next(p for p in list_plans(db) if p.id == plan_id)


# Contratos


def _contract_out(contract: Membership) -> ContractOut:
    return ContractOut(
        id=contract.id,
        plan_name=contract.plan.name,
        starts_on=contract.starts_on,
        ends_on=contract.ends_on,
        price_cents=contract.price_cents,
        paid_on=contract.paid_on,
        trial=contract.class_limit is not None,
    )


@router.get("/people/{person_id}/contracts")
def list_contracts(person_id: uuid.UUID, db: Db) -> list[ContractOut]:
    contracts = db.scalars(
        select(Membership)
        .where(Membership.student_id == person_id)
        .order_by(Membership.starts_on.desc())
    )
    return [_contract_out(c) for c in contracts]


@router.post("/people/{person_id}/plan")
def activate_plan(person_id: uuid.UUID, data: PlanChoiceIn, admin: AdminUser, db: Db) -> PersonOut:
    """Dá um plano a quem está sem, ou renova: o novo período começa quando o atual acaba."""
    student = lock_student(db, person_id)
    plan = db.get(Plan, data.plan_id)
    if not plan or not plan.active:
        raise AppError("PLAN_REQUIRED", "Escolha o plano do aluno.", 422)
    current = current_membership(student)
    in_force = current and current.ends_on >= today() and not current.class_limit
    if any(m.starts_on > today() for m in student.memberships):
        raise AppError("HAS_RENEWAL", "Este aluno já tem o próximo período marcado.", 409)
    if in_force and not data.renew:
        raise AppError("HAS_PLAN", "Este aluno já tem um plano em vigor.", 409)
    # O contrato experimental dá lugar ao plano. As aulas dele ficam no histórico.
    db.execute(
        delete(Membership).where(
            Membership.student_id == student.id,
            Membership.class_limit.is_not(None),
            Membership.ends_on >= today(),
        )
    )
    starts_on = current.ends_on + timedelta(days=1) if in_force else today()
    start_membership(db, student, plan, starts_on)
    if student.phone:
        db.execute(
            update(Lead).where(Lead.whatsapp == student.phone).values(status=LeadStatus.enrolled)
        )
    audit(
        db,
        admin,
        "membership.started",
        "profile",
        student.id,
        after={"plan": plan.name, "starts_on": str(starts_on)},
    )
    notify(
        db,
        student.id,
        f"Seu plano {plan.name} foi renovado."
        if in_force
        else f"Seu plano {plan.name} está ativo. Bora agendar.",
    )
    db.commit()
    db.expire(student)
    return person_out(student)


def _find_contract(db: Db, contract_id: uuid.UUID) -> Membership:
    contract = db.get(Membership, contract_id, with_for_update=True)
    if not contract:
        raise not_found("Contrato não encontrado.")
    return contract


@router.patch("/contracts/{contract_id}")
def update_contract(
    contract_id: uuid.UUID, data: ContractIn, admin: AdminUser, db: Db
) -> ContractOut:
    contract = _find_contract(db, contract_id)
    before = {"ends_on": str(contract.ends_on), "paid_on": str(contract.paid_on)}
    if data.ends_on:
        if data.ends_on < contract.starts_on:
            raise AppError("INVALID_INPUT", "O fim não pode ser antes do início.", 422)
        contract.ends_on = data.ends_on
    if data.paid is not None and bool(contract.paid_on) != data.paid:
        contract.paid_on = today() if data.paid else None
    _flush(db, "CONTRACT_OVERLAP", "Essa data invade o próximo período do aluno.")
    audit(
        db,
        admin,
        "membership.updated",
        "membership",
        contract.id,
        before,
        {"ends_on": str(contract.ends_on), "paid_on": str(contract.paid_on)},
    )
    db.commit()
    return _contract_out(contract)


@router.delete("/contracts/{contract_id}", status_code=204)
def delete_contract(contract_id: uuid.UUID, admin: AdminUser, db: Db) -> None:
    """Desfaz uma renovação que ainda não começou."""
    contract = _find_contract(db, contract_id)
    if contract.starts_on <= today():
        raise AppError("CONTRACT_STARTED", "Este período já começou. Mude a data de fim.", 409)
    if contract.paid_on:
        raise AppError("CONTRACT_PAID", "Desmarque o pagamento antes de desfazer.", 409)
    audit(
        db,
        admin,
        "membership.deleted",
        "profile",
        contract.student_id,
        before={"plan": contract.plan.name, "starts_on": str(contract.starts_on)},
    )
    db.delete(contract)
    db.commit()
