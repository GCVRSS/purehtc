import enum
import uuid
from datetime import date, datetime, time

from sqlalchemy import (
    CheckConstraint,
    Date,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    MetaData,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


class Base(DeclarativeBase):
    metadata = MetaData(
        naming_convention={
            "ix": "ix_%(column_0_label)s",
            "uq": "uq_%(table_name)s_%(column_0_name)s",
            "ck": "ck_%(table_name)s_%(constraint_name)s",
            "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
            "pk": "pk_%(table_name)s",
        }
    )
    type_annotation_map = {datetime: DateTime(timezone=True)}


class Role(enum.StrEnum):
    student = "student"
    coach = "coach"
    admin = "admin"


class LinkKind(enum.StrEnum):
    invite = "invite"
    reset = "reset"


class ConsentKind(enum.StrEnum):
    terms = "terms"
    ranking = "ranking"
    image = "image"


class LeadStatus(enum.StrEnum):
    new = "new"
    contacted = "contacted"
    enrolled = "enrolled"


class Category(enum.StrEnum):
    women_open = "women_open"
    women_pro = "women_pro"
    men_open = "men_open"
    men_pro = "men_pro"


class ResultKind(enum.StrEnum):
    time = "time"  # segundos
    reps = "reps"
    load = "load"  # quilos
    none = "none"  # só esforço


class Station(enum.StrEnum):
    """Na ordem da prova. A corrida vem antes de cada estação."""

    run = "run"  # 1 km
    ski = "ski"
    sled_push = "sled_push"
    sled_pull = "sled_pull"
    burpee = "burpee"
    row = "row"
    farmers = "farmers"
    lunges = "lunges"
    wall_balls = "wall_balls"


class TimeSource(enum.StrEnum):
    training = "training"
    simulation = "simulation"


class SessionStatus(enum.StrEnum):
    scheduled = "scheduled"
    cancelled = "cancelled"


class BookingStatus(enum.StrEnum):
    booked = "booked"
    waitlisted = "waitlisted"
    attended = "attended"
    no_show = "no_show"
    late_cancelled = "late_cancelled"
    cancelled = "cancelled"


class ArticleKind(enum.StrEnum):
    nutrition = "nutrition"
    faq = "faq"


class CancelOrigin(enum.StrEnum):
    student = "student"
    box = "box"
    class_cancelled = "class_cancelled"


def _enum(cls: type[enum.StrEnum]) -> Enum:
    # Texto com CHECK: acrescentar um valor depois é uma migração simples.
    return Enum(cls, native_enum=False, length=20, name=cls.__name__.lower())


class Entity:
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(server_default=func.now(), onupdate=func.now())


class Profile(Entity, Base):
    __tablename__ = "profiles"

    name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(254), unique=True)
    phone: Mapped[str | None] = mapped_column(String(20))
    birth_date: Mapped[date | None]
    role: Mapped[Role] = mapped_column(_enum(Role))
    category: Mapped[Category | None] = mapped_column(_enum(Category))
    goal: Mapped[str | None] = mapped_column(String(280))
    active: Mapped[bool] = mapped_column(default=True)
    password_hash: Mapped[str] = mapped_column(Text)
    # Dados pessoais apagados a pedido. A linha fica só para aulas e contratos.
    erased_at: Mapped[datetime | None]

    memberships: Mapped[list["Membership"]] = relationship(
        back_populates="student", order_by="Membership.ends_on.desc()"
    )

    __table_args__ = (CheckConstraint("email = lower(email)", name="email_lower"),)


class AuthSession(Entity, Base):
    __tablename__ = "auth_sessions"

    profile_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("profiles.id", ondelete="CASCADE"), index=True
    )
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    expires_at: Mapped[datetime]

    profile: Mapped[Profile] = relationship()


class LoginFailure(Entity, Base):
    __tablename__ = "login_failures"

    email: Mapped[str] = mapped_column(String(254))

    __table_args__ = (Index("ix_login_failures_email_created", "email", "created_at"),)


class Plan(Entity, Base):
    __tablename__ = "plans"

    name: Mapped[str] = mapped_column(String(80), unique=True)
    weekly_limit: Mapped[int | None]
    price_cents: Mapped[int]
    active: Mapped[bool] = mapped_column(default=True)
    show_on_site: Mapped[bool] = mapped_column(default=True)

    __table_args__ = (
        CheckConstraint("price_cents >= 0", name="price_positive"),
        CheckConstraint("weekly_limit > 0", name="limit_positive"),
    )


