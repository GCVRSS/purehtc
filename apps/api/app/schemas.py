import re
import uuid
from datetime import date, datetime, time
from typing import Annotated, Literal

from pydantic import (
    AfterValidator,
    Base64Bytes,
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    NaiveDatetime,
    StringConstraints,
)

from app.models import (
    ArticleKind,
    BookingStatus,
    Category,
    ConsentKind,
    LeadStatus,
    LinkKind,
    ResultKind,
    Role,
    SessionStatus,
    Station,
    TimeSource,
)


def _phone(value: str) -> str:
    digits = re.sub(r"\D", "", value)
    if len(digits) in (12, 13) and digits.startswith("55"):
        digits = digits[2:]
    if len(digits) not in (10, 11):
        raise ValueError("telefone inválido")
    return digits


Email = Annotated[EmailStr, AfterValidator(str.lower)]
Phone = Annotated[str, StringConstraints(max_length=30), AfterValidator(_phone)]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=120)]
Password = Annotated[str, StringConstraints(min_length=8, max_length=128)]


class Out(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class LoginIn(BaseModel):
    email: Email
    password: Annotated[str, StringConstraints(max_length=128)]


class DemoIn(BaseModel):
    role: Role


class SessionOut(BaseModel):
    token: str
    role: Role
    expires_in: int


class MembershipOut(Out):
    plan_name: str
    weekly_limit: int | None
    class_limit: int | None
    starts_on: date
    ends_on: date


class MeOut(Out):
    id: uuid.UUID
    name: str
    email: str
    phone: str | None
    birth_date: date | None
    role: Role
    category: Category | None
    goal: str | None
    membership: MembershipOut | None
    consents: list[ConsentKind]


class MeIn(BaseModel):
    name: Name
    phone: Phone | None = None
    birth_date: date | None = None
    category: Category | None = None
    goal: Annotated[str, StringConstraints(strip_whitespace=True, max_length=280)] | None = None


class ConsentIn(BaseModel):
    accepted: bool


class LinkOut(BaseModel):
    kind: LinkKind
    name: str
    email: str
    role: Role
    plan_name: str | None


class AcceptIn(BaseModel):
    password: Password
    accept_terms: bool = False
    accept_ranking: bool = False
    accept_image: bool = False


class InviteIn(BaseModel):
    name: Name
    email: Email
    role: Role = Role.student
    plan_id: uuid.UUID | None = None


class InviteOut(BaseModel):
    id: uuid.UUID
    name: str
    email: str
    role: Role
    plan_name: str | None
    expires_at: datetime


class LinkCreatedOut(BaseModel):
    url: str
    expires_at: datetime


class PersonOut(BaseModel):
    id: uuid.UUID
    name: str
    email: str
    phone: str | None
    role: Role
    active: bool
    plan_name: str | None
    ends_on: date | None
    trial: bool
    contract_id: uuid.UUID | None
    owed_cents: int  # contrato em vigor ainda sem pagamento


class PlanChoiceIn(BaseModel):
    plan_id: uuid.UUID
    renew: bool = False


class PersonIn(BaseModel):
    active: bool


class PlanOut(Out):
    id: uuid.UUID
    name: str
    weekly_limit: int | None
    price_cents: int


class PlanIn(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=80)]
    weekly_limit: Annotated[int, Field(ge=1, le=14)] | None = None  # vazio: sem limite
    price_cents: Annotated[int, Field(ge=0, le=1_000_000)]
    active: bool = True
    show_on_site: bool = True


class AdminPlanOut(PlanOut):
    active: bool
    show_on_site: bool
    students: int


class ContractIn(BaseModel):
    ends_on: date | None = None
    paid: bool | None = None


class ContractOut(BaseModel):
    id: uuid.UUID
    plan_name: str
    starts_on: date
    ends_on: date
    price_cents: int
    paid_on: date | None
    trial: bool


class HoursRow(BaseModel):
    label: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40)]
    periods: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]


class SettingsIn(BaseModel):
    whatsapp: Phone
    address: Annotated[str, StringConstraints(strip_whitespace=True, min_length=5, max_length=200)]
    hours: Annotated[list[HoursRow], Field(min_length=1, max_length=7)]


class SettingsOut(Out):
    whatsapp: str
    address: str
    hours: list[HoursRow]


class SiteOut(SettingsOut):
    plans: list[PlanOut]


class TrialClassOut(BaseModel):
    id: uuid.UUID
    day: date
    starts_at: datetime
    free: int


class TrialIn(BaseModel):
    session_id: uuid.UUID | None = None  # dá para marcar o treino depois
    name: Name
    whatsapp: Phone
    email: Email
    password: Password
    accept_terms: bool = False


class LeadOut(Out):
    id: uuid.UUID
    name: str
    whatsapp: str
    preferred_time: str | None
    status: LeadStatus
    created_at: datetime


