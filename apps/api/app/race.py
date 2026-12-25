"""Race Predictor: estimativa do tempo de prova. Fórmula simples, sem IA.

8 x corrida de 1 km x cansaço + as 8 estações + transições.
"""

from datetime import timedelta

from app.clock import today
from app.models import Category, Station, StationResult, TimeSource
from app.schemas import PredictionOut, RangeOut, UsedTimeOut

# Quanto o tempo de treino costuma crescer na prova: (melhor caso, pior caso).
# São suposições nossas, a ajustar com resultados reais dos alunos. No simulado o
# cansaço já está no tempo.
RUN_FATIGUE = {TimeSource.training: (1.08, 1.22), TimeSource.simulation: (1.0, 1.05)}
STATION_FATIGUE = {TimeSource.training: (1.0, 1.12), TimeSource.simulation: (1.0, 1.04)}
TRANSITIONS = (330, 540)
SIMULATION_DAYS = 90

# Medianas de atletas com cerca de 1h30 de prova (roxlyfe.com, 2022, amostra pequena).
# Só a proporção entre as estações é usada, para achar a que está fora do nível do aluno.
STATIONS = list(Station)[1:]
TYPICAL_MEN = dict(zip(STATIONS, (257, 220, 391, 315, 275, 152, 322, 458), strict=True))
TYPICAL_WOMEN = dict(zip(STATIONS, (291, 228, 396, 293, 312, 165, 325, 380), strict=True))
MIN_GAIN = 10  # segundos; abaixo disso, está equilibrado


def _chosen(times: list[StationResult]) -> StationResult:
    """O tempo mais recente, dando preferência a um simulado dos últimos meses."""
    limit = today() - timedelta(days=SIMULATION_DAYS)
    recent = [t for t in times if t.source == TimeSource.simulation and t.day >= limit]
    return max(recent or times, key=lambda t: (t.day, t.source == TimeSource.simulation))


def _focus(used: dict[Station, StationResult], category: Category | None):
    women = category in (Category.women_open, Category.women_pro)
    typical = TYPICAL_WOMEN if women else TYPICAL_MEN
    level = sum(used[s].seconds for s in STATIONS) / sum(typical.values())
    gains = {s: round(used[s].seconds - typical[s] * level) for s in STATIONS}
    station = max(gains, key=gains.get)
    return (station, gains[station]) if gains[station] >= MIN_GAIN else (None, None)


def predict(times: list[StationResult], category: Category | None) -> PredictionOut:
    by_station = {s: [t for t in times if t.station == s] for s in Station}
    missing = [s for s, own in by_station.items() if not own]
    if missing:
        return PredictionOut(missing=missing)
    used = {s: _chosen(own) for s, own in by_station.items()}
    run = used[Station.run]
    runs = [8 * run.seconds * factor for factor in RUN_FATIGUE[run.source]]
    stations = [
        sum(used[s].seconds * STATION_FATIGUE[used[s].source][case] for s in STATIONS)
        for case in (0, 1)
    ]
    parts = [RangeOut(low=round(p[0]), high=round(p[1])) for p in (runs, stations, TRANSITIONS)]
    focus, gain = _focus(used, category)
    return PredictionOut(
        missing=[],
        total=RangeOut(low=sum(p.low for p in parts), high=sum(p.high for p in parts)),
        runs=parts[0],
        stations=parts[1],
        transitions=parts[2],
        focus=focus,
        focus_gain=gain,
        used=[UsedTimeOut.model_validate(t) for t in used.values()],
    )
