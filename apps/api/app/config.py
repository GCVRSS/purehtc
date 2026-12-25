from pathlib import Path
from typing import Literal

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Config(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=Path(__file__).parent.parent / ".env", extra="ignore"
    )

    environment: str = "production"
    database_url: str
    web_url: str = "http://localhost:3000"
    session_days: int = 30
    invite_days: int = 7
    reset_hours: int = 24

    # Assistente. Sem chave, ele fica desligado e o resto funciona. "fake" só vale no local.
    ai_provider: Literal["http", "fake"] = "http"
    ai_api_key: str = ""
    ai_base_url: str = "https://api.groq.com/openai/v1"
    ai_model: str = "openai/gpt-oss-120b"
    ai_reasoning_effort: str = "low"  # vazio para modelos sem essa opção
    ai_daily_per_student: int = 10
    ai_daily_total: int = 90

    @field_validator("database_url")
    @classmethod
    def use_psycopg(cls, url: str) -> str:
        """Os serviços de hospedagem entregam postgres:// ou postgresql://."""
        scheme, separator, rest = url.partition("://")
        if scheme in ("postgres", "postgresql"):
            return f"postgresql+psycopg{separator}{rest}"
        return url


config = Config()