class LeadStatusIn(BaseModel):
    status: LeadStatus


class AbsentOut(BaseModel):
    id: uuid.UUID
    name: str
    phone: str | None
    last_day: date | None


class DayLoadOut(BaseModel):
    day: date
    booked: int
    capacity: int


class HourLoadOut(BaseModel):
    hour: str
    percent: int


class OverviewOut(BaseModel):
    active_students: int
    received_cents: int
    owed_cents: int
    attendance_percent: int | None
    week: list[DayLoadOut]
    hours: list[HourLoadOut]
    pending_invites: int
    new_leads: int
    expiring: list[PersonOut]
    unpaid: list[PersonOut]
    absent: list[AbsentOut]


Reason = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=120)]
Capacity = Annotated[int, Field(ge=1, le=100)]


class RulesIn(BaseModel):
    default_capacity: Capacity
    opens_days: Annotated[int, Field(ge=1, le=28)]
    close_minutes: Annotated[int, Field(ge=0, le=1440)]
    cancel_minutes: Annotated[int, Field(ge=0, le=2880)]
    late_counts: bool


class RulesOut(Out, RulesIn):
    pass


class ClassIn(BaseModel):
    start_time: time
    duration_min: Annotated[int, Field(ge=15, le=240)]
    capacity: Capacity
    coach_id: uuid.UUID | None = None


class TemplateIn(ClassIn):
    weekdays: Annotated[list[Annotated[int, Field(ge=0, le=6)]], Field(min_length=1, max_length=7)]
    valid_from: date


class TemplateEditIn(ClassIn):
    from_day: date
    confirmed: bool = False


class TemplateEndIn(BaseModel):
    from_day: date
    confirmed: bool = False


class FromDayIn(BaseModel):
    from_day: date


class TemplateOut(ClassIn):
    id: uuid.UUID
    weekday: int
    coach_name: str | None
    valid_from: date
    valid_until: date | None


class AffectedOut(BaseModel):
    student_name: str
    starts_at: datetime


class SessionIn(ClassIn):
    day: date


class SessionEditIn(ClassIn):
    confirmed: bool = False


class CancelIn(BaseModel):
    reason: Reason


class ClassOut(BaseModel):
    id: uuid.UUID
    day: date
    starts_at: datetime
    ends_at: datetime
    coach_name: str | None
    capacity: int
    booked: int
    waiting: int
    status: SessionStatus
    reason: str | None


class AdminClassOut(ClassOut):
    coach_id: uuid.UUID | None
    template_id: uuid.UUID | None


class OwnBookingOut(BaseModel):
    id: uuid.UUID
    status: BookingStatus
    position: int | None
    cancel_costs: bool


class StudentClassOut(ClassOut):
    booking: OwnBookingOut | None
    action: Literal["book", "wait"] | None
    blocked_code: str | None
    blocked_reason: str | None


class WeekOut(BaseModel):
    week_start: date
    limit: int | None
    used: int
    classes: list[StudentClassOut]


class BookIn(BaseModel):
    session_id: uuid.UUID
    accept_waitlist: bool = False


class BookingOut(BaseModel):
    id: uuid.UUID
    status: BookingStatus
    position: int | None = None
    counts: bool


class RosterRowOut(BaseModel):
    booking_id: uuid.UUID
    student_id: uuid.UUID
    name: str
    phone: str | None
    status: BookingStatus


class RosterOut(BaseModel):
    session: AdminClassOut
    booked: list[RosterRowOut]
    waiting: list[RosterRowOut]
    to_warn: list[RosterRowOut]


class AttendanceIn(BaseModel):
    booking_id: uuid.UUID
    status: Literal["booked", "attended", "no_show"]


class AddStudentIn(BaseModel):
    student_id: uuid.UUID
    force: bool = False


class MoveIn(BaseModel):
    session_id: uuid.UUID
    force: bool = False


class BlockIn(BaseModel):
    day: date
    reason: Reason
    confirmed: bool = False


class BlockedOut(Out):
    id: uuid.UUID
    day: date
    reason: str


class NotificationOut(Out):
    id: uuid.UUID
    text: str
    created_at: datetime


ShortText = Annotated[str, StringConstraints(strip_whitespace=True, max_length=60)]


class BlockIO(BaseModel):
    kind: Literal["warmup", "skill", "strength", "main", "finisher"]
    title: Annotated[str, StringConstraints(strip_whitespace=True, max_length=80)] = ""
    description: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)
    ]
    minutes: Annotated[int, Field(ge=1, le=240)] | None = None
    loads: dict[Category, ShortText] = {}


class WorkoutIn(BaseModel):
    day: date
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=80)]
    kind: ResultKind
    notes: Annotated[str, StringConstraints(strip_whitespace=True, max_length=1000)] | None = None
    blocks: Annotated[list[BlockIO], Field(min_length=1, max_length=12)]
    status: Literal["draft", "scheduled", "published"]
    publish_at: NaiveDatetime | None = None  # horário do box


