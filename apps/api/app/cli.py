"""Comandos: python -m app.cli create-admin | seed"""

import sys
from datetime import datetime, time, timedelta
from getpass import getpass

from pydantic import TypeAdapter, ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.booking import monday
from app.clock import BOX_TZ, today
from app.config import config
from app.db import SessionLocal
from app.demo_class import demo_class
from app.models import (
    Article,
    ArticleKind,
    Booking,
    BookingStatus,
    Category,
    ClassSession,
    ClassTemplate,
    Consent,
    ConsentKind,
    Lead,
    Membership,
    Plan,
    Profile,
    Result,
    ResultKind,
    Role,
    SiteSettings,
    Station,
    StationResult,
    TimeSource,
    Workout,
)
from app.routes.auth import DEMO_LOGINS, TERMS_VERSION
from app.schemas import Email, Password
from app.security import hash_password

# Contas fictícias, só para o banco local. O comando se recusa a rodar fora dele.
DEMO_PASSWORD = "treino-local"
DEMO_PEOPLE = [
    ("Dono (exemplo)", DEMO_LOGINS[Role.admin], Role.admin, None, 0),
    ("Professor (exemplo)", DEMO_LOGINS[Role.coach], Role.coach, None, 0),
    ("Aluno Um (exemplo)", DEMO_LOGINS[Role.student], Role.student, "3x por semana", 24),
    ("Aluno Dois (exemplo)", "aluno2@example.com", Role.student, "2x por semana", 4),
]


def create_admin() -> None:
    name = input("Nome: ").strip()
    email = TypeAdapter(Email).validate_python(input("E-mail: ").strip())
    password = TypeAdapter(Password).validate_python(getpass("Senha (mínimo 8): "))
    with SessionLocal() as db:
        if db.scalar(select(Profile.id).where(Profile.email == email)):
            sys.exit("Já existe uma conta com este e-mail.")
        db.add(
            Profile(name=name, email=email, role=Role.admin, password_hash=hash_password(password))
        )
        base_data(db)
        db.commit()
    print("Administrador criado.")


def base_data(db: Session) -> None:
    """Dados do box vistos no Google e no Instagram. A confirmar com o dono."""
    if not db.scalar(select(SiteSettings)):
        db.add(
            SiteSettings(
                whatsapp="19993973461",
                address="R. Jacinto Franzini, 40, Jardim Santa Cruz, Araras/SP",
                hours=[
                    {"label": "Segunda a sexta", "periods": "5h às 9h e 16h às 20h"},
                    {"label": "Sábado", "periods": "7h às 8h30"},
                ],
            )
        )
    if not db.scalar(select(Plan.id).limit(1)):
        for limit, price in ((1, 12000), (2, 19000), (3, 22000)):
            db.add(Plan(name=f"{limit}x por semana", weekly_limit=limit, price_cents=price))
    db.flush()


def demo_schedule(db: Session) -> None:
    """Grade de exemplo dentro dos horários do Google. A grade real é com o dono."""
    coach = db.scalar(select(Profile.id).where(Profile.email == "coach@example.com"))
    # A grade entra direto no banco: a agenda precisa ser gerada de novo a partir de hoje.
    db.scalar(select(SiteSettings)).generated_until = None
    weekdays = [(day, hour, 60) for day in range(5) for hour in (5, 6, 7, 8, 16, 17, 18, 19)]
    for weekday, hour, minutes in [*weekdays, (5, 7, 90)]:
        db.add(
            ClassTemplate(
                weekday=weekday,
                start_time=time(hour),
                duration_min=minutes,
                capacity=12,
                coach_id=coach,
                valid_from=today(),
            )
        )


def demo_history(db: Session) -> None:
    """Treinos passados do Aluno Um. Só semanas anteriores, para não gastar o limite desta."""
    student = db.scalar(select(Profile.id).where(Profile.email == "aluno@example.com"))
    done = Booking.status == BookingStatus.attended
    if db.scalar(select(Booking.id).where(Booking.student_id == student, done).limit(1)):
        return
    coach = db.scalar(select(Profile.id).where(Profile.email == "coach@example.com"))
    for week in range(1, 6):
        for weekday in (0, 2, 4):
            day = monday(today()) - timedelta(weeks=week) + timedelta(days=weekday)
            starts_at = datetime.combine(day, time(18), BOX_TZ)
            session = ClassSession(
                day=day,
                starts_at=starts_at,
                ends_at=starts_at + timedelta(hours=1),
                capacity=12,
                coach_id=coach,
            )
            db.add(session)
            db.flush()
            missed = (week, weekday) in ((2, 4), (4, 0))
            db.add(
                Booking(
                    session_id=session.id,
                    student_id=student,
                    status=BookingStatus.no_show if missed else BookingStatus.attended,
                    counts=True,
                )
            )


