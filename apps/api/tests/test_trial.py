from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

from sqlalchemy import func, select

from app import booking as rules_of
from app.models import Lead, Plan, Profile, Role
from tests.test_booking import cancel, code, make_class, open_early  # noqa: F401


def signup(client, session, n=1, **changes):
    body = {
        "session_id": str(session.id),
        "name": f"Visitante {n}",
        "whatsapp": f"19 90000-{n:04}",
        "email": f"visita{n}@example.com",
        "password": "senha-da-visita",
        "accept_terms": True,
    }
    return client.post("public/trial", json=body | changes)


def headers(response):
    return {"Authorization": f"Bearer {response.json()['token']}"}


def test_visitor_leaves_with_account_and_class(client, make_class, db):  # noqa: F811
    session = make_class(capacity=2)
    assert client.get("public/classes").json()[0]["free"] == 2
    answer = signup(client, session)
    assert answer.status_code == 201
    mine = client.get("me/bookings", headers=headers(answer)).json()["classes"]
    assert [c["id"] for c in mine] == [str(session.id)]
    assert client.get("public/classes").json()[0]["free"] == 1
    assert db.scalar(select(Lead)).preferred_time == rules_of.label(session.starts_at)
    # O plano oculto não aparece no site.
    assert len(client.get("public/site").json()["plans"]) == 3


def test_account_without_choosing_a_class(client, make_class, db):  # noqa: F811
    session = make_class(day=-7, starts_at=rules_of.now() + timedelta(days=2))
    answer = signup(client, session, session_id=None)
    assert answer.status_code == 201
    who = headers(answer)
    assert client.get("me/bookings", headers=who).json()["classes"] == []
    assert db.scalar(select(Lead)).preferred_time is None
    # O treino experimental continua disponível para marcar depois.
    later = client.post("me/bookings", json={"session_id": str(session.id)}, headers=who)
    assert later.status_code == 201


def test_trial_is_one_class_but_can_be_rescheduled(client, make_class):  # noqa: F811
    first, other_week = make_class(), make_class(day=7)
    who = (headers(signup(client, first)), None)
    body = {"session_id": str(other_week.id)}
    assert code(client.post("me/bookings", json=body, headers=who[0])) == "TRIAL_USED"
    booking = client.get("me/bookings", headers=who[0]).json()["classes"][0]["booking"]["id"]
    client.delete(f"me/bookings/{booking}", headers=who[0])
    moved = client.post("me/bookings", json=body, headers=who[0])
    # Vale por 14 dias: a segunda semana pode ou não estar coberta, conforme o dia.
    covered = other_week.day <= rules_of.today() + timedelta(days=14)
    assert (moved.status_code == 201) == covered


def test_refused_signup_creates_nothing(client, make_class, db):  # noqa: F811
    session = make_class(capacity=1)
    assert code(signup(client, session, accept_terms=False)) == "TERMS_REQUIRED"
    assert signup(client, session, password="curta").status_code == 422
    assert signup(client, session, 1).status_code == 201
    assert code(signup(client, session, 2)) == "CLASS_FULL"
    assert client.get("public/classes").json() == []
    assert db.scalar(select(func.count()).select_from(Profile)) == 1
    another = make_class(day=1)
    assert code(signup(client, another, 3, email="visita1@example.com")) == "ALREADY_REGISTERED"
    assert code(signup(client, another, 3, whatsapp="19 90000-0001")) == "ALREADY_REGISTERED"


def test_visitors_dispute_the_last_seat(client, make_class, db):  # noqa: F811
    session = make_class(capacity=1)
    with ThreadPoolExecutor(5) as pool:
        answers = list(pool.map(lambda n: signup(client, session, n), range(5)))
    assert sorted(a.status_code for a in answers) == [201] + [409] * 4
    assert db.scalar(select(func.count()).select_from(Profile)) == 1


def test_owner_turns_the_visitor_into_a_student(client, login, make_class, db):  # noqa: F811
    admin = login(Role.admin)
    who = headers(signup(client, make_class()))
    person = next(p for p in client.get("admin/people", headers=admin).json() if p["trial"])
    assert client.get("admin/overview", headers=admin).json()["active_students"] == 0
    plan = db.scalar(select(Plan).where(Plan.weekly_limit == 3))
    url, body = f"admin/people/{person['id']}/plan", {"plan_id": str(plan.id)}
    assert client.post(url, json=body, headers=admin).json()["plan_name"] == plan.name
    assert code(client.post(url, json=body, headers=admin)) == "HAS_PLAN"
    assert db.scalar(select(Lead)).status == "enrolled"
    more = {"session_id": str(make_class(day=1).id)}
    assert client.post("me/bookings", json=more, headers=who).status_code == 201
