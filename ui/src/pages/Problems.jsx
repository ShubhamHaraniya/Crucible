import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { api } from '../api'
import { PROBLEMS } from '../data'
import { Bar, Diff, Dots, Icon, Loading, PatChip, StatusIcon, ago, useLive, useScreen, useUser } from '../ui'

/* ================================================================
   Problems (Studio Path): filters | a dense sortable table | a preview of the selected row.
   Keyboard: J/K or arrows move, Enter opens, / searches. A Patterns toggle shows one card per pattern.
   Monitor: three panes. Laptop and compact: the preview slides over the table. Phone: a plain list.
   ================================================================ */

const VIEWS = [['all', 'All'], ['todo', 'Not started'], ['attempted', 'Unfinished'], ['review', 'Review due'], ['solved', 'Solved']]
const DIFF_ORDER = { Easy: 0, Medium: 1, Hard: 2 }
const COLS = [['position', '#'], ['title', 'Problem'], ['pattern', 'Pattern'], ['difficulty', 'Difficulty'], ['attempts', 'Tries'], ['last', 'Last try']]

const demoRows = () => PROBLEMS.map((p) => ({ slug: p.slug, title: p.title, pattern: p.pattern, difficulty: p.difficulty, position: p.id,
  in_nc75: p.nc75, published: true, status: p.status, attempts: p.status === 'todo' ? 0 : 1, hints_used: p.hints || 0, last_attempt_at: null }))

const cache = new Map()
function Preview({ row, onClose, overlay }) {
  const [q, setQ] = useState(cache.get(row.slug) || null)
  const [hist, setHist] = useState(null)
  useEffect(() => {
    let live = true
    setHist(null)
    if (!cache.has(row.slug) && row.published) api.question(row.slug).then((d) => { cache.set(row.slug, d); if (live) setQ(d) }).catch(() => {})
    else setQ(cache.get(row.slug) || null)
    if (row.attempts) api.attempts(row.slug).then((a) => live && setHist(a)).catch(() => live && setHist([]))
    return () => { live = false }
  }, [row.slug, row.published, row.attempts])
  return (
    <aside className={`pv ${overlay ? 'is-over' : ''}`} aria-label={`Preview: ${row.title}`}>
      <header className="pv-head">
        <div className="row-gap"><StatusIcon status={row.status} /><Diff d={row.difficulty} /><PatChip pattern={row.pattern} /></div>
        <button className="icon-btn" aria-label="Close preview" onClick={onClose}><Icon name="close" size={15} /></button>
      </header>
      <h2 className="pv-title">{row.title}</h2>
      {!row.published ? <p className="muted">This problem's pack is still being written and verified.</p> : !q ? <Dots /> : (
        <>
          <p className="pv-sum">{q.summary}</p>
          {q.examples?.[0] && (
            <pre className="pv-ex"><b>Example</b>{'\n'}{Object.entries(q.examples[0].input).map(([k, v]) => `${k} = ${JSON.stringify(v)}`).join(', ')}{'\n'}→ {JSON.stringify(q.examples[0].output)}</pre>
          )}
          {q.constraints?.length > 0 && <ul className="pv-cons">{q.constraints.slice(0, 4).map((c) => <li key={c}><code>{c}</code></li>)}</ul>}
        </>
      )}
      <div className="pv-actions">
        {row.published && <Link to={`/problems/${row.slug}`} className="btn btn-primary"><Icon name="play" size={12} fill />{row.status === 'todo' ? 'Start' : row.status === 'solved' ? 'Solve again' : 'Continue'}<kbd>↵</kbd></Link>}
        {row.published && <Link to={`/notes/${row.slug}`} className="btn btn-ghost"><Icon name="book" size={14} />Notes</Link>}
      </div>
      {row.attempts > 0 && (
        <section className="pv-hist">
          <h3 className="sec-h">Your history</h3>
          {!hist ? <Dots /> : hist.slice(0, 5).map((a) => (
            <div key={a.id} className="pv-att">
              <span className={a.verdict === 'accepted' ? 'v-ok' : 'v-bad'}>{a.verdict === 'accepted' ? 'Accepted' : a.verdict.replace('_', ' ')}</span>
              <span className="muted small">{a.passed}/{a.total}{a.hint_level ? ` · ${a.hint_level} hint${a.hint_level > 1 ? 's' : ''}` : ''}</span>
              <span className="muted small">{ago(a.created_at)}</span>
            </div>
          ))}
        </section>
      )}
    </aside>
  )
}

