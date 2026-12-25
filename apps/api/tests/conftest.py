import os

TEST_URL = "postgresql+psycopg://pure@127.0.0.1:54329/pure_test"
os.environ["DATABASE_URL"] = os.environ.get("TEST_DATABASE_URL", TEST_URL)
os.environ["ENVIRONMENT"] = "local"
# Os testes nunca chamam o provedor de verdade, mesmo com chave no .env.
os.environ["AI_API_KEY"] = ""
os.environ["AI_PROVIDER"] = "http"

import pytest  # noqa: E402
from alembic import command  # noqa: E402
from alembic.config import Config as AlembicConfig  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import text  # noqa: E402

from app.cli import base_data  # noqa: E402
from app.db import SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Base, Profile, Role  # noqa: E402
from app.security import hash_password  # noqa: E402

PASSWORD = "senha-de-teste"
PASSWORD_HASH = hash_password(PASSWORD)


@pytest.fixture(scope="session", autouse=True)
def schema():
    assert engine.url.database.endswith("_test")
    with engine.begin() as conn:
        conn.execute(text("DROP SCHEMA public CASCADE"))
        conn.execute(text("CREATE SCHEMA public"))
    command.upgrade(AlembicConfig("alembic.ini"), "head")
    yield
    # Os testes do navegador usam este mesmo banco: não deixa contas para trás.
    empty_database()


def empty_database():
    assert engine.url.database.endswith("_test")
    tables = ", ".join(t.name for t in Base.metadata.sorted_tables)
    with engine.begin() as conn:
        conn.execute(text(f"TRUNCATE {tables} CASCADE"))


@pytest.fixture
def db(schema):
    empty_database()
    with SessionLocal() as session:
        base_data(session)
        session.commit()
        yield session


@pytest.fixture
def client(db):
    return TestClient(app, base_url="http://test/api/v1/")


@pytest.fixture
def login(db, client):
    """Cria uma pessoa com o papel pedido e devolve os cabeçalhos dela."""

    def _login(role: Role = Role.student, email: str | None = None) -> dict[str, str]:
        email = email or f"{role}@example.com"
        db.add(Profile(name=f"Pessoa {role}", email=email, role=role, password_hash=PASSWORD_HASH))
        db.commit()
        response = client.post("auth/login", json={"email": email, "password": PASSWORD})
        return {"Authorization": f"Bearer {response.json()['token']}"}

    return _login
