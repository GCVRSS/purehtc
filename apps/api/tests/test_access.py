import re
from datetime import timedelta

import pytest
from sqlalchemy import func, select, text
from sqlalchemy.exc import IntegrityError

from app.clock import now, today
from app.config import config
from app.db import engine
from app.main import app
from app.models import AuthSession, Consent, Invite, Membership, Plan, Profile, Role
from app.routes.auth import DEMO_LOGINS
from tests.conftest import PASSWORD

PUBLIC = {
    ("GET", "/api/v1/health"),
    ("GET", "/api/v1/public/site"),
    ("GET", "/api/v1/public/classes"),
    ("GET", "/api/v1/public/workout-today"),
    ("POST", "/api/v1/public/trial"),
    ("POST", "/api/v1/auth/login"),
    ("GET", "/api/v1/auth/demo"),
    ("POST", "/api/v1/auth/demo"),
    ("GET", "/api/v1/invites/{token}"),
    ("POST", "/api/v1/invites/{token}/accept"),
}


# O coach vê a agenda e faz a chamada. Todo o resto do painel é só do dono.
COACH = {
    ("GET", "/api/v1/admin/sessions"),
    ("GET", "/api/v1/admin/sessions/{session_id}/roster"),
    ("GET", "/api/v1/admin/students/{student_id}"),
    ("GET", "/api/v1/admin/workouts"),
    ("POST", "/api/v1/admin/workouts"),
    ("POST", "/api/v1/admin/workouts/copy-week"),
    ("GET", "/api/v1/admin/workouts/{workout_id}"),
    ("PUT", "/api/v1/admin/workouts/{workout_id}"),
    ("DELETE", "/api/v1/admin/workouts/{workout_id}"),
    ("POST", "/api/v1/admin/workouts/{workout_id}/copy"),
    ("PUT", "/api/v1/admin/sessions/{session_id}/attendance"),
}


def all_routes() -> list[tuple[str, str]]:
    return [
        (method.upper(), path)
        for path, methods in app.openapi()["paths"].items()
        for method in methods
    ]


def call(client, method, path, headers=None):
    path = path.removeprefix("/api/v1/").replace("{kind}", "terms")
    path = re.sub(r"\{\w+\}", "00000000-0000-0000-0000-000000000000", path)
    return client.request(method, path, headers=headers, json={})


def test_every_private_route_needs_login(client):
    private = [r for r in all_routes() if r not in PUBLIC]
    assert len(private) > 10
    for method, path in private:
        assert call(client, method, path).status_code == 401, (method, path)


@pytest.mark.parametrize("role", [Role.student, Role.coach])
def test_only_admin_reaches_the_panel(client, login, role):
    headers = login(role)
    admin_routes = [r for r in all_routes() if "/admin/" in r[1]]
    assert len(admin_routes) > 8
    for method, path in admin_routes:
        allowed = role == Role.coach and (method, path) in COACH
        status = call(client, method, path, headers).status_code
        assert (status != 403) == allowed, (method, path)


def test_login_does_not_reveal_which_part_is_wrong(client, login):
    login()
    wrong = client.post("auth/login", json={"email": "student@example.com", "password": "errada"})
    unknown = client.post("auth/login", json={"email": "x@example.com", "password": "errada"})
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json()


def test_login_blocks_after_repeated_failures(client, login):
    login()
    for _ in range(8):
        client.post("auth/login", json={"email": "student@example.com", "password": "errada"})
    right = client.post("auth/login", json={"email": "student@example.com", "password": PASSWORD})
    assert right.status_code == 429


def test_logout_and_expiry_end_the_session(client, login, db):
    headers = login()
    assert client.get("me", headers=headers).status_code == 200
    client.post("auth/logout", headers=headers)
    assert client.get("me", headers=headers).status_code == 401

    headers = login(Role.coach)
    db.query(AuthSession).update({"expires_at": now() - timedelta(seconds=1)})
    db.commit()
    assert client.get("me", headers=headers).status_code == 401


def test_deactivated_person_loses_access_immediately(client, login, db):
    student, admin = login(), login(Role.admin)
    person_id = db.scalar(select(Profile.id).where(Profile.role == Role.student))
    client.patch(f"admin/people/{person_id}", headers=admin, json={"active": False})
    assert client.get("me", headers=student).status_code == 401
    again = client.post("auth/login", json={"email": "student@example.com", "password": PASSWORD})
    assert again.status_code == 401


def test_admin_cannot_deactivate_self(client, login, db):
    admin = login(Role.admin)
    own_id = db.scalar(select(Profile.id))
    response = client.patch(f"admin/people/{own_id}", headers=admin, json={"active": False})
    assert response.status_code == 409


def test_student_cannot_change_role_or_email(client, login):
    headers = login()
    body = {"name": "Novo Nome", "role": "admin", "email": "outro@example.com"}
    me = client.patch("me", headers=headers, json=body).json()
    assert (me["name"], me["role"], me["email"]) == ("Novo Nome", "student", "student@example.com")


def invite(client, admin, db, **extra):
    plan_id = str(db.scalar(select(Plan.id).where(Plan.weekly_limit == 3)))
    body = {"name": "Aluna Nova", "email": "Nova@Example.com", "plan_id": plan_id} | extra
    return client.post("admin/invites", headers=admin, json=body)


def token_of(response) -> str:
    return response.json()["url"].rsplit("/", 1)[1]


