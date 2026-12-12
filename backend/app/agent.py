"""The per-attempt LangGraph (Plan v2 section 03).

LLM nodes only PROPOSE (an invariant, a hint). Nodes that need execution call interrupt(): the request
streams to React over SSE, the browser runs it in Pyodide (app/harness.py), and POST /runs/{id}/resume
continues the graph from its Neon checkpoint. Every branch is decided by executed results.

    load_context -> run_tests* -> [accepted]      hunt_shrink* -> (nothing found) record_progress -> offer
                               -> [wrong answer]  hunt_shrink* -> trace* -> record_fail -> offer
                               -> [runtime error] classify_error -> hunt_shrink* -> trace* -> record_fail -> offer
                               -> [time limit]    classify_error -> record_fail -> offer
    offer (waits for the user; no AI until then): hint -> diagnose | complexity -> complexity -> offer | done -> END
    diagnose -> validate* -> (valid) retrieve | (invalid, <=3 rounds) diagnose | (none valid) fingerprint*
    diagnose -> [crash] fingerprint* -> (matches a planted bug) retrieve | crash_fact -> retrieve
    fingerprint* -> (matches a planted bug) retrieve | abstain
    retrieve -> compose_hint -> hint_guard -> (rejected, <=2) compose_hint | respond -> archive -> await_user
    await_user: next -> retrieve (level + 1) | reveal -> compose_hint (level 5) | complexity | done -> END
    (* = runs in the browser)

No key? The graph still works: curated invariants are validated deterministically, then the code's outputs are
compared with each planted bug's fingerprint, and hints come from the curated seeds. With a key, at most 4 LLM calls are spent on the first pass and 3 per extra hint.
"""
import asyncio
import logging
import json
import os
import re
import uuid
from dataclasses import dataclass
from typing import Any, TypedDict

import httpx
from langchain_core.messages import HumanMessage, SystemMessage
from langgraph.config import get_stream_writer
from langgraph.graph import END, START, StateGraph
from langgraph.runtime import Runtime
from langgraph.types import interrupt
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy import func, select

from . import harness as H, rag
from .db import Attempt, Progress, Question, ReadSession, Session, record_attempt, settings

FIRST_PASS_BUDGET = 4
NEXT_HINT_BUDGET = 3
MAX_ROUNDS = 3
MAX_REWRITES = 2
PROVIDERS = ('google_genai', 'groq', 'anthropic', 'openai')
LEVELS = {
    1: 'Concept nudge: name the pattern and the KIND of rule that broke. No line numbers, no input values.',
    2: 'Counterexample question: ask one question about the smallest failing input that makes the user trace it, '
       'for example "On \\"abba\\", what is left when right reaches index 3?". Do not say the answer.',
    3: 'Line pointer: point at the line and say which rule it breaks. Do not write the fix.',
    4: 'Approach sketch in plain words: the steps of a correct approach. No code at all.',
}


# ---------------------------------------------------------------- LLM output schemas
class InvariantProposal(BaseModel):
    choice: str = Field(description="Name of the curated invariant that the user's code breaks, or 'new'")
    predicate: str | None = Field(None, description="Only when choice='new': Python source of `def proposed(steps, inp, result) -> bool`")
    rule: str = Field(description='The rule in plain words, one sentence')
    mistake_tag: str = Field(description='One of the listed mistake tags, or "other"')
    line: int | None = Field(None, description="The line of the user's code where the rule breaks")
    slip: str = Field(description='One sentence: what this code does wrong, in terms of its own variables')


class Hint(BaseModel):
    text: str = Field(description='The hint, at most 3 sentences, addressed to the user')


class Complexity(BaseModel):
    your_time: str = Field(description="Big-O time of the user's code, e.g. 'O(n^2)'")
    your_space: str = Field(description="Big-O extra space of the user's code, e.g. 'O(n)'")
    optimal: bool = Field(description='True when both match the best known bounds')
    explanation: str = Field(description="Two sentences at most: which loops or structures in the user's code give "
                                         "these bounds, naming their lines or variables")
    improve: str = Field(description='If not optimal: one or two sentences on what idea would reach the best bounds, '
                                     'in words, no code. Empty when optimal.')


log = logging.getLogger(__name__)


# ---------------------------------------------------------------- BYOK model factory
@dataclass
class Ctx:
    reasoning: Any = None  # diagnose
    fast: Any = None       # hints and rewrites


def make_model(provider: str, model: str, key: str):
    from langchain.chat_models import init_chat_model
    if provider not in PROVIDERS:
        raise ValueError(f'unknown provider {provider}')
    return init_chat_model(model, model_provider=provider, api_key=key, temperature=0, max_retries=1, timeout=60)


def busy(exc) -> bool:
    """The provider is overloaded or rate-limiting (Gemini 503 "high demand", 429, Anthropic 529): worth a retry."""
    code = (getattr(exc, 'status_code', None) or getattr(exc, 'code', None)
            or getattr(getattr(exc, 'response', None), 'status_code', None))
    if code in (429, 500, 502, 503, 504, 529):
        return True
    t = str(exc).lower()
    return any(w in t for w in ('503', 'unavailable', 'overloaded', 'high demand', 'resource_exhausted', 'rate limit',
                                '429', 'try again later', 'capacity'))


class Resilient:
    """The learner's chosen model, then their other one. A busy provider gets one short wait and another try per model;
    any other error (bad key, bad request) is raised at once. Same calls as a chat model: ainvoke, astream,
    with_structured_output(...).ainvoke."""

    def __init__(self, models):
        self.models = [m for i, m in enumerate(models) if m is not None and m not in models[:i]]

    async def _run(self, call):
        last = None
        for m in self.models:
            for wait in (0, 2):
                if wait:
                    await asyncio.sleep(wait)
                try:
                    return await call(m)
                except Exception as exc:
                    if not busy(exc):
                        raise
                    last = exc
        raise last

    async def ainvoke(self, messages, **kw):
        return await self._run(lambda m: m.ainvoke(messages, **kw))

    def with_structured_output(self, schema, **kw):
        outer = self

        class _Structured:
            async def ainvoke(self, messages, **k):
                return await outer._run(lambda m: m.with_structured_output(schema, **kw).ainvoke(messages, **k))
        return _Structured()

    async def astream(self, messages, **kw):
        last = None
        for m in self.models:
            for wait in (0, 2):
                if wait:
                    await asyncio.sleep(wait)
                started = False
                try:
                    async for chunk in m.astream(messages, **kw):
                        started = True
                        yield chunk
                    return
                except Exception as exc:
                    if started or not busy(exc):  # half a reply already shown: don't start over with another model
                        raise
                    last = exc
        raise last