class Membership(Entity, Base):
    """Copia limite e preço do plano: mudar o plano não altera contratos."""

    __tablename__ = "memberships"

    student_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("profiles.id"), index=True)
    plan_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("plans.id"))
    starts_on: Mapped[date] = mapped_column(Date)
    ends_on: Mapped[date] = mapped_column(Date)
    weekly_limit: Mapped[int | None]
    # Total de aulas do contrato. Só o treino experimental usa.
    class_limit: Mapped[int | None]
    price_cents: Mapped[int]
    paid_on: Mapped[date | None]  # marcado à mão pelo dono

    student: Mapped[Profile] = relationship(back_populates="memberships")
    plan: Mapped[Plan] = relationship()

    # A migração também cria uma restrição que impede períodos sobrepostos.
    __table_args__ = (CheckConstraint("ends_on >= starts_on", name="period"),)


class Invite(Entity, Base):
    """Link de uso único: convite de acesso ou nova senha."""

    __tablename__ = "invites"

    kind: Mapped[LinkKind] = mapped_column(_enum(LinkKind))
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(254), index=True)
    role: Mapped[Role] = mapped_column(_enum(Role))
    plan_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("plans.id"))
    expires_at: Mapped[datetime]
    accepted_at: Mapped[datetime | None]
    revoked_at: Mapped[datetime | None]
    created_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("profiles.id"))

    plan: Mapped[Plan | None] = relationship()


class Consent(Entity, Base):
    """Histórico: revogar preenche revoked_at; aceitar de novo cria outra linha."""

    __tablename__ = "consents"

    profile_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("profiles.id", ondelete="CASCADE"))
    kind: Mapped[ConsentKind] = mapped_column(_enum(ConsentKind))
    text_version: Mapped[str] = mapped_column(String(40))
    revoked_at: Mapped[datetime | None]

    __table_args__ = (
        Index(
            "uq_consents_active",
            "profile_id",
            "kind",
            unique=True,
            postgresql_where=text("revoked_at IS NULL"),
        ),
    )


class SiteSettings(Entity, Base):
    __tablename__ = "settings"

    singleton: Mapped[bool] = mapped_column(default=True, unique=True)
    whatsapp: Mapped[str] = mapped_column(String(20))
    address: Mapped[str] = mapped_column(String(200))
    hours: Mapped[list[dict]] = mapped_column(JSONB)

    # Regras de agendamento
    default_capacity: Mapped[int] = mapped_column(server_default="12")
    opens_days: Mapped[int] = mapped_column(server_default="7")
    close_minutes: Mapped[int] = mapped_column(server_default="30")
    cancel_minutes: Mapped[int] = mapped_column(server_default="120")
    late_counts: Mapped[bool] = mapped_column(server_default=text("true"))
    # Até que dia as aulas da grade já foram criadas.
    generated_until: Mapped[date | None]

    __table_args__ = (CheckConstraint("singleton", name="one_row"),)


class Lead(Entity, Base):
    __tablename__ = "leads"

    name: Mapped[str] = mapped_column(String(120))
    whatsapp: Mapped[str] = mapped_column(String(20))
    preferred_time: Mapped[str | None] = mapped_column(String(40))
    status: Mapped[LeadStatus] = mapped_column(_enum(LeadStatus), default=LeadStatus.new)


class AuditLog(Entity, Base):
    __tablename__ = "audit_log"

    actor_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("profiles.id", ondelete="SET NULL")
    )
    action: Mapped[str] = mapped_column(String(60))
    entity: Mapped[str] = mapped_column(String(40))
    entity_id: Mapped[uuid.UUID | None]
    before: Mapped[dict | None] = mapped_column(JSONB)
    after: Mapped[dict | None] = mapped_column(JSONB)


class ClassTemplate(Entity, Base):
    """Uma linha da grade semanal. weekday: 0 é segunda-feira."""

    __tablename__ = "class_templates"

    weekday: Mapped[int]
    start_time: Mapped[time]
    duration_min: Mapped[int]
    capacity: Mapped[int]
    coach_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("profiles.id"))
    valid_from: Mapped[date]
    valid_until: Mapped[date | None]

    coach: Mapped[Profile | None] = relationship()

    __table_args__ = (
        CheckConstraint("weekday BETWEEN 0 AND 6", name="weekday"),
        CheckConstraint("capacity > 0 AND duration_min > 0", name="positive"),
    )


class BlockedDate(Entity, Base):
    __tablename__ = "blocked_dates"

    day: Mapped[date] = mapped_column(unique=True)
    reason: Mapped[str] = mapped_column(String(120))


