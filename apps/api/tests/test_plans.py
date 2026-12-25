from datetime import time, timedelta

import pytest
from sqlalchemy import select

from app.booking import at
from app.clock import now, today
from app.models import Booking, BookingStatus, ClassSession, Membership, Plan, Profile, Role
from tests.test_booking import code, student  # noqa: F401


@pytest.fixture
def admin(login):
    return login(Role.admin)


def plan_body(**changes):
    return {"name": "Livre", "weekly_limit": None, "price_cents": 30000} | changes


def test_owner_edits_plans_and_old_contracts_stay(client, admin, student, db):  # noqa: F811
    who = student()
    created = client.post("admin/plans", json=plan_body(), headers=admin).json()
    assert (created["weekly_limit"], created["students"]) == (None, 0)
    assert len(client.get("public/site").json()["plans"]) == 4
    assert code(client.post("admin/plans", json=plan_body(), headers=admin)) == "PLAN_NAME_TAKEN"
    for bad in ({"price_cents": -1}, {"weekly_limit": 0}, {"name": ""}):
        assert client.post("admin/plans", json=plan_body(**bad), headers=admin).status_code == 422

    contract = db.scalar(select(Membership).where(Membership.student_id == who[1]))
    contract.price_cents = 12000
    db.commit()
    url = f"admin/plans/{contract.plan_id}"
    saved = client.put(
        url, json=plan_body(name="Novo", price_cents=99900, active=False), headers=admin
    ).json()
    assert (saved["price_cents"], saved["students"]) == (99900, 1)
    db.refresh(contract)
    assert contract.price_cents == 12000
    # Fora de venda: some do site e não dá para contratar.
    assert "Novo" not in [p["name"] for p in client.get("public/site").json()["plans"]]
    choice = {"plan_id": str(contract.plan_id), "renew": True}
    refused = client.post(f"admin/people/{who[1]}/plan", json=choice, headers=admin)
    assert code(refused) == "PLAN_REQUIRED"


def test_renewal_starts_when_the_current_period_ends(client, admin, student, db):  # noqa: F811
    who = student(days=3)
    plan = db.scalar(select(Plan).where(Plan.weekly_limit == 2))
    url, body = f"admin/people/{who[1]}/plan", {"plan_id": str(plan.id)}
    assert [p["name"] for p in client.get("admin/overview", headers=admin).json()["expiring"]]
    assert code(client.post(url, json=body, headers=admin)) == "HAS_PLAN"
    body["renew"] = True
    assert client.post(url, json=body, headers=admin).status_code == 200
    # Dois toques não criam dois períodos.
    assert code(client.post(url, json=body, headers=admin)) == "HAS_RENEWAL"
    assert client.get("admin/overview", headers=admin).json()["expiring"] == []
    contracts_url = f"admin/people/{who[1]}/contracts"
    following, current = client.get(contracts_url, headers=admin).json()
    assert following["starts_on"] == str(today() + timedelta(days=4))

    def change(contract, **body):
        return client.patch(f"admin/contracts/{contract['id']}", json=body, headers=admin)

    assert code(change(current, ends_on=str(today() + timedelta(days=5)))) == "CONTRACT_OVERLAP"
    assert change(current, ends_on="2000-01-01").status_code == 422
    assert change(current, ends_on=str(today())).json()["ends_on"] == str(today())

    change(following, paid=True)
    remove = f"admin/contracts/{following['id']}"
    assert code(client.delete(remove, headers=admin)) == "CONTRACT_PAID"
    change(following, paid=False)
    assert client.delete(remove, headers=admin).status_code == 204
    started = client.delete(f"admin/contracts/{current['id']}", headers=admin)
    assert code(started) == "CONTRACT_STARTED"