def make_ctx(provider: str, reasoning: str, fast: str, key: str) -> 'Ctx':
    r = make_model(provider, reasoning, key)
    f = make_model(provider, fast, key) if fast and fast != reasoning else r
    return Ctx(reasoning=Resilient([r, f]), fast=Resilient([f, r]))


MODEL_LIST = {
    'openai': ('https://api.openai.com/v1/models', lambda k: {'Authorization': f'Bearer {k}'}),
    'groq': ('https://api.groq.com/openai/v1/models', lambda k: {'Authorization': f'Bearer {k}'}),
    'anthropic': ('https://api.anthropic.com/v1/models', lambda k: {'x-api-key': k, 'anthropic-version': '2023-06-01'}),
    'google_genai': ('https://generativelanguage.googleapis.com/v1beta/models', lambda k: {'x-goog-api-key': k}),
}
NOT_CHAT = re.compile(r'whisper|tts|transcribe|embed|image|audio|realtime|moderation|guard|dall-e|search|live|veo|imagen')


async def list_models(provider: str, key: str) -> list[str]:
    """Live list from the provider, so the picker never shows retired model names."""
    url, headers = MODEL_LIST[provider]
    async with httpx.AsyncClient(timeout=20) as c:
        r = await c.get(url, headers=headers(key), params={'limit': 1000} if provider == 'anthropic' else None)
    r.raise_for_status()
    data = r.json()
    if provider == 'google_genai':
        ids = [m['name'].removeprefix('models/') for m in data.get('models', [])
               if 'generateContent' in m.get('supportedGenerationMethods', [])]
    else:
        ids = [m['id'] for m in data.get('data', [])]
    return sorted(i for i in ids if not NOT_CHAT.search(i))


async def structured(llm, schema: type[BaseModel], messages):
    """with_structured_output when the provider supports tools; otherwise JSON mode + Pydantic parse, one retry."""
    try:
        return await llm.with_structured_output(schema).ainvoke(messages)
    except (NotImplementedError, ValueError, TypeError, ValidationError):
        pass
    except Exception as exc:  # e.g. Groq 400 tool_use_failed: the model wrote a broken tool call. Ask for plain JSON.
        if not (getattr(exc, 'status_code', None) == 400 or 'tool' in str(exc).lower()):
            raise
    ask = messages + [HumanMessage(f'Reply with ONLY a JSON object matching this schema, no prose:\n'
                                   f'{json.dumps(schema.model_json_schema())}')]
    last = None
    for _ in range(2):
        msg = await llm.ainvoke(ask)
        raw = msg.content if isinstance(msg.content, str) else json.dumps(msg.content)
        m = re.search(r'\{.*\}', raw, re.S)
        try:
            return schema.model_validate_json(m.group(0) if m else raw)
        except (ValidationError, AttributeError) as exc:
            last = exc
            ask = ask + [HumanMessage(f'That was not valid JSON for the schema ({exc}). Reply with the JSON object only.')]
    raise ValueError(f'model did not return valid {schema.__name__}: {last}')


# ---------------------------------------------------------------- state
class RunState(TypedDict, total=False):
    run_id: str
    user_id: str
    question_id: int
    slug: str
    code: str
    attempt_no: int
    hint_level: int
    tests: dict
    hunt: dict | None  # the adversary's result, run in the browser right after the tests
    verdict: str
    error_kind: str | None
    ce: dict | None
    trace: dict | None
    complexity: dict | None
    memory_saved: bool
    probe_outcomes: list | None  # the code's outputs on the fingerprint probes
    proposal: dict | None
    feedback: list[str]
    invariant: dict | None
    rounds: int
    llm_calls: int
    budget: int
    abstained: bool
    context: list
    personal: dict | None
    hint: dict | None
    rewrites: int
    hints: list
    attempt_id: str | None
    action: str | None


_packs: dict[int, tuple] = {}


PACK_TTL = 60.0  # seconds a cached pack is trusted before its content_version is checked again


async def load_pack(qid: int):
    """Packs are read-mostly. Every node needs one, so it is cached and the version re-checked once a minute,
    instead of one database round trip per node."""
    import time
    cached = _packs.get(qid)
    if cached and time.monotonic() - cached[3] < PACK_TTL:
        return cached[1], cached[2]
    async with Session() as db:
        q = await db.get(Question, qid)
    if cached and cached[0] == q.content_version:
        _packs[qid] = (*cached[:3], time.monotonic())
        return cached[1], cached[2]
    _packs[qid] = (q.content_version, q, q.pack, time.monotonic())
    return q, q.pack


def emit(**event):
    get_stream_writer()(event)


def step(sid, status, **extra):
    emit(type='step', id=sid, status=status, **extra)


def numbered(code):
    return '\n'.join(f'{i + 1:>3}| {line}' for i, line in enumerate(code.splitlines()))


def seeds(pack):
    return dict(re.findall(r'^- L(\d): (.+)$', pack.get('hint_seeds', ''), re.M))


def charge(state, ctx_model) -> bool:
    """True when an LLM call is allowed: a model exists and the per-attempt budget has room."""
    return ctx_model is not None and state.get('llm_calls', 0) < state.get('budget', FIRST_PASS_BUDGET)


# ---------------------------------------------------------------- nodes
async def load_context(state: RunState):
    step('load_context', 'running')
    async with ReadSession() as db:  # one read: no BEGIN/ROLLBACK round trips
        prior = await db.scalar(select(func.count()).select_from(Attempt).where(
            Attempt.user_id == uuid.UUID(state['user_id']), Attempt.question_id == state['question_id'],
            Attempt.verdict != 'accepted'))
    step('load_context', 'done')
    return {'attempt_no': prior + 1, 'llm_calls': 0, 'budget': FIRST_PASS_BUDGET, 'rounds': 0, 'rewrites': 0,
            'feedback': [], 'hints': [], 'abstained': False}


def _hunt_request(state, pack):
    return {'code': state['code'], 'reference': pack['reference'], 'generators': pack['generators'],
            'schema': pack['schema'], 'budget': 600, 'seed': state['attempt_no'], 'trace': True}