def _block(kind: str, minutes: int | None, title: str, text: str, loads: dict | None = None):
    return {
        "kind": kind,
        "minutes": minutes,
        "title": title,
        "description": text,
        "loads": loads or {},
    }


WARMUP = _block("warmup", 10, "", "400 m leve\n10 agachamentos\n10 flexões\nMobilidade de quadril")
SLED = {"women_open": "102 kg", "women_pro": "152 kg", "men_open": "152 kg", "men_pro": "202 kg"}
BALL = {"women_open": "4 kg", "women_pro": "6 kg", "men_open": "6 kg", "men_pro": "9 kg"}
SQUAT = "Agachamento frontal\n5 séries de 3\nSuba a carga até um 3RM"
# Um por dia, de segunda a sábado: (nome, tipo, blocos).
DEMO_WORKOUTS = [
    (
        "Motor ligado",
        ResultKind.time,
        [WARMUP, _block("main", 30, "4 voltas", "800 m de corrida\n20 wall balls", BALL)],
    ),
    (
        "Dia de força",
        ResultKind.load,
        [WARMUP, _block("strength", 25, "", SQUAT), _block("finisher", 5, "", "Prancha, 5 x 40 s")],
    ),
    (
        "Trenó pesado",
        ResultKind.time,
        [
            WARMUP,
            _block("main", 28, "3 voltas", "600 m de corrida\n50 m de sled push", SLED),
        ],
    ),
    (
        "Sem parar",
        ResultKind.reps,
        [WARMUP, _block("main", 20, "AMRAP", "10 burpees\n15 wall balls\nSome tudo", BALL)],
    ),
    (
        "Simulado curto",
        ResultKind.time,
        [
            WARMUP,
            _block(
                "main",
                35,
                "",
                "1.000 m de corrida\n1.000 m de remo\n1.000 m de corrida\n50 m de sled push",
                SLED,
            ),
        ],
    ),
    (
        "Sábado em dupla",
        ResultKind.none,
        [WARMUP, _block("main", 50, "Em dupla", "6 km de corrida, revezando a cada 500 m")],
    ),
]


# O recado do professor em cada dia, na mesma ordem.
DEMO_NOTES = [
    "Ritmo de conversa na primeira volta. Quem sair forte demais paga na terceira.",
    "Só suba a carga se o tronco continuar firme. Descanse 2 minutos entre as séries.",
    "Braços estendidos e passos curtos no trenó. Não pare no meio da pista.",
    "Escolha um ritmo que dê para manter até o fim. Divida os wall balls antes de cansar.",
    "Hoje é teste. Anote o tempo: vamos repetir daqui a um mês e comparar.",
    "Combinem a troca antes de largar. Quem descansa puxa o parceiro.",
]


def demo_workouts(db: Session) -> None:
    """Da próxima semana até cinco atrás, com resultados dos dois alunos. Só cria o que falta."""
    first = db.scalar(select(Profile).where(Profile.email == "aluno@example.com"))
    second = db.scalar(select(Profile).where(Profile.email == "aluno2@example.com"))
    for person in (first, second):
        person.category = person.category or Category.men_open
        joined = select(Consent.id).where(
            Consent.profile_id == person.id,
            Consent.kind == ConsentKind.ranking,
            Consent.revoked_at.is_(None),
        )
        if not db.scalar(joined):
            db.add(
                Consent(profile_id=person.id, kind=ConsentKind.ranking, text_version=TERMS_VERSION)
            )
    for week in range(-1, 6):
        for weekday, (title, kind, blocks) in enumerate(DEMO_WORKOUTS):
            day = monday(today()) - timedelta(weeks=week) + timedelta(days=weekday)
            existing = db.scalar(select(Workout).where(Workout.day == day))
            if existing:
                if existing.notes == "Treino de exemplo.":
                    existing.notes = DEMO_NOTES[weekday]
                continue
            workout = Workout(
                day=day,
                title=title,
                kind=kind,
                blocks=blocks,
                notes=DEMO_NOTES[weekday],
                publish_at=datetime.combine(day - timedelta(days=7), time(5), BOX_TZ),
            )
            db.add(workout)
            db.flush()
            # Segunda, quarta e sexta, como em demo_history. A última sexta fica sem
            # resultado, para dar para registrar um.
            if week <= 0 or weekday not in (0, 2, 4) or (week, weekday) == (1, 4):
                continue
            if (week, weekday) not in ((2, 4), (4, 0)):
                db.add(_demo_result(workout, first, 1500 + 24 * week + 90 * weekday, week))
            db.add(_demo_result(workout, second, 1590 + 11 * week + 80 * weekday, week + 1))


