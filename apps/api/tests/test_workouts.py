from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, time, timedelta

import pytest
from sqlalchemy import func, select

from app.booking import at
from app.clock import BOX_TZ, now, today
from app.models import (
    Booking,
    BookingStatus,
    Category,
    ClassSession,
    Consent,
    ConsentKind,
    Profile,
    Result,
    Role,
)
from tests.test_booking import code, student  # noqa: F401

YESTERDAY = today() - timedelta(days=1)


def body(day=YESTERDAY, **changes):
    return {
        "day": str(day),
        "title": "Simulado curto",
        "kind": "time",
        "blocks": [
            {
                "kind": "main",
                "description": "1.000 m de corrida\n50 wall balls",
                "loads": {"men_open": "6 kg"},
            }
        ],
        "status": "published",
    } | changes


@pytest.fixture
def coach(login):
    return login(Role.coach)


@pytest.fixture
def publish(client, coach):
    def _publish(**changes):
        answer = client.post("admin/workouts", json=body(**changes), headers=coach)
        assert answer.status_code == 201, answer.text
        return answer.json()["id"]

    return _publish


@pytest.fixture
def trained(db):
    """Aula de ontem com o aluno dentro."""

    def _trained(who, status=BookingStatus.attended, day=YESTERDAY):
        starts_at = at(day, time(18))
        session = ClassSession(
            day=day, starts_at=starts_at, ends_at=starts_at + timedelta(hours=1), capacity=12
        )
        db.add(session)
        db.flush()
        booking = Booking(session_id=session.id, student_id=who[1], status=status, counts=True)
        db.add(booking)
        db.commit()
        return booking

    return _trained


def log(client, who, workout, value=600, **extra):
    url = f"me/workouts/{workout}/result"
    return client.put(url, json={"value": value, "effort": 7} | extra, headers=who[0])


def seen(client, who, day=YESTERDAY):
    return client.get("me/workouts", params={"week": str(day)}, headers=who[0]).json()


def test_student_never_sees_a_draft(client, coach, publish, student, trained):  # noqa: F811
    who = student()
    trained(who)
    tomorrow = (datetime.now(BOX_TZ) + timedelta(days=1)).strftime("%Y-%m-%dT%H:%M")
    draft = publish(status="draft")
    url = f"admin/workouts/{draft}"
    assert seen(client, who) == []
    assert log(client, who, draft).status_code == 404

    later = body(status="scheduled", publish_at=tomorrow)
    saved = client.put(url, json=later, headers=coach).json()
    assert saved["status"] == "scheduled"
    # O horário digitado é o do box.
    assert (
        datetime.fromisoformat(saved["publish_at"]).astimezone(BOX_TZ).strftime("%Y-%m-%dT%H:%M")
        == tomorrow
    )
    assert seen(client, who) == []
    assert client.get("me/history", headers=who[0]).json()["classes"][0]["workout"] is None
    assert code(client.put(url, json=body(status="scheduled"), headers=coach)) == "INVALID_INPUT"

    client.put(url, json=body(), headers=coach)
    assert seen(client, who)[0]["blocks"][0]["loads"] == {"men_open": "6 kg"}


def test_one_workout_per_day_and_copies_are_drafts(client, coach, publish):
    first = publish()
    assert code(client.post("admin/workouts", json=body(), headers=coach)) == "DAY_TAKEN"
    taken = client.post(f"admin/workouts/{first}/copy", json={"day": str(YESTERDAY)}, headers=coach)
    assert code(taken) == "DAY_TAKEN"
    week = {"source": str(YESTERDAY), "target": str(YESTERDAY + timedelta(days=7))}
    url = "admin/workouts/copy-week"
    assert client.post(url, json=week, headers=coach).json() == {"copied": 1, "skipped": 0}
    assert client.post(url, json=week, headers=coach).json() == {"copied": 0, "skipped": 1}
    copies = client.get("admin/workouts", params={"week": week["target"]}, headers=coach).json()
    assert [w["status"] for w in copies] == ["draft"]
    assert code(client.post(url, json=week | {"target": week["source"]}, headers=coach)) == (
        "SAME_WEEK"
    )


