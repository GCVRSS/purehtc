from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, time, timedelta

import pytest
from sqlalchemy import func, select

from app import booking as rules_of
from app.booking import at, monday
from app.clock import BOX_TZ, now, today
from app.models import (
    AuditLog,
    Booking,
    BookingStatus,
    ClassSession,
    Membership,
    Notification,
    Plan,
    Profile,
    Role,
    SiteSettings,
)

# Segunda-feira da próxima semana: uma semana inteira no futuro.
NEXT_MONDAY = monday(today()) + timedelta(days=7)


@pytest.fixture(autouse=True)
def open_early(db):
    """Abre com 28 dias, para os testes não dependerem do dia em que rodam."""
    db.scalar(select(SiteSettings)).opens_days = 28
    db.commit()


@pytest.fixture
def make_class(db):
    def _make(day=0, hour=18, capacity=12, starts_at=None):
        starts_at = starts_at or at(NEXT_MONDAY + timedelta(days=day), time(hour))
        session = ClassSession(
            day=starts_at.astimezone(BOX_TZ).date(),
            starts_at=starts_at,
            ends_at=starts_at + timedelta(hours=1),
            capacity=capacity,
        )
        db.add(session)
        db.commit()
        return session

    return _make


@pytest.fixture
def student(db, login):
    """Devolve (cabeçalhos, id) de um aluno com plano."""

    def _student(name="a", limit=3, days=60):
        email = f"{name}@example.com"
        headers = login(Role.student, email)
        person = db.scalar(select(Profile).where(Profile.email == email))
        plan = db.scalar(select(Plan).limit(1))
        db.add(
            Membership(
                student_id=person.id,
                plan_id=plan.id,
                starts_on=today() - timedelta(days=30),
                ends_on=today() + timedelta(days=days),
                weekly_limit=limit,
                price_cents=0,
            )
        )
        db.commit()
        return headers, person.id

    return _student


@pytest.fixture
def book(client):
    def _book(who, session, wait=False):
        body = {"session_id": str(session.id), "accept_waitlist": wait}
        return client.post("me/bookings", json=body, headers=who[0])

    return _book


@pytest.fixture
def freeze(monkeypatch):
    return lambda moment: monkeypatch.setattr(rules_of, "now", lambda: moment)


def code(response):
    return response.json()["error"]["code"]


def status_of(db, booking_id):
    db.expire_all()
    return db.get(Booking, booking_id).status


def cancel(client, who, response):
    return client.delete(f"me/bookings/{response.json()['id']}", headers=who[0])


# Disputa


def test_last_seat_goes_to_only_one_person(db, student, make_class, book):
    people = [student(f"p{i}") for i in range(8)]
    session = make_class(capacity=1)
    with ThreadPoolExecutor(8) as pool:
        answers = list(pool.map(lambda p: book(p, session), people))
    assert sorted(a.status_code for a in answers) == [201] + [409] * 7
    assert {code(a) for a in answers if a.status_code == 409} == {"CLASS_FULL"}
    assert rules_of.seats_taken(db, session.id) == 1


def test_simultaneous_bookings_do_not_beat_the_weekly_limit(student, make_class, book):
    who = student(limit=1)
    sessions = [make_class(day=d) for d in range(5)]
    with ThreadPoolExecutor(5) as pool:
        answers = list(pool.map(lambda s: book(who, s), sessions))
    assert sorted(a.status_code for a in answers) == [201] + [409] * 4


def test_double_tap_creates_one_booking(db, student, make_class, book):
    who, session = student(), make_class()
    with ThreadPoolExecutor(4) as pool:
        answers = list(pool.map(lambda _: book(who, session), range(4)))
    assert sorted(a.status_code for a in answers) == [201, 409, 409, 409]
    assert db.scalar(select(func.count()).select_from(Booking)) == 1


