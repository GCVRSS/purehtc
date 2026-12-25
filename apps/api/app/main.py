from fastapi import FastAPI

from app import errors
from app.body_limit import BodyLimit
from app.config import config
from app.routes import (
    admin,
    agenda,
    assistant,
    auth,
    content,
    me,
    plans,
    privacy,
    public,
    records,
    schedule,
    workouts,
)

local = config.environment == "local"
app = FastAPI(
    title="Pure Training Club",
    docs_url="/docs" if local else None,
    redoc_url=None,
    openapi_url="/openapi.json" if local else None,
)
errors.register(app)
app.add_middleware(BodyLimit)
MODULES = (
    public,
    auth,
    me,
    schedule,
    admin,
    plans,
    agenda,
    workouts,
    records,
    content,
    assistant,
    privacy,
)
for module in MODULES:
    app.include_router(module.router, prefix="/api/v1")
