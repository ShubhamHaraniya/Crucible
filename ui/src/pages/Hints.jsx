import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../api'
import { Diff, Dots, Icon, Ink, Loading, ReadingNote, SolutionView, ago, useLive, useScreen, useUser } from '../ui'
import { HabitsBody } from './BlindSpots'

/* ================================================================
   Review (Studio Path, /review; was Hint history): problems you needed help on come back after 1, 3 and 7 days.
   Three clean solves (accepted, no hints) and a problem leaves the queue. Habits (was /habits) and hint history are tabs.
   ================================================================ */

const until = (iso) => {
  const d = Math.round((new Date(iso) - Date.now()) / 86400000)
  return d <= 0 ? 'today' : d === 1 ? 'tomorrow' : `in ${d} days`
}

function Stage({ n }) {
  return (
    <span className="stage" title={`${n} of 3 clean solves`} aria-label={`${n} of 3 clean solves`}>
      {[0, 1, 2].map((i) => <i key={i} className={i < n ? 'is-on' : ''} />)}
    </span>
  )
}

function DueCard({ it, reading }) {
  return (
    <article className="rv-card glass">
      <header className="rv-top">
        <span className="rv-due"><Icon name="clock" size={13} />Due {ago(it.due_at) === 'just now' ? 'now' : `since ${ago(it.due_at)}`}</span>
        <Stage n={it.stage} />
      </header>
      <h2 className="rv-title">{it.title}</h2>
      <div className="row-gap"><Diff d={it.difficulty} /><span className="pill">{it.pattern}</span></div>
      <p className="muted small">You needed {it.solution_shown ? 'the solution' : `${it.hints_used} hint${it.hints_used > 1 ? 's' : ''}`} {ago(it.helped_at)}. Solve it again without help.</p>
      {it.last_hint && <div className="rv-hint"><span className="pf-label">Last time's hint</span><Ink size="sm">{it.last_hint}</Ink></div>}
      <div className="row-gap">
        <Link to={`/problems/${it.slug}`} className="btn btn-primary btn-sm">{reading ? <><Icon name="book" size={14} />Read it</> : <><Icon name="replay" size={14} />Retry</>}</Link>
        <Link to={`/notes/${it.slug}`} className="btn btn-ghost btn-sm"><Icon name="book" size={14} />Notes</Link>
      </div>
    </article>
  )
}

/* ---------- Recently solved: every accepted solve, by day, filtered by year and month ---------- */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const KINDS = [['all', 'All'], ['clean', 'Clean'], ['help', 'With help'], ['first', 'First solves']]

function SolvedLog({ reading }) {
  const live = useLive(() => api.solved())
  const [year, setYear] = useState(null)
  const [month, setMonth] = useState(null) // 0-11, or 'all'
  const [kind, setKind] = useState('all')
  // one entry per problem per local day (the latest run that day)
  const items = useMemo(() => {
    const seen = new Set()
    return (live.data?.items || []).map((x) => ({ ...x, d: new Date(x.solved_at) })).filter((x) => {
      const k = `${x.slug}|${dayKey(x.d)}`
      if (seen.has(k)) return false
      seen.add(k)
      return true
    })
  }, [live.data])
  if (live.loading) return <Dots />
  if (!items.length) {
    return <div className="empty-state glass"><h3>Nothing solved yet</h3><p className="muted">Every problem you get accepted shows up here, by day.</p><Link to="/problems" className="btn btn-primary">Pick a problem</Link></div>
  }
  const years = [...new Set(items.map((x) => x.d.getFullYear()))].sort((p, q) => q - p)
  const y = year ?? years[0]
  const inYear = items.filter((x) => x.d.getFullYear() === y)
  const perMonth = MONTHS.map((_, m) => inYear.filter((x) => x.d.getMonth() === m).length)
  const latestMonth = inYear.length ? inYear[0].d.getMonth() : 0
  const m = month ?? latestMonth
  const inRange = m === 'all' ? inYear : inYear.filter((x) => x.d.getMonth() === m)
  const shown = inRange.filter((x) => kind === 'all' || (kind === 'clean' ? x.clean : kind === 'help' ? !x.clean : x.first))
  const days = []
  for (const x of shown) {
    const k = dayKey(x.d)
    if (!days.length || days[days.length - 1].k !== k) days.push({ k, d: x.d, items: [] })
    days[days.length - 1].items.push(x)
  }
  const label = m === 'all' ? `${y}` : `${new Date(y, m, 1).toLocaleDateString(undefined, { month: 'long' })} ${y}`
  const count = (k) => inRange.filter((x) => (k === 'all' ? true : k === 'clean' ? x.clean : k === 'help' ? !x.clean : x.first)).length
  const pickYear = (v) => { setYear(v); setMonth(null) }

  // a month at a glance: one cell per day, shaded by how many problems were solved
  const byDay = {}
  inRange.forEach((x) => { const k = dayKey(x.d); byDay[k] = (byDay[k] || 0) + 1 })
  const cal = m !== 'all' && (() => {
    const first = new Date(y, m, 1)
    const n = new Date(y, m + 1, 0).getDate()
    const lead = (first.getDay() + 6) % 7 // weeks start on Monday
    const today = dayKey(new Date())
    return (
      <div className="sl-cal">
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((w, i) => <span key={i} className="sl-wd">{w}</span>)}
        {Array.from({ length: lead }, (_, i) => <span key={`e${i}`} />)}
        {Array.from({ length: n }, (_, i) => {
          const k = dayKey(new Date(y, m, i + 1))
          const c = byDay[k] || 0
          return (
            <button key={k} type="button" disabled={!c} className={`sl-day l${Math.min(c, 4)} ${k === today ? 'is-today' : ''}`}
              title={`${i + 1} ${MONTHS[m]}: ${c} solved`} onClick={() => document.getElementById(`sl-${k}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>{i + 1}</button>
          )
        })}
      </div>
    )
  })()

  return (
    <div className="sl">
      <aside className="sl-side glass">
        <div className="sl-years" role="group" aria-label="Year">
          {years.map((v) => <button key={v} type="button" className={v === y ? 'is-on' : ''} onClick={() => pickYear(v)}>{v}</button>)}
        </div>
        <div className="sl-months" role="group" aria-label="Month">
          <button type="button" className={`sl-all ${m === 'all' ? 'is-on' : ''}`} onClick={() => setMonth('all')}>Whole year<b>{inYear.length}</b></button>
          {MONTHS.map((name, i) => (
            <button key={name} type="button" disabled={!perMonth[i]} className={m === i ? 'is-on' : ''} onClick={() => setMonth(i)}>
              {name}{perMonth[i] > 0 && <b>{perMonth[i]}</b>}
            </button>
          ))}
        </div>
        {cal}
        <div className="sl-sum">
          <div><strong>{inRange.length}</strong><span>solves</span></div>
          <div><strong>{new Set(inRange.map((x) => x.slug)).size}</strong><span>problems</span></div>
          <div><strong>{inRange.filter((x) => x.clean).length}</strong><span>clean</span></div>
        </div>
      </aside>

      <section className="sl-main">
        <header className="sl-head">
          <h2>{label}</h2>
          <div className="chipset sl-kinds">
            {KINDS.map(([k, l]) => <button key={k} className={kind === k ? 'is-on' : ''} onClick={() => setKind(k)}>{l}<b className="chip-n">{count(k)}</b></button>)}
          </div>
        </header>
        {days.length === 0 && <p className="sl-none">Nothing {kind === 'all' ? '' : 'like that '}solved in {label}.</p>}
        {days.map((g) => (
          <section key={g.k} id={`sl-${g.k}`} className="sl-dayg">
            <h3>
              <span>{g.d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</span>
              <small>{g.items.length} solved</small>
            </h3>
            <div className="sl-rows glass">
              {g.items.map((x) => (
                <Link key={x.slug + x.solved_at} to={`/problems/${x.slug}`} className="sl-row">
                  <span className={`rs-ic ${x.clean ? 'is-clean' : x.hints >= 5 ? 'is-sol' : 'is-help'}`}><Icon name="check" size={13} stroke={2.6} /></span>
                  <span className="sl-time">{x.d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}</span>
                  <span className="sl-mainr"><strong>{x.title}</strong><small><span className={`pt-diff is-${x.difficulty.toLowerCase()}`}>{x.difficulty}</span> · {x.pattern} · {x.tests} tests</small></span>
                  <span className="rs-tags">
                    <b className={x.clean ? 'is-clean' : x.hints >= 5 ? 'is-sol' : 'is-help'}>{x.clean ? 'Clean' : x.hints >= 5 ? 'Solution' : `${x.hints} hint${x.hints > 1 ? 's' : ''}`}</b>
                    <i className={x.first ? 'is-new' : ''}>{x.first ? 'First solve' : 'Again'}</i>
                  </span>
                  {!reading && <span className="pt-solve">Solve again<Icon name="arrow" size={13} /></span>}
                </Link>
              ))}
            </div>
          </section>
        ))}
      </section>
    </div>
  )
}

function History() {
  const live = useLive(() => api.hints())
  if (live.loading) return <Dots />
  const rows = live.data || []
  if (!rows.length) return <p className="muted">No hints yet. Ask for one after a run and it shows up here.</p>
  return (
    <div className="hh">
      {rows.map((h) => (
        <details key={h.attempt_id} className="hh-row glass">
          <summary>
            <strong>{h.title}</strong>
            <span className="muted small">{h.pattern}</span>
            <span className={h.hint_level >= 5 ? 'v-bad small' : h.verdict === 'accepted' ? 'v-ok small' : 'muted small'}>
              {h.hint_level >= 5 ? 'solution shown' : `${h.hint_level} hint${h.hint_level > 1 ? 's' : ''}`}
            </span>
            <span className="muted small">{ago(h.created_at)}</span>
          </summary>
          <ol className="hh-hints">{h.hints.map((x, i) => <li key={i}><span className="pf-label">{x.level >= 5 ? 'Solution' : `Hint ${x.level}`}</span>{x.level >= 5 ? <SolutionView text={x.text} /> : <p>{x.text}</p>}</li>)}</ol>
        </details>
      ))}
    </div>
  )
}

export default function Review() {
  const screen = useScreen()
  const reading = screen === 'phone'
  const { user } = useUser()
  const [params, setParams] = useSearchParams()
  const tab = ['habits', 'history', 'solved'].includes(params.get('tab')) ? params.get('tab') : 'queue'
  const setTab = (t) => setParams(t === 'queue' ? {} : { tab: t }, { replace: true })
  const live = useLive(() => api.review())
  if (live.loading) return <Loading />
  const r = live.data || { due: [], upcoming: [], done: 0 }
  const TABS = [['queue', 'Due', 'replay', r.due.length], ['habits', 'Habits', 'target', user.spots || 0], ['history', 'Hint history', 'bulb', 0], ['solved', 'Recently solved', 'check', 0]]
  return (
    <div className={`page review is-${screen}`}>
      {reading && <ReadingNote>Reading mode. Look over what's due; retry it on your laptop.</ReadingNote>}
      <header className="rv-head">
        <div>
          <h1>Review</h1>
          {r.due.length > 0 ? <Ink arrow="left" size="sm">{r.due.length} to redo today, without hints this time</Ink>
            : <Ink tone="green" size="sm">Nothing due. Nice.</Ink>}
        </div>
        <div className="t3-stats">
          <div className="t3-stat"><span>Due now</span><strong>{r.due.length}</strong></div>
          <div className="t3-stat"><span>Coming up</span><strong>{r.upcoming.length}</strong></div>
          <div className="t3-stat"><span>Cleared</span><strong>{r.done}</strong><em>3 clean solves each</em></div>
          <button type="button" className="t3-stat" onClick={() => setTab('solved')}><span>Solved this week</span><strong>{(r.solved || []).filter((x) => Date.now() - new Date(x.solved_at) < 7 * 86400000).length}</strong></button>
        </div>
      </header>
      <div className="nr-tabs" role="tablist">
        {TABS.map(([k, label, icon, n]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'is-on' : ''} onClick={() => setTab(k)}>
            <Icon name={icon} size={14} />{label}{n > 0 && <b className="nr-count">{n}</b>}
          </button>
        ))}
      </div>
      {tab === 'habits' && <HabitsBody />}
      {tab === 'history' ? <History /> : tab === 'queue' && (
        <div className="rv-mainc">
          {r.due.length === 0 && (
            <div className="empty-state glass">
              <h3>{r.upcoming.length ? 'All caught up' : 'No reviews yet'}</h3>
              <p className="muted">{r.upcoming.length ? `Next one is due ${until(r.upcoming[0].due_at)}.` : 'When you use a hint or reveal a solution, that problem comes back here after 1, 3 and 7 days to redo on your own. Three clean solves and it leaves.'}</p>
              <Link to="/today" className="btn btn-ghost">Back to Today</Link>
            </div>
          )}
          {r.due.length > 0 && <div className="rv-grid">{r.due.map((it) => <DueCard key={it.slug} it={it} reading={reading} />)}</div>}
          {r.upcoming.length > 0 && (
            <section className="rv-up">
              <h2 className="sec-h">Coming up</h2>
              {r.upcoming.map((it) => (
                <Link key={it.slug} to={`/problems/${it.slug}`} className="q-item">
                  <span className="q-ic is-review"><Icon name="clock" size={15} /></span>
                  <span className="q-main"><strong>{it.title}</strong><small>Due {until(it.due_at)} · {it.pattern}</small></span>
                  <Stage n={it.stage} />
                  <Icon name="chevRight" size={15} />
                </Link>
              ))}
            </section>
          )}
        </div>
      )}
      {tab === 'solved' && <SolvedLog reading={reading} />}
    </div>
  )
}
