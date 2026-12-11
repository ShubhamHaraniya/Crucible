/* Thin client for the Crucible API. Every call goes to /api on the same origin
   (Vite proxy locally, a Vercel rewrite in production), so the session cookie stays first-party. */

export class ApiError extends Error {
  constructor(status, detail) {
    super(typeof detail === 'string' ? detail : detail?.reason || `HTTP ${status}`)
    this.status = status
    this.detail = detail
  }
}

/* GETs that are already on their way are shared: the app frame and the page often ask for the same data at the
   same moment (top-bar counts and Today both need /today), and that should cost one request, not two. A short
   memory also lets a page you just left come back without waiting. Any change (POST, PUT, DELETE) clears it. */
const inflight = new Map()
const recent = new Map()
const FRESH_MS = 15000

function request(method, path, body) {
  if (method !== 'GET') {
    recent.clear()
    // signing in or out: pages must not show the previous account's data, even for a moment
    if (path.startsWith('/auth/')) window.dispatchEvent(new Event('crucible:session'))
    return send(method, path, body)
  }
  const hit = recent.get(path)
  if (hit && Date.now() - hit.at < FRESH_MS) return Promise.resolve(hit.data)
  if (inflight.has(path)) return inflight.get(path)
  const p = send(method, path, body)
    .then((data) => { recent.set(path, { at: Date.now(), data }); return data })
    .finally(() => inflight.delete(path))
  inflight.set(path, p)
  return p
}

async function send(method, path, body) {
  let res
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: 'include',
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new ApiError(0, 'offline')
  }
  if (res.status === 204 || (res.ok && res.headers.get('content-length') === '0')) return null
  // A static preview with no backend answers /api with index.html: treat that as "no backend".
  if (!(res.headers.get('content-type') || '').includes('application/json')) throw new ApiError(0, 'no-backend')
  const data = await res.json()
  if (!res.ok) throw new ApiError(res.status, data.detail)
  return data
}

export const api = {
  loginUrl: (provider) => `/api/auth/${provider}/login`,
  providers: () => request('GET', '/auth/providers'),
  forgot: (email) => request('POST', '/auth/email/forgot', { email }),
  resetPassword: (token, password) => request('POST', '/auth/email/reset', { token, password }),
  verifyEmail: (token) => request('POST', '/auth/email/verify', { token }),
  sendVerify: () => request('POST', '/auth/email/verify/send'),
  deleteAccount: (confirm) => request('DELETE', '/me', { confirm }),
  devLogin: (name) => request('POST', '/auth/dev-login', { name }),
  emailSignup: (email, password) => request('POST', '/auth/email/signup', { email, password }),
  expected: (slug, input) => request('POST', `/questions/${slug}/expected`, { input }),
  emailLogin: (email, password) => request('POST', '/auth/email/login', { email, password }),
  logout: () => request('POST', '/auth/logout'),
  me: () => request('GET', '/me'),
  patchMe: (patch) => request('PATCH', '/me', patch),
  usernameAvailable: (u) => request('GET', `/users/available?u=${encodeURIComponent(u)}`),
  dashboard: () => request('GET', '/dashboard'),
  questions: (list = 'nc150') => request('GET', `/questions?list=${list}`),
  question: (slug) => request('GET', `/questions/${slug}`),
  notes: (slug) => request('GET', `/questions/${slug}/notes`),
  attempts: (slug) => request('GET', `/questions/${slug}/attempts`),
  submit: (attempt) => request('POST', '/attempts', attempt),
  oracle: (slug) => request('GET', `/questions/${slug}/oracle`),
  profile: (username) => request('GET', `/u/${encodeURIComponent(username)}`),
  today: () => request('GET', `/today?tz=${new Date().getTimezoneOffset()}`),
  review: () => request('GET', '/review'),
  habits: () => request('GET', '/habits'),
  emailCheck: (email) => request('POST', '/auth/email/check', { email }),
  pin: (slug) => request('POST', `/today/pin/${slug}`),
  unpin: (slug) => request('DELETE', `/today/pin/${slug}`),
  chats: (mode, slug) => request('GET', `/chats?mode=${mode}${slug ? `&slug=${encodeURIComponent(slug)}` : ''}`),
  chat: (id) => request('GET', `/chats/${id}`),
  newChat: (body) => request('POST', '/chats', body),
  chatReveal: (id) => request('POST', '/chat/reveal', { id }),
  saveChat: (id, messages, title) => request('PUT', `/chats/${id}`, { messages, ...(title ? { title } : {}) }),
  deleteChat: (id) => request('DELETE', `/chats/${id}`),
}

