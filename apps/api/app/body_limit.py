from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

# PDF de 5 MB em base64, com folga.
MAX_BODY = 7_500_000


class BodyLimit:
    """Recusa corpo grande antes de ler. Sem tamanho declarado, também não entra."""

    def __init__(self, app: ASGIApp):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http":
            headers = dict(scope["headers"])
            length = headers.get(b"content-length", b"0")
            if b"transfer-encoding" in headers or not length.isdigit() or int(length) > MAX_BODY:
                error = {
                    "code": "BODY_TOO_BIG",
                    "message": "O envio é grande demais.",
                    "fields": {},
                }
                await JSONResponse({"error": error}, 413)(scope, receive, send)
                return
        await self.app(scope, receive, send)
