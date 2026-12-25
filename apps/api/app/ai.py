"""Conversa com o provedor de IA. Serve qualquer um compatível com a API da OpenAI."""

import re

import httpx

from app.config import config

TIMEOUT = 8  # o site desiste em 10 segundos


class AiError(Exception):
    pass


def _fake() -> bool:
    return config.ai_provider == "fake" and config.environment == "local"


def available() -> bool:
    return _fake() or bool(config.ai_api_key)


# E-mail e sequências longas de números: telefone, CPF, cartão.
PERSONAL = re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+|\+?\(?\d(?:\)?[ ./-]?\(?\d){7,}")


def clean(text: str) -> str:
    return PERSONAL.sub("[removido]", text)


def ask(system: str, turns: list[dict[str, str]]) -> str:
    """turns: [{"role": "user" | "assistant", "content": ...}], a pergunta por último."""
    turns = [turn | {"content": clean(turn["content"])} for turn in turns]
    if _fake():
        return f"Resposta simulada para: {turns[-1]['content']}"
    body = {
        "model": config.ai_model,
        "messages": [{"role": "system", "content": system}, *turns],
        "max_completion_tokens": 900,
        "temperature": 0.2,
    }
    if config.ai_reasoning_effort:
        body["reasoning_effort"] = config.ai_reasoning_effort
    try:
        response = httpx.post(
            f"{config.ai_base_url.rstrip('/')}/chat/completions",
            headers={"Authorization": f"Bearer {config.ai_api_key}"},
            json=body,
            timeout=TIMEOUT,
        )
        response.raise_for_status()
        answer = (response.json()["choices"][0]["message"]["content"] or "").strip()
    except (httpx.HTTPError, ValueError, LookupError, TypeError, AttributeError) as error:
        raise AiError(type(error).__name__) from error
    if not answer:
        raise AiError("resposta vazia")
    return answer