/* ---------------------------------------------------------------- browser runner
   One Pyodide worker. A request that runs past its limit kills the worker (the only way to stop
   a stuck Python loop) and answers with a safe fallback, so the agent can still continue. */
const LIMITS = { tests: 8000, hunt: 25000, shrink: 15000, trace: 8000, visualize: 10000, validate: 15000, probe: 8000, run_code: 5000 }
let worker = null
let warmed = null
let seq = 0
const pending = new Map()

function spawn() {
  worker = new Worker(new URL('./runner.worker.js', import.meta.url), { type: 'module' })
  worker.onmessage = ({ data }) => {
    const p = pending.get(data.id)
    if (!p) return
    pending.delete(data.id)
    clearTimeout(p.timer)
    if (data.error) p.reject(new Error(data.error))
    else p.resolve(data.result)
  }
  warmed = new Promise((resolve, reject) => {
    const id = ++seq
    pending.set(id, { resolve, reject, timer: null })
    worker.postMessage({ id, request: 'warm' })
  })
}

export function warmRunner() {
  if (!worker) spawn()
  return warmed
}

function fallbackFor(req) {
  switch (req.kind) {
    case 'tests': return { verdict: 'time_limit', passed: 0, total: req.tests.length, results: [], first_fail: null }
    case 'hunt': return { failure: null, tries: 0, arms: {} }
    case 'shrink': return req.failing
    case 'trace': return { input: req.input, steps: [], truncated: true, error: 'Time limit while tracing' }
    case 'visualize': return { input: req.input, steps: [], truncated: true, error: 'Time limit: the code ran for more than 10 seconds (an endless loop?)' }
    case 'validate': return { results: {}, ce_trace: null }
    case 'probe': return { outcomes: [] }
    default: return { ok: false, error: 'Time limit' }
  }
}

export async function runInBrowser(req) {
  await warmRunner()
  const id = ++seq
  const t0 = performance.now()
  const result = await new Promise((resolve) => {
    const timer = setTimeout(() => {
      pending.delete(id)
      worker.terminate()
      worker = null
      resolve(fallbackFor(req))
    }, LIMITS[req.kind] || 10000)
    pending.set(id, { resolve, reject: () => resolve(fallbackFor(req)), timer })
    worker.postMessage({ id, request: req })
  })
  if (req.kind === 'tests' && result.verdict !== 'time_limit') result.ms = Math.round(performance.now() - t0)
  return result
}

/* ---------------------------------------------------------------- agent runs over SSE
   POST /runs streams events until the graph pauses. Browser work ("exec") runs here and resumes the graph;
   a pause that waits for the user ("await") ends the loop until the user acts. */
async function* sse(path, body, headers = {}, signal) {
  // a run or a chat can save an attempt or a hint: nothing read before it may be reused after it
  recent.clear()
  try {
    yield* stream(path, body, headers, signal)
  } finally {
    recent.clear()
  }
}

async function* stream(path, body, headers, signal) {
  const res = await fetch(`/api${path}`, {
    method: 'POST', credentials: 'include', signal,
    headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body),
  })
  if (!res.ok) {
    let detail
    try { detail = (await res.json()).detail } catch { /* not JSON */ }
    throw new ApiError(res.status, detail)
  }
  const reader = res.body.getReader()
  const dec = new TextDecoder()
  let buf = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buf = (buf + dec.decode(value, { stream: true })).replace(/\r\n/g, '\n')
    let cut
    while ((cut = buf.indexOf('\n\n')) >= 0) {
      const block = buf.slice(0, cut)
      buf = buf.slice(cut + 2)
      let event = 'message'
      let data = ''
      for (const line of block.split('\n')) {
        if (line.startsWith('event:')) event = line.slice(6).trim()
        else if (line.startsWith('data:')) data += line.slice(5).trim()
      }
      if (data) yield { event, data: JSON.parse(data) }
    }
  }
}

