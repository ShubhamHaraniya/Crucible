import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api'
import { ACTIVITY, BLIND_SPOTS, PATTERNS, PROBLEMS } from '../data'
import { Avatar, Icon, Logo, ago, humanize, useScreen, useUser } from '../ui'

const pct = (x) => ({ ...x, pct: x.total ? x.solved / x.total : 0 })

/* Sample data reduced to the same shape as GET /u/{username}. */
function demoProfile(user) {
  const bucket = (list) => ({ solved: list.filter((p) => p.status === 'solved').length, total: list.length })
  const byPat = (list) => Object.fromEntries(PATTERNS.map((pt) => [pt, bucket(list.filter((x) => x.pattern === pt))]).filter(([, b]) => b.total))
  const nc75 = PROBLEMS.filter((p) => p.nc75)
  return {
    avatar: user.avatar, joined: user.joined,
    stats: {
      nc150: bucket(PROBLEMS), nc75: bucket(nc75), streak: user.streak, best_streak: user.bestStreak, activity: ACTIVITY,
      active_days: ACTIVITY.filter((v) => v > 0).length, by_pattern: byPat(PROBLEMS), by_pattern_nc75: byPat(nc75),
      by_difficulty: Object.fromEntries(['Easy', 'Medium', 'Hard'].map((d) => [d, bucket(PROBLEMS.filter((p) => p.difficulty === d))])),
      by_difficulty_nc75: Object.fromEntries(['Easy', 'Medium', 'Hard'].map((d) => [d, bucket(nc75.filter((p) => p.difficulty === d))])),
      hints_used: PROBLEMS.reduce((a, p) => a + p.hints, 0), assisted: PROBLEMS.filter((p) => p.assisted).length,
    },
    recent_solved: PROBLEMS.filter((p) => p.status === 'solved').slice(-6).reverse().map((p) => ({ ...p, when: p.lastTried })),
    blind_spots: BLIND_SPOTS.slice(0, 3).map((b) => ({ mistake_tag: b.name, count: b.occurrences.length, pattern: b.pattern })),
    milestones: [], habits_beaten: [], track: 'nc150',
  }
}

/* Solved out of the track, as a ring. */
function Ring({ solved, total }) {
  const r = 58
  const c = 2 * Math.PI * r
  const f = total ? Math.min(1, solved / total) : 0
  return (
    <svg className="pf3-ring" width="148" height="148" viewBox="0 0 148 148" role="img" aria-label={`${solved} of ${total} solved`}>
      <circle cx="74" cy="74" r={r} fill="none" stroke="var(--paper-2)" strokeWidth="12" />
      {f > 0 && <circle cx="74" cy="74" r={r} fill="none" stroke="var(--blue-2)" strokeWidth="12" strokeLinecap="round"
        strokeDasharray={`${c * f} ${c}`} transform="rotate(-90 74 74)" className="pf3-ring-arc" />}
      <text x="74" y="72" textAnchor="middle" className="pf3-ring-n">{solved}</text>
      <text x="74" y="94" textAnchor="middle" className="pf3-ring-t">of {total}</text>
    </svg>
  )
}

/* 16 weeks of activity: runs per week as bars, and every day as a slim tile under them. */
function Activity({ days }) {
  const n = days.length
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const dayAt = (i) => new Date(today.getTime() - (n - 1 - i) * 86400000)
  const weeks = []
  for (let i = 0; i < n; i += 7) weeks.push(days.slice(i, i + 7))
  const sums = weeks.map((w) => w.reduce((x, y) => x + y, 0))
  const max = Math.max(1, ...sums)
  const lvl = (v) => (v === 0 ? 0 : v < 2 ? 1 : v < 4 ? 2 : v < 7 ? 3 : 4)
  const fmt = (d) => d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
  return (
    <div className="pf4-act">
      <div className="pf4-bars">
        {sums.map((v, i) => (
          <div key={i} className="pf4-bar" title={`Week of ${fmt(dayAt(i * 7))}: ${v} run${v === 1 ? '' : 's'}`}>
            <span className="pf4-bar-v">{v || ''}</span>
            <i style={{ height: `${Math.max(v ? 8 : 3, (v / max) * 100)}%` }} className={v ? '' : 'is-zero'} />
            <small>{i % 2 === 0 || i === sums.length - 1 ? fmt(dayAt(i * 7)) : ''}</small>
          </div>
        ))}
      </div>
      <div className="pf4-strip" aria-label="Every day">
        {days.map((v, i) => <i key={i} className={`h${lvl(v)}`} title={`${fmt(dayAt(i))}: ${v} run${v === 1 ? '' : 's'}`} />)}
      </div>
    </div>
  )
}