class CopyDayIn(BaseModel):
    day: date


class CopyWeekIn(BaseModel):
    source: date
    target: date


class CopiedOut(BaseModel):
    copied: int
    skipped: int


class ResultIn(BaseModel):
    value: Annotated[float, Field(gt=0, le=100_000)] | None = None
    effort: Annotated[int, Field(ge=1, le=10)]
    scaled: bool = False
    note: Annotated[str, StringConstraints(strip_whitespace=True, max_length=280)] | None = None


class OwnResultOut(Out):
    value: float | None
    effort: int
    scaled: bool
    note: str | None


class RankingOut(BaseModel):
    category: Category
    position: int
    name: str
    value: float
    scaled: bool
    mine: bool


class WorkoutOut(BaseModel):
    id: uuid.UUID
    day: date
    title: str
    kind: ResultKind
    notes: str | None
    blocks: list[BlockIO]
    can_log: bool
    result: OwnResultOut | None
    ranking: list[RankingOut]


class StaffWorkoutOut(BaseModel):
    id: uuid.UUID
    day: date
    title: str
    kind: ResultKind
    notes: str | None
    blocks: list[BlockIO]
    status: Literal["draft", "scheduled", "published"]
    publish_at: datetime | None
    results: int


class StaffResultOut(OwnResultOut):
    student_id: uuid.UUID
    name: str
    category: Category | None


class WorkoutPageOut(StaffWorkoutOut):
    entries: list[StaffResultOut]


class DoneOut(BaseModel):
    """O treino de uma aula passada e, se houver, o resultado do aluno."""

    title: str
    kind: ResultKind
    result: OwnResultOut | None


class PastClassOut(BaseModel):
    session_id: uuid.UUID
    day: date
    starts_at: datetime
    coach_name: str | None
    status: BookingStatus
    workout: DoneOut | None


class HistoryOut(BaseModel):
    attended: int
    this_month: int
    missed: int
    classes: list[PastClassOut]


class StationTimeIn(BaseModel):
    station: Station
    seconds: Annotated[int, Field(ge=10, le=3600)]
    day: date
    source: TimeSource = TimeSource.training


class StationTimeOut(Out):
    id: uuid.UUID
    seconds: int
    day: date
    source: TimeSource


class RecordOut(BaseModel):
    station: Station
    best: int
    best_day: date
    times: list[StationTimeOut]


class StudentOut(BaseModel):
    id: uuid.UUID
    name: str
    email: str | None
    phone: str | None
    birth_date: date | None
    active: bool
    category: Category | None
    goal: str | None
    since: datetime
    membership: MembershipOut | None
    history: HistoryOut
    records: list[RecordOut]


class RangeOut(BaseModel):
    low: int
    high: int


class UsedTimeOut(Out):
    station: Station
    seconds: int
    day: date
    source: TimeSource


class PredictionOut(BaseModel):
    """Com `missing`, ainda não há estimativa: são as estações sem tempo."""

    missing: list[Station]
    total: RangeOut | None = None
    runs: RangeOut | None = None
    stations: RangeOut | None = None
    transitions: RangeOut | None = None
    focus: Station | None = None
    focus_gain: int | None = None
    used: list[UsedTimeOut] = []


class ArticleIn(BaseModel):
    kind: ArticleKind
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=120)]
    body: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=5000)]
    published: bool = False


class ArticleOut(Out):
    id: uuid.UUID
    title: str
    body: str


class AdminArticleOut(ArticleOut):
    kind: ArticleKind
    published: bool


class NutritionFileIn(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
    nutritionist: Name
    crn: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=3, max_length=20, pattern=r"\d")
    ]
    content: Base64Bytes


class NutritionFileOut(Out):
    id: uuid.UUID
    name: str
    nutritionist: str
    crn: str
    created_at: datetime


class NutritionOut(BaseModel):
    articles: list[ArticleOut]
    files: list[NutritionFileOut]


class AssistantOut(BaseModel):
    state: Literal["ready", "off", "needs_birth_date", "minor"]
    left: int
    limit: int


class TurnIn(BaseModel):
    role: Literal["user", "assistant"]
    text: Annotated[str, StringConstraints(max_length=2000)]


class QuestionIn(BaseModel):
    question: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=500)]
    history: Annotated[list[TurnIn], Field(max_length=4)] = []


class AnswerOut(BaseModel):
    answer: str
    left: int


class BlockPreviewOut(BaseModel):
    kind: Literal["warmup", "skill", "strength", "main", "finisher"]
    title: str
    description: str
    minutes: int | None


class WorkoutPreviewOut(Out):
    title: str
    blocks: list[BlockPreviewOut]


class NoticeIn(BaseModel):
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=300)]


class NoticeSentOut(BaseModel):
    sent: int


class EraseIn(BaseModel):
    confirm_name: Name
