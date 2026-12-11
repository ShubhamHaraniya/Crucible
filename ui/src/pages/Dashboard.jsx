import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api'
import { Diff, Dots, Icon, Ink, Loading, ReadingNote, StatusIcon, ago, humanize, tint, useLive, useScreen, useUser } from '../ui'
import { PROBLEMS } from '../data'

/* ================================================================
   Today (Studio Path home, /today): one next problem and why, a short queue, the NeetCode roadmap,
   and a rail with streak, this week's goal, habits and the last session. (Was the dashboard; KPIs live on Profile.)
   ================================================================ */

const KIND = {
  pinned: ['pin', 'Sent from your phone'], retry: ['replay', 'Unfinished'], review: ['brain', 'Review'],
  habit: ['target', 'Drill'], next: ['arrow', 'Next in track'], plan: ['calendar', 'On your plan'],
}
const VERDICT = { accepted: 'Accepted', wrong_answer: 'Wrong answer', runtime_error: 'Runtime error', time_limit: 'Time limit' }

/* The NeetCode roadmap: x in [0, 1] across the box, row from the top; edges point to what a pattern unlocks. */
const ROAD = {
  'Arrays & Hashing': [0.5, 0], 'Two Pointers': [0.33, 1], Stack: [0.67, 1],
  'Binary Search': [0.17, 2], 'Sliding Window': [0.5, 2], 'Linked List': [0.83, 2], Trees: [0.5, 3],
  Tries: [0.17, 4], 'Heap / Priority Queue': [0.5, 4], Backtracking: [0.83, 4],
  Intervals: [0.1, 5], Greedy: [0.31, 5], Graphs: [0.68, 5], '1-D DP': [0.9, 5],
  'Advanced Graphs': [0.47, 6], '2-D DP': [0.69, 6], 'Bit Manipulation': [0.9, 6], 'Math & Geometry': [0.79, 7],
}
const EDGES = [['Arrays & Hashing', 'Two Pointers'], ['Arrays & Hashing', 'Stack'], ['Two Pointers', 'Binary Search'],
  ['Two Pointers', 'Sliding Window'], ['Two Pointers', 'Linked List'], ['Binary Search', 'Trees'], ['Linked List', 'Trees'],
  ['Trees', 'Tries'], ['Trees', 'Heap / Priority Queue'], ['Trees', 'Backtracking'], ['Heap / Priority Queue', 'Intervals'],
  ['Heap / Priority Queue', 'Greedy'], ['Heap / Priority Queue', 'Advanced Graphs'], ['Backtracking', 'Graphs'],
  ['Backtracking', '1-D DP'], ['Graphs', 'Advanced Graphs'], ['Graphs', '2-D DP'], ['Graphs', 'Math & Geometry'],
  ['1-D DP', '2-D DP'], ['1-D DP', 'Bit Manipulation'], ['Bit Manipulation', 'Math & Geometry']]
const ROW = 66
const SHORT = { 'Heap / Priority Queue': 'Heap / PQ', 'Advanced Graphs': 'Adv. Graphs', 'Bit Manipulation': 'Bit Manip.', 'Math & Geometry': 'Math & Geo' }
const STATE = { not_started: 'Not started', in_progress: 'In progress', strong: 'Strong', habit: 'Habit to fix' }

export function Roadmap({ nodes, onPick, picked }) {
  const by = Object.fromEntries(nodes.map((n) => [n.pattern, n]))
  const h = 8 * ROW
  const pt = (p, end) => ({ x: ROAD[p][0] * 1000, y: ROAD[p][1] * ROW + (end ? 4 : 44) })
  return (
    <div className="road" style={{ height: h }}>
      <svg className="road-lines" viewBox={`0 0 1000 ${h}`} preserveAspectRatio="none" aria-hidden="true">
        {EDGES.map(([a, b]) => {
          const s = pt(a, false)
          const e = pt(b, true)
          const done = by[a]?.state === 'strong'
          return <path key={a + b} d={`M${s.x} ${s.y} C${s.x} ${(s.y + e.y) / 2} ${e.x} ${(s.y + e.y) / 2} ${e.x} ${e.y}`} className={done ? 'is-done' : ''} />
        })}
      </svg>
      {Object.keys(ROAD).map((p) => {
        const n = by[p]
        return (
          <button key={p} className={`road-node is-${n?.state || 'none'} ${picked === p ? 'is-picked' : ''}`} disabled={!n}
            style={{ left: `${ROAD[p][0] * 100}%`, top: ROAD[p][1] * ROW + 4 }} onClick={() => onPick(p)}
            title={n ? `${p}: ${n.solved} of ${n.total} solved · ${STATE[n.state]}` : p}>
            <span className="road-name">{n?.state === 'habit' && <Icon name="target" size={11} />}{SHORT[p] || p}</span>
            {n && <span className="road-bar"><i style={{ width: `${(n.solved / n.total) * 100}%` }} /></span>}
            {n && <span className="road-count">{n.solved}/{n.total}</span>}
          </button>
        )
      })}
    </div>
  )
}

