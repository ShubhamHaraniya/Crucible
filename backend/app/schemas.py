"""Pydantic models for the API (Phase 1). LLM output models join in Phase 2."""
import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

Verdict = Literal['accepted', 'wrong_answer', 'runtime_error', 'time_limit']
ListName = Literal['nc75', 'nc150']


class Availability(BaseModel):
    available: bool
    reason: Literal['ok', 'format', 'reserved', 'taken', 'current']


class MeOut(BaseModel):
    id: str
    email: str | None
    name: str | None
    username: str | None
    avatar: dict
    track: ListName
    auth_provider: str
    joined: datetime
    onboarded: bool
    prefs: dict = {}
    email_verified: bool = True  # False only for an email sign-up that hasn't opened its link yet


class PlanIn(BaseModel):
    start: str = Field(pattern=r'^\d{4}-\d{2}-\d{2}$')
    days: list[list[str]] = Field(min_length=7, max_length=7)


class PrefsIn(BaseModel):
    """What onboarding asks, plus the week's plan. Merged into users.prefs; pins are never overwritten here."""
    week_goal: int | None = Field(default=None, ge=1, le=50)
    interview: Literal['month', 'quarter', 'later', 'none'] | None = None
    hours: int | None = Field(default=None, ge=1, le=60)
    weak: list[str] | None = Field(default=None, max_length=18)
    plan: PlanIn | None = None


class MePatch(BaseModel):
    username: str | None = None
    avatar: dict | None = None
    track: ListName | None = None
    prefs: PrefsIn | None = None


class QuestionRow(BaseModel):
    slug: str
    title: str
    pattern: str
    difficulty: str
    lc_url: str
    position: int
    in_nc75: bool
    published: bool
    status: Literal['todo', 'attempted', 'solved'] = 'todo'
    attempts: int = 0
    hints_used: int = 0
    last_attempt_at: datetime | None = None


class QuestionDetail(BaseModel):
    slug: str
    title: str
    pattern: str
    difficulty: str
    lc_url: str
    lists: list[str]
    summary: str
    schema_: dict = Field(alias='schema', serialization_alias='schema')
    examples: list[dict]
    tests: list[dict]
    starter: str
    constraints: list[str] = []
    content_version: str | None

    model_config = {'populate_by_name': True}


class Oracle(BaseModel):
    """Sent only after a failed attempt: what the browser needs to hunt and shrink."""
    reference: str
    generators: str


class AttemptIn(BaseModel):
    slug: str
    code: str = Field(max_length=20_000)
    verdict: Verdict
    passed: int = Field(ge=0)
    total: int = Field(ge=0)
    runtime_ms: int | None = Field(default=None, ge=0)
    ce: dict[str, Any] | None = None
    trace: dict[str, Any] | None = None


class AttemptOut(BaseModel):
    id: str
    slug: str
    verdict: Verdict
    passed: int
    total: int
    runtime_ms: int | None
    hint_level: int
    ce: dict | None
    code: str
    created_at: datetime


class ListStats(BaseModel):
    solved: int
    total: int


class Stats(BaseModel):
    nc75: ListStats
    nc150: ListStats
    by_difficulty: dict[str, ListStats]          # NeetCode 150
    by_difficulty_nc75: dict[str, ListStats] = {}  # the same, NeetCode 75 only
    by_pattern: dict[str, ListStats]        # NeetCode 150
    by_pattern_nc75: dict[str, ListStats]
    streak: int
    best_streak: int
    active_days: int
    activity: list[int]  # 16 weeks × 7 days, oldest first
    hints_used: int = 0
    assisted: int = 0    # questions solved only after the L5 reveal


class BlindSpot(BaseModel):
    mistake_tag: str
    family: str | None = None
    count: int
    pattern: str
    questions: list[dict] = []


class Dashboard(Stats):
    recent: list[AttemptOut]


class PublicProfile(BaseModel):
    username: str
    avatar: dict
    track: ListName
    joined: datetime
    stats: Stats
    recent_solved: list[dict]
    blind_spots: list[BlindSpot] = []  # top 3: tag, count, pattern (never code or hints)
    milestones: list[dict] = []        # first solve, first Medium, first Hard, 10/25/50 solved, track complete
    habits_beaten: list[str] = []      # mistake families beaten (three clean solves since the last slip)


# ---------------------------------------------------------------- Studio Path: Today, chat threads
class TodayItem(BaseModel):
    slug: str
    title: str
    pattern: str
    difficulty: str
    kind: str      # pinned | retry | review | habit | next
    reason: str


class RoadmapNode(BaseModel):
    pattern: str
    solved: int
    total: int
    attempted: int
    state: str     # not_started | in_progress | strong | habit


class HabitOut(BaseModel):
    family: str
    count: int
    problems: list[str]
    drill: str | None = None


class LastSession(BaseModel):
    slug: str
    title: str
    verdict: str
    at: datetime


class Today(BaseModel):
    next: TodayItem | None
    queue: list[TodayItem]
    roadmap: list[RoadmapNode]
    habits: list[HabitOut]
    week_solved: int
    week_goal: int
    streak: int
    best_streak: int
    last: LastSession | None
    track: str


class ThreadIn(BaseModel):
    mode: str = Field(pattern='^(problem|coach)$')
    slug: str | None = None
    title: str | None = Field(default=None, max_length=120)
    messages: list[dict] = Field(default_factory=list, max_length=80)


class ThreadUpdate(BaseModel):
    title: str | None = Field(default=None, max_length=120)
    messages: list[dict] = Field(max_length=80)


class ThreadOut(BaseModel):
    id: uuid.UUID
    mode: str
    slug: str | None
    title: str
    updated_at: datetime
    count: int
    messages: list[dict] | None = None