def test_payment_is_marked_by_the_owner(client, admin, student, db):  # noqa: F811
    who = student()
    contract = db.scalar(select(Membership).where(Membership.student_id == who[1]))
    contract.price_cents = 22000
    db.commit()

    def unpaid():
        return len(client.get("admin/overview", headers=admin).json()["unpaid"])

    assert unpaid() == 1
    url = f"admin/contracts/{contract.id}"
    assert client.patch(url, json={"paid": True}, headers=admin).json()["paid_on"] == str(today())
    assert unpaid() == 0
    client.patch(url, json={"paid": False}, headers=admin)
    assert unpaid() == 1


def test_overview_lists_who_disappeared(client, admin, student, db):  # noqa: F811
    old = now() - timedelta(days=40)
    # nome: (há quantos dias foi a última aula, presença)
    cases = {
        "sumiu": (9, BookingStatus.attended),
        "veio": (2, BookingStatus.attended),
        "semchamada": (2, BookingStatus.booked),
        "faltou": (2, BookingStatus.no_show),
        "nunca": None,
        "novo": None,
    }
    for name, case in cases.items():
        who = student(name)
        person = db.get(Profile, who[1])
        person.name = name
        if name != "novo":
            person.created_at = old
        if case:
            days, status = case
            starts_at = at(today() - timedelta(days=days), time(6))
            session = ClassSession(
                day=today() - timedelta(days=days),
                starts_at=starts_at,
                ends_at=starts_at + timedelta(hours=1),
                capacity=5,
            )
            db.add(session)
            db.flush()
            db.add(Booking(session_id=session.id, student_id=who[1], status=status, counts=True))
        db.commit()
    absent = client.get("admin/overview", headers=admin).json()["absent"]
    assert {p["name"] for p in absent} == {"sumiu", "faltou", "nunca"}
    assert absent[-1]["name"] == "sumiu"


def test_station_records(client, login, student):  # noqa: F811
    who, other, coach = student("a"), student("b"), login(Role.coach)

    def save(seconds, days=0, **changes):
        body = {
            "station": "ski",
            "seconds": seconds,
            "day": str(today() - timedelta(days=days)),
        }
        return client.post("me/records", json=body | changes, headers=who[0])

    save(300, 10)
    save(270, 5)
    save(280)
    save(285)  # corrige o tempo de hoje
    assert save(250, -1).status_code == 422
    assert save(5).status_code == 422
    (ski,) = save(240, station="run").json()[1:]
    assert (ski["station"], ski["best"]) == ("ski", 270)
    assert [t["seconds"] for t in ski["times"]] == [285, 270, 300]
    seen = client.get(f"admin/students/{who[1]}", headers=coach).json()["records"]
    assert [r["station"] for r in seen] == ["run", "ski"]

    url = f"me/records/{ski['times'][1]['id']}"
    assert client.delete(url, headers=other[0]).status_code == 404
    assert client.delete(url, headers=who[0]).status_code == 204
    assert client.get("me/records", headers=who[0]).json()[1]["best"] == 285


def test_overview_adds_up_money_attendance_and_load(client, admin, student, db):  # noqa: F811
    paid, owing = student("paga"), student("deve")
    contracts = {
        str(m.student_id): m
        for m in db.scalars(select(Membership).order_by(Membership.created_at)).all()
    }
    contracts[str(paid[1])].price_cents, contracts[str(paid[1])].paid_on = 19000, today()
    contracts[str(owing[1])].price_cents = 22000
    old = today() - timedelta(days=1)
    lesson = ClassSession(
        day=old, starts_at=at(old, time(18)), ends_at=at(old, time(19)), capacity=4
    )
    db.add(lesson)
    db.flush()
    for who, status in ((paid, BookingStatus.attended), (owing, BookingStatus.no_show)):
        db.add(Booking(session_id=lesson.id, student_id=who[1], status=status, counts=True))
    db.commit()

    seen = client.get("admin/overview", headers=admin).json()
    assert (seen["received_cents"], seen["owed_cents"]) == (19000, 22000)
    assert seen["attendance_percent"] == 50
    assert [p["contract_id"] for p in seen["unpaid"]] == [str(contracts[str(owing[1])].id)]
    assert {"hour": "18:00", "percent": 50} in seen["hours"]
    assert len(seen["week"]) == 7