async def run_tests(state: RunState):
    """The tests and the adversary go to the browser together: one pause and one checkpoint instead of two."""
    q, pack = await load_pack(state['question_id'])
    step('run_tests', 'running')
    tests = [{'input': t['input'], 'output': t['output']} for t in pack['tests']]
    res = dict(interrupt({'exec': {'kind': 'judge', 'code': state['code'], 'schema': pack['schema'], 'tests': tests,
                                   'hunt': _hunt_request(state, pack)}, 'step': 'run_tests'}))
    hunt = res.pop('hunt', None)
    step('run_tests', 'done', passed=res['passed'], total=res['total'], verdict=res['verdict'])
    return {'tests': res, 'verdict': res['verdict'], 'hunt': hunt}


def route_tests(state: RunState):
    v = state['verdict']
    if v in ('runtime_error', 'time_limit'):
        return 'classify_error'
    return 'hunt_shrink'


async def record_progress(state: RunState):
    q, _ = await load_pack(state['question_id'])
    t = state['tests']
    emit(type='result', verdict='accepted')  # show the verdict now; saving it takes a few round trips
    async with Session() as db:
        a = await record_attempt(db, user_id=uuid.UUID(state['user_id']), question=q, code=state['code'],
                                 verdict='accepted', passed=t['passed'], total=t['total'], runtime_ms=t.get('ms'))
        await db.commit()
    emit(type='result', verdict='accepted', attempt_id=str(a.id))
    return {'attempt_id': str(a.id)}


async def record_fail(state: RunState):
    """Every submission is saved as soon as it is judged; AI work happens only if the user asks for it."""
    q, _ = await load_pack(state['question_id'])
    t = state['tests']
    emit(type='result', verdict=state['verdict'])  # show the verdict now; saving it takes a few round trips
    async with Session() as db:
        a = await record_attempt(db, user_id=uuid.UUID(state['user_id']), question=q, code=state['code'],
                                 verdict=state['verdict'], passed=t['passed'], total=t['total'], runtime_ms=t.get('ms'),
                                 ce=state.get('ce'), trace=state.get('trace'), hint_level=0, hints=[])
        await db.commit()
    emit(type='result', verdict=state['verdict'], attempt_id=str(a.id))
    return {'attempt_id': str(a.id)}


async def offer(state: RunState):
    """The run is judged and saved. Nothing else happens until the user picks an AI action."""
    accepted = state['verdict'] == 'accepted'
    action = interrupt({'await': {'stage': 'result', 'accepted': accepted, 'can_hint': not accepted,
                                  'can_reveal': not accepted, 'can_complexity': True, 'attempt_id': state.get('attempt_id')}})
    act = action.get('action') if isinstance(action, dict) else action
    if act == 'hint' and not accepted:
        return {'action': 'hint', 'budget': state.get('llm_calls', 0) + FIRST_PASS_BUDGET}
    if act == 'reveal' and not accepted:  # straight to the answer (marked assisted), e.g. from the chat
        return {'action': 'reveal', 'hint_level': 5}
    if act == 'complexity':
        return {'action': 'complexity', 'budget': state.get('llm_calls', 0) + 1}
    return {'action': 'done'}


def route_offer(state: RunState):
    return {'hint': 'diagnose', 'reveal': 'compose_hint', 'complexity': 'complexity'}.get(state.get('action'), END)


def _best(pack):
    c = (pack.get('statement') or {}).get('complexity') or {}
    return c.get('time'), c.get('space')


async def complexity(state: RunState, runtime: Runtime[Ctx]):
    """Your time and space against the best known bounds (from the pack, not the model), with a nudge to improve."""
    q, pack = await load_pack(state['question_id'])
    best_t, best_s = _best(pack)
    llm = runtime.context.reasoning if runtime.context else None
    step('complexity', 'running')
    if not best_t or not charge(state, llm):
        out = {'best_time': best_t, 'best_space': best_s, 'source': 'none',
               'message': 'Add an API key in Settings and your model will analyze your own code against these bounds.'}
        emit(type='complexity', **out)
        step('complexity', 'done')
        return {'complexity': out}
    msgs = [SystemMessage('You analyze the time and space complexity of a solution. The best known bounds are given '
                          'and are correct; compare the code against them. Never write code.'),
            HumanMessage(f"Problem: {q.title}. {pack['notes'].get('summary', '')}\n"
                         f"Constraints: {'; '.join((pack.get('statement') or {}).get('constraints', []))}\n"
                         f"Best known: time {best_t}, extra space {best_s}.\n\nCode:\n{numbered(state['code'])}\n\n"
                         f"Test result: {state['tests']['passed']}/{state['tests']['total']} passed.")]
    try:
        c = (await structured(llm, Complexity, msgs)).model_dump()
        if H.overlaps(c['explanation'] + ' ' + c['improve'], pack['reference'], allow=state['code'] + pack.get('starter', '')):
            c['improve'] = 'Compare your approach with the key insight in the notes.'
        out = {**c, 'best_time': best_t, 'best_space': best_s, 'source': 'llm'}
    except Exception as exc:
        emit(type='warning', message=f'complexity analysis failed: {str(exc)[:200]}')
        out = {'best_time': best_t, 'best_space': best_s, 'source': 'none', 'message': 'Your model could not analyze it this time.'}
    emit(type='complexity', **out)
    step('complexity', 'done')
    return {'complexity': out, 'llm_calls': state.get('llm_calls', 0) + 1}


def route_after_complexity(state: RunState):
    return 'await_user' if state.get('hint') else 'offer'


async def classify_error(state: RunState):
    first = (state['tests'] or {}).get('first_fail') or {}
    kind = 'time_limit' if state['verdict'] == 'time_limit' else 'runtime_error'
    step('classify_error', 'done', kind=kind, error=first.get('error'))
    return {'error_kind': kind}


def route_error(state: RunState):
    # Code that does not even load (a syntax error, a bad import) has no failing test to shrink or trace: the error
    # message is the whole story, so it is saved and reported as it is.
    if state['error_kind'] == 'time_limit' or not (state['tests'] or {}).get('first_fail'):
        return 'record_fail'
    return 'hunt_shrink'


