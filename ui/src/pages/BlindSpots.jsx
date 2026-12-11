import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api'
import { Icon, Loading, ago, humanize, useLive, useScreen } from '../ui'

/* ================================================================
   Habits (Studio Path, /habits; was Blind spots): mistakes the agent confirmed by running your code, grouped by
   family across problems. A habit is beaten after three different problems in its family are solved cleanly
   since the last slip. Cards on top, the beaten shelf, then a families × patterns heatmap for detail.
   ================================================================ */

/* Three steps to beat a habit: one per clean solve in its family since the last slip. */
function Steps({ n }) {
  return (
    <div className="hb-steps" aria-label={`${n} of 3 clean solves since the last slip`}>
      {[0, 1, 2].map((i) => (
        <div key={i} className={i < n ? 'is-on' : i === n ? 'is-next' : ''}>
          <span>{i < n ? <Icon name="check" size={13} stroke={2.6} /> : i + 1}</span>
          <small>{i < n ? 'Clean solve' : i === n ? 'Next clean solve' : 'Clean solve'}</small>
        </div>
      ))}
    </div>
  )
}

function Pips({ n }) {
  return <span className="t3-pips" title={`${n} of 3 clean solves`}>{[0, 1, 2].map((i) => <i key={i} className={i < n ? 'on' : ''} />)}</span>
}

function HabitDetail({ h, reading }) {
  const nav = useNavigate()
  const name = humanize(h.family || h.tag)
  const left = 3 - h.clean_since
  return (
    <article className="hb-detail glass">
      <header className="hb-d-head">
        <div>
          <span className="hb-d-meta">{h.count}× · last {ago(h.last_seen)} · {h.patterns.join(', ')}</span>
          <h2>{name}</h2>
        </div>
        <span className="hb-d-left">{left} to go</span>
      </header>
      {h.about && <p className="hb-about">{h.about}</p>}
      <Steps n={h.clean_since} />
      {h.latest_slip && (
        <blockquote className="hb-slip"><span>Latest slip · {ago(h.last_seen)}</span>{h.latest_slip}</blockquote>
      )}
      <div className="hb-where">
        <span className="hb-label">Where it happened</span>
        {h.problems.map((p) => (
          <Link key={p.slug} to={`/problems/${p.slug}`} className="hb-prob">
            <Icon name="target" size={14} /><strong>{p.title}</strong><small>{p.pattern}</small><Icon name="chevRight" size={14} />
          </Link>
        ))}
      </div>
      <footer className="hb-actions">
        {h.drill && <Link to={`/problems/${h.drill}`} className="btn btn-primary">{reading ? <><Icon name="book" size={14} />Read the drill</> : <><Icon name="target" size={14} />Drill a fresh problem</>}</Link>}
        {!reading && <button type="button" className="btn btn-ghost" onClick={() => nav(`/coach?q=${encodeURIComponent(`Help me stop making "${name}" mistakes. Explain the pattern and give me a checklist.`)}`)}><Icon name="spark" size={14} />Ask the coach</button>}
        <span className="muted small">{left} more clean solve{left === 1 ? '' : 's'} in this family beats it</span>
      </footer>
    </article>
  )
}

function Heatmap({ m }) {
  const max = Math.max(1, ...m.cells.flat())
  return (
    <section className="hb-heat">
      <h2 className="sec-h">Where your slips happen <small>mistake family × pattern</small></h2>
      <div className="hb-heat-wrap glass">
        <table>
          <thead><tr><th />{m.patterns.map((p) => <th key={p} scope="col"><span>{p}</span></th>)}</tr></thead>
          <tbody>
            {m.families.map((f, i) => (
              <tr key={f}>
                <th scope="row">{humanize(f)}</th>
                {m.cells[i].map((n, j) => (
                  <td key={j} title={`${humanize(f)} on ${m.patterns[j]}: ${n}`}>
                    {n > 0 && <span style={{ opacity: 0.25 + (0.75 * n) / max }}>{n}</span>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

/* The Habits tab of Review: mistake families across problems, a list and the selected one in detail. */
export function HabitsBody() {
  const screen = useScreen()
  const reading = screen === 'phone'
  const live = useLive(() => api.habits())
  const [pick, setPick] = useState(null)
  if (live.loading) return <Loading />
  const d = live.data || { habits: [], matrix: { families: [], patterns: [], cells: [] }, active: 0, beaten: 0 }
  const active = d.habits.filter((h) => !h.beaten)
  const beaten = d.habits.filter((h) => h.beaten)
  const key = (h) => h.family || h.tag
  const cur = active.find((h) => key(h) === pick) || active[0]
  const slips = d.habits.reduce((a, h) => a + h.count, 0)
  return (
    <>
      <div className="hb-intro">
        <p>Mistakes confirmed by running your code, grouped by kind across problems. <b>Three clean solves</b> in a family since the last slip beats it.</p>
        <div className="hb-counts"><span><b>{active.length}</b> active</span><span><b>{beaten.length}</b> beaten</span><span><b>{slips}</b> slips</span></div>
      </div>
      {d.habits.length === 0 && <div className="empty-state glass"><h3>Nothing yet</h3><p className="muted">When a hint confirms a mistake by running your code, it is remembered here, grouped with the same kind of slip on other problems.</p></div>}
      {active.length > 0 && (
        <div className="hb-split">
          <nav className="hb-list glass" aria-label="Habits">
            {active.map((h) => (
              <button key={key(h)} type="button" className={`hb-item ${cur && key(cur) === key(h) ? 'is-on' : ''}`} onClick={() => setPick(key(h))}>
                <span className="hb-item-n">{h.count}×</span>
                <span className="hb-item-main"><strong>{humanize(key(h))}</strong><small>last {ago(h.last_seen)} · {h.problems.length} problem{h.problems.length === 1 ? '' : 's'}</small></span>
                <Pips n={h.clean_since} />
              </button>
            ))}
          </nav>
          {cur && <HabitDetail key={key(cur)} h={cur} reading={reading} />}
        </div>
      )}
      {beaten.length > 0 && (
        <section className="hb-shelf">
          <h2 className="sec-h">Beaten</h2>
          <div className="row-gap">{beaten.map((h) => <span key={key(h)} className="hb-beaten"><Icon name="check" size={13} stroke={2.6} />{humanize(key(h))}</span>)}</div>
        </section>
      )}
      {!reading && d.matrix.families.length > 0 && <Heatmap m={d.matrix} />}
    </>
  )
}