export function RoadList({ nodes, onPick }) {
  return (
    <div className="road-list">
      {Object.keys(ROAD).map((p) => nodes.find((n) => n.pattern === p)).filter(Boolean).map((n) => (
        <button key={n.pattern} className={`road-row is-${n.state}`} onClick={() => onPick(n.pattern)}>
          <span>{n.pattern}</span>
          <span className="road-bar"><i style={{ width: `${(n.solved / n.total) * 100}%` }} /></span>
          <small>{n.solved}/{n.total}</small>
        </button>
      ))}
    </div>
  )
}

/* A pattern's problems, in a floating side sheet over the (dimmed, still visible) page. Esc or a click outside closes it. */
function PatternSheet({ pattern, track, onClose }) {
  const [rows, setRows] = useState(null)
  useEffect(() => { api.questions(track).then((r) => setRows(r.filter((x) => x.pattern === pattern))).catch(() => setRows([])) }, [pattern, track])
  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose])
  const next = rows?.find((r) => r.published !== false && r.status !== 'solved')
  const done = rows?.filter((r) => r.status === 'solved').length || 0
  const total = rows?.length || 0
  return (
    <div className="sheet-scrim" onMouseDown={onClose}>
      <aside className="sheet ps-sheet" role="dialog" aria-label={pattern} onMouseDown={(e) => e.stopPropagation()}>
        <header className="ps-head">
          <div>
            <span className="eyebrow">Pattern</span>
            <h2>{pattern}</h2>
          </div>
          <button className="icon-btn" aria-label="Close (Esc)" onClick={onClose}><Icon name="close" size={16} /></button>
        </header>
        {!rows ? <Dots /> : (
          <>
            <div className="ps-prog">
              <div className="ps-prog-tx"><b>{done}</b> of {total} solved<span>{total ? Math.round((done / total) * 100) : 0}%</span></div>
              <div className="ps-bar"><i style={{ width: `${total ? (done / total) * 100 : 0}%` }} /></div>
            </div>
            {next ? (
              <Link to={`/problems/${next.slug}`} className="ps-next">
                <span className="ps-next-tx"><small>Up next</small><b>{next.title}</b></span>
                <Diff d={next.difficulty} />
                <span className="ps-go"><Icon name="arrow" size={15} /></span>
              </Link>
            ) : total > 0 && <div className="ps-done"><Icon name="award" size={16} />Every problem in this pattern is solved.</div>}
            <ul className="ps-list">
              {rows.map((r, i) => (
                <li key={r.slug} className={r.slug === next?.slug ? 'is-next' : ''}>
                  <Link to={`/problems/${r.slug}`}>
                    <span className="ps-n">{i + 1}</span>
                    <StatusIcon status={r.status || 'todo'} />
                    <span className="ps-title">{r.title}</span>
                    <Diff d={r.difficulty} />
                    <Icon name="chevRight" size={14} />
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </aside>
    </div>
  )
}

const greet = () => { const h = new Date().getHours(); return h < 5 ? 'Up late' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening' }

/* The NeetCode path as tiles, one per pattern, each in its own tint. */
export function PathTiles({ nodes, onPick }) {
  const by = Object.fromEntries(nodes.map((n) => [n.pattern, n]))
  return (
    <div className="t2-tiles">
      {Object.keys(ROAD).filter((p) => by[p]).map((p, i) => {
        const n = by[p]
        return (
          <button key={p} className={`t2-tile is-${n.state}`} style={{ ...tint(p), animationDelay: `${i * 25}ms` }} onClick={() => onPick(p)}
            title={`${p}: ${n.solved} of ${n.total} solved · ${STATE[n.state]}`}>
            <span className="t2-tile-top"><strong>{p}</strong>{n.state === 'strong' ? <Icon name="check" size={15} stroke={2.6} /> : n.state === 'habit' ? <Icon name="target" size={14} /> : null}</span>
            <span className="t2-tile-bar"><i style={{ width: `${(n.solved / n.total) * 100}%` }} /></span>
            <small>{n.solved} of {n.total}</small>
          </button>
        )
      })}
    </div>
  )
}

const VERDICT_TONE = { accepted: 'ok', wrong_answer: 'bad', runtime_error: 'bad', time_limit: 'warn' }
const ASK = ['What should I solve next, and why?', 'Which patterns am I weakest at?', 'What mistakes do I keep making?', 'Make me a plan for this week']

export default function Today() {
  const { user, mode } = useUser()
  const screen = useScreen()
  const reading = screen === 'phone'
  const nav = useNavigate()
  // everything at once: the track is already known from the signed-in user, so nothing waits on /today
  const live = useLive(async () => {
    const [t, d, r, h, q] = await Promise.all([api.today(), api.dashboard().catch(() => null), api.review().catch(() => null),
      api.habits().catch(() => null), api.questions(user.track || 'nc150').catch(() => null)])
    return { t, d, r, h, q }
  }, [user.track])
  const [sheet, setSheet] = useState(null)
  if (live.loading) return <Loading />
  if (!live.data?.t) {
    return (
      <div className="page"><div className="empty-state glass">
        <h2>{mode === 'live' ? 'Today could not load' : 'Sign in to see your day'}</h2>
        <p className="muted">{mode === 'live' ? 'The API did not answer. It retries when the page reconnects.' : 'Today picks your next problem from your own attempts, habits and track.'}</p>
        <Link to="/problems" className="btn btn-primary">Browse problems</Link>
      </div></div>
    )
  }
  const { t, d, r, h, q } = live.data
  const n = t.next
  const name = (user.username || '').split(/[_.\-\s]/)[0]
  const date = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })
  const titleOf = (slug) => q?.find((x) => x.slug === slug)?.title || PROBLEMS.find((x) => x.slug === slug)?.title || humanize(slug)
  const list = t.track === 'nc75' ? d?.nc75 : d?.nc150
  const solved = list?.solved ?? t.roadmap.reduce((a, x) => a + x.solved, 0)
  const total = list?.total ?? t.roadmap.reduce((a, x) => a + x.total, 0)
  const activeHabits = (h?.habits || []).filter((x) => !x.beaten)
  const due = r?.due || []
  const diffs = ['Easy', 'Medium', 'Hard'].map((k) => {
    const rows = (q || []).filter((x) => x.difficulty === k)
    return { k, solved: rows.filter((x) => x.status === 'solved').length, total: rows.length }
  })

  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0)
  const by = Object.fromEntries(t.roadmap.map((x) => [x.pattern, x]))
  const path = Object.keys(ROAD).filter((p) => by[p]).map((p) => by[p])

  // the four numbers that matter, once each (they used to repeat across cards)
  const stats = (
    <div className="t3-stats">
      <Link to="/problems" className="t3-stat">
        <span>Solved</span><strong>{solved}<small>/{total}</small></strong>
        <i className="t3-meter"><b style={{ width: `${pct(solved, total)}%` }} /></i>
      </Link>
      <div className="t3-stat">
        <span>Streak</span><strong>{t.streak}<small>{t.streak === 1 ? ' day' : ' days'}</small></strong>
        <em>best {t.best_streak}</em>
      </div>
      <div className="t3-stat">
        <span>This week</span><strong>{t.week_solved}<small>/{t.week_goal}</small></strong>
        <em className={t.week_solved >= t.week_goal ? 'is-ok' : ''}>{t.week_solved >= t.week_goal ? 'goal reached' : `${t.week_goal - t.week_solved} to go`}</em>
      </div>
      {d && (
        <div className="t3-stat">
          <span>Hints used</span><strong>{d.hints_used}</strong>
          <em>{d.assisted ? `${d.assisted} after the solution` : 'never the solution'}</em>
        </div>
      )}
    </div>
  )

  const next = (
    <section className="t3-card t3-next">
      {n ? (
        <div className="t3-next-main">
          <div className="t3-next-body">
            <div className="t3-chips">
              <span className="d-chip"><Icon name={KIND[n.kind][0]} size={13} />Next up · {KIND[n.kind][1]}</span>
              <span className="pat-chip" style={tint(n.pattern)}><span className="tint-dot" />{n.pattern}</span>
              <Diff d={n.difficulty} />
            </div>
            <h2 className="t3-next-title">{n.title}</h2>
            <Ink arrow="left" size="sm" className="t3-why">{n.reason}</Ink>
            <div className="t3-next-actions">
              <Link to={`/problems/${n.slug}`} className="btn btn-primary">{reading ? <><Icon name="book" size={15} />Read it</> : <>Start solving <Icon name="arrow" size={15} /></>}</Link>
              <Link to={`/notes/${n.slug}`} className="btn btn-ghost desk-only"><Icon name="book" size={15} />Read the note</Link>
            </div>
          </div>
          {t.queue.length > 0 && (
            <div className="t3-queue">
              <span className="t3-label">After this</span>
              {t.queue.slice(0, 3).map((it) => (
                <Link key={it.slug} to={`/problems/${it.slug}`} className="t3-q" title={it.reason}>
                  <span className="t3-q-ic"><Icon name={KIND[it.kind]?.[0] || 'arrow'} size={14} /></span>
                  <span className="t3-q-main"><strong>{it.title}</strong><small>{KIND[it.kind]?.[1] || 'Next'} · {it.pattern}</small></span>
                  <Icon name="chevRight" size={14} />
                </Link>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="t3-next-body">
          <span className="d-chip">Next up</span><h2 className="t3-next-title">Track complete</h2>
          <Ink tone="green">Every published problem in NeetCode {t.track.slice(2)} is solved.</Ink>
        </div>
      )}
      {!reading && (
        <div className="t3-ask">
          <span className="t3-label"><Icon name="spark" size={14} />Ask your coach</span>
          <div className="t3-ask-row">
            {ASK.slice(0, 3).map((x) => <button key={x} onClick={() => nav(`/coach?q=${encodeURIComponent(x)}`)}>{x}</button>)}
          </div>
        </div>
      )}
    </section>
  )

  const pathCard = (
    <section className="t3-card t3-path">
      <header className="t3-h"><h3>Your path</h3><span className="muted small">NeetCode {t.track.slice(2)} · tap a pattern</span></header>
      <div className="t3-path-list">
        {path.map((x) => (
          <button key={x.pattern} className={`t3-pat is-${x.state}`} onClick={() => setSheet(x.pattern)}
            title={`${x.pattern}: ${x.solved} of ${x.total} solved · ${STATE[x.state]}`}>
            <span className="t3-pat-name">{x.pattern}{x.state === 'habit' && <Icon name="target" size={12} />}{x.state === 'strong' && <Icon name="check" size={12} stroke={2.6} />}</span>
            <i className="t3-meter"><b style={{ width: `${pct(x.solved, x.total)}%` }} /></i>
            <small>{x.solved}/{x.total}</small>
          </button>
        ))}
      </div>
    </section>
  )

  const review = (
    <section className="t3-card">
      <header className="t3-h"><h3><Icon name="replay" size={15} />Review{due.length > 0 && <span className="t3-count">{due.length}</span>}</h3><Link to="/review" className="link-btn">Open <Icon name="arrow" size={13} /></Link></header>
      {due.length === 0 && <p className="t3-empty">{r?.upcoming?.length ? `Nothing due now. Next: ${r.upcoming[0].title}.` : 'Problems you needed help on come back here after 1, 3 and 7 days.'}</p>}
      <div className="t3-rows">
        {due.slice(0, 3).map((it) => (
          <Link key={it.slug} to={`/problems/${it.slug}`} className="t3-row">
            <span className="t3-row-main"><strong>{it.title}</strong><small>{it.hints_used ? `needed ${it.hints_used} hint${it.hints_used > 1 ? 's' : ''}` : 'solution shown'} · round {it.stage + 1} of 3</small></span>
            <span className="t3-go">{reading ? 'Read' : 'Retry'}</span>
          </Link>
        ))}
      </div>
    </section>
  )

  const habits = (
    <section className="t3-card">
      <header className="t3-h"><h3><Icon name="target" size={15} />Habits to break{activeHabits.length > 0 && <span className="t3-count is-red">{activeHabits.length}</span>}</h3><Link to="/review?tab=habits" className="link-btn">All <Icon name="arrow" size={13} /></Link></header>
      {activeHabits.length === 0 && <p className="t3-empty">{(h?.habits || []).length ? 'Every habit beaten.' : 'Mistakes confirmed by running your code are grouped here.'}</p>}
      <div className="t3-rows">
        {activeHabits.slice(0, 3).map((x) => (
          <Link key={x.family || x.tag} to={x.drill && !reading ? `/problems/${x.drill}` : '/review?tab=habits'} className="t3-row">
            <span className="t3-row-main"><strong>{humanize(x.family || x.tag)}</strong><small>{x.count}× · {(x.problems || []).slice(0, 2).map((pp) => pp.title || pp).join(', ')}</small></span>
            <span className="t3-pips" title={`${x.clean_since || 0} of 3 clean solves`}>{[0, 1, 2].map((i) => <i key={i} className={i < (x.clean_since || 0) ? 'on' : ''} />)}</span>
          </Link>
        ))}
      </div>
      {activeHabits.length > 0 && <p className="t3-foot">Three clean solves in a row and it's gone.</p>}
    </section>
  )

  // the last two weeks, one square per day: easy to read at a glance (the 16-week view lives on the profile)
  const last14 = d ? d.activity.slice(-14).map((v, i) => ({ v, at: new Date(Date.now() - (13 - i) * 86400000) })) : []
  const runs14 = last14.reduce((a, x) => a + x.v, 0)
  const progress = (
    <section className="t3-card t3-prog">
      <header className="t3-h"><h3><Icon name="layers" size={15} />Progress</h3><Link to={user.username ? `/u/${user.username}` : '/problems'} className="link-btn">More <Icon name="arrow" size={13} /></Link></header>
      {q && (
        <div className="t3-prog-part">
          <span className="t3-prog-h">Solved by difficulty</span>
          <div className="t3-diffs">
            {diffs.map((x) => (
              <Link key={x.k} to={`/problems?difficulty=${x.k}`} className={`t3-diff is-${x.k.toLowerCase()}`} title={`${x.solved} of ${x.total} ${x.k} problems solved`}>
                <span>{x.k}</span><i className="t3-meter"><b style={{ width: `${pct(x.solved, x.total)}%` }} /></i><small>{x.solved}/{x.total}</small>
              </Link>
            ))}
          </div>
        </div>
      )}
      {d && (
        <div className="t3-prog-part">
          <span className="t3-prog-h">Last 14 days <em>{runs14} run{runs14 === 1 ? '' : 's'}</em></span>
          <div className="t3-days">
            {last14.map((x, i) => (
              <div key={i} className={`t3-day l${x.v === 0 ? 0 : x.v < 2 ? 1 : x.v < 4 ? 2 : 3} ${i === 13 ? 'is-today' : ''}`}
                title={`${x.at.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })}: ${x.v} run${x.v === 1 ? '' : 's'}`}>
                <i>{x.v || ''}</i>
                <small>{i === 13 ? 'Today' : x.at.toLocaleDateString(undefined, { weekday: 'narrow' })}</small>
              </div>
            ))}
          </div>
          <span className="t3-heat-cap">Each square is a day · the number is how many times you ran code</span>
        </div>
      )}
    </section>
  )

  const recent = d && (
    <section className="t3-card">
      <header className="t3-h"><h3><Icon name="clock" size={15} />Recent runs</h3><Link to="/review?tab=history" className="link-btn">History <Icon name="arrow" size={13} /></Link></header>
      {d.recent.length === 0 && <p className="t3-empty">Your submissions show up here.</p>}
      <div className="t3-rows is-tight">
        {d.recent.slice(0, 4).map((a) => (
          <Link key={a.id} to={`/problems/${a.slug}`} className="t3-row">
            <span className={`t3-dot is-${VERDICT_TONE[a.verdict] || 'warn'}`} title={VERDICT[a.verdict] || a.verdict} />
            <span className="t3-row-main"><strong>{titleOf(a.slug)}</strong><small>{VERDICT[a.verdict] || a.verdict} · {a.passed}/{a.total} tests</small></span>
            <small className="muted">{ago(a.created_at)}</small>
          </Link>
        ))}
      </div>
    </section>
  )

  return (
    <div className={`page t3 is-${screen}`}>
      {reading && <ReadingNote />}
      <header className="t3-head">
        <div className="t3-hello">
          <p className="muted">{date}</p>
          <h1>{greet()}{name ? <>, <em>{name}</em></> : ''}</h1>
        </div>
        {stats}
      </header>
      <div className="t3-top">
        {next}
        {pathCard}
      </div>
      <div className="t3-bottom">
        {review}
        {habits}
        {progress}
        {recent}
      </div>
      {sheet && <PatternSheet pattern={sheet} track={user.track || t.track} onClose={() => setSheet(null)} />}
    </div>
  )
}
