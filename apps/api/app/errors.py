from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse


class AppError(Exception):
    def __init__(self, code: str, message: str, status: int = 400):
        self.code, self.message, self.status = code, message, status


def not_found(message: str = "Não encontrado.") -> AppError:
    return AppError("NOT_FOUND", message, 404)


def _body(code: str, message: str, fields: dict[str, str] | None = None) -> dict:
    return {"error": {"code": code, "message": message, "fields": fields or {}}}


FIELD_MESSAGES = {
    "missing": "Preencha este campo.",
    "string_too_short": "Muito curto.",
    "string_too_long": "Muito longo.",
    "value_error": "Valor inválido.",
}


def register(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    def on_app_error(_: Request, exc: AppError) -> JSONResponse:
        return JSONResponse(_body(exc.code, exc.message), exc.status)

    @app.exception_handler(RequestValidationError)
    def on_validation(_: Request, exc: RequestValidationError) -> JSONResponse:
        fields = {
            str(e["loc"][-1]): FIELD_MESSAGES.get(e["type"], "Valor inválido.")
            for e in exc.errors()
        }
        return JSONResponse(_body("INVALID_INPUT", "Confira os campos destacados.", fields), 422)