class ClassSession(Entity, Base):
    """A aula real, em um dia. customized: o dono alterou só esta."""

    __tablename__ = "class_sessions"

    template_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("class_templates.id"))
    day: Mapped[date] = mapped_column(index=True)
    starts_at: Mapped[datetime]
    ends_at: Mapped[datetime]
    capacity: Mapped[int]
    coach_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("profiles.id"))
    status: Mapped[SessionStatus] = mapped_column(
        _enum(SessionStatus), default=SessionStatus.scheduled
    )
    reason: Mapped[str | None] = mapped_column(String(120))
    customized: Mapped[bool] = mapped_column(default=False)
    blocked_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("blocked_dates.id", ondelete="SET NULL")
    )

    coach: Mapped[Profile | None] = relationship()

    __table_args__ = (
        UniqueConstraint("template_id", "day", name="uq_class_sessions_template_day"),
        CheckConstraint("capacity > 0 AND ends_at > starts_at", name="positive"),
    )


class Booking(Entity, Base):
    __tablename__ = "bookings"

    session_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("class_sessions.id"), index=True)
    student_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("profiles.id"), index=True)
    status: Mapped[BookingStatus] = mapped_column(_enum(BookingStatus))
    counts: Mapped[bool]  # consome uma aula do limite semanal
    queued_at: Mapped[datetime | None]
    promoted_at: Mapped[datetime | None]
    cancel_origin: Mapped[CancelOrigin | None] = mapped_column(_enum(CancelOrigin))

    session: Mapped[ClassSession] = relationship()
    student: Mapped[Profile] = relationship()

    __table_args__ = (
        Index(
            "uq_bookings_active",
            "session_id",
            "student_id",
            unique=True,
            postgresql_where=text("status NOT IN ('cancelled', 'late_cancelled')"),
        ),
    )


class Notification(Entity, Base):
    __tablename__ = "notifications"

    profile_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("profiles.id", ondelete="CASCADE"), index=True
    )
    text: Mapped[str] = mapped_column(String(300))
    read_at: Mapped[datetime | None]


class Workout(Entity, Base):
    """O treino do dia. publish_at: vazio é rascunho, no futuro é publicação agendada."""

    __tablename__ = "workouts"

    day: Mapped[date] = mapped_column(unique=True)
    title: Mapped[str] = mapped_column(String(80))
    kind: Mapped[ResultKind] = mapped_column(_enum(ResultKind))
    notes: Mapped[str | None] = mapped_column(String(1000))
    # Os blocos são sempre lidos e salvos juntos; o formato é validado em schemas.BlockIO.
    blocks: Mapped[list[dict]] = mapped_column(JSONB)
    publish_at: Mapped[datetime | None]


class Result(Entity, Base):
    """O que o aluno fez no treino. value segue o tipo do treino."""

    __tablename__ = "results"

    workout_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workouts.id"))
    student_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("profiles.id"), index=True)
    value: Mapped[float | None] = mapped_column(Numeric(8, 1, asdecimal=False))
    effort: Mapped[int]
    scaled: Mapped[bool]
    note: Mapped[str | None] = mapped_column(String(280))
    category: Mapped[Category | None] = mapped_column(_enum(Category))

    student: Mapped[Profile] = relationship()

    __table_args__ = (
        UniqueConstraint("workout_id", "student_id", name="uq_results_workout_student"),
        CheckConstraint("effort BETWEEN 1 AND 10", name="effort_range"),
    )


class StationResult(Entity, Base):
    __tablename__ = "station_results"

    student_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("profiles.id"))
    station: Mapped[Station] = mapped_column(_enum(Station))
    source: Mapped[TimeSource] = mapped_column(_enum(TimeSource))
    day: Mapped[date]
    seconds: Mapped[int]

    __table_args__ = (
        UniqueConstraint("student_id", "station", "day", "source", name="uq_station_results_day"),
        CheckConstraint("seconds > 0", name="seconds_positive"),
    )


class Article(Entity, Base):
    """Conteúdo geral do box. As dúvidas também alimentam o assistente."""

    __tablename__ = "articles"

    kind: Mapped[ArticleKind] = mapped_column(_enum(ArticleKind))
    title: Mapped[str] = mapped_column(String(120))
    body: Mapped[str] = mapped_column(Text)
    published: Mapped[bool] = mapped_column(default=False)


class NutritionFile(Entity, Base):
    """PDF feito por nutricionista. Fica no banco: privado, com backup e sem outro serviço."""

    __tablename__ = "nutrition_files"

    student_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("profiles.id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str] = mapped_column(String(120))
    nutritionist: Mapped[str] = mapped_column(String(120))
    crn: Mapped[str] = mapped_column(String(20))
    content: Mapped[bytes]


class ChatUsage(Entity, Base):
    """Quantas perguntas por dia. O texto das conversas não é guardado."""

    __tablename__ = "chat_usage"

    student_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("profiles.id", ondelete="CASCADE"))
    day: Mapped[date] = mapped_column(index=True)
    count: Mapped[int]

    __table_args__ = (UniqueConstraint("student_id", "day", name="uq_chat_usage_day"),)