async def hunt_shrink(state: RunState):
    q, pack = await load_pack(state['question_id'])
    step('hunt_shrink', 'running')
    base = {'code': state['code'], 'reference': pack['reference'], 'generators': pack['generators'],
            'schema': pack['schema']}
    res = state.get('hunt') or interrupt({'exec': {'kind': 'hunt', **_hunt_request(state, pack)}, 'step': 'hunt_shrink'})
    ce = res.get('failure')
    if not ce and state['verdict'] == 'accepted':  # tests passed and the adversary found nothing either
        step('hunt_shrink', 'done', tries=res.get('tries'), found=False)
        return {'ce': None}
    if ce and state['verdict'] == 'accepted':  # the tests missed it; the adversary did not
        step('run_tests', 'done', passed=state['tests']['passed'], total=state['tests']['total'], verdict='wrong_answer',
             note='every test passed, but hunting found a failing input')
    if not ce:  # fuzzing found nothing: shrink the failing test instead
        first = state['tests']['first_fail']
        ce = interrupt({'exec': {'kind': 'shrink', **base, 'failing': first, 'trace': True}, 'step': 'hunt_shrink'})
    tr = res.get('trace') or ce.get('trace')
    ce = {k: ce[k] for k in ('input', 'expected', 'got', 'error') if k in ce}
    step('hunt_shrink', 'done', tries=res.get('tries'))
    emit(type='ce', **ce)
    verdict = 'wrong_answer' if state['verdict'] == 'accepted' else state['verdict']
    return {'ce': ce, 'verdict': verdict, 'trace': tr}


def route_hunt(state: RunState):
    return 'trace' if state.get('ce') else 'record_progress'


async def trace(state: RunState):
    q, pack = await load_pack(state['question_id'])
    step('trace', 'running')
    t = state.get('trace')  # normally traced in the browser together with the hunt
    if not t:
        t = interrupt({'exec': {'kind': 'trace', 'code': state['code'], 'schema': pack['schema'],
                                'input': state['ce']['input']}, 'step': 'trace'})
    t['steps'] = t['steps'][:300]
    step('trace', 'done', steps=len(t['steps']))
    return {'trace': t}


def _facts_text(state, pack):
    ce = state.get('ce') or {}
    lines = [f"Smallest failing input: {json.dumps(ce.get('input'))}"]
    if 'error' in ce:
        lines.append(f"The code crashed: {ce['error']}")
    else:
        lines.append(f"Expected {json.dumps(ce.get('expected'))}, the code returned {json.dumps(ce.get('got'))}")
    steps = (state.get('trace') or {}).get('steps') or []
    if steps:
        tail = steps[-25:]
        lines.append('Trace on that input (line: locals), last steps:')
        lines += [f"  line {s['line']}: {json.dumps(s['locals'])[:160]}" for s in tail]
    return '\n'.join(lines)


def _return_line(state):
    """The line the traced run returned from (a fact: it ran)."""
    steps = (state.get('trace') or {}).get('steps') or []
    ret = [s for s in steps if s.get('event') == 'return' and s.get('fn') == steps[0].get('fn')] if steps else []
    return (ret or steps or [{}])[-1].get('line')


def inverted_result(state, pack) -> dict | None:
    """A True/False answer that is wrong on EVERY test, always the opposite: the returned condition is negated.
    Checked from executed results, so it needs no model and no curated rule."""
    if pack['schema'].get('returns') != 'bool':
        return None
    results, tests = (state.get('tests') or {}).get('results') or [], pack['tests']
    if not results or any(r.get('ok') or 'got' not in r for r in results) or len(results) < 2:
        return None
    if not all(isinstance(r['got'], bool) and r['got'] == (not tests[r['i']]['output']) for r in results):
        return None
    n = len(results)
    return {'name': None, 'mistake_tag': 'inverted-result', 'line': _return_line(state), 'source': 'executed',
            'rule': 'The function must answer True exactly when the question asks for True.',
            'slip': f'The code returns the opposite answer on all {n} tests: the condition it returns is negated.'}


async def diagnose(state: RunState, runtime: Runtime[Ctx]):
    q, pack = await load_pack(state['question_id'])
    inverted = inverted_result(state, pack)
    if inverted:
        step('diagnose', 'done', mistake_tag='inverted-result', mode='executed')
        step('validate', 'done', valid=True, source='executed', mistake_tag='inverted-result', invariant=inverted['slip'])
        return {'invariant': inverted, 'proposal': None}
    step('diagnose', 'running')
    docs = pack.get('invariant_docs', {})
    llm = runtime.context.reasoning if runtime.context else None
    if state.get('error_kind') == 'time_limit':
        inv = {'name': None, 'rule': 'The approach must finish within the time limit on the largest allowed input.',
               'mistake_tag': 'too-slow', 'slip': 'The code is too slow for the input size.', 'line': None,
               'source': 'executed'}
        step('diagnose', 'done', mistake_tag='too-slow')
        return {'invariant': inv, 'proposal': None}
    if not charge(state, llm):
        step('diagnose', 'done', mode='curated')
        return {'proposal': {'choice': None, 'mode': 'curated'}}
    msgs = [
        SystemMessage('You diagnose why a solution to a coding problem fails. You only propose; your proposal is checked '
                      'by running code, so be precise and use the variable names from the code.'),
        HumanMessage(
            f"Problem: {q.title} ({q.pattern}).\n\nCode:\n{numbered(state['code'])}\n\n{_facts_text(state, pack)}\n\n"
            f"Curated invariants (name: rule):\n" + '\n'.join(f'- {k.replace("-", "_")}: {v}' for k, v in docs.items()) +
            f"\n\nMistake tags: {', '.join(pack['mistake_tags'])}\n\n" +
            ('Previous proposals failed validation:\n' + '\n'.join(state['feedback']) + '\n\n' if state['feedback'] else '') +
            'Pick the curated invariant this code breaks, or write a new predicate '
            '`def proposed(steps, inp, result) -> bool` that is True on correct runs and False on this failing run. '
            '`steps` is the trace: a list of {"line", "locals"}. The rule must be about what THIS code does '
            '(a variable, a comparison, a step), never a restatement of what the problem asks for. '
            'The slip must name the exact expression that is wrong.'),
    ]
    try:
        p = await structured(llm, InvariantProposal, msgs)
        proposal = p.model_dump() | {'mode': 'llm'}
    except Exception as exc:  # a provider error must not kill the run: fall back to curated checks
        logging.getLogger(__name__).warning('diagnose fell back: %s', str(exc)[:300])
        emit(type='warning', message="The AI's diagnosis didn't come back in a usable form, so the built-in checks for "
                                     'this problem were used instead.')
        proposal = {'choice': None, 'mode': 'curated'}
    step('diagnose', 'done', mode=proposal['mode'])
    return {'proposal': proposal, 'llm_calls': state['llm_calls'] + 1}