export default function Profile() {
  const nav = useNavigate()
  const { username } = useParams()
  const { user, mode } = useUser()
  const [copied, setCopied] = useState(false)
  const [list, setList] = useState(null)
  const [data, setData] = useState(null) // null = loading, false = not found
  const isMe = username === user.username
  const screen = useScreen()

  useEffect(() => {
    if (mode === 'loading') return
    if (mode === 'demo') {
      setData(demoProfile(user))
      return
    }
    let alive = true
    api.profile(username).then(
      (d) => alive && setData({ ...d, joined: new Date(d.joined).toLocaleDateString(undefined, { month: 'short', year: 'numeric' }),
        recent_solved: d.recent_solved.map((r) => ({ ...r, when: ago(r.solved_at) })),
        blind_spots: d.blind_spots.map((b) => ({ ...b, mistake_tag: humanize(b.mistake_tag) })) }),
      (e) => alive && setData(e.status === 404 ? false : demoProfile(user)),
    )
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [username, mode])

  const top = (
    <nav className="pub-nav pf3-nav">
      <Logo size={28} />
      <div className="pub-cta">
        {isMe ? <Link to="/today" className="btn btn-ghost"><Icon name="chevLeft" size={15} />Back to app</Link> : <Link to="/signin" className="btn btn-primary">Practice on Crucible</Link>}
      </div>
    </nav>
  )
  if (data === null) return <div className="pf4">{top}</div>
  if (data === false) {
    return (
      <div className="pf4">
        {top}
        <div className="empty-state glass"><h2>No such user</h2><p className="muted">@{username} hasn't signed up.</p><Link to="/" className="btn btn-primary">Crucible home</Link></div>
      </div>
    )
  }
  const st = data.stats
  const track = list || data.track || 'nc150'
  const tr = track === 'nc75' ? st.nc75 : st.nc150
  const mine = data.track === 'nc75' ? st.nc75 : st.nc150
  const pats = track === 'nc75' ? st.by_pattern_nc75 : st.by_pattern
  const milestones = data.milestones || []
  const beaten = data.habits_beaten || []
  const solvedAll = st.nc150.solved
  const own = Math.max(0, solvedAll - (st.assisted || 0))
  const runs = st.activity.reduce((a, b) => a + b, 0)
  const copy = () => {
    try { navigator.clipboard?.writeText(window.location.href) } catch { /* clipboard unavailable */ }
    setCopied(true)
    setTimeout(() => setCopied(false), 1600)
  }

  const pct = (b) => (b.total ? Math.round((b.solved / b.total) * 100) : 0)
  const strong = Object.values(pats).filter((b) => b.total && b.solved === b.total).length
  const facts = [
    ['check', 'Problems solved', `${solvedAll}`, 'in NeetCode 150'],
    ['flame', 'Current streak', `${st.streak} day${st.streak === 1 ? '' : 's'}`, `best ${st.best_streak}`],
    ['calendar', 'Active days', `${st.active_days}`, 'in the last 16 weeks'],
    ['shield', 'Solved on their own', `${own}`, st.assisted ? `${st.assisted} after the answer` : 'never needed the answer'],
    ['bulb', 'Hints used', `${st.hints_used}`, 'across every attempt'],
    ['layers', 'Patterns finished', `${strong}`, `of ${Object.keys(pats).length}`],
  ]
  const fams = Object.entries(data.blind_spots.reduce((acc, b) => { const k = humanize(b.family) || b.mistake_tag; acc[k] = (acc[k] || 0) + b.count; return acc }, {}))

  return (
    <div className={`pf4 is-${screen}`}>
      <nav className="pf4-nav">
        <Logo size={28} />
        <span className="pf4-nav-t">Public profile</span>
        <div className="pf4-nav-r">
          <button type="button" className="btn btn-ghost btn-sm" onClick={copy}><Icon name={copied ? 'check' : 'share'} size={14} />{copied ? 'Link copied' : 'Share'}</button>
          {isMe ? <Link to="/today" className="btn btn-primary btn-sm"><Icon name="chevLeft" size={14} />Back to app</Link> : <Link to="/signin" className="btn btn-primary btn-sm">Practice on Crucible</Link>}
        </div>
      </nav>

      <div className="pf4-layout">
        <aside className="pf4-id">
          <div className="pf4-av"><Avatar cfg={Object.keys(data.avatar || {}).length ? data.avatar : isMe ? user.avatar : undefined} size={screen === 'phone' ? 96 : 132} /></div>
          <h1>@{username}</h1>
          <p className="pf4-tag">Practising <b>NeetCode {data.track === 'nc75' ? '75' : '150'}</b> on Crucible</p>
          <p className="pf4-joined"><Icon name="calendar" size={14} />Joined {data.joined}</p>
          {isMe && screen !== 'phone' && <Link to="/settings?tab=account" className="btn btn-ghost pf4-edit"><Icon name="user" size={14} />Edit profile</Link>}
          <div className="pf4-facts">
            {facts.map(([ic, k, v, sub]) => (
              <div key={k} className="pf4-fact">
                <span className="pf4-fact-ic"><Icon name={ic} size={15} /></span>
                <span className="pf4-fact-k">{k}<small>{sub}</small></span>
                <strong>{v}</strong>
              </div>
            ))}
          </div>
          <div className="pf4-habits">
            <span className="pf4-label">Habits</span>
            {beaten.map((f) => <span key={f} className="pf4-chip is-ok"><Icon name="check" size={12} stroke={2.6} />{humanize(f)} · beaten</span>)}
            {fams.map(([k, c]) => <span key={k} className="pf4-chip"><Icon name="target" size={12} />{k} <small>{c}×</small></span>)}
            {beaten.length === 0 && fams.length === 0 && <p className="muted small">No repeated mistakes yet.</p>}
          </div>
        </aside>

        <main className="pf4-main">
          <section className="pf4-card pf4-prog">
            <div className="pf4-prog-ring">
              <Ring solved={tr.solved} total={tr.total} />
              <div>
                <span className="pf4-label">NeetCode {track === 'nc75' ? '75' : '150'}</span>
                <strong className="pf4-big">{pct(tr)}%</strong>
                <span className="muted small">{tr.solved} of {tr.total} problems solved</span>
                <div className="seg seg-sm pf4-switch">
                  <button className={track === 'nc75' ? 'is-on' : ''} aria-pressed={track === 'nc75'} onClick={() => setList('nc75')}>NeetCode 75</button>
                  <button className={track === 'nc150' ? 'is-on' : ''} aria-pressed={track === 'nc150'} onClick={() => setList('nc150')}>NeetCode 150</button>
                </div>
              </div>
            </div>
            <div className="pf4-diffs">
              {['Easy', 'Medium', 'Hard'].map((d) => {
                const b = ((track === 'nc75' && st.by_difficulty_nc75) || st.by_difficulty)[d] || { solved: 0, total: 0 }
                return (
                  <div key={d} className={`pf4-diff is-${d.toLowerCase()}`}>
                    <div><span>{d}</span><strong>{b.solved}<small>/{b.total}</small></strong></div>
                    <i className="t3-meter"><b style={{ width: `${pct(b)}%` }} /></i>
                  </div>
                )
              })}
            </div>
          </section>

          <section className="pf4-card">
            <header className="pf4-h"><h2>Activity</h2><span className="muted small">{runs} run{runs === 1 ? '' : 's'} · {st.active_days} active day{st.active_days === 1 ? '' : 's'} · last 16 weeks</span></header>
            <Activity days={st.activity} />
          </section>

          <section className="pf4-card">
            <header className="pf4-h"><h2>Patterns</h2><span className="muted small">{strong} finished · {Object.values(pats).filter((b) => b.solved && b.solved < b.total).length} in progress</span></header>
            <div className="pf4-pats">
              {Object.entries(pats).map(([pt, b]) => (
                <button key={pt} type="button" className={`pf4-pat ${b.total && b.solved === b.total ? 'is-done' : b.solved ? 'is-on' : ''}`} disabled={!isMe}
                  onClick={() => isMe && nav(`/problems?pattern=${encodeURIComponent(pt)}`)}>
                  <span className="pf4-pat-n">{pt}</span>
                  <span className="pf4-pat-v">{b.solved}<small>/{b.total}</small>{b.total && b.solved === b.total ? <Icon name="check" size={13} stroke={2.6} /> : null}</span>
                  <i className="t3-meter"><b style={{ width: `${pct(b)}%` }} /></i>
                </button>
              ))}
            </div>
          </section>

          <div className="pf4-two">
            <section className="pf4-card">
              <header className="pf4-h"><h2>Recently solved</h2></header>
              {data.recent_solved.length === 0 ? <p className="muted small">Nothing solved yet.</p> : (
                <div className="pf4-list">
                  {data.recent_solved.map((r) => (
                    <div key={r.slug} className="pf4-row">
                      <span className="rs-ic is-clean"><Icon name="check" size={12} stroke={2.6} /></span>
                      <strong>{r.title}</strong>
                      <span className={`pt-diff is-${r.difficulty.toLowerCase()}`}>{r.difficulty}</span>
                      <small>{r.when}</small>
                    </div>
                  ))}
                </div>
              )}
            </section>
            <section className="pf4-card">
              <header className="pf4-h"><h2>Milestones</h2></header>
              {milestones.length === 0 ? <p className="muted small">The first solve starts the timeline.</p> : (
                <ol className="pf3-ms">
                  {milestones.slice().reverse().map((m) => (
                    <li key={m.label}><i /><div><strong>{m.label}</strong><small>{m.detail} · {new Date(m.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</small></div></li>
                  ))}
                </ol>
              )}
            </section>
          </div>
          <p className="pf4-foot">Shown publicly: progress, streaks and mistake families. Never code, hints or chats.</p>
        </main>
      </div>
    </div>
  )
}
