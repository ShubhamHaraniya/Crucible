# Crucible API (Phases 1–3)

FastAPI + SQLAlchemy 2 async + Neon Postgres. User code never runs here; the browser runs it with Pyodide
using `app/harness.py`, the same file `build.py` uses to verify question packs.

## Run locally
```
pip install -e ".[dev]"
cp .env.example .env            # fill DATABASE_URL, DATABASE_URL_DIRECT, MASTER_KEY; read automatically
alembic upgrade head            # 8 tables + citext, vector, pg_trgm
python build.py publish         # 150-question catalog + every verified pack in content/
python build.py demo-user       # optional: demo@crucible.dev / crucible-demo, with a little real history
python build.py serve           # http://localhost:8000/api/docs (Linux/macOS: uvicorn app.main:app --reload works too)
pytest                          # end-to-end tests against that database
```
The UI (`npm run dev` in ui/) proxies `/api` to port 8000. Sign-in: Google, GitHub, or email + password
(scrypt-hashed, 10 failed tries per email per 15 minutes). With `ENV=dev` the page also shows a dev sign-in.
`../run.ps1` does all of the above on Windows.

## OAuth apps
- Google: authorized redirect URI `{FRONTEND_URL}/api/auth/google/callback`
- GitHub: callback URL `{FRONTEND_URL}/api/auth/github/callback`

## Question packs
One file per question: `content/{slug}.md`; all of NeetCode 75 is in. `python build.py verify [slug]` checks
that the reference matches the brute oracle on 1,000 generated inputs, passes every example, that hunting
catches all 3 planted bugs, that curated invariants identify their bugs, and that no hint seed shares 8 tokens
with the reference. It also records each planted bug's fingerprint (its outputs on fixed probe inputs; the bug
code itself never leaves `content/`). `publish` writes only packs that pass and ingests their notes for RAG.

- `python build.py draft <slug>` (admin only, `DRAFT_MODEL` + `DRAFT_API_KEY`): a small LangGraph writes a pack,
  runs verify, feeds the problems back for up to 3 repairs, and saves to `content/drafts/`. A person reviews it,
  moves it to `content/`, and publishes. Notes are original writing; the statement is only linked.
- `python build.py eval [slug ...]` runs the agent with a simulated browser on every planted bug and writes
  `eval-report.json`: caught rate, collapse accuracy (diagnosed tag = planted tag), the same with each bug's own
  fingerprint held out, leak rate (target 0, the build fails otherwise), usefulness (an LLM judge, when
  `EVAL_MODEL` + `EVAL_API_KEY` are set) and a `RERANK_MIN` sweep.

## The agent (Phase 2)
`app/agent.py` is one LangGraph per attempt. Steps that need execution (tests, hunt + shrink, trace, validate)
pause with `interrupt()`; the UI runs them in its Pyodide worker and calls `POST /api/runs/{id}/resume`.
Checkpoints live in Postgres (`DATABASE_URL_DIRECT`), so a closed tab doesn't lose a run.
They are cleaned up so they never fill the database: a finished run is deleted at once, a run nobody touched for
`RUN_TTL_HOURS` (default 48) is deleted, and only the newest snapshot of the others is kept (about 10 KB a run).
The API does this at startup and then at most hourly after a run; `python build.py prune` does it now and VACUUMs.

- Passing tests is not the end: the adversary still hunts (600 inputs) before a run is accepted.
- No API key: curated invariants are validated deterministically; if none holds, the code is compared with the
  planted bugs' fingerprints; hints come from the curated seeds.
- With a key (session header `X-LLM-Key`, or saved encrypted via `PUT /api/keys/{provider}`): the model proposes
  the broken rule and writes hints; `hint_guard` rejects invented numbers or lines and any 8-token overlap with
  the reference. At most 4 LLM calls on the first pass, 3 per extra hint.
- RAG: notes are chunked and embedded on `build.py publish`; failure signatures are written after each
  validated failure. fastembed downloads its two small models on first use.

## Deploy (Render + Vercel + Neon)
1. **API on Render** (or Railway): new Web Service from this folder's `Dockerfile` (`.dockerignore` keeps `.env`,
   `.venv` and `node_modules` out of the image). Environment variables:
   - `ENV=prod` (turns off `/api/docs` and the dev sign-in; the API refuses to start with dev-only values)
   - `FRONTEND_URL=https://<your-app>.vercel.app` (must be https)
   - `DATABASE_URL` (pooled), `DATABASE_URL_DIRECT` (direct), `JWT_SECRET` (32+ random characters), `MASTER_KEY`
   - optional: `GOOGLE_CLIENT_ID/SECRET`, `GITHUB_CLIENT_ID/SECRET` (a button only shows when its pair is set),
     `RUN_TTL_HOURS`, `SMTP_URL` + `MAIL_FROM` (password reset and verification emails)
2. **UI on Vercel**: import the `ui/` folder. In `ui/vercel.json`, replace `YOUR-API-HOST` with the Render host.
   `/api` is rewritten to the API, so the session cookie stays first-party. The same file sets the content security
   policy (only this site may be contacted; Pyodide is allowed to compile WebAssembly).
3. **OAuth apps** (optional): Google Cloud console → Credentials → OAuth client (Web), redirect URI
   `https://<your-app>.vercel.app/api/auth/google/callback`; GitHub → Settings → Developer settings → OAuth Apps,
   callback `https://<your-app>.vercel.app/api/auth/github/callback`.
4. Once: `python build.py publish` and (optional) `python build.py demo-user` against the production database.