def route_diagnose(state: RunState):
    if state.get('invariant'):  # time limit: no execution to validate
        return 'retrieve'
    if state.get('error_kind') == 'runtime_error' and not (state.get('proposal') or {}).get('choice'):
        return 'fingerprint'  # a crash that matches a planted bug gets that bug's tag; otherwise crash_fact
    return 'validate'


async def crash_fact(state: RunState):
    """A crash is already an executed fact: the error and its line are the diagnosis."""
    err = (state.get('ce') or {}).get('error', '')
    m = re.search(r'\(line (\d+)\)', err)
    inv = {'name': None, 'rule': 'The code must not crash on any valid input.', 'mistake_tag': 'runtime-error',
           'slip': err, 'line': int(m.group(1)) if m else None, 'source': 'executed'}
    step('validate', 'done', valid=True, source='crash')
    return {'invariant': inv}


async def validate(state: RunState):
    q, pack = await load_pack(state['question_id'])
    step('validate', 'running', round=state['rounds'] + 1)
    p = state.get('proposal') or {}
    code = pack.get('invariants', '')
    proposed = p['predicate'] if p.get('choice') == 'new' and p.get('predicate') else None
    results = state['tests'].get('results') or []
    tests = pack['tests']
    passing = [tests[r['i']]['input'] for r in results if r.get('ok') and r['i'] < len(tests)]
    passing.sort(key=lambda inp: len(json.dumps(inp)))
    probes = None if state.get('probe_outcomes') is not None else (pack.get('fingerprints') or {}).get('probes')
    res = interrupt({'exec': {'kind': 'validate', 'code': state['code'], 'schema': pack['schema'], 'predicates': code,
                              'proposed': proposed, 'passing': passing[:5], 'ce_input': state['ce']['input'], 'probes': probes},
                     'step': 'validate'})
    results = res['results']
    outcomes = res.get('outcomes', state.get('probe_outcomes'))
    chosen = None
    want = 'proposed' if p.get('choice') == 'new' else (p.get('choice') or '').replace('-', '_')
    if want == 'proposed' and not passing:
        want = None  # with no passing input, "holds on passes" is vacuous: any restated requirement would 'validate'
        results.pop('proposed', None)
    if want and results.get(want, {}).get('valid'):
        chosen = want
    else:  # the proposal failed; any valid curated invariant still counts
        chosen = next((n for n, r in results.items() if r['valid'] and n != 'proposed'), None)
    rounds = state['rounds'] + 1
    if chosen is None:
        def fmt(n, r):
            s = f"{n}: holds_on_passes={r['holds_on_passes']} fails_on_ce={r['fails_on_ce']}"
            return s + (f" error={r['error']}" if r.get('error') else '')
        why = '; '.join(fmt(n, r) for n, r in results.items() if n in (want, 'proposed'))
        step('validate', 'done', valid=False, round=rounds)
        return {'rounds': rounds, 'feedback': state['feedback'] + [f'Round {rounds}: {why or "no invariant held"}'],
                'probe_outcomes': outcomes}
    from_llm = p.get('mode') == 'llm' and chosen == want
    tag = p.get('mistake_tag') if chosen == 'proposed' else chosen.replace('_', '-')
    if tag not in pack['mistake_tags']:
        tag = 'other'
    notes_mistakes = dict(re.findall(r'^- ([\w-]+): (.+)$', pack['notes'].get('mistakes', ''), re.M))
    line = p.get('line') if from_llm else None
    traced_lines = {s['line'] for s in (state.get('trace') or {}).get('steps', [])}
    if line not in traced_lines:
        line = None  # a line the trace never ran is not a fact
    inv = {'name': chosen, 'rule': results[chosen]['doc'] or p.get('rule', ''), 'mistake_tag': tag,
           'slip': p.get('slip') if from_llm else notes_mistakes.get(tag, ''), 'line': line,
           'source': 'llm' if from_llm else 'curated'}
    step('validate', 'done', valid=True, round=rounds, invariant=inv['rule'], mistake_tag=tag)
    return {'rounds': rounds, 'invariant': inv}


def route_validate(state: RunState, runtime: Runtime[Ctx]):
    if state.get('invariant'):
        return 'retrieve'
    llm = runtime.context.reasoning if runtime.context else None
    p = state.get('proposal') or {}
    if p.get('mode') == 'llm' and state['rounds'] < MAX_ROUNDS and charge(state, llm):
        return 'diagnose'
    return 'fingerprint'


async def fingerprint(state: RunState):
    """Last resort before abstaining, no LLM: does the code behave exactly like a known planted mistake?"""
    _, pack = await load_pack(state['question_id'])
    fp = pack.get('fingerprints') or {}
    if not fp.get('bugs'):
        return {}
    step('fingerprint', 'running')
    outcomes = state.get('probe_outcomes')  # already run in the browser with validate, unless this was a crash
    if outcomes is None:
        outcomes = interrupt({'exec': {'kind': 'probe', 'code': state['code'], 'schema': pack['schema'],
                                       'inputs': fp['probes']}, 'step': 'fingerprint'})['outcomes']
    tag = H.fingerprint_match(pack['schema'], fp['probes'], outcomes, fp['bugs'])
    step('fingerprint', 'done', matched=tag)
    if not tag:
        return {}
    notes_mistakes = dict(re.findall(r'^- ([\w-]+): (.+)$', pack['notes'].get('mistakes', ''), re.M))
    # the broken rule is the problem's own invariant (the check for this tag, else the notes), not the slip again
    rule = (pack.get('invariant_docs') or {}).get(tag) or re.split(r'(?<=\.)\s', pack['notes'].get('invariant', '').strip())[0]
    inv = {'name': None, 'rule': rule, 'mistake_tag': tag, 'slip': notes_mistakes.get(tag, ''),
           'line': None, 'source': 'fingerprint'}
    step('validate', 'done', valid=True, source='fingerprint', mistake_tag=tag, invariant=inv['rule'])
    return {'invariant': inv}


def route_fingerprint(state: RunState):
    if state.get('invariant'):
        return 'retrieve'
    return 'crash_fact' if (state.get('ce') or {}).get('error') else 'abstain'


async def abstain(state: RunState):
    step('validate', 'done', valid=False, abstained=True)
    emit(type='abstain', message='No rule could be confirmed by running your code. Here is the smallest failing '
                                 'input and the trace, so you can follow it yourself.')
    return {'abstained': True, 'hint_level': state.get('hint_level') or 1}