def test_simultaneous_cancellations_move_the_whole_queue(db, client, student, make_class, book):
    session = make_class(capacity=3)
    seated = [student(f"s{i}") for i in range(3)]
    answers = [book(p, session) for p in seated]
    queue = [book(student(f"q{i}"), session, wait=True).json()["id"] for i in range(4)]
    with ThreadPoolExecutor(3) as pool:
        list(pool.map(lambda pair: cancel(client, *pair), zip(seated, answers, strict=True)))
    assert [status_of(db, b) for b in queue] == ["booked"] * 3 + ["waitlisted"]


# Regras do aluno


def test_deadlines(student, make_class, book, freeze):
    who, session = student(), make_class()
    freeze(session.starts_at - timedelta(days=29))
    assert code(book(who, session)) == "BOOKING_NOT_OPEN"
    freeze(session.starts_at - timedelta(minutes=29))
    assert code(book(who, session)) == "BOOKING_CLOSED"
    freeze(session.starts_at - timedelta(minutes=31))
    assert book(who, session).status_code == 201


def test_plan_must_cover_the_day_of_the_class(student, make_class, book):
    assert code(book(student(days=0), make_class())) == "MEMBERSHIP_EXPIRED"


def test_weekly_limit_is_from_the_week_of_the_class(client, student, make_class, book):
    who = student(limit=2)
    first = book(who, make_class(day=0))
    assert book(who, make_class(day=1)).status_code == 201
    third = make_class(day=2)
    assert code(book(who, third)) == "WEEKLY_LIMIT_REACHED"
    assert book(who, make_class(day=7)).status_code == 201
    assert cancel(client, who, first).json() == {
        "id": first.json()["id"],
        "status": "cancelled",
        "position": None,
        "counts": False,
    }
    assert book(who, third).status_code == 201


def test_late_cancellation_costs_once(client, student, make_class, book, freeze):
    who, session = student(limit=2), make_class()
    answer = book(who, session)
    freeze(session.starts_at - timedelta(minutes=100))
    late = cancel(client, who, answer).json()
    assert (late["status"], late["counts"]) == ("late_cancelled", True)
    # Voltar para a mesma aula não cobra de novo.
    assert book(who, session).status_code == 201
    assert book(who, make_class(day=1)).status_code == 201
    assert code(book(who, make_class(day=2))) == "WEEKLY_LIMIT_REACHED"


def test_a_student_cannot_touch_the_booking_of_another(client, student, make_class, book):
    answer = book(student("a"), make_class())
    assert cancel(client, student("b"), answer).status_code == 404


# Fila


def test_queue_skips_who_reached_the_limit(db, client, student, make_class, book):
    session, other = make_class(capacity=1), make_class(day=1)
    owner, busy, free = student("a"), student("b", limit=1), student("c")
    seat = book(owner, session)
    first = book(busy, session, wait=True).json()
    second = book(free, session, wait=True).json()
    assert (first["position"], second["position"]) == (1, 2)
    assert first["counts"] is False
    elsewhere = book(busy, other)
    assert elsewhere.status_code == 201
    cancel(client, owner, seat)
    assert status_of(db, first["id"]) == BookingStatus.waitlisted
    assert status_of(db, second["id"]) == BookingStatus.booked
    assert "entrou na aula" in db.scalar(
        select(Notification.text).where(Notification.profile_id == free[1])
    )


def test_credit_returned_in_one_class_frees_the_queue_of_another(
    db, client, student, make_class, book
):
    session, other = make_class(capacity=1), make_class(day=1)
    owner, busy = student("a"), student("b", limit=1)
    seat = book(owner, session)
    waiting = book(busy, session, wait=True).json()["id"]
    elsewhere = book(busy, other)
    cancel(client, owner, seat)
    assert status_of(db, waiting) == BookingStatus.waitlisted
    cancel(client, busy, elsewhere)
    assert status_of(db, waiting) == BookingStatus.booked


def test_queue_stops_after_the_deadline(db, client, student, make_class, book, freeze):
    session = make_class(capacity=1)
    owner = student("a")
    seat = book(owner, session)
    waiting = book(student("b"), session, wait=True).json()["id"]
    freeze(session.starts_at - timedelta(minutes=20))
    cancel(client, owner, seat)
    assert status_of(db, waiting) == BookingStatus.waitlisted


