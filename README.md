<div align="center">

<img src="docs/logo.svg" width="64" alt="Crucible logo" />

# Crucible

**Find the exact line where your logic breaks.**

A practice lab for the NeetCode 75 and 150 lists. When your solution fails, Crucible hunts for the smallest
input that breaks it, replays your code on that input step by step, and an AI tutor that reads *your* code
hints at the rule you broke without handing you the answer.

[![CI](https://github.com/ShubhamHaraniya/Crucible/actions/workflows/ci.yml/badge.svg)](https://github.com/ShubhamHaraniya/Crucible/actions/workflows/ci.yml)
![Python 3.12](https://img.shields.io/badge/python-3.12-3776ab?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-async-009688?logo=fastapi&logoColor=white)
![LangGraph](https://img.shields.io/badge/LangGraph-agent-1c3c3c)
![React 19](https://img.shields.io/badge/React-19-61dafb?logo=react&logoColor=black)
![Pyodide](https://img.shields.io/badge/Pyodide-Python%20in%20the%20browser-ffd43b)
![Postgres + pgvector](https://img.shields.io/badge/Neon-Postgres%20%2B%20pgvector-00e599?logo=postgresql&logoColor=white)

### [Try it live → crucible-five-sepia.vercel.app](https://crucible-five-sepia.vercel.app)

<sub>Free to use: sign up with email or Google. Add your own Gemini, Groq, Claude or OpenAI key for AI hints, or practise without one.<br/>The server sleeps when idle, so the first request after a while can take up to a minute.</sub>

<a href="https://crucible-five-sepia.vercel.app"><img src="docs/landing.webp" alt="Crucible landing page" width="900" /></a>

</div>

---

## Contents

1. [Why Crucible](#why-crucible)
2. [Feature tour](#feature-tour)
3. [How it works](#how-it-works): architecture and every flow
4. [Evaluation](#evaluation)
5. [Security and privacy](#security-and-privacy)
6. [Tech stack](#tech-stack)
7. [Project layout](#project-layout)
8. [Run it locally](#run-it-locally)
9. [Configuration](#configuration)
10. [Tests and CI](#tests-and-ci)
11. [Deploy](#deploy)
12. [Writing question packs](#writing-question-packs)
13. [API reference](#api-reference)
14. [Keyboard shortcuts](#keyboard-shortcuts)
15. [Status and limits](#status-and-limits)

---

## Why Crucible

A judge that says **Wrong Answer · 14 of 30 tests failed** tells you *that* you are wrong, not *why*. Most people
then either stare at the code or open the solution, and the habit that caused the bug survives to the next problem.

Crucible turns each failure into a lesson in four steps:

| Step | What happens | Where it runs |
|---|---|---|
| **1. Break it** | Your code is tested, then fuzzed against a correct reference with up to 600 generated inputs | Your browser |
| **2. Shrink it** | The failing input is shrunk with delta debugging to the smallest one that still fails (`"abba"`, not a 40-character string) | Your browser |
| **3. Replay it** | Your code is traced line by line on that input, with every variable, pointer, list, tree and graph drawn | Your browser |
| **4. Explain it** | An agent finds the rule your code breaks, **confirms it by running code**, and writes a hint that climbs from a nudge to the answer only as far as you ask | Server, with your own AI key |

Three ideas shape the whole design:

- **Facts first, AI second.** Every claim the tutor makes comes from something that was *executed*: the failing input,
  the trace, a rule that held on passing runs and broke on the failing one. The model only proposes; code decides.
- **Your code never runs on the server.** Tests, fuzzing, shrinking, tracing and rule checks all run in a Pyodide worker
  in your browser, using the same `harness.py` the server uses to verify question packs.
- **It remembers you.** Each confirmed mistake is filed by *family* (off-by-one, state update, wrong comparison, …),
  so a slip on Sliding Window is recognised when it comes back on Linked List, and the app schedules it for review.

Bring your own key for **Gemini, Groq, Claude or OpenAI**. With no key at all, everything still works: rules are checked
from curated invariants, and hints come from hand-written seeds.

---

## Feature tour

### Today: one next problem, with a reason

<img src="docs/today.webp" alt="Today page" width="900" />

- **Next up** is picked in this order, and the card says why: a problem you pinned from your phone, an unsolved try,
  a problem you solved with help (time to redo it clean), a drill for your strongest bad habit, then the next problem in your track.
- **Your path**: all 18 patterns with progress, a check when a pattern is finished, and a red mark on patterns where a habit lives.
  Tap a pattern for a sheet with its problems, a progress bar and an *Up next* card.
- **Week goal, streak, hints used**, a review queue and your habits to break, all on one screen.
- **Ask your coach** chips open the AI coach with a question already typed.

### The workspace: run, submit, see the smallest failing input

<img src="docs/submit.webp" alt="Workspace after a wrong answer" width="900" />

- **Understand tab**: before coding, predict the output of the first example. A wrong guess tells you what the
  task really asks, before you write a line.
- **Editor**: CodeMirror 6 with Python highlighting, autocomplete, indentation guides, search, and your editor preferences.
  Drafts are saved per account in this browser.
- **Run** (`Ctrl+'`) runs the examples and your own test cases. For a custom case, the server checks that the input
  fits the problem's constraints, then runs *its* reference solution to give you the expected output.
- **Submit** (`Ctrl+Enter`) runs every test (18 to 31 per problem) **and** the adversary. Passing the tests is not the end:
  if the fuzzer still finds an input your code gets wrong, the run is a wrong answer, with that input shown.
- **Result panel**: verdict, tests passed, judge time, attempt count, first failing test, the smallest failing input
  (`expected 2 · returned 3` on `"abba"`), and the broken rule in one line. The failing line is marked in the editor
  with a handwritten note.
- Resizable, draggable panels (problem, editor, tests, result), a **zen mode** (`Ctrl+.`) that hides everything but the
  code and goes browser-fullscreen, and **Next / Previous problem** shortcuts.
- **Submissions tab** with every past attempt, and a one-click load of any of them back into the editor.

### Hints that climb, and only when you ask

<img src="docs/hint.webp" alt="Agent steps and a level 1 hint" width="900" />

Nothing AI runs until you choose an action. After a wrong answer you can pick:

| Level | Kind of help | Example |
|---|---|---|
| 1 | **Concept nudge**: the pattern and the *kind* of rule that broke | "Think about what each edge of the window is allowed to do when a repeat appears." |
| 2 | **Counterexample question** that makes you trace the smallest input | "On `"abba"`, what is `left` when `right` reaches index 3?" |
| 3 | **Line pointer**: which line, which rule. No fix | "Line 7 can move the left edge backward." |
| 4 | **Approach sketch** in plain words, no code | The steps of a correct approach |
| 5 | **Solution**, marked as *assisted* on your record | The reference code and how it works |

The panel also shows the **agent's steps** as they happen (`diagnose → validate (browser) → retrieve (rag) → hint`),
so you can see what was checked by running code and what came from the model. Other actions: **Analyze complexity**
(your time and space against the best known bounds), **Ask AI** about this failure, and **Visualize a run**.

### The visualizer: your code, step by step

<img src="docs/visualizer.webp" alt="Full-screen visualizer" width="900" />

- Frames and objects drawn like Python Tutor: variables, lists with pointer arrows (`i`, `left`, `slow`, `mid`, …),
  dicts, sets, grids, **linked lists**, **binary trees** in a tidy in-order layout, and **graphs** (Clone Graph) with
  one row per connected component.
- Highlights the line that **just ran** and the line that **runs next**; values that changed are marked.
- Play, pause, step, scrub, and 0.5× to 4× speed. Full-screen mode shows your code next to the picture, and the
  code pane can be resized.
- Opens on the smallest failing input with one click, or on any test case.

### Review and habits: mistakes that come back on a schedule

<img src="docs/habits.webp" alt="Habits page" width="900" />

- **Review (spaced)**: a problem you needed hints on returns after **1 day**, then **3**, then **7**. Each clean solve
  (accepted, no hints) moves it on; three clean solves clear it.
- **Habits**: every confirmed mistake is grouped by family across problems, with the latest slip in your own variable
  names, where it happened, and a **Drill a fresh problem** button that picks an unsolved problem known for the same trap.
  **Three clean solves in that family** after the last slip beat the habit.
- A **family × pattern matrix** shows where your slips cluster.
- **Hint history** and **Recently solved** (first solves, clean solves, solves with help).

### AI tutor and AI coach

- **Tutor** (in the workspace, `Ctrl+J`): knows the problem, your current code and your last run. Streams its reply,
  shows the **sources** it drew on (curated notes, your past mistakes), and never hands over the reference unasked:
  if a reply starts writing out the solution, the rest is held back. If you ask for the answer outright, it asks first,
  and showing it marks the problem as assisted.
- **Coach** (its own page and a side drawer): knows your streak, week goal, track, habits and review queue. Ask
  *"What should I solve next, and why?"*, *"Which patterns am I weakest at?"* or *"Make me a plan for this week."*
  Answers link straight to problems. Chats are saved as threads you can reopen or delete.

### Problems, notes, profile and more

- **Problems**: all 150 problems with views (*All, Not started, Unfinished, Review due, Solved*), sortable columns, a
  pattern grid, a preview pane, and keyboard navigation (`/` to search, `j`/`k` to move, `Enter` to open).
- **Notes**: an original write-up per problem (summary, pattern, key insight, invariant, approach, edge cases, common
  mistakes, related problems). Spoiler sections stay folded until you open them. Three reading sizes.
- **Public profile** at `/u/<username>`:

  <img src="docs/profile.webp" alt="Public profile" width="900" />

  solved ring per list (NeetCode 75 / NeetCode 150 toggle), easy/medium/hard tiles, 16-week activity, pattern progress,
  milestones, recently solved and top habits.
- **Command palette** (`Ctrl+K`): jump to any page or problem, or run the current page's actions.
- **Onboarding**: pick a username (checked live) and an avatar, optionally add an AI key, say when your interview is and
  how many hours a week you have, and get a drag-and-drop weekly plan.
- **Settings**: account, appearance (light, dark or follow the system), AI model, study plan, editor, **rebindable
  shortcuts**, and data and privacy (download all your data as JSON, delete your account).
- **Phone**: a read-only reading mode for the problem, your last submission and hints, with **Send to laptop**, which
  pins the problem to the top of Today.

---

## How it works

### Architecture

```mermaid
flowchart LR
  subgraph B["Your browser"]
    UI["React 19 app<br/>(Vite build)"]
    W["Web worker<br/>Pyodide + harness.py"]
  end
  subgraph V["Vercel"]
    S["Static site<br/>CSP headers"]
  end
  subgraph R["Render (Docker)"]
    API["FastAPI"]
    G["LangGraph agent"]
    RAG["RAG<br/>bge-small + MiniLM reranker"]
  end
  DB[("Neon Postgres<br/>pgvector · tsvector<br/>LangGraph checkpoints")]
  LLM[["Your model<br/>Gemini · Groq · Claude · OpenAI"]]

  S --> UI
  UI <-->|"runs your code"| W
  UI -->|"/api/* rewritten, same origin"| API
  API --> G
  G --> RAG
  API <--> DB
  G <-->|"pauses and resumes"| DB
  G -.->|"only with your key"| LLM
```

- The site and the API share one origin: Vercel rewrites `/api/*` to the API, so the session cookie is first-party.
- **User code only runs in the browser.** A web worker loads Pyodide (self-hosted under `/pyodide/`) and the same
  `backend/app/harness.py` file that `build.py` uses on the server to verify packs. A run that takes too long is stopped
  by terminating the worker.
- The agent is a **LangGraph** graph. Whenever it needs code executed, it pauses with `interrupt()`, streams the request
  to the browser over Server-Sent Events, and the browser resumes it with the result. The graph's state is checkpointed in
  Postgres, so closing the tab does not lose a run.

### Flow 1: Run (examples and custom cases)

```mermaid
sequenceDiagram
  participant U as You
  participant UI as React UI
  participant W as Pyodide worker
  participant API as API
  U->>UI: Run (Ctrl+')
  opt a custom case
    UI->>API: POST /questions/{slug}/expected
    API-->>UI: expected output (input checked against constraints, reference run on the server)
  end
  UI->>W: kind "tests": code + cases
  W-->>UI: per-case output, error, time
  UI-->>U: Test Result tab
```

No attempt is saved and no AI is involved. The examples' expected outputs come with the problem.

### Flow 2: Submit

```mermaid
sequenceDiagram
  participant U as You
  participant UI as React UI
  participant W as Pyodide worker
  participant API as FastAPI + LangGraph
  participant DB as Neon
  U->>UI: Submit (Ctrl+Enter)
  UI->>API: POST /api/runs {slug, code}
  API->>DB: load_context (your earlier attempts)
  API-->>UI: SSE "exec": judge = all tests + hunt request
  UI->>W: run the tests, then fuzz 600 inputs vs the reference
  W-->>UI: verdict, smallest failing input, trace
  UI->>API: POST /api/runs/{id}/resume
  API-->>UI: SSE "result" (shown at once)
  API->>DB: save the attempt and progress
  API-->>UI: SSE "await": hint · complexity · done
  Note over UI,API: The run waits here. Nothing AI happens until you pick.
```

Tests and the hunt go to the browser **together**, so one pause and one checkpoint cover both. The verdict is streamed
before the database write finishes. Together these brought a submit from about 4.9 s to about 1.25 s on a database
70 ms away.

### Flow 3: The agent graph

Steps marked `*` run in your browser. Every branch is decided by executed results.

```mermaid
flowchart TD
  LC[load_context] --> RT["run_tests*<br/>tests + hunt together"]
  RT -->|"passed or wrong answer"| HS["hunt_shrink*"]
  RT -->|"runtime error or time limit"| CE[classify_error]
  CE -->|"runtime error"| HS
  CE -->|"time limit"| RF[record_fail]
  HS -->|"nothing found"| RP["record_progress<br/>Accepted"]
  HS -->|"failing input"| TR["trace*"] --> RF
  RP --> OF{"offer<br/>waits for you"}
  RF --> OF
  OF -->|hint| DG[diagnose]
  OF -->|complexity| CX[complexity]
  OF -->|"show solution"| CH
  DG --> VA["validate*"]
  VA -->|"a rule held"| RE["retrieve<br/>RAG"]
  VA -->|"failed, up to 3 rounds"| DG
  VA -->|"none held"| FP["fingerprint*"]
  FP -->|"matches a planted bug"| RE
  FP -->|"crash"| CF[crash_fact] --> RE
  FP -->|"no match"| AB[abstain]
  RE --> CH[compose_hint]
  AB --> CH
  CH --> HG[hint_guard]
  HG -->|"rejected, up to 2 rewrites"| CH
  HG -->|"still rejected"| TH[template_hint]
  HG -->|ok| RS[respond]
  TH --> RS
  RS --> AR["archive<br/>save hint + mistake memory"]
  AR --> AU{"await_user"}
  AU -->|"next hint"| RE
  AU -->|"show solution"| CH
  AU -->|complexity| CX
```

**What each step does**

| Step | Job |
|---|---|
| `run_tests*` | Runs every test. Verdicts: accepted, wrong answer, runtime error, time limit. |
| `hunt_shrink*` | **Hunt**: generator "arms" (random arrays, duplicates, sorted, edge values, …) are chosen with a **UCB1 bandit** that rewards arms which find divergences, and input size grows with the round. **Shrink**: Zeller's **delta debugging** (ddmin) plus value simplification and relabelling, up to 3,000 checks, keeping the input valid. |
| `trace*` | Runs your code on the smallest failing input and records each line with its local variables (up to 400 steps). |
| `diagnose` | With a key, the model picks the curated invariant your code breaks, or writes a new one as Python (`def proposed(steps, inp, result) -> bool`), plus the line and the slip in your own variable names. A True/False answer that is wrong on every test is caught here without a model (`inverted-result`), and a time limit is diagnosed as `too-slow`. |
| `validate*` | The proposed rule is **run**: it must hold on your passing inputs and fail on the counterexample. A line number is kept only if the trace actually ran it. |
| `fingerprint*` | No rule held: your code's outputs on fixed probe inputs are compared with each planted bug's recorded outputs. A match names the mistake. |
| `abstain` | Nothing could be confirmed: you get the failing input and the trace, and no invented diagnosis. |
| `retrieve` | RAG over curated notes plus your own mistake history (Flow 5). |
| `compose_hint` | Writes the hint for the current level from the facts, the notes and a style example. |
| `hint_guard` | Rejects a hint that mentions a number or a line that is not in the facts, or that shares 8 or more tokens with the reference solution. Up to 2 rewrites, then a hand-written hint. |
| `archive` | Saves the hint on the attempt and, the first time, a **failure signature** for your memory. |

**LLM budget**: at most 4 model calls for the first hint and 3 for each next one. **Busy models**: a 503, 429 or 529 gets
one short wait and another try, then the other model you chose (for example the fast one), and only then a friendly
"the model is busy" message. **No key**: `diagnose` uses curated invariants, `fingerprint` catches the planted
mistakes, and hints come from the pack's seeds.

### Flow 4: Diagnosis with and without a key

```mermaid
flowchart LR
  F["Facts: failing input,<br/>expected vs got, trace"] --> K{API key?}
  K -->|yes| M["Model proposes a rule<br/>+ line + slip"]
  K -->|no| CUR["Curated invariants<br/>for this problem"]
  M --> RUN["Run it in the browser:<br/>holds on passes?<br/>fails on the counterexample?"]
  CUR --> RUN
  RUN -->|confirmed| OK["Diagnosis<br/>(source: llm or curated)"]
  RUN -->|not confirmed| FPR["Fingerprint match<br/>vs planted bugs"]
  FPR -->|match| OK2["Diagnosis<br/>(source: fingerprint)"]
  FPR -->|no match| AB["Abstain: show the facts"]
```

### Flow 5: RAG, notes and personal memory

Two corpora live in Postgres:

- **Curated notes** (`note_chunks`, shared): each problem's note split by section, about 750 chunks for 75 problems.
- **Your memory** (`failure_signatures`, per user): one row per confirmed mistake, with its tag, family, slip, line and pattern.

```mermaid
flowchart TD
  subgraph Ingest["Ingest (build.py publish)"]
    I1["Note Markdown"] --> I2["Split by section"] --> I3["Tag with mistake tags"] --> I4["Embed (bge-small, 384-d)<br/>+ full-text index"]
  end
  subgraph Retrieve["Retrieve (per hint)"]
    R1["3 queries built from executed facts:<br/>mistake · concept · personal"] --> R2["Hybrid SQL:<br/>pgvector + tsvector,<br/>filtered to this problem and pattern"]
    R2 --> R3["Reciprocal rank fusion"] --> R4["Cross-encoder rerank<br/>(MiniLM), keep score ≥ 0.2"] --> R5["Pack under 1,200 tokens<br/>no 'approach' below level 4"]
  end
  I4 --> R2
  R1 --> PM["Personal recall: same tag,<br/>same family, or reranker says<br/>same slip"]
  PM --> H["'You made this kind of mistake<br/>on Reverse Linked List, 3 days ago'"]
```

- Queries are built from **executed facts** (the failing input, the broken rule, the tag, the line), never from your raw
  code, so comments in your code cannot steer retrieval.
- Every curated mistake tag belongs to one of **17 mistake families**: off-by-one, edge input, wrong comparison, greedy
  choice, partial check, ordering, duplicates, reuse, state update, initial value, wrong output, wrong model,
  incomplete work, graph structure, encoding, arithmetic and too slow. A mistake the model found itself gets the
  nearest family by meaning. This is how the same habit is recognised across problems and patterns.
- **Chat RAG** searches every problem's notes (no spoilers from problems you haven't solved) and your past mistakes,
  reranked against your message; only matches above a threshold are used, so small talk retrieves nothing. What was
  used is shown under the reply.

### Flow 6: Chat with the tutor and the coach

```mermaid
sequenceDiagram
  participant U as You
  participant UI as Chat panel
  participant API as /api/chat
  participant M as Your model
  U->>UI: message
  UI->>API: POST /api/chat (mode, slug, code, last run)
  API->>API: build context: problem, your code and run,<br/>or your stats and habits (coach)
  API->>API: chat RAG: notes + your mistakes
  API-->>UI: SSE "sources"
  API->>M: stream
  loop each token
    M-->>API: text
    API->>API: leak check vs the reference
    API-->>UI: SSE "token"
  end
  alt the reply starts writing the solution
    API-->>UI: SSE "redacted" + "held"
    U->>API: POST /api/chat/reveal (only if you agree)
  end
  API-->>UI: SSE "end"
```

If you plainly ask for the answer ("give me the full code"), the tutor doesn't argue: it offers the reference behind a
**Yes, I agree** button, and seeing it marks the problem as assisted and queues it for review.

### Flow 7: Today, Review and Habits

```mermaid
flowchart LR
  A["Attempt with hints<br/>or solution shown"] --> D1["Due in 1 day"]
  D1 -->|"clean solve"| D3["Due in 3 days"]
  D3 -->|"clean solve"| D7["Due in 7 days"]
  D7 -->|"clean solve"| C["Cleared"]
  D1 -->|"needs help again"| A
```

- **Today** picks one next problem and a short queue, each with a reason: pinned, unsolved tries, solved with help,
  habit drill, then the next problem in your track (NeetCode 75 or 150).
- **Habits** count confirmed mistakes by family. Three clean solves of problems in that family, after the last slip,
  mark it beaten.
- **Milestones**: first solve, first Medium, first Hard, 10, 25, 50 and 100 solved, list complete.

### Flow 8: Accounts and keys

- **Sign in** with Google (OAuth) or email and password. Passwords are hashed with **scrypt**; 10 failed tries per email
  in 15 minutes locks sign-in for that email. The session is a JWT in an `HttpOnly`, `SameSite=Lax` cookie (`Secure` in
  production) that lasts 30 days.
- **Email**: verification links and password reset, sent over SMTP when `SMTP_URL` is set.
- **AI keys**, two modes:
  - **Session**: the key stays in this browser tab's `sessionStorage` and is sent per request in an `X-LLM-Key` header.
    Nothing is stored on the server.
  - **Saved**: tested with a tiny call, then stored **AES-256-GCM encrypted** with the server's `MASTER_KEY`. Only the
    last 4 characters ever come back.
  - The model picker lists the provider's **live** model list, so retired models never show up. You choose a reasoning
    model and a fast model.
- **Per-account browser storage**: drafts, recent problems, model choice and the session key are namespaced by account,
  so two people on one browser never see each other's work.
- **Your data**: `GET /api/me/export` downloads everything as JSON (keys appear as provider + last 4).
  `DELETE /api/me` deletes the account and everything tied to it.

### Flow 9: Run history cleanup

LangGraph checkpoints would grow forever, so they are pruned: a finished run is deleted at once, a run nobody touched
for `RUN_TTL_HOURS` (default 48) is deleted, and only the newest snapshot of the others is kept (about 10 KB a run).
The API prunes at startup and then at most hourly; `python build.py prune` does it on demand and runs `VACUUM`.

### Database

| Table | Holds |
|---|---|
| `users` | Account, username, avatar, track, study plan, email verification |
| `provider_keys` | Saved AI keys, encrypted |
| `questions` | The 150-problem catalog and each published pack (JSON) |
| `list_items` | NeetCode 75 / 150 membership and order |
| `attempts` | Every judged submission: code, verdict, counterexample, trace, hints |
| `progress` | Per user and problem: status, solved time, hints used, assisted |
| `note_chunks` | Curated note sections with embeddings and full-text vectors |
| `failure_signatures` | Your confirmed mistakes, with embeddings (personal memory) |
| `chat_threads` | Saved tutor and coach conversations |

Plus LangGraph's checkpoint tables. Extensions: `vector`, `pg_trgm`, `citext`. Migrations are in `backend/alembic/`.

---

## Evaluation

`python build.py eval` runs the whole agent with a simulated browser on every planted bug (3 per problem, 225 in all)
and writes `backend/eval-report.json`. The build fails if any hint leaks the reference.

| Metric (no-key mode) | Result | Meaning |
|---|---|---|
| Bugs caught | **225 / 225 (100%)** | The tests plus the adversary found a failing input for every planted bug |
| Leak rate | **0%** | No hint shared 8 or more tokens with the reference |
| Ungrounded hints | **0** | No hint used a number or a line that was not in the executed facts |
| Abstain rate | 0% | Every planted bug got a diagnosis |
| Diagnosis matches the planted tag | 98.7% | Uses each bug's recorded fingerprint |
| Same, with that bug's own fingerprint held out | 9.8% | Curated invariants alone; this is the gap a model key fills |

With `EVAL_MODEL` and `EVAL_API_KEY` set, the report also scores hint usefulness with an LLM judge, and it sweeps the
reranker threshold (`RERANK_MIN`).

Every pack is also verified before it is published: the reference must match a brute-force oracle on 1,000 generated
inputs and pass every example, hunting must catch all 3 planted bugs, curated invariants must identify their bugs, and
no hint seed may share 8 tokens with the reference.

---

## Security and privacy

- User code runs only in the browser, inside a web worker. The server runs only its own reference code.
- **Content Security Policy** (in `ui/vercel.json`): the page may only contact its own origin; WebAssembly compilation
  is allowed for Pyodide; the one inline script is allowed by hash. No `eval` anywhere (the JSON-ish parser for
  custom inputs is a small hand-written one).
- API responses carry `nosniff`, `X-Frame-Options: DENY`, a strict referrer policy, `Cache-Control: no-store` and, in
  production, HSTS. `/api/docs` is off in production.
- In production the API refuses to start with development values: `FRONTEND_URL` must be https, `JWT_SECRET` must be
  32+ characters.
- Rate limits on runs, chat (30/min), attempts, custom-input checks, key tests and saves, data export and account
  deletion; sign-in has the per-email lockout described above.
- API keys: session mode never stores them; saved mode encrypts them (AES-256-GCM). Error messages are scrubbed so a key
  never appears in them.
- Problem statements are written for Crucible and link to the original on LeetCode; notes and hints are original.

---

## Tech stack

| Layer | Choice |
|---|---|
| Frontend | React 19, React Router 7, Vite 7, CodeMirror 6, Pyodide (Python 3 in WebAssembly), plain CSS |
| Fonts | Urbanist, Geist Mono, Caveat (self-hosted via Fontsource) |
| API | FastAPI, SQLAlchemy 2 (async, asyncpg), Alembic, Pydantic 2, SlowAPI, SSE-Starlette, Authlib, PyJWT, cryptography |
| Agent | LangGraph 1.x with the Postgres checkpointer (psycopg 3), LangChain chat models for Google GenAI, Groq, Anthropic and OpenAI |
| Retrieval | fastembed: `BAAI/bge-small-en-v1.5` embeddings and `Xenova/ms-marco-MiniLM-L-6-v2` cross-encoder, both baked into the Docker image |
| Database | Neon Postgres with pgvector, full-text search and pg_trgm |
| Hosting | Vercel (site) + Render (API, Docker) + Neon (database) |
| Tests | pytest (end to end against Postgres), Vitest, GitHub Actions |

---

## Project layout

```
Crucible/
├── backend/
│   ├── app/
│   │   ├── main.py        FastAPI app, security headers, production guards
│   │   ├── api.py         problems, attempts, runs (SSE), chat (SSE), Today, Review, Habits, profile, keys, account
│   │   ├── auth.py        Google OAuth, email + password, verify and reset, JWT cookie, key encryption
│   │   ├── agent.py       the LangGraph agent, model fallback, run cleanup
│   │   ├── rag.py         ingestion, hybrid retrieval, rerank, personal memory, mistake families
│   │   ├── harness.py     tests, hunt, shrink, trace, visualize, validate, probe (runs in Pyodide and CPython)
│   │   ├── db.py          settings, tables, sessions
│   │   └── schemas.py     response models
│   ├── content/           one Markdown pack per problem + catalog.json (150 problems)
│   ├── alembic/           migrations
│   ├── tests/             end-to-end tests
│   ├── build.py           catalog · verify · publish · draft · eval · serve · prune
│   ├── Dockerfile
│   └── .env.example
├── ui/
│   ├── src/
│   │   ├── pages/         Landing, SignIn, Onboarding, Dashboard (Today), Problems, Workspace, Notes,
│   │   │                  Hints (Review), BlindSpots (Habits), Coach, Settings, Profile
│   │   ├── Visualizer.jsx step-by-step visualizer
│   │   ├── CodeEditor.jsx CodeMirror setup
│   │   ├── runner.worker.js  Pyodide worker
│   │   ├── api.js         API client, SSE runs, browser execution, per-account storage
│   │   └── ui.jsx         app shell, command palette, shortcuts, shared components
│   └── vercel.json        /api rewrite + security headers
├── docs/                  README images
├── .github/workflows/ci.yml
└── run.ps1                Windows: setup, publish and start in one command
```

---

## Run it locally

You need **Python 3.12**, **Node 22** and a **Postgres** database with pgvector. A free [Neon](https://neon.tech) project works.

### Windows, one command

1. Create a Neon project. Copy its **pooled** and **direct** connection strings.
2. Copy `backend/.env.example` to `backend/.env` and paste them into `DATABASE_URL` (pooled) and
   `DATABASE_URL_DIRECT` (direct).
3. From the repo root:

```powershell
powershell -ExecutionPolicy Bypass -File .\run.ps1
```

The script creates `backend\.venv`, installs everything, generates `MASTER_KEY` and `JWT_SECRET` if they are empty,
migrates the database, verifies and publishes every pack, installs the UI and starts both. Open http://localhost:5173.
Later runs: `.\run.ps1 -SkipSetup`. Add `-Test` to run the backend tests first, or `-Eval` for the agent evaluation.

### Any OS, by hand

```bash
# API
cd backend
python -m venv .venv && source .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -e ".[dev]"
cp .env.example .env                                   # fill DATABASE_URL, DATABASE_URL_DIRECT, JWT_SECRET, MASTER_KEY
alembic upgrade head                                   # tables + extensions
python build.py publish                                # 150-problem catalog + every verified pack, notes embedded
python build.py serve                                  # http://localhost:8000 (docs at /api/docs)

# UI, in a second terminal
cd ui
npm install                                            # also copies Pyodide into public/pyodide
npm run dev                                            # http://localhost:5173, proxies /api to :8000
```

With `ENV=dev` the sign-in page also shows a one-click development sign-in. The first `publish` downloads the two
small embedding models; set `EMBEDDINGS=fake` to skip them (retrieval still runs, with hashed vectors).

---

## Configuration

All settings are environment variables, read from `backend/.env` locally.

| Variable | Required | What it is |
|---|---|---|
| `ENV` | yes | `dev` or `prod`. `prod` turns off `/api/docs` and the dev sign-in and enforces the checks below |
| `DATABASE_URL` | yes | Postgres URL for app queries (Neon: the pooled one) |
| `DATABASE_URL_DIRECT` | yes | Direct URL, used by migrations and the LangGraph checkpointer |
| `JWT_SECRET` | yes | 32+ random characters: `python -c "import secrets; print(secrets.token_urlsafe(48))"` |
| `MASTER_KEY` | yes | 32 bytes, base64, encrypts saved AI keys: `python -c "import os,base64; print(base64.b64encode(os.urandom(32)).decode())"` |
| `FRONTEND_URL` | yes | The site's origin, e.g. `https://crucible.vercel.app` (https in production) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | no | Google sign-in. The button only shows when both are set |
| `SMTP_URL`, `MAIL_FROM` | no | Password-reset and verification emails, e.g. `smtps://user:pass@smtp.example.com:465` |
| `RUN_TTL_HOURS` | no | Hours before an untouched run is deleted (default 48) |
| `EMBEDDINGS` | no | `fake` skips model downloads (tests, CI) |
| `RERANK_MIN`, `CHAT_MIN`, `PERSONAL_MIN`, `FAMILY_MIN` | no | Retrieval thresholds |
| `DRAFT_MODEL`, `DRAFT_API_KEY` | admin | For `build.py draft`. Never a user's key |
| `EVAL_MODEL`, `EVAL_API_KEY` | admin | For the usefulness judge in `build.py eval` |

Never commit `.env`; it is in `.gitignore`.

---

## Tests and CI

```bash
cd backend && pytest -q          # 57 end-to-end tests against a real Postgres
cd ui && npm test                # Vitest
```

The backend tests drive the API the way the browser does: sign-up and sign-in, runs that pause and resume with
browser results, hints with and without a key, the leak guard, RAG, Today, Review, Habits, account export and
deletion, security headers, and run cleanup.

**GitHub Actions** (`.github/workflows/ci.yml`) runs on every push and pull request: a throwaway Postgres with
pgvector, `alembic upgrade head`, `alembic check` (models and migrations agree), `build.py publish` (every pack
verified), pytest, then the frontend tests and production build.

---

## Deploy

Free tiers are enough to start: **Vercel** (site) + **Render** (API) + **Neon** (database).

1. **Database (Neon)**: create a `production` branch. Copy its pooled and direct connection strings.
2. **API (Render)**: New → Web Service → this repo, root directory `backend`, runtime **Docker**, health check
   `/api/health`. Environment: `ENV=prod`, `FRONTEND_URL`, `DATABASE_URL`, `DATABASE_URL_DIRECT`, `JWT_SECRET`,
   `MASTER_KEY`, and optionally `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`, `SMTP_URL` / `MAIL_FROM`.
   The image already contains both retrieval models and runs `alembic upgrade head` before it starts.
3. **Site (Vercel)**: import the repo with root directory `ui` (Vite is detected). In `ui/vercel.json`, replace
   `YOUR-API-HOST` with the Render host. The same file sets the security headers.
4. **Google sign-in**: in Google Cloud → Credentials → your OAuth client, add the redirect URI
   `https://<your-site>/api/auth/google/callback`, and publish the consent screen.
5. **Content, once**: `python build.py publish` with `DATABASE_URL` pointing at production.

Notes: Render's free plan sleeps after 15 idle minutes, and the first request after that takes about a minute.
Vercel waits up to 120 s for the first byte of a rewritten request; run and chat streams send a keep-alive every 15 s.

---

## Writing question packs

Each problem is one Markdown file, `backend/content/<slug>.md`:

````
---
slug: two-sum
title: Two Sum
pattern: Arrays & Hashing
difficulty: Easy
lists: [nc75, nc150]
schema: {...}                       # function name, parameters, return type, how to compare
mistake_tags: [same-index-twice, returns-values, sorted-loses-indices]
mistake_families: [reuse, wrong-output, ordering]
complexity: {time: 'O(n)', space: 'O(n)'}
---
## summary · ## constraints · ## pattern · ## key_insight · ## invariant
## approach · ## edge_cases · ## mistakes · ## related · ## hint_seeds

```python reference     # the correct solution
```python brute         # a slow, obviously correct oracle
```python generators    # input generators (the hunt's "arms") and a validity check
```json examples        # shown in the statement
```json edge            # extra edge-case tests
```python bug           # x3: planted mistakes, one per mistake tag
```python invariants    # rules a correct run keeps, used to diagnose
````

| Command | What it does |
|---|---|
| `python build.py verify [slug]` | Reference = brute on 1,000 generated inputs, every example passes, the hunt catches all 3 planted bugs, invariants identify their bugs, no hint seed overlaps the reference. Records each bug's fingerprint |
| `python build.py publish` | Writes the catalog and every pack that passes, and embeds its notes for RAG |
| `python build.py draft <slug>` | A small LangGraph drafts a pack, runs `verify`, and feeds problems back for up to 3 repairs. Saved to `content/drafts/` for a person to review |
| `python build.py eval [slug ...]` | The agent evaluation above (`--rag` runs only the retrieval evals) |
| `python build.py prune` | Cleans up old runs and VACUUMs |
| `python build.py serve` | Starts the API |

---

## API reference

All routes are under `/api`. In development, interactive docs are at `/api/docs`.

<details>
<summary><b>Show all endpoints</b></summary>

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Liveness |
| GET | `/auth/providers` | Which sign-in buttons to show |
| GET | `/auth/{provider}/login`, `/auth/{provider}/callback` | OAuth |
| POST | `/auth/email/signup`, `/auth/email/login`, `/auth/email/check` | Email accounts |
| POST | `/auth/email/forgot`, `/auth/email/reset` | Password reset |
| POST | `/auth/email/verify/send`, `/auth/email/verify` | Email verification |
| POST | `/auth/logout` | Sign out |
| POST | `/auth/dev-login` | Development only |
| GET / PATCH / DELETE | `/me` | Your account |
| GET | `/me/export` | Download all your data |
| GET | `/users/available` | Username check |
| GET | `/questions?list=nc75\|nc150` | The list with your status |
| GET | `/questions/{slug}` | One problem |
| GET | `/questions/{slug}/notes` | Its notes |
| POST | `/questions/{slug}/expected` | Expected output for a custom input |
| GET | `/questions/{slug}/oracle` | Reference + generators, only after a failed attempt |
| POST | `/attempts` · GET `/questions/{slug}/attempts` | Attempts |
| POST | `/runs` · POST `/runs/{id}/resume` | Agent runs (SSE) |
| POST | `/chat` · POST `/chat/reveal` | Tutor and coach (SSE), held solutions |
| GET / POST / PUT / DELETE | `/chats`, `/chats/{id}` | Saved chat threads |
| GET | `/today` · POST / DELETE `/today/pin/{slug}` | Today, Send to laptop |
| GET | `/review`, `/solved`, `/hints`, `/habits`, `/blind-spots` | Review and habits |
| GET | `/dashboard` · GET `/u/{username}` | Stats, public profile |
| GET | `/keys` · POST `/keys/{provider}/models` · POST `/keys/{provider}/test` · PUT / DELETE `/keys/{provider}` | AI keys |

</details>

---

## Keyboard shortcuts

`Ctrl` is `⌘` on a Mac. All of these can be changed in **Settings → Shortcuts**.

| Action | Keys |
|---|---|
| Run the examples | `Ctrl+'` |
| Submit (all tests + adversary) | `Ctrl+Enter` |
| Visualize your code | `Ctrl+Shift+V` |
| Ask AI (focuses the chat box) | `Ctrl+J` |
| Search and commands | `Ctrl+K` |
| Zen mode | `Ctrl+.` |
| Show or hide the problem / tests / result | `Ctrl+B` / ``Ctrl+` `` / `Ctrl+;` |
| Next / previous problem | `Ctrl+Shift+.` / `Ctrl+Shift+,` |
| Visualizer: step, play, full screen | `←` `→`, `Space`, `F` |
| Problems list: search, move, open | `/`, `j` `k`, `Enter` |

---

## Status and limits

- **Live:** [crucible-five-sepia.vercel.app](https://crucible-five-sepia.vercel.app) (site on Vercel, API on Render, database on Neon).
- **All 75 NeetCode 75 problems are complete**: statement, 18 to 31 tests, generators, a brute-force oracle, 3
  verified planted bugs, invariants, notes and hint seeds. The other 75 problems of NeetCode 150 are in the catalog
  and shown as *being written*; they open as soon as their packs pass `verify`.
- Python is the only language for now.
- Without an AI key, a mistake outside the planted ones gets the facts (failing input and trace) and a general hint,
  not a specific diagnosis.
- On Render's free plan the first request after a quiet period is slow while the service wakes up.

---

<div align="center">
<sub>Problem lists from <a href="https://neetcode.io">NeetCode</a>. Statements are rewritten for Crucible and link to the originals on LeetCode. Built with Pyodide, LangGraph and FastAPI.</sub>
</div>