async def retrieve(state: RunState):
    q, pack = await load_pack(state['question_id'])
    step('retrieve', 'running')
    level = state.get('hint_level') or min(state['attempt_no'], 2)
    inv = state.get('invariant') or {}
    facts = {'mistake_tag': inv.get('mistake_tag'), 'slip': inv.get('slip'), 'invariant': inv.get('rule'),
             'family': rag.family_of(pack, inv.get('mistake_tag'), inv.get('slip') or '')}
    async with Session() as db:
        r = await rag.retrieve(db, user_id=uuid.UUID(state['user_id']), question=q, facts=facts, level=level)
    step('retrieve', 'done', chunks=len(r['context']), personal=bool(r['personal']))
    return {'context': r['context'], 'personal': r['personal'], 'hint_level': level, 'rewrites': 0}


def _allowed_numbers(state):
    facts = json.dumps({'ce': state.get('ce'), 'invariant': state.get('invariant')})
    steps = (state.get('trace') or {}).get('steps') or []
    facts += json.dumps([s.get('locals') for s in steps[-40:]])
    return set(re.findall(r'-?\d+', facts)) | {'0', '1', str(state.get('hint_level') or 1)}


def guard(text: str, state: RunState, reference: str, starter: str = '') -> list[str]:
    """hint_guard: reject numbers or lines that are not in the facts, and any 8-token overlap with the reference."""
    problems = []
    inv_line = (state.get('invariant') or {}).get('line')
    for ln in re.findall(r'\bline\s+(\d+)', text, re.I):
        if inv_line is None or int(ln) != inv_line:
            problems.append(f'mentions line {ln}, which is not the diagnosed line')
    allowed = _allowed_numbers(state)
    for n in re.findall(r'(?<![\w.])-?\d+(?!\w)(?!\.\d)', text):
        if n not in allowed:
            problems.append(f'uses the number {n}, which is not in the facts')
    if H.overlaps(text, reference, allow=state.get('code', '') + starter):
        problems.append('overlaps the reference solution by 8 or more tokens')
    return problems


INVERTED = {
    1: 'Your function gives the opposite answer on every test. Read your return statement: does it describe the '
       'case the question asks about, or its opposite?',
    2: 'On {inp} the answer is {exp}, and your code returns {got}. Which comparison decides that result?',
    3: 'Line {line} decides the result, and it is true exactly when the answer should be false.',
    4: 'What you compute is fine; only the direction of the final check is wrong. Make the returned condition true '
       'in exactly the cases where it is false now.',
}


def _template(state, pack, level):
    inv = state.get('invariant') or {}
    ce = state.get('ce') or {}
    facts = {'inp': ', '.join(json.dumps(v) for v in (ce.get('input') or {}).values()),
             'exp': json.dumps(ce.get('expected')), 'got': json.dumps(ce.get('got')), 'line': inv.get('line')}
    if inv.get('mistake_tag') == 'inverted-result' and level in INVERTED and (level != 3 or inv.get('line')):
        return {'text': INVERTED[level].format(**facts), 'level': level, 'source': 'template'}
    seed_fits = inv.get('source') in ('curated', 'fingerprint')  # seeds were written for the planted mistakes
    if level == 2 and not seed_fits and 'got' in ce:
        text = ('On {inp} the answer is {exp}, but your code returns {got}. Follow your code on it by hand: '
                'which step first does something you did not intend?').format(**facts)
        return {'text': text, 'level': 2, 'source': 'template'}
    text = seeds(pack).get(str(level)) or seeds(pack).get('1', 'Trace your code on the smallest failing input.')
    return {'text': text, 'level': level, 'source': 'template'}


async def compose_hint(state: RunState, runtime: Runtime[Ctx]):
    q, pack = await load_pack(state['question_id'])
    level = state.get('hint_level') or 1
    step('hint', 'running', level=level)
    if level >= 5:
        approach = (pack['notes'].get('approach') or '').strip()
        hint = {'text': 'Here is a reference solution, marked as assisted.\n\n```python\n' + pack['reference'].strip() +
                '\n```' + ('\n\n**How it works**\n\n' + approach if approach else ''), 'level': 5, 'source': 'reference'}
        return {'hint': hint}
    llm = runtime.context.fast if runtime.context else None
    if state.get('abstained') or not charge(state, llm):
        return {'hint': _template(state, pack, level)}
    inv = state.get('invariant') or {}
    ctx = '\n'.join(f"- [{c['section']}] {c['text']}" for c in state.get('context') or [])
    prev = state.get('hint') if state.get('rewrites') else None
    msgs = [
        SystemMessage('You write one hint for a learner practising coding problems. Never write code or the fix. '
                      'Use only numbers and line numbers that appear in the facts.'),
        HumanMessage(
            f"Problem: {q.title} ({q.pattern}).\nLevel {level}: {LEVELS[level]}\n\nFacts (all executed):\n"
            f"{_facts_text(state, pack)}\nBroken rule: {inv.get('rule')}\nMistake: {inv.get('mistake_tag')} — {inv.get('slip')}\n"
            + (f"Line: {inv['line']}\n" if inv.get('line') else '') +
            f"\nCode:\n{numbered(state['code'])}\n\nNotes:\n{ctx}\n\n"
            f"Example hint at this level (style only): {seeds(pack).get(str(level), '')}\n" +
            (f"\nYour previous hint was rejected: {'; '.join(prev.get('problems', []))}. Rewrite it.\n" if prev else '')),
    ]
    try:
        h = await structured(llm, Hint, msgs)
        hint = {'text': h.text.strip(), 'level': level, 'source': 'llm'}
    except Exception as exc:
        logging.getLogger(__name__).warning('hint fell back: %s', str(exc)[:300])
        emit(type='warning', message="The AI hint didn't come through, so a written hint for this problem is shown instead.")
        hint = _template(state, pack, level)
    return {'hint': hint, 'llm_calls': state['llm_calls'] + 1}


async def hint_guard(state: RunState):
    q, pack = await load_pack(state['question_id'])
    hint = dict(state['hint'])
    if hint['source'] != 'llm':
        return {'hint': hint}
    problems = guard(hint['text'], state, pack['reference'], pack.get('starter', ''))
    if not problems:
        return {'hint': hint}
    hint['problems'] = problems
    step('hint', 'rejected', problems=problems)
    return {'hint': hint, 'rewrites': state.get('rewrites', 0) + 1}