def test_promoted_after_the_deadline_leaves_for_free(client, student, make_class, book, freeze):
    session = make_class(capacity=1)
    owner, lucky = student("a"), student("b")
    seat = book(owner, session)
    waiting = book(lucky, session, wait=True)
    freeze(session.starts_at - timedelta(minutes=90))
    cancel(client, owner, seat)
    freeze(session.starts_at - timedelta(minutes=80))
    assert cancel(client, lucky, waiting).json()["counts"] is False


# Dono e coach


def test_owner_can_exceed_the_rules_only_by_confirming(db, client, login, student, make_class):
    admin = login(Role.admin)
    session = make_class(capacity=1)
    url = f"admin/sessions/{session.id}/bookings"
    a, b = student("a"), student("b", days=0)
    assert client.post(url, json={"student_id": str(a[1])}, headers=admin).status_code == 201
    refused = client.post(url, json={"student_id": str(b[1])}, headers=admin)
    assert code(refused) == "MEMBERSHIP_EXPIRED"
    forced = client.post(url, json={"student_id": str(b[1]), "force": True}, headers=admin)
    assert forced.status_code == 201
    entries = db.scalars(select(AuditLog).where(AuditLog.action == "booking.added")).all()
    assert {e.after["ignored_rule"] for e in entries} == {None, "MEMBERSHIP_EXPIRED"}
    assert all(e.actor_id for e in entries)


def test_owner_moves_and_removes_without_cost(db, client, login, student, make_class, book):
    admin, who = login(Role.admin), student(limit=1)
    first, second = make_class(), make_class(day=1)
    booking = book(who, first).json()["id"]
    moved = client.post(
        f"admin/bookings/{booking}/move", json={"session_id": str(second.id)}, headers=admin
    )
    assert moved.status_code == 201
    assert status_of(db, booking) == BookingStatus.cancelled
    client.delete(f"admin/bookings/{moved.json()['id']}", headers=admin)
    assert book(who, first).status_code == 201


def test_cancelled_class_returns_the_credit_and_warns(db, client, login, student, make_class, book):
    admin, who, session = login(Role.admin), student(limit=1), make_class()
    book(who, session)
    done = client.post(
        f"admin/sessions/{session.id}/cancel", json={"reason": "Falta de luz"}, headers=admin
    )
    assert done.json()["status"] == "cancelled"
    assert book(who, make_class(day=1)).status_code == 201
    notes = client.get("me/notifications", headers=who[0]).json()
    assert "Falta de luz" in notes[0]["text"]
    client.post(f"me/notifications/{notes[0]['id']}/read", headers=who[0])
    assert client.get("me/notifications", headers=who[0]).json() == []
    roster = client.get(f"admin/sessions/{session.id}/roster", headers=admin).json()
    assert len(roster["to_warn"]) == 1


def test_fewer_seats_keep_everyone_and_more_seats_call_the_queue(
    db, client, login, student, make_class, book
):
    admin, session = login(Role.admin), make_class(capacity=2)
    for name in "ab":
        book(student(name), session)
    waiting = book(student("c"), session, wait=True).json()["id"]

    def resize(capacity):
        body = {"start_time": "18:00", "duration_min": 60, "capacity": capacity}
        return client.patch(f"admin/sessions/{session.id}", json=body, headers=admin).json()

    assert resize(1)["booked"] == 2
    assert status_of(db, waiting) == BookingStatus.waitlisted
    assert resize(3)["booked"] == 3
    assert status_of(db, waiting) == BookingStatus.booked


