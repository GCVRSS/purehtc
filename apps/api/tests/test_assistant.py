import base64
from datetime import datetime, time, timedelta

import httpx
import pytest
from sqlalchemy import select

from app import ai
from app.clock import BOX_TZ, now, today
from app.config import config
from app.models import Article, ArticleKind, ChatUsage, Profile, ResultKind, Role, Station, Workout
from tests.test_booking import code

PDF = base64.b64encode(b"%PDF-1.4 teste").decode()


# Previsão


def add_times(client, headers, times, **extra):
    for station, seconds in times.items():
        body = {"station": station, "seconds": seconds, "day": str(today())} | extra
        assert client.post("me/records", json=body, headers=headers).status_code == 201


def test_prediction_needs_every_station(client, login):
    me = login()
    add_times(client, me, {"run": 300, "ski": 260})
    out = client.get("me/records/prediction", headers=me).json()
    assert out["missing"] == [s for s in Station if s not in ("run", "ski")]
    assert out["total"] is None


def test_prediction_formula_focus_and_simulation(client, login):
    me = login()
    # As proporções típicas, com o Sled Pull 100 s acima.
    typical = (257, 220, 491, 315, 275, 152, 322, 458)
    add_times(client, me, dict(zip(Station, (300, *typical), strict=True)))
    out = client.get("me/records/prediction", headers=me).json()
    assert out["runs"] == {"low": 2592, "high": 2928}
    assert out["stations"] == {"low": 2490, "high": 2789}
    assert out["total"] == {"low": 2592 + 2490 + 330, "high": 2928 + 2789 + 540}
    assert out["focus"] == "sled_pull"
    assert 70 < out["focus_gain"] < 100
    # O simulado recente vale mais que um treino do mesmo dia e quase não cresce na prova.
    old = str(today() - timedelta(days=30))
    add_times(client, me, {"run": 330}, source="simulation", day=old)
    out = client.get("me/records/prediction", headers=me).json()
    assert out["runs"] == {"low": 2640, "high": 2772}
    # Simulado antigo demais não.
    record = next(r for r in client.get("me/records", headers=me).json() if r["station"] == "run")
    simulated = next(t for t in record["times"] if t["source"] == "simulation")
    client.delete(f"me/records/{simulated['id']}", headers=me)
    add_times(client, me, {"run": 330}, source="simulation", day=str(today() - timedelta(days=200)))
    out = client.get("me/records/prediction", headers=me).json()
    assert out["runs"]["low"] == 2592


# Conteúdos e arquivos


def test_student_sees_only_published_content(client, login):
    admin, me = login(Role.admin), login()
    body = {"kind": "nutrition", "title": "Água", "body": "Beba água."}
    created = client.post("admin/articles", json=body, headers=admin).json()
    assert client.get("me/nutrition", headers=me).json()["articles"] == []
    url = f"admin/articles/{created['id']}"
    client.put(url, json=body | {"published": True}, headers=admin)
    assert [a["title"] for a in client.get("me/nutrition", headers=me).json()["articles"]] == [
        "Água"
    ]
    assert client.get("me/faq", headers=me).json() == []
    for method, path in (("GET", "admin/articles"), ("DELETE", url)):
        assert client.request(method, path, headers=me).status_code == 403
    assert client.delete(url, headers=admin).status_code == 204
    assert client.get("me/nutrition", headers=me).json()["articles"] == []


def test_nutrition_file_is_private(client, login, db):
    admin, coach = login(Role.admin), login(Role.coach)
    me, other = login(), login(email="outra@example.com")
    student_id = db.scalar(select(Profile.id).where(Profile.email == "student@example.com"))
    url = f"admin/students/{student_id}/nutrition-files"
    body = {"name": "plano á.pdf", "nutritionist": "Nutri", "crn": "CRN-3 123", "content": PDF}
    for bad in ({"crn": "sem número"}, {"nutritionist": ""}, {"content": "###"}):
        assert client.post(url, json=body | bad, headers=admin).status_code == 422
    fake = base64.b64encode(b"<html>").decode()
    assert code(client.post(url, json=body | {"content": fake}, headers=admin)) == "INVALID_FILE"
    big = base64.b64encode(b"%PDF-" + b"0" * 5 * 1024 * 1024).decode()
    assert code(client.post(url, json=body | {"content": big}, headers=admin)) == "FILE_TOO_BIG"
    assert client.post(url, json=body, headers=coach).status_code == 403
    [file] = client.post(url, json=body, headers=admin).json()

    [mine] = client.get("me/nutrition", headers=me).json()["files"]
    assert mine["crn"] == "CRN-3 123"
    link = f"nutrition-files/{file['id']}"
    got = client.get(link, headers=me)
    assert got.content == b"%PDF-1.4 teste"
    assert got.headers["content-disposition"].startswith("attachment")
    assert client.get(link, headers=admin).status_code == 200
    assert client.get(link).status_code == 401
    for stranger in (other, coach):
        assert client.get(link, headers=stranger).status_code == 404
    assert client.get("me/nutrition", headers=other).json()["files"] == []
    assert client.delete(f"admin/nutrition-files/{file['id']}", headers=admin).status_code == 204
    assert client.get(link, headers=me).status_code == 404


# Assistente