def route_guard(state: RunState, runtime: Runtime[Ctx]):
    hint = state['hint']
    if not hint.get('problems'):
        return 'respond'
    llm = runtime.context.fast if runtime.context else None
    if state.get('rewrites', 0) <= MAX_REWRITES and charge(state, llm):
        return 'compose_hint'
    return 'template_hint'


async def template_hint(state: RunState):
    _, pack = await load_pack(state['question_id'])
    return {'hint': _template(state, pack, state.get('hint_level') or 1)}


async def respond(state: RunState):
    hint = {k: v for k, v in state['hint'].items() if k != 'problems'}
    personal = state.get('personal')
    if personal and hint['level'] < 5:
        hint['personal'] = personal['text']
    step('hint', 'done', level=hint['level'])
    emit(type='hint', **hint)
    return {'hint': hint, 'hints': state.get('hints', []) + [hint]}


async def archive(state: RunState):
    """The attempt was saved when it was judged: add the hints, and the failure signature the first time."""
    q, pack = await load_pack(state['question_id'])
    uid = uuid.UUID(state['user_id'])
    hint = state['hint']
    saved = state.get('memory_saved', False)
    async with Session() as db:
        a = await db.get(Attempt, uuid.UUID(state['attempt_id']))
        a.hints = state['hints']
        a.hint_level = hint['level']
        p = await db.get(Progress, (uid, q.id))
        if p:
            p.hints_used += 1
            if hint['level'] >= 5:
                p.assisted = True
        inv = state.get('invariant')
        if inv and not state.get('abstained') and not saved:
            await rag.write_memory(db, user_id=uid, question=q, attempt_id=a.id, tag=inv['mistake_tag'],
                                   slip=inv.get('slip') or '', facets={'pattern': q.pattern, 'invariant': inv['rule'],
                                                                       'line': inv.get('line'), 'source': inv['source']})
            saved = True
        await db.commit()
    return {'memory_saved': saved}


async def await_user(state: RunState):
    level = state['hint']['level']
    action = interrupt({'await': {'stage': 'hint', 'level': level, 'can_next': level < 4, 'can_reveal': level < 5,
                                  'can_complexity': True, 'attempt_id': state.get('attempt_id')}})
    act = action.get('action') if isinstance(action, dict) else action
    if act == 'complexity':
        return {'action': 'complexity', 'budget': state['llm_calls'] + 1}
    if act == 'next' and level < 4:
        return {'action': 'next', 'hint_level': level + 1, 'budget': state['llm_calls'] + NEXT_HINT_BUDGET}
    if act == 'reveal':
        return {'action': 'reveal', 'hint_level': 5}
    return {'action': 'done'}


def route_user(state: RunState):
    return {'next': 'retrieve', 'reveal': 'compose_hint', 'complexity': 'complexity'}.get(state.get('action'), END)


# ---------------------------------------------------------------- graph
def build_graph():
    g = StateGraph(RunState, context_schema=Ctx)
    for name, fn in [('load_context', load_context), ('run_tests', run_tests), ('record_progress', record_progress),
                     ('classify_error', classify_error), ('hunt_shrink', hunt_shrink), ('trace', trace),
                     ('diagnose', diagnose), ('crash_fact', crash_fact), ('validate', validate), ('fingerprint', fingerprint), ('abstain', abstain),
                     ('retrieve', retrieve), ('compose_hint', compose_hint), ('hint_guard', hint_guard),
                     ('template_hint', template_hint), ('respond', respond), ('archive', archive),
                     ('await_user', await_user), ('record_fail', record_fail), ('offer', offer),
                     ('complexity', complexity)]:
        g.add_node(name, fn)
    g.add_edge(START, 'load_context')
    g.add_edge('load_context', 'run_tests')
    g.add_conditional_edges('run_tests', route_tests, ['classify_error', 'hunt_shrink'])
    g.add_edge('record_progress', 'offer')
    g.add_conditional_edges('classify_error', route_error, ['record_fail', 'hunt_shrink'])
    g.add_conditional_edges('hunt_shrink', route_hunt, ['trace', 'record_progress'])
    g.add_edge('trace', 'record_fail')
    g.add_edge('record_fail', 'offer')
    g.add_conditional_edges('offer', route_offer, ['diagnose', 'compose_hint', 'complexity', END])
    g.add_conditional_edges('complexity', route_after_complexity, ['offer', 'await_user'])
    g.add_conditional_edges('diagnose', route_diagnose, ['validate', 'fingerprint', 'retrieve'])
    g.add_edge('crash_fact', 'retrieve')
    g.add_conditional_edges('validate', route_validate, ['retrieve', 'diagnose', 'fingerprint'])
    g.add_conditional_edges('fingerprint', route_fingerprint, ['retrieve', 'crash_fact', 'abstain'])
    g.add_edge('abstain', 'compose_hint')
    g.add_edge('retrieve', 'compose_hint')
    g.add_edge('compose_hint', 'hint_guard')
    g.add_conditional_edges('hint_guard', route_guard, ['respond', 'compose_hint', 'template_hint'])
    g.add_edge('template_hint', 'respond')
    g.add_edge('respond', 'archive')
    g.add_edge('archive', 'await_user')
    g.add_conditional_edges('await_user', route_user, ['retrieve', 'compose_hint', 'complexity', END])
    return g


_graph = None
_pool = None


def _dropped(exc) -> bool:
    try:
        from psycopg import InterfaceError, OperationalError
        return isinstance(exc, (OperationalError, InterfaceError))
    except ImportError:
        return False


def _retrying(base):
    """The checkpointer, but each read or write gets one more try on a fresh pooled connection when Neon dropped the
    first one mid-query ("consuming input failed: server closed the connection unexpectedly"). Each call borrows its
    own connection and the pool throws a broken one away, so the second try is on a new socket."""
    async def again(fn, *a, **k):
        try:
            return await fn(*a, **k)
        except Exception as exc:
            if not _dropped(exc):
                raise
            logging.getLogger(__name__).warning('checkpointer connection dropped, retrying once: %s', str(exc).splitlines()[0][:120])
            return await fn(*a, **k)

    class Saver(base):
        async def aget_tuple(self, config):
            return await again(super().aget_tuple, config)

        async def aput(self, config, checkpoint, metadata, new_versions):
            return await again(super().aput, config, checkpoint, metadata, new_versions)

        async def aput_writes(self, config, writes, task_id, task_path=''):
            return await again(super().aput_writes, config, writes, task_id, task_path)

        async def adelete_thread(self, thread_id):
            return await again(super().adelete_thread, thread_id)
    return Saver