function PatternGrid({ rows, onPick }) {
  const groups = [...new Set(rows.map((r) => r.pattern))].map((p) => ({ p, items: rows.filter((r) => r.pattern === p) }))
  return (
    <div className="pgrid">
      {groups.map(({ p, items }) => {
        const solved = items.filter((r) => r.status === 'solved').length
        return (
          <section key={p} className="pcard glass">
            <header><button className="pcard-name" onClick={() => onPick(p)}>{p}</button><span className="mono small muted">{solved}/{items.length}</span></header>
            <Bar value={items.length ? solved / items.length : 0} />
            <div className="pchips">
              {items.map((r) => (
                <Link key={r.slug} to={r.published ? `/problems/${r.slug}` : '#'} className={`pchip is-${r.status} ${r.published ? '' : 'is-off'}`} title={`${r.title} · ${r.difficulty}`}>
                  {r.title}
                </Link>
              ))}
            </div>
          </section>
        )
      })}
    </div>
  )
}

export default function Problems() {
  const screen = useScreen()
  const nav = useNavigate()
  const [params, setParams] = useSearchParams()
  const list = params.get('list') === 'nc150' ? 'nc150' : params.get('list') === 'nc75' ? 'nc75' : null
  const pattern = params.get('pattern') || ''
  const view = params.get('status') || 'all'
  const layout = params.get('view') === 'patterns' ? 'patterns' : 'table'
  const [q, setQ] = useState(() => params.get('q') || '')
  const [diffs, setDiffs] = useState(() => new Set(params.get('difficulty') ? [params.get('difficulty')] : []))
  const [sort, setSort] = useState(['position', 1])
  const [sel, setSel] = useState(-1)
  const search = useRef(null)
  const { user } = useUser()
  const review = useLive(() => api.review().catch(() => ({ due: [] })))
  const track = list || user.track || 'nc150'
  const rowsLive = useLive(() => api.questions(track), [track])
  const due = useMemo(() => new Set((review.data?.due || []).map((x) => x.slug)), [review.data])
  const all = rowsLive.data || (rowsLive.live ? [] : demoRows())

  const set = (k, v) => {
    const n = new URLSearchParams(params)
    if (!v || v === 'all' || v === 'table') n.delete(k)
    else n.set(k, v)
    setParams(n, { replace: true })
    setSel(-1)
  }
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase()
    const out = all.filter((r) => (!t || `${r.title} ${r.pattern}`.toLowerCase().includes(t))
      && (!diffs.size || diffs.has(r.difficulty)) && (!pattern || r.pattern === pattern)
      && (view === 'all' || (view === 'review' ? due.has(r.slug) : r.status === view)))
    const [k, dir] = sort
    const val = (r) => (k === 'difficulty' ? DIFF_ORDER[r.difficulty] : k === 'last' ? (r.last_attempt_at || '') : r[k] ?? '')
    return out.sort((a, b) => (val(a) > val(b) ? dir : val(a) < val(b) ? -dir : a.position - b.position))
  }, [all, q, diffs, pattern, view, sort, due])

  useEffect(() => {
    if (screen === 'phone' || layout !== 'table') return undefined
    const onKey = (e) => {
      const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')
      if (e.key === '/' && !typing) { e.preventDefault(); search.current?.focus(); return }
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === 'j' || e.key === 'ArrowDown') { e.preventDefault(); setSel((i) => Math.min(i + 1, rows.length - 1)) }
      else if (e.key === 'k' || e.key === 'ArrowUp') { e.preventDefault(); setSel((i) => Math.max(i - 1, 0)) }
      else if (e.key === 'Enter' && rows[sel]?.published) nav(`/problems/${rows[sel].slug}`)
      else if (e.key === 'Escape') setSel(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [rows, sel, nav, screen, layout])
  useEffect(() => { document.querySelector('.ptab tr.is-sel')?.scrollIntoView({ block: 'nearest' }) }, [sel])

  if (rowsLive.loading) return <Loading />
  const counts = { solved: all.filter((r) => r.status === 'solved').length, total: all.length }
  const patterns = [...new Set(all.map((r) => r.pattern))]
  const selRow = rows[sel]
  const toggleDiff = (d) => setDiffs((s) => { const n = new Set(s); n.has(d) ? n.delete(d) : n.add(d); return n })
  const sortBy = (k) => setSort(([sk, dir]) => [k, sk === k ? -dir : 1])

  if (screen === 'phone') {
    return (
      <div className="page probs-phone">
        <h1 className="reading-h1">NeetCode {track.slice(2)}</h1>
        <p className="muted small">{counts.solved} of {counts.total} solved</p>
        <label className="search"><Icon name="search" size={15} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search problems" /></label>
        {patterns.map((p) => {
          const items = rows.filter((r) => r.pattern === p)
          return items.length > 0 && (
            <section key={p} className="pp-group">
              <h2 className="sec-h">{p}</h2>
              {items.map((r) => (
                <Link key={r.slug} to={`/problems/${r.slug}`} className="pp-row"><StatusIcon status={r.status} /><span>{r.title}</span><Diff d={r.difficulty} /></Link>
              ))}
            </section>
          )
        })}
      </div>
    )
  }

  const overlay = screen !== 'monitor'
  const pct = counts.total ? Math.round((counts.solved / counts.total) * 100) : 0
  // grouped by pattern while the list is in NeetCode order; any other sort shows one flat list
  const grouped = sort[0] === 'position' && !pattern
  const nextUp = all.find((r) => r.published && r.status === 'attempted') || all.find((r) => r.published && r.status === 'todo')
  const statOf = (p) => { const it = all.filter((r) => r.pattern === p); return [it.filter((r) => r.status === 'solved').length, it.length] }
  const row = (r, i) => (
    <tr key={r.slug} className={`${i === sel ? 'is-sel' : ''} ${r.published ? '' : 'is-off'}`} onClick={() => setSel(i)}
      onDoubleClick={() => r.published && nav(`/problems/${r.slug}`)}>
      <td className="pt-st"><StatusIcon status={r.status} /></td>
      <td className="pt-n">{String(r.position).padStart(3, '0')}</td>
      <td className="ptitle">
        {r.published ? <Link to={`/problems/${r.slug}`} onClick={(e) => e.stopPropagation()}>{r.title}</Link> : <span>{r.title}</span>}
        {due.has(r.slug) && <span className="tag-due">review</span>}
        {!r.published && <span className="tag-75">soon</span>}
        {!grouped && <small className="pt-pat">{r.pattern}</small>}
      </td>
      <td><span className={`pt-diff is-${r.difficulty.toLowerCase()}`}>{r.difficulty}</span></td>
      <td className="pt-tries">{r.attempts ? <>{r.attempts}{r.hints_used > 0 && <span className="phints" title="Hints used"><Icon name="bulb" size={12} />{r.hints_used}</span>}</> : <span className="pt-none">–</span>}</td>
      <td className="pt-last">{r.last_attempt_at ? ago(r.last_attempt_at) : <span className="pt-none">–</span>}</td>
      <td className="pt-go">
        {r.published && <Link to={`/problems/${r.slug}`} className="pt-solve" onClick={(e) => e.stopPropagation()} tabIndex={-1}>
          {r.status === 'solved' ? 'Again' : r.status === 'attempted' ? 'Continue' : 'Solve'}<Icon name="arrow" size={13} /></Link>}
      </td>
    </tr>
  )
  const body = []
  if (grouped) {
    let cur = null
    rows.forEach((r, i) => {
      if (r.pattern !== cur) {
        cur = r.pattern
        const [s_, t_] = statOf(cur)
        body.push(
          <tr key={`g-${cur}`} className="pt-group" id={`pat-${cur.replace(/\W+/g, '-')}`}>
            <td colSpan={7}>
              <div className="pt-group-h">
                <button type="button" onClick={() => set('pattern', cur)} title={`Show only ${cur}`}>{cur}</button>
                <i className="t3-meter"><b style={{ width: `${t_ ? (s_ / t_) * 100 : 0}%` }} /></i>
                <small>{s_} of {t_} solved</small>
              </div>
            </td>
          </tr>,
        )
      }
      body.push(row(r, i))
    })
  } else rows.forEach((r, i) => body.push(row(r, i)))

  return (
    <div className={`probs p2 is-${screen} ${selRow && !overlay ? 'has-pv' : ''}`}>
      <aside className="pf p2-rail">
        <span className="pf-label">Patterns</span>
        <div className="pf-pats">
          <button className={!pattern ? 'is-on' : ''} onClick={() => set('pattern', '')}><span>All patterns</span><small>{counts.solved}/{counts.total}</small></button>
          {patterns.map((p) => {
            const [s_, t_] = statOf(p)
            return (
              <button key={p} className={`${pattern === p ? 'is-on' : ''} ${s_ === t_ && t_ ? 'is-done' : ''}`} onClick={() => set('pattern', pattern === p ? '' : p)}>
                <span>{p}{s_ === t_ && t_ > 0 && <Icon name="check" size={12} stroke={2.6} />}</span><small>{s_}/{t_}</small>
                <i className="t3-meter"><b style={{ width: `${t_ ? (s_ / t_) * 100 : 0}%` }} /></i>
              </button>
            )
          })}
        </div>
      </aside>

      <section className="pmain">
        <header className="p2-head">
          <div className="p2-title">
            <h1>Problems</h1>
            <p>{pattern ? <>Showing <b>{pattern}</b> · <button type="button" className="link-btn" onClick={() => set('pattern', '')}>show all</button></> : `Every problem in NeetCode ${track.slice(2)}, in order, by pattern`}</p>
          </div>
          <div className="p2-side">
            <div className="seg p2-track">
              <button className={track === 'nc75' ? 'is-on' : ''} onClick={() => set('list', 'nc75')}>NeetCode 75</button>
              <button className={track === 'nc150' ? 'is-on' : ''} onClick={() => set('list', 'nc150')}>NeetCode 150</button>
            </div>
            <div className="p2-prog" title={`${counts.solved} of ${counts.total} solved`}>
              <span><b>{counts.solved}</b>/{counts.total} solved</span>
              <i className="t3-meter"><b style={{ width: `${pct}%` }} /></i>
            </div>
            {nextUp && <Link to={`/problems/${nextUp.slug}`} className="btn btn-primary p2-next" title={nextUp.title}><Icon name="play" size={11} fill />{nextUp.status === 'attempted' ? 'Continue' : 'Start next'}</Link>}
          </div>
        </header>

        <div className="pbar p2-bar">
          <label className="search pbar-search">
            <Icon name="search" size={15} />
            <input ref={search} value={q} onChange={(e) => { setQ(e.target.value); setSel(-1) }} placeholder="Search problems or patterns" aria-label="Search problems" />
            <kbd>/</kbd>
          </label>
          <div className="chipset">
            {VIEWS.map(([k, l]) => (
              <button key={k} className={view === k ? 'is-on' : ''} onClick={() => set('status', k)}>
                {l}{k === 'review' && due.size > 0 && <b className="chip-n">{due.size}</b>}
              </button>
            ))}
          </div>
          <div className="p2-diffs" role="group" aria-label="Difficulty">
            {['Easy', 'Medium', 'Hard'].map((d) => (
              <button key={d} type="button" aria-pressed={diffs.has(d)} className={`is-${d.toLowerCase()} ${diffs.has(d) ? 'is-on' : ''}`} onClick={() => { toggleDiff(d); setSel(-1) }}><i />{d}</button>
            ))}
          </div>
          <div className="seg pbar-view">
            <button className={layout === 'table' ? 'is-on' : ''} onClick={() => set('view', 'table')} aria-label="List"><Icon name="list" size={15} /></button>
            <button className={layout === 'patterns' ? 'is-on' : ''} onClick={() => set('view', 'patterns')} aria-label="Pattern cards"><Icon name="grid" size={15} /></button>
          </div>
        </div>

        {layout === 'patterns' ? <PatternGrid rows={rows} onPick={(p) => { set('pattern', p); set('view', 'table') }} /> : (
          <div className="ptab-wrap glass p2-tab">
            {rows.length === 0 ? <div className="empty-state"><h3>No problems match</h3><p className="muted">Clear a filter or the search.</p></div> : (
              <table className="ptab">
                <colgroup><col className="c-st" /><col className="c-n" /><col /><col className="c-d" /><col className="c-t" /><col className="c-l" /><col className="c-go" /></colgroup>
                <thead>
                  <tr>
                    <th aria-label="Status" />
                    {COLS.filter(([k]) => k !== 'pattern').map(([k, l]) => (
                      <th key={k} aria-sort={sort[0] === k ? (sort[1] > 0 ? 'ascending' : 'descending') : 'none'}>
                        <button onClick={() => sortBy(k)}>{l}{sort[0] === k && <Icon name={sort[1] > 0 ? 'chevUp' : 'chevDown'} size={12} />}</button>
                      </th>
                    ))}
                    <th aria-label="Open" />
                  </tr>
                </thead>
                <tbody>{body}</tbody>
              </table>
            )}
          </div>
        )}
        <p className="pkeys muted small">J / K to move · Enter to open · / to search · sort by # to group by pattern</p>
      </section>

      {selRow && layout === 'table' && (
        overlay
          ? <div className="pv-scrim" onMouseDown={() => setSel(-1)}><div onMouseDown={(e) => e.stopPropagation()}><Preview row={selRow} overlay onClose={() => setSel(-1)} /></div></div>
          : <Preview row={selRow} onClose={() => setSel(-1)} />
      )}
    </div>
  )
}