def test_result_needs_a_class_on_the_day(client, publish, student, trained, db):  # noqa: F811
    workout = publish()
    who = student()
    assert code(log(client, who, workout)) == "NOT_IN_CLASS"
    booking = trained(who, BookingStatus.no_show)
    assert code(log(client, who, workout)) == "NOT_IN_CLASS"
    booking.status = BookingStatus.booked
    db.commit()
    assert seen(client, who)[0]["can_log"]
    assert log(client, who, workout).status_code == 200


def test_future_class_does_not_open_the_result(client, publish, student, trained):  # noqa: F811
    day = today() + timedelta(days=1)
    who = student()
    trained(who, BookingStatus.booked, day)
    assert code(log(client, who, publish(day=day))) == "NOT_IN_CLASS"


def test_result_values(client, publish, student, trained):  # noqa: F811
    who = student()
    trained(who)
    workout = publish()
    for wrong in (None, 90.5, 40_000):
        assert code(log(client, who, workout, wrong)) == "INVALID_RESULT"
    assert log(client, who, workout, -3).status_code == 422
    assert log(client, who, workout, 600, effort=11).status_code == 422
    log(client, who, workout, 600)
    log(client, who, workout, 580, note="Melhorei a corrida")
    done = client.get("me/history", headers=who[0]).json()["classes"][0]["workout"]
    assert (done["title"], done["result"]["value"]) == ("Simulado curto", 580)
    assert client.delete(f"me/workouts/{workout}/result", headers=who[0]).status_code == 204
    assert seen(client, who)[0]["result"] is None


def test_double_tap_keeps_one_result(client, publish, student, trained, db):  # noqa: F811
    who = student()
    trained(who)
    workout = publish()
    with ThreadPoolExecutor(5) as pool:
        answers = list(pool.map(lambda v: log(client, who, workout, v), range(600, 605)))
    assert {a.status_code for a in answers} == {200}
    assert db.scalar(select(func.count()).select_from(Result)) == 1


def test_ranking_only_shows_who_joined(client, publish, student, trained, db):  # noqa: F811
    workout = publish()
    people = {name: student(name) for name in ("a", "b", "c", "d", "e")}
    for name, value, scaled, joined in (
        ("a", 700, False, True),
        ("b", 650, False, True),
        ("c", 500, True, True),  # adaptado vem depois
        ("d", 400, False, False),  # não aceitou o ranking
        ("e", 650, False, True),  # empata com b
    ):
        who = people[name]
        person = db.get(Profile, who[1])
        person.category = Category.men_open
        if joined:
            db.add(Consent(profile_id=who[1], kind=ConsentKind.ranking, text_version="t"))
        db.commit()
        trained(who)
        assert log(client, who, workout, value, scaled=scaled).status_code == 200
    rows = seen(client, people["a"])[0]["ranking"]
    assert [(r["position"], r["value"], r["mine"]) for r in rows] == [
        (1, 650, False),
        (1, 650, False),
        (3, 700, True),
        (4, 500, False),
    ]
    # Sair do ranking vale na hora.
    db.scalar(select(Consent).where(Consent.profile_id == people["b"][1])).revoked_at = now()
    db.commit()
    assert len(seen(client, people["a"])[0]["ranking"]) == 3


def test_heavier_wins_when_the_result_is_load(client, publish, student, trained, db):  # noqa: F811
    workout = publish(kind="load")
    for name, value in (("a", 80), ("b", 102.5)):
        who = student(name)
        db.get(Profile, who[1]).category = Category.women_pro
        db.add(Consent(profile_id=who[1], kind=ConsentKind.ranking, text_version="t"))
        db.commit()
        trained(who)
        log(client, who, workout, value)
    assert [r["value"] for r in seen(client, who)[0]["ranking"]] == [102.5, 80]


def test_results_protect_the_workout(client, coach, publish, student, trained):  # noqa: F811
    who = student()
    trained(who)
    workout = publish()
    log(client, who, workout)
    url = f"admin/workouts/{workout}"
    for change in ({"status": "draft"}, {"kind": "reps"}, {"day": str(today())}):
        assert code(client.put(url, json=body(**change), headers=coach)) == "HAS_RESULTS"
    assert code(client.delete(url, headers=coach)) == "HAS_RESULTS"
    assert client.put(url, json=body(title="Outro nome"), headers=coach).status_code == 200
    page = client.get(url, headers=coach).json()
    assert (page["title"], page["entries"][0]["value"]) == ("Outro nome", 600)
    client.delete(f"me/workouts/{workout}/result", headers=who[0])
    assert client.delete(url, headers=coach).status_code == 204