def test_attendance(db, client, login, student, make_class, book, freeze):
    coach, who = login(Role.coach), student(limit=1)
    future = make_class()
    booking = book(who, future).json()["id"]
    mark = [{"booking_id": booking, "status": "no_show"}]
    url = f"admin/sessions/{future.id}/attendance"
    assert code(client.put(url, json=mark, headers=coach)) == "TOO_EARLY"

    future.day = today()
    db.commit()
    assert client.put(url, json=mark, headers=coach).status_code == 204
    assert status_of(db, booking) == BookingStatus.no_show
    assert db.get(Booking, booking).counts is True
    db.scalar(select(SiteSettings)).late_counts = False
    db.commit()
    mark[0]["status"] = "attended"
    client.put(url, json=mark, headers=coach)
    mark[0]["status"] = "no_show"
    client.put(url, json=mark, headers=coach)
    db.expire_all()
    assert db.get(Booking, booking).counts is False
    roster = client.get(f"admin/sessions/{future.id}/roster", headers=coach).json()
    assert roster["booked"][0]["phone"] is None


def test_deactivated_student_frees_the_seat(db, client, login, student, make_class, book):
    admin, session = login(Role.admin), make_class(capacity=1)
    who = student("a")
    book(who, session)
    waiting = book(student("b"), session, wait=True).json()["id"]
    client.patch(f"admin/people/{who[1]}", json={"active": False}, headers=admin)
    assert status_of(db, waiting) == BookingStatus.booked


# Grade


def template(client, admin, weekday=0, hour="18:00"):
    body = {
        "weekdays": [weekday],
        "start_time": hour,
        "duration_min": 60,
        "capacity": 12,
        "valid_from": today().isoformat(),
    }
    return client.post("admin/class-templates", json=body, headers=admin).json()[0]


def week(client, headers, day=NEXT_MONDAY):
    return client.get("admin/sessions", params={"week": day.isoformat()}, headers=headers).json()


def test_grid_creates_the_classes_once(db, client, login):
    admin = login(Role.admin)
    template(client, admin)
    for _ in range(2):
        assert len(week(client, admin)) == 1
    # Dias depois, a agenda continua andando sem repetir aulas.
    db.scalar(select(SiteSettings)).generated_until = today()
    db.commit()
    first = week(client, admin)[0]
    assert len(week(client, admin)) == 1
    assert datetime.fromisoformat(first["starts_at"]).astimezone(BOX_TZ).hour == 18


def test_changing_the_grid_asks_first_and_keeps_bookings(db, client, login, student, book):
    admin, who = login(Role.admin), student()
    row = template(client, admin)
    session = db.get(ClassSession, week(client, admin)[0]["id"])
    booking = book(who, session).json()["id"]
    later = NEXT_MONDAY + timedelta(days=7)
    customized = week(client, admin, later)[0]["id"]
    client.patch(
        f"admin/sessions/{customized}",
        json={"start_time": "20:00", "duration_min": 60, "capacity": 5},
        headers=admin,
    )

    url = f"admin/class-templates/{row['id']}"
    since = {"from_day": today().isoformat()}
    assert len(client.post(f"{url}/preview", json=since, headers=admin).json()) == 1
    change = {"start_time": "19:00", "duration_min": 60, "capacity": 10, **since}
    assert code(client.patch(url, json=change, headers=admin)) == "CONFIRM_REQUIRED"
    done = client.patch(url, json={**change, "confirmed": True}, headers=admin)
    assert done.status_code == 200
    assert status_of(db, booking) == BookingStatus.booked
    assert db.get(ClassSession, session.id).starts_at.astimezone(BOX_TZ).hour == 19
    assert db.get(ClassSession, customized).starts_at.astimezone(BOX_TZ).hour == 20
    assert "mudou para" in client.get("me/notifications", headers=who[0]).json()[0]["text"]

    assert code(client.post(f"{url}/end", json=since, headers=admin)) == "CONFIRM_REQUIRED"
    client.post(f"{url}/end", json={**since, "confirmed": True}, headers=admin)
    assert status_of(db, booking) == BookingStatus.cancelled
    assert client.get("admin/class-templates", headers=admin).json() == []


