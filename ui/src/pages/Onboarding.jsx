import { useEffect, useRef, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { api, keysApi } from '../api'
import { PROVIDERS, RESERVED, TAKEN } from '../data'
import { AV, AVATAR_PRESETS, Avatar, Diff, Dots, Icon, Logo, LogoMark, useScreen, useUser } from '../ui'

/* ================================================================
   Onboarding: unique username → avatar → (optional) API key.
   UsernameField, AvatarPicker and KeyForm are reused in Settings.
   ================================================================ */

/* Demo mode (no backend) only. Live mode asks GET /users/available; the DB's citext UNIQUE is the final judge. */
const mockCheck = (u) =>
  new Promise((res) => setTimeout(() => res(TAKEN.has(u.toLowerCase()) ? 'taken' : 'ok'), 380))
const REASON = { ok: 'ok', taken: 'taken', reserved: 'reserved', format: 'chars', current: 'current' }

export function useUsernameCheck(value, current) {
  const { mode } = useUser()
  const [state, setState] = useState('idle')
  useEffect(() => {
    const v = value.trim()
    if (!v) return setState('idle')
    if (current && v.toLowerCase() === current.toLowerCase()) return setState('current')
    if (v.length < 3) return setState('short')
    if (v.length > 20) return setState('long')
    if (!/^[a-z0-9_]+$/i.test(v)) return setState('chars')
    if (RESERVED.has(v.toLowerCase())) return setState('reserved')
    setState('checking')
    let live = true
    const ask = mode === 'live' ? api.usernameAvailable(v).then((r) => REASON[r.reason]) : mockCheck(v)
    const t = setTimeout(() => ask.then((r) => live && setState(r)).catch(() => live && setState('error')), 300)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [value, current, mode])
  return state
}

const MSG = {
  idle: '3–20 characters: letters, numbers and underscores.',
  short: 'At least 3 characters.',
  long: 'At most 20 characters.',
  chars: 'Only letters, numbers and underscores.',
  reserved: 'That name is reserved.',
  checking: 'Checking…',
  ok: 'Available.',
  taken: 'Already taken.',
  error: 'Could not check right now. Try again.',
  current: 'This is your current username.',
}

export function UsernameField({ value, onChange, state }) {
  const suggestions = state === 'taken' ? [`${value}_dev`, `${value}${(value.length * 7) % 97}`, `the_${value}`] : []
  return (
    <div className="uname">
      <label className={`ff ff-at is-${state}`}>
        <b className="at">@</b>
        <input value={value} onChange={(e) => onChange(e.target.value.replace(/\s/g, '').toLowerCase())} placeholder=" " maxLength={24} autoFocus spellCheck={false} />
        <span className="ff-label">Username</span>
        <span className="field-state">
          {state === 'checking' && <Dots />}
          {(state === 'ok' || state === 'current') && <Icon name="check" size={16} stroke={2.6} />}
          {['taken', 'reserved', 'chars', 'short', 'long'].includes(state) && <Icon name="close" size={15} stroke={2.4} />}
        </span>
      </label>
      <small className={`ff-help is-${state}`}>{MSG[state]}</small>
      {suggestions.length > 0 && (
        <div className="suggest">
          <span className="muted">Try:</span>
          {suggestions.map((s) => <button key={s} type="button" onClick={() => onChange(s)}>@{s}</button>)}
        </div>
      )}
    </div>
  )
}

export function AvatarPicker({ value, onChange }) {
  const [tab, setTab] = useState('gallery')
  const set = (k, v) => onChange({ ...value, [k]: v })
  const shuffle = () =>
    onChange(Object.fromEntries(Object.entries(AV).map(([k, arr]) => [k, Math.floor(Math.random() * arr.length)])))
  const same = (a, b) => Object.keys(AV).every((k) => a[k] === b[k])

  return (
    <div className="avp">
      <div className="seg">
        <button type="button" className={tab === 'gallery' ? 'is-on' : ''} onClick={() => setTab('gallery')}>Gallery</button>
        <button type="button" className={tab === 'build' ? 'is-on' : ''} onClick={() => setTab('build')}>Build your own</button>
        <button type="button" className="seg-icon" onClick={shuffle} title="Shuffle"><Icon name="shuffle" size={15} /></button>
      </div>

      {tab === 'gallery' ? (
        <div className="avp-grid">
          {AVATAR_PRESETS.map((p, i) => (
            <button type="button" key={i} className={`avp-item ${same(p, value) ? 'is-on' : ''}`} onClick={() => onChange(p)} aria-label={`Avatar ${i + 1}`}>
              <Avatar cfg={p} size={52} ring={false} />
            </button>
          ))}
        </div>
      ) : (
        <div className="avp-build">
          <div className="avp-row">
            <span>Background</span>
            <div className="swatches">{AV.bg.map(([a, b], i) => <button type="button" key={i} className={value.bg === i ? 'is-on' : ''} style={{ background: `linear-gradient(135deg, ${a}, ${b})` }} onClick={() => set('bg', i)} aria-label={`Background ${i + 1}`} />)}</div>
          </div>
          <div className="avp-row">
            <span>Skin</span>
            <div className="swatches">{AV.skin.map((c, i) => <button type="button" key={i} className={value.skin === i ? 'is-on' : ''} style={{ background: c }} onClick={() => set('skin', i)} aria-label={`Skin ${i + 1}`} />)}</div>
          </div>
          <div className="avp-row">
            <span>Hair</span>
            <div className="opts">{AV.hair.map((n, i) => <button type="button" key={n} className={value.hair === i ? 'is-on' : ''} onClick={() => set('hair', i)}>{n}</button>)}</div>
          </div>
          <div className="avp-row">
            <span>Hair colour</span>
            <div className="swatches">{AV.hairColor.map((c, i) => <button type="button" key={i} className={value.hairColor === i ? 'is-on' : ''} style={{ background: c }} onClick={() => set('hairColor', i)} aria-label={`Hair colour ${i + 1}`} />)}</div>
          </div>
          <div className="avp-row">
            <span>Eyes</span>
            <div className="opts">{AV.eyes.map((n, i) => <button type="button" key={n} className={value.eyes === i ? 'is-on' : ''} onClick={() => set('eyes', i)}>{n}</button>)}</div>
          </div>
          <div className="avp-row">
            <span>Mouth</span>
            <div className="opts">{AV.mouth.map((n, i) => <button type="button" key={n} className={value.mouth === i ? 'is-on' : ''} onClick={() => set('mouth', i)}>{n}</button>)}</div>
          </div>
          <div className="avp-row">
            <span>Extra</span>
            <div className="opts">{AV.acc.map((n, i) => <button type="button" key={n} className={value.acc === i ? 'is-on' : ''} onClick={() => set('acc', i)}>{n}</button>)}</div>
          </div>
        </div>
      )}
    </div>
  )
}

/* Mock of POST /keys/test — a tiny call through init_chat_model(provider, key). */
const API_PROVIDER = { gemini: 'google_genai', groq: 'groq', anthropic: 'anthropic', openai: 'openai' }

/* Live mode: model lists come from the provider itself (with your key), so retired model names never show.
   Session mode keeps the key in this tab's sessionStorage and sends it with each run; saved mode stores it
   encrypted on the server after a tiny test call. Demo mode (no backend) only simulates the test. */
export function KeyForm({ initialProvider = 'groq', compact = false, onSaved, checklist = false }) {
  const { mode: appMode } = useUser()
  const live = appMode === 'live'
  const [provider, setProvider] = useState(initialProvider in API_PROVIDER ? initialProvider : 'groq')
  const [key, setKey] = useState('')
  const [show, setShow] = useState(false)
  const [mode, setMode] = useState('session')
  const [test, setTest] = useState('idle')
  const [error, setError] = useState('')
  const [note, setNote] = useState('')  // key accepted, but the model is busy right now
  const [models, setModels] = useState([])
  const [reasoning, setReasoning] = useState('')
  const [fast, setFast] = useState('')
  const p = PROVIDERS.find((x) => x.id === provider)
  const apiProv = API_PROVIDER[provider]

  const reset = () => { setTest('idle'); setError('') }
  const loadModels = async () => {
    if (key.trim().length < 8) return setTest('bad')
    setTest('models'); setError('')
    try {
      const { models: list } = await keysApi.models(apiProv, key.trim())
      setModels(list)
      setReasoning((m) => (list.includes(m) ? m : list[0] || ''))
      setFast((m) => (list.includes(m) ? m : list[0] || ''))
      setTest('idle')
    } catch (e) {
      setError(e.detail?.message || 'Could not list models with this key.'); setTest('error')
    }
  }
  const runTest = async () => {
    if (key.trim().length < 8) return setTest('bad')
    if (!live) { setTest('checking'); return setTimeout(() => setTest('ok'), 900) }
    if (!reasoning) return setError('Load the models and pick one first.')
    setTest('checking'); setError(''); setNote('')
    try {
      const r = mode === 'saved' ? await keysApi.save(apiProv, key.trim(), reasoning, fast || reasoning)
        : await keysApi.test(apiProv, key.trim(), fast || reasoning)
      setTest('ok')
      if (r?.note) setNote(r.note)
    } catch (e) {
      setError(e.detail?.message || 'The provider rejected this key.'); setTest('error')
    }
  }
  const persist = () => {
    if (live) {
      localStorage.setItem('crucible.llm', JSON.stringify({ provider: apiProv, reasoning_model: reasoning, fast_model: fast || reasoning, mode }))
      if (mode === 'session') sessionStorage.setItem('crucible.key', key.trim())
      else sessionStorage.removeItem('crucible.key')
    }
    onSaved?.({ provider, keyLast4: key.trim().slice(-4), keyMode: mode })
  }

  const steps = [['Choose a provider', true], ['Paste your key', key.trim().length >= 8],
    ['Pick the models', !live || (models.length > 0 && !!reasoning)], ['Test it', test === 'ok']]
  return (
    <div className={`keyform ${compact ? 'is-compact' : ''}`}>
      {checklist && (
        <ol className="kf-check" aria-label="Setup steps">
          {steps.map(([label, done], i) => <li key={label} className={done ? 'is-done' : ''}><span>{done ? <Icon name="check" size={11} stroke={3} /> : i + 1}</span>{label}</li>)}
        </ol>
      )}
      <div className="prov-grid">
        {PROVIDERS.map((x) => (
          <button type="button" key={x.id} className={`prov ${provider === x.id ? 'is-on' : ''}`} onClick={() => { setProvider(x.id); setModels([]); reset() }}>
            <span className="prov-dot" style={{ background: x.color }} />
            <strong>{x.name}</strong>
            <code>{x.pkg}</code>
          </button>
        ))}
      </div>

      <div>
        <label className="ff ff-key">
          <Icon name="key" size={17} className="ff-ic" />
          <input type={show ? 'text' : 'password'} value={key} onChange={(e) => { setKey(e.target.value); setModels([]); reset() }} placeholder=" " autoComplete="off" spellCheck={false} />
          <span className="ff-label">{p.name} API key</span>
          <button type="button" className="field-btn" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide key' : 'Show key'}><Icon name={show ? 'eyeOff' : 'eye'} size={17} /></button>
        </label>
        <small className="ff-help">{p.hint}</small>
      </div>

      {live ? (
        models.length ? (
          <div className="slots">
            <label className="ff ff-select"><select value={reasoning} onChange={(e) => { setReasoning(e.target.value); reset() }}>{models.map((m) => <option key={m}>{m}</option>)}</select><span className="ff-label">Reasoning model (diagnosis)</span></label>
            <label className="ff ff-select"><select value={fast} onChange={(e) => { setFast(e.target.value); reset() }}>{models.map((m) => <option key={m}>{m}</option>)}</select><span className="ff-label">Fast model (hints)</span></label>
          </div>
        ) : (
          <button type="button" className="btn btn-ghost" onClick={loadModels} disabled={test === 'models'}>
            {test === 'models' ? <><Dots /> Asking {p.name}</> : <><Icon name="list" size={14} /> Load my models</>}
          </button>
        )
      ) : !compact && (
        <div className="slots">
          <label className="ff"><input placeholder=" " /><span className="ff-label">Reasoning model id</span></label>
          <label className="ff"><input placeholder=" " /><span className="ff-label">Fast model id</span></label>
        </div>
      )}

      <div className="modes">
        <button type="button" className={`mode ${mode === 'session' ? 'is-on' : ''}`} onClick={() => { setMode('session'); reset() }}>
          <Icon name="browser" size={18} />
          <div><strong>This session only</strong><span>Kept in this tab, sent with each request. Gone when you close the tab.</span></div>
        </button>
        <button type="button" className={`mode ${mode === 'saved' ? 'is-on' : ''}`} onClick={() => { setMode('saved'); reset() }}>
          <Icon name="lock" size={18} />
          <div><strong>Save encrypted</strong><span>AES-256-GCM in the database. Only the last 4 characters are ever shown.</span></div>
        </button>
      </div>

      <div className="keyform-actions">
        <button type="button" className="btn btn-ghost" onClick={runTest} disabled={test === 'checking'}>
          {test === 'checking' ? <><Dots /> Testing</> : <><Icon name="bolt" size={14} /> {live && mode === 'saved' ? 'Test and save' : 'Test key'}</>}
        </button>
        {test === 'ok' && <span className="ok-note"><Icon name="check" size={14} stroke={2.6} /> Key works</span>}
        {test === 'bad' && <span className="bad-note">That key looks too short.</span>}
        {error && <span className="bad-note">{error}</span>}
        {note && !error && <span className="kf-note"><Icon name="clock" size={13} />{note}</span>}
        {onSaved && (
          <button type="button" className="btn btn-primary" disabled={test !== 'ok'} onClick={persist}>Use this key</button>
        )}
      </div>
    </div>
  )
}

/* ---------- page ---------- */
/* ================================================================
   Onboarding (Studio Path): a short conversation with the coach — username, track, interview date, hours per week,
   weak patterns — then a 7-day plan you can drag to adjust, then an optional API key, then the first problem.
   ================================================================ */
const ROAD_ORDER = ['Arrays & Hashing', 'Two Pointers', 'Stack', 'Binary Search', 'Sliding Window', 'Linked List', 'Trees', 'Tries',
  'Heap / Priority Queue', 'Backtracking', 'Graphs', 'Advanced Graphs', '1-D DP', '2-D DP', 'Greedy', 'Intervals', 'Math & Geometry', 'Bit Manipulation']
const INTERVIEW = [['month', 'Within a month'], ['quarter', 'In 1–3 months'], ['later', 'Later than that'], ['none', 'Just practising']]
const HOURS = [[2, '2 h a week'], [5, '5 h'], [10, '10 h'], [15, '15 h or more']]
const GOAL = { 2: 3, 5: 6, 10: 10, 15: 14 }
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/* weak patterns first (two each, easiest first), then the track in order; spread over 7 days, rest days when light */
function buildPlan(rows, weak, goal) {
  const open = rows.filter((r) => r.published && r.status !== 'solved')
  const picked = []
  for (const p of weak) {
    const inP = open.filter((r) => r.pattern === p).sort((a, b) => (a.difficulty === 'Easy' ? -1 : 0) - (b.difficulty === 'Easy' ? -1 : 0))
    picked.push(...inP.slice(0, 2))
  }
  for (const r of open) if (picked.length < goal && !picked.includes(r)) picked.push(r)
  const list = picked.slice(0, goal)
  const days = Array.from({ length: 7 }, () => [])
  const slots = goal >= 7 ? [0, 1, 2, 3, 4, 5, 6] : [0, 2, 4, 6, 1, 3, 5].slice(0, goal).sort()
  list.forEach((r, i) => days[slots[i % slots.length]].push(r.slug))
  return days
}

function Bubble({ who = 'coach', children }) {
  return <div className={`ob-msg is-${who}`}>{who === 'coach' && <span className="ob-av"><LogoMark size={26} animate={false} /></span>}<div>{children}</div></div>
}

function PlanBoard({ days, setDays, rows, start }) {
  const [drag, setDrag] = useState(null)
  const title = (slug) => rows.find((r) => r.slug === slug)
  const move = (slug, to) => setDays((d) => d.map((day, i) => (i === to ? [...day.filter((x) => x !== slug), slug] : day.filter((x) => x !== slug))))
  return (
    <div className="ob-plan" role="list">
      {days.map((day, i) => {
        const date = new Date(start.getTime() + i * 86400000)
        return (
          <div key={i} role="listitem" className={`ob-day ${drag ? 'is-target' : ''}`} onDragOver={(e) => e.preventDefault()}
            onDrop={() => { if (drag) move(drag, i); setDrag(null) }}>
            <header><strong>Day {i + 1}</strong><span>{DAY_NAMES[date.getDay()]}</span></header>
            {day.length === 0 && <p className="ob-rest">Rest</p>}
            {day.map((slug) => {
              const r = title(slug)
              return (
                <div key={slug} className="ob-task" draggable onDragStart={() => setDrag(slug)} onDragEnd={() => setDrag(null)}>
                  <span className="ob-task-t">{r?.title || slug}</span>
                  <Diff d={r?.difficulty || 'Easy'} />
                  <label className="sr-only" htmlFor={`mv-${slug}`}>Move {r?.title} to another day</label>
                  <select id={`mv-${slug}`} value={i} onChange={(e) => move(slug, Number(e.target.value))} title="Move to another day">
                    {days.map((_, j) => <option key={j} value={j}>Day {j + 1}</option>)}
                  </select>
                </div>
              )
            })}
          </div>
        )
      })}
    </div>
  )
}

function OnboardingDesk() {
  const nav = useNavigate()
  const { user, save, mode } = useUser()
  const [step, setStep] = useState(0)
  const [name, setName] = useState('')
  const [track, setTrack] = useState(user.track || 'nc75')
  const [interview, setInterview] = useState(null)
  const [hours, setHours] = useState(null)
  const [weak, setWeak] = useState([])
  const [rows, setRows] = useState([])
  const [days, setDays] = useState(null)
  const [saveError, setSaveError] = useState('')
  const [saving, setSaving] = useState(false)
  const nameState = useUsernameCheck(name)
  const start = useRef(new Date(new Date().toDateString())).current
  const end = useRef(null)
  useEffect(() => { if (mode === 'live') api.questions(track).then(setRows).catch(() => setRows([])) }, [track, mode])
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, [step])
  const patterns = ROAD_ORDER.filter((p) => rows.some((r) => r.pattern === p))
  const goal = GOAL[hours] || 6

  const makePlan = () => { setDays(buildPlan(rows, weak, goal)); setStep(5) }
  const savePlan = async () => {
    setSaving(true); setSaveError('')
    const iso = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`
    try {
      await save({ username: name, avatar: user.avatar || AVATAR_PRESETS[0], track,
        prefs: { week_goal: goal, interview, hours, weak, plan: { start: iso, days } } })
      setStep(6)
    } catch (e) {
      setSaveError(e.status === 409 ? 'That username was just taken. Pick another.' : 'Could not save. Try again.')
      if (e.status === 409) setStep(0)
    }
    setSaving(false)
  }
  const first = days?.flat()[0]
  const go = () => nav(first ? `/problems/${first}` : '/today')

  if (mode === 'guest') return <Navigate to="/signin" replace />
  const said = (text) => <Bubble who="me">{text}</Bubble>
  return (
    <div className="ob">
      <header className="ob-top"><Logo size={28} /><span className="muted small">Setting up · about a minute</span></header>
      <div className="ob-body">
        <section className="ob-chat" aria-live="polite">
          <Bubble><p>Hi! I'm your Crucible coach. I'll plan your first week around your goals. First: what should people call you? This is your public username.</p></Bubble>
          {step === 0 ? (
            <div className="ob-answer">
              <UsernameField value={name} onChange={setName} state={nameState} />
              {saveError && <p className="auth-error">{saveError}</p>}
              <button className="btn btn-primary" disabled={nameState !== 'ok'} onClick={() => setStep(1)}>Continue <Icon name="arrow" size={15} /></button>
            </div>
          ) : said(`@${name}`)}

          {step >= 1 && <Bubble><p>Nice to meet you, @{name}. Which list are you working through?</p></Bubble>}
          {step === 1 && (
            <div className="ob-chips">
              <button onClick={() => { setTrack('nc75'); setStep(2) }}><strong>NeetCode 75</strong><small>The essentials, 75 problems</small></button>
              <button onClick={() => { setTrack('nc150'); setStep(2) }}><strong>NeetCode 150</strong><small>The full list</small></button>
            </div>
          )}
          {step > 1 && said(track === 'nc75' ? 'NeetCode 75' : 'NeetCode 150')}

          {step >= 2 && <Bubble><p>When is your interview?</p></Bubble>}
          {step === 2 && <div className="ob-chips">{INTERVIEW.map(([k, l]) => <button key={k} onClick={() => { setInterview(k); setStep(3) }}>{l}</button>)}</div>}
          {step > 2 && said(INTERVIEW.find(([k]) => k === interview)?.[1])}

          {step >= 3 && <Bubble><p>How much time can you give it each week?</p></Bubble>}
          {step === 3 && <div className="ob-chips">{HOURS.map(([h, l]) => <button key={h} onClick={() => { setHours(h); setStep(4) }}>{l}</button>)}</div>}
          {step > 3 && said(HOURS.find(([h]) => h === hours)?.[1])}

          {step >= 4 && <Bubble><p>Which patterns feel weak? Pick any, or skip. I'll start your week with those.</p></Bubble>}
          {step === 4 && (
            <div className="ob-answer">
              <div className="ob-chips is-multi">
                {patterns.map((p) => (
                  <button key={p} aria-pressed={weak.includes(p)} className={weak.includes(p) ? 'is-on' : ''}
                    onClick={() => setWeak((w) => (w.includes(p) ? w.filter((x) => x !== p) : [...w, p]))}>{p}</button>
                ))}
              </div>
              <button className="btn btn-primary" onClick={makePlan} disabled={!rows.length}>{weak.length ? `Plan my week around ${weak.length} pattern${weak.length > 1 ? 's' : ''}` : 'Not sure, plan it in order'} <Icon name="arrow" size={15} /></button>
            </div>
          )}
          {step > 4 && said(weak.length ? weak.join(', ') : 'Not sure')}

          {step >= 5 && days && (
            <Bubble>
              <p>Here's your first week: {goal} problems{interview === 'month' ? ', front-loaded since your interview is close' : ''}. Drag a problem to another day, or use its menu.</p>
            </Bubble>
          )}
          {step === 5 && days && (
            <div className="ob-answer is-wide">
              <PlanBoard days={days} setDays={setDays} rows={rows} start={start} />
              {saveError && <p className="auth-error">{saveError}</p>}
              <button className="btn btn-primary" onClick={savePlan} disabled={saving}>{saving ? <Dots /> : <>Looks good <Icon name="check" size={15} /></>}</button>
            </div>
          )}
          {step > 5 && said('Looks good')}

          {step >= 6 && <Bubble><p>Last thing, optional: hints and the coach use your own AI key. Tests, the adversary and traces run in your browser and need none.</p></Bubble>}
          {step === 6 && (
            <div className="ob-answer is-wide">
              <KeyForm compact onSaved={(k) => { save(k); go() }} />
              <button className="btn btn-ghost" onClick={go}>Skip for now, start day 1 <Icon name="arrow" size={15} /></button>
            </div>
          )}
          <div ref={end} />
        </section>

        <aside className="ob-side glass">
          <span className="eyebrow">Your setup</span>
          <div className="ob-sum">
            <div><span>Username</span><b>{name ? `@${name}` : '—'}</b></div>
            <div><span>Track</span><b>{step > 1 ? (track === 'nc75' ? 'NeetCode 75' : 'NeetCode 150') : '—'}</b></div>
            <div><span>Interview</span><b>{INTERVIEW.find(([k]) => k === interview)?.[1] || '—'}</b></div>
            <div><span>Weekly goal</span><b>{hours ? `${goal} problems` : '—'}</b></div>
            <div><span>Focus</span><b>{step > 4 ? (weak.length ? weak.slice(0, 3).join(', ') + (weak.length > 3 ? '…' : '') : 'In order') : '—'}</b></div>
          </div>
          <p className="muted small">Change any of this later in Settings. Your plan shows up on Today, day by day.</p>
        </aside>
      </div>
    </div>
  )
}

/* Phone: setup needs a keyboard, so it waits for the laptop. */
export default function Onboarding() {
  const screen = useScreen()
  if (screen !== 'phone') return <OnboardingDesk />
  return (
    <div className="page read-onboard">
      <Logo size={28} />
      <h1 className="reading-h1">You are in.</h1>
      <p className="muted">Open Crucible on your laptop to pick your track and plan your first week. Practice needs a keyboard; this phone is for reading what you did.</p>
    </div>
  )
}