def _demo_result(workout: Workout, person: Profile, value: int, effort: int) -> Result:
    return Result(
        workout_id=workout.id,
        student_id=person.id,
        value=value,
        effort=min(10, 5 + effort),
        scaled=False,
        category=person.category,
    )


def demo_records(db: Session) -> None:
    """Dois tempos por estação, com melhora. Falta uma, para o aluno ver como registrar."""
    student = db.scalar(select(Profile.id).where(Profile.email == "aluno@example.com"))
    if db.scalar(select(StationResult.id).limit(1)):
        return
    bests = (285, 262, 171, 318, 345, 274, 128, 290)
    for station, seconds in zip(list(Station)[:8], bests, strict=True):
        for days, extra in ((40, 24), (12, 0)):
            db.add(
                StationResult(
                    student_id=student,
                    station=station,
                    seconds=seconds + extra,
                    day=today() - timedelta(days=days),
                    source=TimeSource.training,
                )
            )


DEMO_ARTICLES = [
    (
        ArticleKind.faq,
        "O que levar no primeiro treino?",
        "Roupa leve, tênis de corrida, água e uma toalha. Chegue 10 minutos antes para conhecer "
        "o espaço e falar com o professor.",
    ),
    (
        ArticleKind.faq,
        "Como empurrar o trenó (Sled Push)?",
        "Braços firmes, tronco inclinado e quadril baixo. Dê passos curtos e não pare: arrancar "
        "de novo cansa mais do que manter o trenó andando.",
    ),
    (
        ArticleKind.faq,
        "Como fazer wall ball sem perder repetição?",
        "Desça até o quadril passar da linha do joelho e suba usando as pernas. A bola precisa "
        "tocar o alvo. Divida em séries que você consiga cumprir desde o começo.",
    ),
    (
        ArticleKind.nutrition,
        "Antes do treino",
        "Evite testar comida nova em dia de treino forte. Muita gente se sente melhor com uma "
        "refeição leve algumas horas antes. Observe o que funciona para você.",
    ),
    (
        ArticleKind.nutrition,
        "Água ao longo do dia",
        "Chegue ao treino já hidratado e leve sua garrafa. Em dias quentes, a necessidade aumenta.",
    ),
]


def demo_articles(db: Session) -> None:
    if db.scalar(select(Article.id).limit(1)):
        return
    for kind, title, body in DEMO_ARTICLES:
        body += "\n\nTexto de exemplo, a revisar pelo box."
        db.add(Article(kind=kind, title=title, body=body, published=True))


def seed() -> None:
    if config.environment != "local":
        sys.exit("O seed só roda com ENVIRONMENT=local.")
    with SessionLocal() as db:
        base_data(db)
        for name, email, role, plan_name, days in DEMO_PEOPLE:
            if db.scalar(select(Profile.id).where(Profile.email == email)):
                continue
            person = Profile(
                name=name, email=email, role=role, password_hash=hash_password(DEMO_PASSWORD)
            )
            db.add(person)
            db.flush()
            if plan_name:
                plan = db.scalar(select(Plan).where(Plan.name == plan_name))
                db.add(
                    Membership(
                        student_id=person.id,
                        plan_id=plan.id,
                        starts_on=today() - timedelta(days=6),
                        ends_on=today() + timedelta(days=days),
                        weekly_limit=plan.weekly_limit,
                        price_cents=plan.price_cents,
                    )
                )
        if not db.scalar(select(ClassTemplate.id).limit(1)):
            demo_schedule(db)
        demo_history(db)
        demo_workouts(db)
        demo_records(db)
        demo_articles(db)
        demo_class(db, hash_password(DEMO_PASSWORD))
        if not db.scalar(select(Lead.id).limit(1)):
            db.add(Lead(name="Interessado (exemplo)", whatsapp="19900000000"))
        db.commit()
    print("Dados de exemplo prontos. As contas estão em app/cli.py.")


if __name__ == "__main__":
    commands = {"create-admin": create_admin, "seed": seed}
    command = commands.get(sys.argv[1] if len(sys.argv) > 1 else "")
    if not command:
        sys.exit(__doc__)
    try:
        command()
    except ValidationError:
        sys.exit("E-mail inválido ou senha com menos de 8 caracteres.")
