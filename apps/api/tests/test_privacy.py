import base64
from datetime import datetime, timedelta

import pytest
from sqlalchemy import select, text

from app.clock import now, today
from app.config import Config
from app.models import Lead, Profile, ResultKind, Role, Workout
from tests.test_booking import code, student  # noqa: F401


@pytest.fixture
def admin(login):
    return login(Role.admin)


def every_text(db) -> str:
    """Tudo o que há no banco, para procurar sobras."""
    names = db.scalars(text("SELECT tablename FROM pg_tables WHERE schemaname = 'public'")).all()
    return "".join(str(db.execute(text(f"SELECT t::text FROM {n} t")).all()) for n in names)


def test_erase_leaves_nothing_personal(client, admin, db, login):
    plan = client.get("admin/plans", headers=admin).json()[0]
    invite = {
        "name": "Fulana Única",
        "email": "fulana@example.com",
        "role": "student",
        "plan_id": plan["id"],
    }
    token = client.post("admin/invites", json=invite, headers=admin).json()["url"].split("/")[-1]
    accept = {"password": "senha-da-fulana", "accept_terms": True, "accept_ranking": True}
    session = client.post(f"invites/{token}/accept", json=accept).json()
    me = {"Authorization": f"Bearer {session['token']}"}
    data = {"phone": "19911112222", "goal": "Meta secreta", "birth_date": "1991-02-03"}
    assert client.patch("me", json={"name": "Fulana Única"} | data, headers=me).status_code == 200
    db.add(Lead(name="Fulana Única", whatsapp="19911112222"))
    db.commit()
    time = {"station": "ski", "seconds": 250, "day": str(today())}
    client.post("me/records", json=time, headers=me)
    who = client.get("me", headers=me).json()["id"]
    pdf = base64.b64encode(b"%PDF-1.4").decode()
    file = {"name": "fulana.pdf", "nutritionist": "Nutri", "crn": "123", "content": pdf}
    client.post(f"admin/students/{who}/nutrition-files", json=file, headers=admin)

    out = client.get("me/export", headers=me).json()
    assert out["cadastro"]["goal"] == "Meta secreta"
    assert out["planos"][0]["plano"] == plan["name"]
    assert len(out["tempos_por_estacao"]) == len(out["planos_alimentares"]) == 1
    assert "password" not in str(out) and "%PDF" not in str(out)
    assert client.get(f"admin/people/{who}/export", headers=admin).json()["cadastro"]

    url = f"admin/people/{who}/erase"
    assert client.post(url, json={"confirm_name": "Fulana Única"}, headers=me).status_code == 403
    wrong = client.post(url, json={"confirm_name": "Outra"}, headers=admin)
    assert code(wrong) == "NAME_MISMATCH"
    assert "Fulana" in every_text(db)
    body = {"confirm_name": " fulana única "}
    assert client.post(url, json=body, headers=admin).status_code == 204
    db.expire_all()
    left = every_text(db)
    for trace in ("ulana", "19911112222", "secreta", "1991-02-03"):
        assert trace not in left
    # O contrato continua para as contas, e a pessoa some das telas e do acesso.
    assert db.scalar(text("SELECT count(*) FROM memberships")) == 1
    assert client.get("me", headers=me).status_code == 401
    assert who not in str(client.get("admin/people", headers=admin).json())
    assert client.get(f"admin/students/{who}", headers=admin).status_code == 404
    back = client.patch(f"admin/people/{who}", json={"active": True}, headers=admin)
    assert back.status_code == 404
    assert client.post(url, json=body, headers=admin).status_code == 404


def test_only_students_can_be_erased(client, admin, login, db):
    login(Role.coach)
    coach = db.scalar(select(Profile).where(Profile.role == Role.coach))
    url = f"admin/people/{coach.id}/erase"
    assert client.post(url, json={"confirm_name": coach.name}, headers=admin).status_code == 404


def test_notice_reaches_active_students(client, admin, login, db):
    me, coach = login(), login(Role.coach)
    login(email="inativa@example.com")
    db.scalar(select(Profile).where(Profile.email == "inativa@example.com")).active = False
    db.commit()
    body = {"text": "Sábado tem simulado."}
    assert client.post("admin/notices", json=body, headers=coach).status_code == 403
    assert client.post("admin/notices", json=body, headers=admin).json() == {"sent": 1}
    [notice] = client.get("me/notifications", headers=me).json()
    assert notice["text"] == "Sábado tem simulado."


def test_public_preview_shows_only_published(client, db):
    assert client.get("public/workout-today").json() is None
    block = {"kind": "main", "title": "", "description": "Corra", "minutes": 5}
    block["loads"] = {"men_open": "50 kg"}
    workout = Workout(
        day=today(), title="Motor", kind=ResultKind.none, blocks=[block], notes="Só da turma"
    )
    db.add(workout)
    db.commit()
    assert client.get("public/workout-today").json() is None
    workout.publish_at = now() + timedelta(hours=1)
    db.commit()
    assert client.get("public/workout-today").json() is None
    workout.publish_at = datetime.now().astimezone() - timedelta(hours=1)
    db.commit()
    out = client.get("public/workout-today")
    assert out.json()["title"] == "Motor"
    assert "50 kg" not in out.text and "turma" not in out.text


def test_body_limit(client):
    big = client.post("auth/login", content=b"0" * 7_500_001)
    assert (big.status_code, code(big)) == (413, "BODY_TOO_BIG")
    assert client.post("auth/login", content=iter([b"{}"])).status_code == 413


@pytest.mark.parametrize("scheme", ["postgres", "postgresql", "postgresql+psycopg"])
def test_hosting_database_url(scheme):
    assert Config(database_url=f"{scheme}://a@b/c").database_url == "postgresql+psycopg://a@b/c"