/* Things kept in the browser that belong to one account (code drafts, the AI model choice, a session-only key,
   recently opened problems) are stored under that account's id, so a second account on the same browser never
   sees them. Theme, editor settings and panel sizes are per browser and stay shared. */
let owner = null
export function setStorageOwner(id) { owner = id || null }
export const userKey = (name) => `crucible.u.${owner || 'guest'}.${name}`
export function readChoice() {
  try { return JSON.parse(localStorage.getItem(userKey('llm')) || 'null') } catch { return null }
}
export function saveChoice(choice, sessionKey) {
  try {
    if (choice) localStorage.setItem(userKey('llm'), JSON.stringify(choice)); else localStorage.removeItem(userKey('llm'))
    if (sessionKey) sessionStorage.setItem(userKey('key'), sessionKey); else sessionStorage.removeItem(userKey('key'))
  } catch { /* storage unavailable */ }
}
const PROVIDER_NAMES = { google_genai: 'Gemini', groq: 'Groq', anthropic: 'Claude', openai: 'OpenAI' }
export const providerName = (id) => PROVIDER_NAMES[id] || id

/* Which model to use: saved in Settings. Session-mode keys live in sessionStorage only. */
export function llmChoice() {
  const c = readChoice()
  if (!c) return { body: {}, headers: {} }
  let key = null
  try { key = c.mode === 'session' ? sessionStorage.getItem(userKey('key')) : null } catch { /* storage unavailable */ }
  if (c.mode === 'session' && !key) return { body: {}, headers: {} }
  return {
    body: { provider: c.provider, reasoning_model: c.reasoning_model, fast_model: c.fast_model },
    headers: key ? { 'X-LLM-Key': key } : {},
  }
}

/* Live chat: yields { event: 'token' | 'redacted' | 'error' | 'end', data }. mode: 'problem' | 'coach'. */
export async function* chatStream(body, signal) {
  const { body: choice, headers } = llmChoice()
  yield* sse('/chat', { ...body, ...choice }, headers, signal)
}

/* "judge" = the tests, then the adversary: two worker requests so each keeps its own time limit and fallback. */
async function execute(req) {
  if (req.kind !== 'judge') return runInBrowser(req)
  const { hunt, ...rest } = req
  const tests = await runInBrowser({ ...rest, kind: 'tests' })
  if (tests.verdict === 'time_limit' || !hunt) return tests
  return { ...tests, hunt: await runInBrowser({ kind: 'hunt', ...hunt }) }
}

export async function* drive(path, body) {
  const { body: choice, headers } = llmChoice()
  let next = { path, body: { ...body, ...choice } }
  while (next) {
    let exec = null
    let work = null
    for await (const ev of sse(next.path, next.body, headers)) {
      // start the browser work as soon as the pause arrives, while the server is still saving its checkpoint
      if (ev.event === 'interrupt' && ev.data.exec) { exec = ev.data; work = execute(exec.exec) }
      yield ev
    }
    next = null
    if (exec) {
      const result = await work
      // local only: lets the UI show the first failing test and replay the trace
      if (exec.exec.kind === 'judge') {
        const { hunt, ...tests } = result
        yield { event: 'browser', data: { kind: 'tests', result: tests } }
        if (hunt) yield { event: 'browser', data: { kind: 'hunt', result: hunt } }
      } else yield { event: 'browser', data: { kind: exec.exec.kind, result } }
      next = { path: `/runs/${exec.run_id}/resume`, body: { value: result, ...choice } }
    }
  }
}

export const keysApi = {
  list: () => request('GET', '/keys'),
  models: (provider, key) => request('POST', `/keys/${provider}/models`, { key }),
  test: (provider, key, model) => request('POST', `/keys/${provider}/test`, { key, model }),
  save: (provider, key, reasoning_model, fast_model) => request('PUT', `/keys/${provider}`, { key, reasoning_model, fast_model }),
  remove: (provider) => request('DELETE', `/keys/${provider}`),
}
api.hints = () => request('GET', '/hints')
api.solved = () => request('GET', '/solved')
api.blindSpots = () => request('GET', '/blind-spots')