def test_blocked_date_cancels_and_reopens(client, login, student, book, db):
    admin, who = login(Role.admin), student()
    template(client, admin)
    session = db.get(ClassSession, week(client, admin)[0]["id"])
    book(who, session)
    body = {"day": NEXT_MONDAY.isoformat(), "reason": "Feriado"}
    assert code(client.post("admin/blocked-dates", json=body, headers=admin)) == "CONFIRM_REQUIRED"
    blocked = client.post("admin/blocked-dates", json={**body, "confirmed": True}, headers=admin)
    assert week(client, admin)[0]["reason"] == "Feriado"
    # Um horário novo também nasce cancelado nesse dia.
    template(client, admin, hour="07:00")
    assert {c["status"] for c in week(client, admin)} == {"cancelled"}
    client.delete(f"admin/blocked-dates/{blocked.json()['id']}", headers=admin)
    assert {c["status"] for c in week(client, admin)} == {"scheduled"}
    assert week(client, admin)[1]["booked"] == 0


def test_rules_are_editable(client, login, student, make_class, book, db):
    admin, session = login(Role.admin), make_class()
    rules = client.get("admin/booking-rules", headers=admin).json()
    hours_left = int((session.starts_at - now()).total_seconds() // 3600)
    assert rules["cancel_minutes"] == 120
    changed = {**rules, "opens_days": max(1, hours_left // 24)}
    assert client.put("admin/booking-rules", json=changed, headers=admin).status_code == 200
    assert (
        client.put(
            "admin/booking-rules", json={**rules, "opens_days": 90}, headers=admin
        ).status_code
        == 422
    )


def test_schedule_explains_each_class(client, student, make_class, book):
    who = student(limit=2)
    mine, full, other = make_class(), make_class(day=1, capacity=1), make_class(day=2)
    book(student("x"), full)
    book(who, mine)
    params = {"week": NEXT_MONDAY.isoformat()}

    def view():
        data = client.get("me/schedule", params=params, headers=who[0]).json()
        return data, {c["id"]: c for c in data["classes"]}

    data, classes = view()
    assert (data["limit"], data["used"]) == (2, 1)
    assert classes[str(mine.id)]["booking"]["status"] == "booked"
    assert classes[str(full.id)]["action"] == "wait"
    assert classes[str(other.id)]["action"] == "book"
    book(who, other)
    data, classes = view()
    assert data["used"] == 2
    assert classes[str(full.id)]["blocked_code"] == "WEEKLY_LIMIT_REACHED"
    upcoming = client.get("me/bookings", headers=who[0]).json()["classes"]
    assert [c["id"] for c in upcoming] == [str(mine.id), str(other.id)]


def test_history_and_student_file(client, login, student, db):
    admin, coach = login(Role.admin), login(Role.coach)
    who, other = student("a"), student("b")
    statuses = ["attended", "attended", "no_show", "cancelled", "booked"]
    for days, status in enumerate(statuses, start=1):
        starts_at = now() - timedelta(days=days)
        session = ClassSession(
            day=starts_at.astimezone(BOX_TZ).date(),
            starts_at=starts_at,
            ends_at=starts_at + timedelta(hours=1),
            capacity=12,
        )
        db.add(session)
        db.flush()
        db.add(
            Booking(
                session_id=session.id,
                student_id=who[1],
                status=BookingStatus(status),
                counts=status != "cancelled",
            )
        )
    db.commit()
    mine = client.get("me/history", headers=who[0]).json()
    assert (mine["attended"], mine["missed"]) == (2, 1)
    assert [c["status"] for c in mine["classes"]] == ["attended", "attended", "no_show", "booked"]
    assert client.get("me/history", headers=other[0]).json()["classes"] == []

    url = f"admin/students/{who[1]}"
    assert client.get(url, headers=admin).json()["email"] == "a@example.com"
    seen = client.get(url, headers=coach).json()
    assert seen["history"] == mine
    assert seen["email"] is seen["phone"] is seen["birth_date"] is None
    assert client.get(url, headers=other[0]).status_code == 403
