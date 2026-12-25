from datetime import UTC, date, datetime
from zoneinfo import ZoneInfo

BOX_TZ = ZoneInfo("America/Sao_Paulo")


def now() -> datetime:
    return datetime.now(UTC)


def today() -> date:
    """O dia de hoje no box, não no servidor."""
    return datetime.now(BOX_TZ).date()