def test_invite_creates_student_with_plan_and_consents(client, login, db):
    token = token_of(invite(client, login(Role.admin), db))
    assert client.get(f"invites/{token}").json()["plan_name"] == "3x por semana"

    refused = client.post(f"invites/{token}/accept", json={"password": "nova-senha"})
    assert refused.json()["error"]["code"] == "TERMS_REQUIRED"

    body = {"password": "nova-senha", "accept_terms": True, "accept_ranking": True}
    session = client.post(f"invites/{token}/accept", json=body).json()
    me = client.get("me", headers={"Authorization": f"Bearer {session['token']}"}).json()
    assert me["email"] == "nova@example.com"
    assert me["membership"]["weekly_limit"] == 3
    assert sorted(me["consents"]) == ["ranking", "terms"]
    assert client.post(f"invites/{token}/accept", json=body).status_code == 404


def test_token_is_never_stored(client, login, db):
    token = token_of(invite(client, login(Role.admin), db))
    assert token not in [i.token_hash for i in db.scalars(select(Invite))]


@pytest.mark.parametrize("how", ["revoked", "expired", "replaced"])
def test_dead_invites_do_not_open(client, login, db, how):
    admin = login(Role.admin)
    token = token_of(invite(client, admin, db))
    if how == "revoked":
        invite_id = client.get("admin/invites", headers=admin).json()[0]["id"]
        client.post(f"admin/invites/{invite_id}/revoke", headers=admin)
    elif how == "expired":
        db.query(Invite).update({"expires_at": now() - timedelta(seconds=1)})
        db.commit()
    else:
        invite(client, admin, db)
    assert client.get(f"invites/{token}").status_code == 404


def test_invite_rules(client, login, db):
    admin = login(Role.admin)
    assert invite(client, admin, db, plan_id=None).json()["error"]["code"] == "PLAN_REQUIRED"
    assert invite(client, admin, db, email="admin@example.com").status_code == 409


def test_reset_link_changes_password_and_ends_sessions(client, login, db):
    student, admin = login(), login(Role.admin)
    person_id = db.scalar(select(Profile.id).where(Profile.role == Role.student))
    token = token_of(client.post(f"admin/people/{person_id}/reset-link", headers=admin))
    client.post(f"invites/{token}/accept", json={"password": "outra-senha"})
    assert client.get("me", headers=student).status_code == 401
    for password, status in ((PASSWORD, 401), ("outra-senha", 200)):
        body = {"email": "student@example.com", "password": password}
        assert client.post("auth/login", json=body).status_code == status


def test_consent_history_is_kept(client, login, db):
    headers = login()
    for accepted in (True, True, False, True):
        client.put("me/consents/ranking", headers=headers, json={"accepted": accepted})
    assert db.scalar(select(func.count()).select_from(Consent)) == 2
    assert client.get("me", headers=headers).json()["consents"] == ["ranking"]


def test_memberships_cannot_overlap(login, db):
    login()
    student_id, plan = db.scalar(select(Profile.id)), db.scalar(select(Plan))

    def add(start, end):
        db.add(
            Membership(
                student_id=student_id,
                plan_id=plan.id,
                starts_on=today() + timedelta(days=start),
                ends_on=today() + timedelta(days=end),
                price_cents=1,
            )
        )
        db.commit()

    add(0, 30)
    add(31, 60)
    with pytest.raises(IntegrityError):
        add(30, 40)


def test_settings_reach_the_public_site(client, login):
    body = {
        "whatsapp": "+55 (19) 98888-7777",
        "address": "Rua de Teste, 1",
        "hours": [{"label": "Segunda", "periods": "6h às 8h"}],
    }
    assert client.put("admin/settings", headers=login(Role.admin), json=body).status_code == 200
    site = client.get("public/site").json()
    assert (site["whatsapp"], site["hours"]) == ("19988887777", body["hours"])
    assert [p["price_cents"] for p in site["plans"]] == [12000, 19000, 22000]


def test_row_level_security_is_on_everywhere(db):
    with engine.connect() as conn:
        unprotected = conn.scalars(
            text(
                "SELECT relname FROM pg_class WHERE relkind = 'r' AND NOT relrowsecurity "
                "AND relnamespace = 'public'::regnamespace"
            )
        ).all()
    assert unprotected == []


def test_demo_login_enters_only_the_sample_accounts(client, login):
    assert client.get("auth/demo").json() == []
    assert client.post("auth/demo", json={"role": "admin"}).status_code == 404
    login(Role.admin, "outro@example.com")
    assert client.get("auth/demo").json() == []

    for role, email in DEMO_LOGINS.items():
        login(role, email)
    assert client.get("auth/demo").json() == ["student", "coach", "admin"]
    for role, email in DEMO_LOGINS.items():
        session = client.post("auth/demo", json={"role": role}).json()
        me = client.get("me", headers={"Authorization": f"Bearer {session['token']}"}).json()
        assert (me["role"], me["email"]) == (role, email)


def test_demo_login_does_not_exist_in_production(client, login, monkeypatch):
    for role, email in DEMO_LOGINS.items():
        login(role, email)
    monkeypatch.setattr(config, "environment", "production")
    assert client.get("auth/demo").json() == []
    for role in DEMO_LOGINS:
        assert client.post("auth/demo", json={"role": role}).status_code == 404