async def get_graph():
    """Compiled once, checkpointed in Neon over the DIRECT (unpooled) URL. Closing the tab doesn't lose the run."""
    global _graph, _pool
    if _graph is None:
        from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver
        from psycopg.rows import dict_row
        from psycopg_pool import AsyncConnectionPool
        url = settings.database_url_direct or settings.database_url
        url = url.replace('postgresql+asyncpg://', 'postgresql://')
        # Neon closes idle connections (compute suspends after ~5 idle minutes; the proxy drops quiet sockets), and a
        # pooled connection that died that way failed the next run with "server closed the connection unexpectedly".
        # So: retire idle ones after 2 minutes and every one after 15, let TCP keepalives notice a dead link, and
        # retry a read or write once on a fresh connection (_retrying) instead of pinging before every use, which cost
        # a round trip per checkpoint call. No prepared statements: each query is one round trip, not three.
        _pool = AsyncConnectionPool(url, open=False, min_size=2, max_size=10, max_idle=120, max_lifetime=900,
                                    kwargs={'autocommit': True, 'prepare_threshold': None, 'row_factory': dict_row,
                                            'keepalives': 1, 'keepalives_idle': 30, 'keepalives_interval': 10,
                                            'keepalives_count': 3})
        await _pool.open()
        saver = _retrying(AsyncPostgresSaver)(_pool)
        await saver.setup()
        _graph = build_graph().compile(checkpointer=saver)
    return _graph


async def close_graph():
    global _graph, _pool
    if _pool is not None:
        await _pool.close()
    _graph = _pool = None


# ---------------------------------------------------------------- run history cleanup
# A run's checkpoints are only needed while it can still be resumed (the next browser step, or a later hint request).
# LangGraph keeps every snapshot and every pending write forever, which made the checkpoint tables ~99% of the
# database. Three rules keep them small:
#   1. a run that has finished is deleted at once (api._sse);
#   2. a run nobody touched for RUN_TTL_HOURS is deleted (its hint panel then asks for a fresh Submit);
#   3. for the rest, only the newest snapshot and its writes are kept (older ones are never read again).
# Rules 2 and 3 run at startup and then at most once an hour, right after a run, while the database is awake
# anyway (a timer would wake a suspended Neon compute every hour for nothing).
RUN_TTL_HOURS = float(os.getenv('RUN_TTL_HOURS', '48'))
# Who owns each run started by this process, so a resume can skip reading the checkpoint just to check that (the
# graph reads it again anyway). Runs from before a restart, or after a prune, fall back to the checkpoint.
owners: dict[str, str] = {}
_IDLE = "max((checkpoint->>'ts')::timestamptz) < now() - make_interval(mins => %s)"
PRUNE_SQL = [
    # 2. expired runs, whole
    ('expired', f"""WITH old AS (SELECT thread_id FROM checkpoints GROUP BY thread_id HAVING {_IDLE})
        , w AS (DELETE FROM checkpoint_writes WHERE thread_id IN (SELECT thread_id FROM old))
        , b AS (DELETE FROM checkpoint_blobs WHERE thread_id IN (SELECT thread_id FROM old))
        DELETE FROM checkpoints WHERE thread_id IN (SELECT thread_id FROM old)""", 'ttl'),
    # 3. older snapshots of runs that have been quiet for 10 minutes (never one that is being written right now)
    ('history', f"""WITH quiet AS (SELECT thread_id FROM checkpoints GROUP BY thread_id HAVING {_IDLE})
        DELETE FROM checkpoints c USING quiet q WHERE c.thread_id = q.thread_id AND EXISTS (
            SELECT 1 FROM checkpoints n WHERE n.thread_id = c.thread_id AND n.checkpoint_ns = c.checkpoint_ns
              AND n.checkpoint_id > c.checkpoint_id)""", 'quiet'),
    ('writes', """DELETE FROM checkpoint_writes w WHERE NOT EXISTS (SELECT 1 FROM checkpoints c
        WHERE c.thread_id = w.thread_id AND c.checkpoint_ns = w.checkpoint_ns AND c.checkpoint_id = w.checkpoint_id)
        AND NOT EXISTS (SELECT 1 FROM checkpoints c WHERE c.thread_id = w.thread_id
          AND (c.checkpoint->>'ts')::timestamptz > now() - make_interval(mins => %s))""", 'quiet'),
    ('blobs', """DELETE FROM checkpoint_blobs b WHERE NOT EXISTS (SELECT 1 FROM checkpoints c
        WHERE c.thread_id = b.thread_id AND c.checkpoint_ns = b.checkpoint_ns
          AND c.checkpoint->'channel_versions'->>b.channel = b.version)
        AND NOT EXISTS (SELECT 1 FROM checkpoints c WHERE c.thread_id = b.thread_id
          AND (c.checkpoint->>'ts')::timestamptz > now() - make_interval(mins => %s))""", 'quiet'),
]
_last_prune = 0.0


async def prune_runs(ttl_hours: float | None = None, quiet_min: int = 10) -> dict:
    """Apply rules 2 and 3 now. Returns how many rows each step removed."""
    global _last_prune
    import time
    _last_prune = time.monotonic()
    await get_graph()
    ttl_min = int((RUN_TTL_HOURS if ttl_hours is None else ttl_hours) * 60)
    out = {}
    async with _pool.connection() as conn:
        for name, sql, arg in PRUNE_SQL:
            cur = await conn.execute(sql, ({'ttl': ttl_min, 'quiet': quiet_min}[arg],))
            out[name] = cur.rowcount
    if out.get('expired'):
        owners.clear()  # some of these runs are gone; resumes re-check against the checkpoint
    log.info('pruned run history: %s', out)
    return out


def maybe_prune() -> None:
    """After a run: prune in the background if the last prune was over an hour ago."""
    import time
    if time.monotonic() - _last_prune > 3600:
        task = asyncio.create_task(prune_runs())
        task.add_done_callback(lambda t: t.exception() and log.warning('prune failed: %s', t.exception()))


async def forget_run(run_id: str) -> None:
    """Rule 1: a finished run is never resumed, so its checkpoints go now."""
    owners.pop(run_id, None)
    try:
        await (await get_graph()).checkpointer.adelete_thread(run_id)
    except Exception as exc:  # cleanup only; the hourly prune catches anything left behind
        log.warning('could not delete run %s: %s', run_id, exc)