@pytest.fixture
def asked(monkeypatch):
    """Provedor falso: guarda o que seria enviado."""
    calls = []

    def post(url, headers, json, timeout):
        calls.append(json)
        answer = {"choices": [{"message": {"content": " Oi! "}}]}
        return httpx.Response(200, json=answer, request=httpx.Request("POST", url))

    monkeypatch.setattr(config, "ai_api_key", "chave-de-teste")
    monkeypatch.setattr(ai.httpx, "post", post)
    return calls


def set_birth(db, years, email="student@example.com"):
    person = db.scalar(select(Profile).where(Profile.email == email))
    person.birth_date = today() - timedelta(days=round(years * 365.25))
    db.commit()


def ask(client, headers, question="Como empurrar o trenó?", **extra):
    return client.post("me/assistant", json={"question": question} | extra, headers=headers)


def test_assistant_off_and_age(client, login, db, monkeypatch):
    me = login()
    assert client.get("me/assistant", headers=me).json()["state"] == "off"
    assert code(ask(client, me)) == "AI_OFF"
    monkeypatch.setattr(config, "ai_api_key", "chave-de-teste")
    assert code(ask(client, me)) == "BIRTH_DATE_REQUIRED"
    set_birth(db, 17)
    assert code(ask(client, me)) == "ADULTS_ONLY"
    # O provedor falso não funciona fora do computador local.
    monkeypatch.setattr(config, "ai_api_key", "")
    monkeypatch.setattr(config, "ai_provider", "fake")
    assert ai.available()
    monkeypatch.setattr(config, "environment", "production")
    assert not ai.available()


def test_assistant_sends_box_content_and_nothing_personal(client, login, db, asked):
    me = login()
    set_birth(db, 30)
    for title, public in (("Trenó baixo", True), ("Rascunho secreto", False)):
        db.add(Article(kind=ArticleKind.faq, title=title, body="Quadril baixo.", published=public))
    for day, title, publish in (
        (today(), "Motor", now() - timedelta(hours=1)),
        (today() + timedelta(days=1), "Surpresa", None),
    ):
        block = {"kind": "main", "title": "", "description": "Corra", "minutes": 5, "loads": {}}
        db.add(
            Workout(day=day, title=title, kind=ResultKind.none, blocks=[block], publish_at=publish)
        )
    db.commit()
    history = [
        {"role": "user", "text": "Estou com dor no joelho"},
        {"role": "user", "text": "Meu CPF é 123.456.789-09"},
    ]
    question = "Me chame em ana@example.com ou (19) 99999-0000. 4 x 400 m em 90 s é bom?"
    out = ask(client, me, question, history=history).json()
    assert out == {"answer": "Oi!", "left": 9}
    sent = str(asked[0])
    assert "Trenó baixo" in sent and "Motor" in sent and "4 x 400 m em 90 s" in sent
    hidden = ("Rascunho secreto", "Surpresa", "ana@", "99999", "456", "joelho", "Pessoa")
    for secret in (*hidden, "student@example.com"):
        assert secret not in sent
    assert client.post("me/assistant", json={"question": "oi"}).status_code == 401


def test_health_question_never_leaves(client, login, db, asked):
    me = login()
    set_birth(db, 30)
    for question in ("Tô com DOR no ombro", "Monta uma dieta?", "lesão no joelho", "Que remédio?"):
        out = ask(client, me, question).json()
        assert "nutricionista" in out["answer"] and out["left"] == 10
    assert asked == []


def test_assistant_limits(client, login, db, asked, monkeypatch):
    me, other = login(), login(email="outra@example.com")
    set_birth(db, 30)
    set_birth(db, 30, "outra@example.com")
    monkeypatch.setattr(config, "ai_daily_per_student", 2)
    monkeypatch.setattr(config, "ai_daily_total", 3)
    assert [ask(client, me).json()["left"] for _ in range(2)] == [1, 0]
    assert code(ask(client, me)) == "CHAT_LIMIT"
    assert ask(client, other).status_code == 200
    assert code(ask(client, other)) == "CHAT_FULL"
    assert len(asked) == 3
    # No dia seguinte, a conta recomeça.
    for usage in db.scalars(select(ChatUsage)):
        usage.day = today() - timedelta(days=1)
    db.commit()
    assert ask(client, me).json()["left"] == 1


@pytest.mark.parametrize("answer", [429, 500, "vazia", "estranha", "tempo"])
def test_provider_failure_gives_the_question_back(client, login, db, asked, monkeypatch, answer):
    def post(url, **_):
        if answer == "tempo":
            raise httpx.ReadTimeout("demorou")
        body = {"choices": [{"message": {"content": None}}]} if answer == "vazia" else []
        status = answer if isinstance(answer, int) else 200
        return httpx.Response(status, json=body, request=httpx.Request("POST", url))

    monkeypatch.setattr(ai.httpx, "post", post)
    me = login()
    set_birth(db, 30)
    assert code(ask(client, me)) == "AI_FAILED"
    assert client.get("me/assistant", headers=me).json()["left"] == 10


def test_eighteenth_birthday(client, login, db, asked):
    me = login()
    person = db.scalar(select(Profile).where(Profile.email == "student@example.com"))
    day = datetime.combine(today(), time(), BOX_TZ).date()
    if (day.month, day.day) == (2, 29):
        pytest.skip("29 de fevereiro")
    person.birth_date = day.replace(year=day.year - 18)
    db.commit()
    assert client.get("me/assistant", headers=me).json()["state"] == "ready"
