import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { runInBrowser } from './api'
import { Dots, Icon } from './ui'

/* ================================================================
   Python visualizer (Python Tutor style), in the browser: run the code on one input, then step through it.
   Left: the call stack, one frame per running function, with its variables. Right: the objects those variables
   point to (lists, dicts, sets, nodes), drawn once each, with arrows for every reference, so aliasing and node
   links are visible. The editor marks the line that runs next (blue) and the one that just ran (green).
   ================================================================ */

const EVENT = { call: 'Calling', line: 'Next', return: 'Returning from', exception: 'Exception in' }
const SPEEDS = [[0.5, '0.5×'], [1, '1×'], [2, '2×'], [4, '4×']]

const fmt = (v) => {
  if (v.t === 'None') return 'None'
  if (v.t === 'bool') return v.p ? 'True' : 'False'
  if (v.t === 'str') return JSON.stringify(v.p)
  if (v.t === 'more') return `<${v.p}>`
  return String(v.p)
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
/* A JSON result written the Python way. */
const py = (x) => (x === null ? 'None' : x === true ? 'True' : x === false ? 'False' : Array.isArray(x) ? `[${x.map(py).join(', ')}]`
  : typeof x === 'string' ? JSON.stringify(x) : typeof x === 'object' ? `{${Object.entries(x).map(([k, v]) => `${JSON.stringify(k)}: ${py(v)}`).join(', ')}}` : String(x))

function refsOf(o) {
  if (!o) return []
  const vals = o.items || (o.entries ? o.entries.flat() : o.fields ? o.fields.map(([, v]) => v) : [])
  return vals.filter((v) => v?.r).map((v) => v.r)
}

/* Objects in rows. Containers: each variable's reachable lists and dicts, depth first. Nodes (ListNode, TreeNode,
   graph Node) stay put for the whole run: a linked list is one row in the order its nodes first appeared, a tree
   is laid out level by level, so stepping only moves the arrows. */
const NODE = new Set(['ListNode', 'TreeNode', 'Node'])
const isNode = (o) => o?.k === 'obj' && NODE.has(o.cls)

function rowsOf(step, rank) {
  const { heap } = step
  const rows = []
  const seen = new Set()
  const emitted = new Set()
  const byRank = (a, b) => (rank[a] ?? 1e9) - (rank[b] ?? 1e9)
  const nodeGroup = (cls) => {
    if (emitted.has(cls)) return
    emitted.add(cls)
    const ids = Object.keys(heap).filter((id) => heap[id]?.cls === cls && isNode(heap[id])).sort(byRank)
    ids.forEach((id) => seen.add(id))
    if (cls === 'Node') {
      // graph: each node with its neighbour list right under it, so edges stay short; and one row per separate
      // graph (Clone Graph: the original on one row, the copy being built on the next)
      const below = {}
      ids.forEach((id) => {
        const ref = (heap[id].fields || []).map(([, v]) => v?.r).find((r) => r && heap[r] && !isNode(heap[r]) && !seen.has(r))
        if (ref) { below[id] = ref; seen.add(ref) }
      })
      const nbrs = (id) => [...(heap[id].fields || []).map(([, v]) => v?.r), ...(below[id] ? refsOf(heap[below[id]]) : [])]
        .filter((r) => r && isNode(heap[r]))
      const group = {}
      ids.forEach((id) => {
        if (id in group) return
        const stack = [id]
        group[id] = id
        while (stack.length) nbrs(stack.pop()).forEach((r) => { if (!(r in group)) { group[r] = id; stack.push(r) } })
      })
      ;[...new Set(ids.map((id) => group[id]))].forEach((g) => rows.push({ ids: ids.filter((id) => group[id] === g), below }))
      return
    }
    if (cls !== 'TreeNode') { rows.push({ ids }); return }
    const kids = (id) => (heap[id].fields || []).filter(([k, v]) => (k === 'left' || k === 'right') && v?.r && heap[v.r]).map(([, v]) => v.r)
    const side = (id, k) => { const v = (heap[id].fields || []).find(([f]) => f === k)?.[1]; return v?.r && heap[v.r] ? v.r : null }
    const pointed = new Set(ids.flatMap(kids))
    const roots = ids.filter((id) => !pointed.has(id))
    // in-order position = column: a left child always sits left of its parent, a right child right of it,
    // and two nodes on one level are at least two columns apart, so no box or edge crosses another
    const col = {}
    let n = 0
    const inorder = (id) => {
      if (!id || id in col) return
      col[id] = -1
      inorder(side(id, 'left'))
      col[id] = n++
      inorder(side(id, 'right'))
    }
    roots.forEach(inorder)
    const placed = new Set()
    let level = roots
    while (level.length) {
      const row = level.filter((id) => !placed.has(id))
      row.forEach((id) => placed.add(id))
      if (row.length) rows.push({ ids: row, col, n })
      level = row.flatMap(kids).filter((id) => !placed.has(id))
    }
    const rest = ids.filter((id) => !placed.has(id))
    if (rest.length) rows.push({ ids: rest })
  }
  const walk = (id, row) => {
    if (!id || seen.has(id) || !heap[id] || heap[id].k === 'fn') return  // functions are chips, not boxes
    if (isNode(heap[id])) { nodeGroup(heap[id].cls); return }
    seen.add(id)
    row.push(id)
    refsOf(heap[id]).forEach((r) => walk(r, row))
  }
  const start = (id) => {
    if (!id || seen.has(id) || !heap[id] || heap[id].k === 'fn') return
    if (isNode(heap[id])) { nodeGroup(heap[id].cls); return }
    const row = []
    walk(id, row)
    if (row.length) rows.push({ ids: row })
  }
  const roots = [...step.stack.flatMap((f) => f.vars.map(([, v]) => v)), step.ret].filter((v) => v?.r)
  roots.forEach((v) => start(v.r))
  Object.keys(heap).forEach((id) => start(id))
  return rows
}

function Val({ v, hot, heap }) {
  if (!v) return null
  if (v.r && heap && isNode(heap[v.r])) {
    const val = (heap[v.r].fields || []).find(([k]) => k === 'val')?.[1]
    return <span className={`vz-ref ${hot ? 'is-hot' : ''}`} data-ref={v.r}>{heap[v.r].cls}{val ? <b>{fmt(val)}</b> : null}</span>
  }
  if (v.r && heap && heap[v.r]?.k === 'fn') {  // a function (a nested helper like dfs): its name, no arrow
    return <span className="vz-ref is-fn">fn <b>{String(heap[v.r].cls || '').split('.').pop()}</b></span>
  }
  if (v.r) return <span className={`vz-ptr ${hot ? 'is-hot' : ''}`} data-ptr={v.r} aria-label="points to an object" />
  return <span className={`vz-prim t-${v.t}`}>{fmt(v)}</span>
}

function Obj({ id, o, prev, tags, focus, heap }) {
  const changed = (j, v) => prev && !same(prev.items?.[j] ?? prev.fields?.[j]?.[1] ?? prev.entries?.[j], v)
  const isNew = !prev
  const tagEl = tags?.length ? <span className="vz-tags">{tags.map((t) => <i key={t.n} className={t.hot ? 'is-hot' : ''}>{t.n}</i>)}</span> : null
  const head = <>{tagEl}<span className="vz-type">{o.cls}</span></>
  if (o.k === 'list' || o.k === 'tuple' || o.k === 'deque' || o.k === 'set') {
    return (
      <div className={`vz-obj vz-seq is-${o.k} ${isNew ? 'is-new' : ''} ${focus ? 'is-focus' : ''}`} data-obj={id}>
        {head}
        {o.items.length === 0 ? <div className="vz-empty" data-box>empty</div> : (
          <div className="vz-cells" data-box>
            {o.items.map((v, j) => (
              <div key={j} className={`vz-cell ${changed(j, v) ? 'is-changed' : ''}`}>
                {o.k !== 'set' && <small>{j}</small>}
                <Val v={v} heap={heap} />
              </div>
            ))}
            {o.more > 0 && <div className="vz-cell is-more"><small /> +{o.more}</div>}
          </div>
        )}
      </div>
    )
  }
  if (o.k === 'dict') {
    return (
      <div className={`vz-obj vz-dict ${isNew ? 'is-new' : ''} ${focus ? 'is-focus' : ''}`} data-obj={id}>
        {head}
        {o.entries.length === 0 ? <div className="vz-empty" data-box>empty</div> : (
          <table data-box><tbody>
            {o.entries.map(([k, v], j) => (
              <tr key={j} className={prev && !same(prev.entries?.find(([pk]) => same(pk, k))?.[1], v) ? 'is-changed' : ''}>
                <td><Val v={k} heap={heap} /></td><td><Val v={v} heap={heap} /></td>
              </tr>
            ))}
            {o.more > 0 && <tr><td colSpan={2} className="muted">+{o.more} more</td></tr>}
          </tbody></table>
        )}
      </div>
    )
  }
  if (o.k === 'obj') {
    const f = Object.fromEntries(o.fields)
    if (o.cls === 'ListNode' && 'val' in f) {
      return (
        <div className={`vz-obj vz-node is-list ${isNew ? 'is-new' : ''} ${focus ? 'is-focus' : ''}`} data-obj={id}>
          {head}
          <div className="vz-node-row" data-box>
            <span className={`vz-node-val ${prev && !same(prev.fields?.find(([k]) => k === 'val')?.[1], f.val) ? 'is-changed' : ''}`}><Val v={f.val} /></span>
            <span className={`vz-node-ptr ${prev && !same(prev.fields?.find(([k]) => k === 'next')?.[1], f.next) ? 'is-changed' : ''}`}><small>next</small><Val v={f.next} /></span>
          </div>
        </div>
      )
    }
    if (o.cls === 'TreeNode' && 'val' in f) {
      return (
        <div className={`vz-obj vz-node is-tree ${isNew ? 'is-new' : ''} ${focus ? 'is-focus' : ''}`} data-obj={id}>
          {head}
          <div className="vz-node-val is-top" data-box><Val v={f.val} /></div>
          <div className="vz-node-kids">
            <span className="vz-node-ptr"><small>left</small><Val v={f.left} /></span>
            <span className="vz-node-ptr"><small>right</small><Val v={f.right} /></span>
          </div>
        </div>
      )
    }
    return (
      <div className={`vz-obj vz-dict is-obj ${isNew ? 'is-new' : ''} ${focus ? 'is-focus' : ''}`} data-obj={id}>
        {head}
        <table data-box><tbody>
          {o.fields.map(([k, v], j) => <tr key={k} className={changed(j, v) ? 'is-changed' : ''}><td className="vz-field">{k}</td><td><Val v={v} /></td></tr>)}
        </tbody></table>
      </div>
    )
  }
  return <div className="vz-obj vz-other" data-obj={id}>{head}<code data-box>{o.k === 'fn' ? o.cls : o.repr}</code></div>
}

/* Arrows from every pointer dot to its object, measured from the DOM after each step renders. */
function useArrows(canvas, step, full) {
  const [paths, setPaths] = useState([])
  const [size, setSize] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const box = canvas.current
    if (!box) return
    const draw = () => {
      const b = box.getBoundingClientRect()
      const out = []
      box.querySelectorAll('[data-ptr]').forEach((el) => {
        const o = box.querySelector(`[data-obj="${el.dataset.ptr}"]`)
        if (!o) return
        const t = o.querySelector('[data-box]') || o
        const a = el.getBoundingClientRect()
        const c = t.getBoundingClientRect()
        const sx = a.left + a.width / 2 - b.left
        const sy = a.top + a.height / 2 - b.top
        const tx = c.left - b.left
        const ty = c.top - b.top + Math.min(20, c.height / 2)
        const top = c.top - b.top
        let d
        if (top > sy + 18) {
          // the target is lower down: come into the middle of its top edge, not through its neighbours
          const cx = c.left - b.left + c.width / 2
          if (Math.abs(cx - sx) < 120) d = `M${sx} ${sy} C${sx} ${sy + 34}, ${cx} ${top - 34}, ${cx} ${top - 2}`
          else d = `M${sx} ${sy} C${sx + Math.sign(cx - sx) * Math.max(30, Math.abs(cx - sx) / 2)} ${sy}, ${cx} ${top - 46}, ${cx} ${top - 2}`
        } else if (tx >= sx + 14) {
          const k = Math.max(28, (tx - sx) / 2)
          d = `M${sx} ${sy} C${sx + k} ${sy}, ${tx - k} ${ty}, ${tx - 2} ${ty}`
        } else if (Math.abs(c.top - a.top) < 70 && c.right - b.left > sx - 220) {
          // a near neighbour to the left (a reversed link): a short hop into the bottom of its box
          const cx = c.left - b.left + c.width / 2
          const bot = c.bottom - b.top
          d = `M${sx} ${sy} C${sx} ${bot + 30}, ${cx} ${bot + 30}, ${cx} ${bot + 2}`
        } else {
          // backwards (to the left): dip under both boxes, then come into the target's left edge
          const low = Math.max(sy, c.bottom - b.top) + 34
          d = `M${sx} ${sy} C${sx + 26} ${low}, ${tx - 46} ${low}, ${tx - 2} ${ty}`
        }
        out.push({ d, hot: el.classList.contains('is-hot'), to: el.dataset.ptr })
      })
      setPaths(out)
      setSize({ w: box.scrollWidth, h: box.scrollHeight })
    }
    draw()
    const ro = new ResizeObserver(draw)
    ro.observe(box)
    return () => ro.disconnect()
  }, [canvas, step, full])
  return { paths, size }
}

/* The code that ran, read-only, with the line that runs next (blue) and the one that just ran (green). */
function CodePane({ code, hl, next, prev }) {
  const ref = useRef(null)
  useEffect(() => {
    const box = ref.current
    const el = box?.querySelector('.is-next')
    if (!box || !el) return
    const t = el.offsetTop - box.clientHeight / 2 + el.offsetHeight / 2
    if (el.offsetTop < box.scrollTop + 40 || el.offsetTop > box.scrollTop + box.clientHeight - 60) box.scrollTo({ top: Math.max(0, t), behavior: 'smooth' })
  }, [next])
  return (
    <div className="vz-code" ref={ref}>
      {code.split('\n').map((l, k) => (
        <div key={k} className={`vz-ln ${k + 1 === next ? 'is-next' : ''} ${k + 1 === prev && prev !== next ? 'is-prev' : ''}`}>
          <span className="vz-lnno">{k + 1}</span>
          <code>{hl ? hl(l).map((t, j) => <span key={j} className={t.cls}>{t.t}</span>) : l}{l === '' && ' '}</code>
        </div>
      ))}
    </div>
  )
}

export default function Visualizer({ q, code, input, inputError, label, token, onLine, hl }) {
  const [run, setRun] = useState(null)
  const [i, setI] = useState(0)
  const [busy, setBusy] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [full, setFull] = useState(false)
  const [focus, setFocus] = useState(null)
  const [codeW, setCodeW] = useState(() => { try { return Number(localStorage.getItem('crucible.vzCodeW')) || null } catch { return null } })
  const saveW = (w) => { setCodeW(w); try { if (w) localStorage.setItem('crucible.vzCodeW', String(Math.round(w))); else localStorage.removeItem('crucible.vzCodeW') } catch { /* storage unavailable */ } }
  const codeBox = useRef(null)
  const clampCode = (w) => Math.max(240, Math.min(window.innerWidth - 480, w))
  const dragCode = (e) => {
    e.preventDefault()
    let x = e.clientX
    let w = codeBox.current?.offsetWidth || 400
    document.body.classList.add('is-resizing')
    const move = (ev) => { w = clampCode(w + ev.clientX - x); x = ev.clientX; setCodeW(w) }
    const up = () => { document.body.classList.remove('is-resizing'); saveW(w); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  const keyCode = (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault(); e.stopPropagation()
    saveW(clampCode((codeBox.current?.offsetWidth || 400) + (e.key === 'ArrowRight' ? 32 : -32)))
  }
  const canvas = useRef(null)
  const root = useRef(null)
  const inputKey = JSON.stringify(input ?? null)

  const go = async () => {
    if (!input || busy) return
    setBusy(true)
    setPlaying(false)
    try {
      const res = await runInBrowser({ kind: 'visualize', code, schema: q.schema, input })
      setRun({ code, inputKey, res })
      setI(0)
    } catch (e) {
      setRun({ code, inputKey, res: { steps: [], error: String(e.message || e) } })
    }
    setBusy(false)
    root.current?.focus({ preventScroll: true })
  }
  // a click on Visualize (token) runs it; so does opening the tab the first time
  useEffect(() => { if (input) go() }, [token]) // eslint-disable-line react-hooks/exhaustive-deps

  const steps = run?.res?.steps || []
  const step = steps[i]
  const last = steps.length - 1
  const prev = steps[i - 1]

  useEffect(() => { onLine?.(step ? { next: step.line, prev: prev?.line } : null) }, [step, prev]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onLine?.(null), []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!playing) return
    if (i >= last) { setPlaying(false); return }
    const t = setTimeout(() => setI((n) => Math.min(last, n + 1)), 700 / speed)
    return () => clearTimeout(t)
  }, [playing, i, last, speed])

  const rank = useMemo(() => {
    const r = {}
    let n = 0
    for (const st of steps) for (const id of Object.keys(st.heap)) if (!(id in r)) r[id] = n++
    return r
  }, [steps])
  const rows = useMemo(() => (step ? rowsOf(step, rank) : []), [step, rank])
  const { paths, size } = useArrows(canvas, step, full)
  useEffect(() => {
    if (!full) return
    const esc = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setFull(false) } }
    window.addEventListener('keydown', esc, true)
    setTimeout(() => root.current?.focus({ preventScroll: true }), 0)
    return () => window.removeEventListener('keydown', esc, true)
  }, [full])
  const hover = (e) => {
    const t = e.target.closest?.('[data-ref]')?.dataset.ref || e.target.closest?.('[data-ptr]')?.dataset.ptr || e.target.closest?.('[data-obj]')?.dataset.obj || null
    if (t !== focus) setFocus(t)
  }
  const stale = run && (run.code !== code || run.inputKey !== inputKey)
  const key = (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return
    if (e.key === 'ArrowRight') { e.preventDefault(); setI((n) => Math.min(last, n + 1)) }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); setI((n) => Math.max(0, n - 1)) }
    else if (e.key === ' ') { e.preventDefault(); setPlaying((p) => !p) }
    else if (e.key === 'f' || e.key === 'F') { e.preventDefault(); setFull((v) => !v) }
  }
  const printed = run?.res?.stdout ? run.res.stdout.slice(0, i >= last ? undefined : steps[i + 1]?.out ?? step?.out) : ''
  const prevVars = (fi) => {
    const pf = prev?.stack?.[fi]
    return pf && pf.fn === step.stack[fi].fn ? Object.fromEntries(pf.vars) : null
  }
  // variables of the running function that point at nodes: written on the node, not drawn as arrows
  const tags = {}
  if (step) {
    const fi = step.stack.length - 1
    const pv = fi >= 0 ? prevVars(fi) : null
    step.stack[fi]?.vars.forEach(([n, v]) => {
      if (v?.r && isNode(step.heap[v.r])) (tags[v.r] ||= []).push({ n, hot: !!pv && (!(n in pv) || !same(pv[n], v)) })
    })
  }

  const body = (
    <div className={`vz ${full ? 'is-full' : ''}`} ref={root} tabIndex={-1} onKeyDown={key}>
      <div className="vz-bar">
        <div className="vz-ctrls" role="group" aria-label="Step controls">
          <button className="icon-btn" aria-label="First step" disabled={!step || i === 0} onClick={() => setI(0)}><Icon name="chevLeft" size={13} /><Icon name="chevLeft" size={13} /></button>
          <button className="icon-btn" aria-label="Previous step (Left arrow)" disabled={!step || i === 0} onClick={() => setI(i - 1)}><Icon name="chevLeft" size={15} /></button>
          <button className="btn btn-sm btn-primary vz-play" disabled={!step || i >= last} onClick={() => setPlaying((p) => !p)}>
            {playing ? <><span className="vz-pause" />Pause</> : <><Icon name="play" size={11} fill />Play</>}
          </button>
          <button className="icon-btn" aria-label="Next step (Right arrow)" disabled={!step || i >= last} onClick={() => setI(i + 1)}><Icon name="chevRight" size={15} /></button>
          <button className="icon-btn" aria-label="Last step" disabled={!step || i >= last} onClick={() => setI(last)}><Icon name="chevRight" size={13} /><Icon name="chevRight" size={13} /></button>
        </div>
        <input type="range" className="vz-range" min={0} max={Math.max(0, last)} value={i} disabled={!step} aria-label="Step"
          onChange={(e) => { setPlaying(false); setI(Number(e.target.value)) }} />
        <span className="vz-pos">{step ? <>Step <b>{i + 1}</b> of {steps.length}{run.res.truncated ? '+' : ''}</> : '—'}</span>
        <select className="vz-speed" value={speed} onChange={(e) => setSpeed(Number(e.target.value))} aria-label="Play speed">
          {SPEEDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <button className="btn btn-sm btn-ghost" onClick={go} disabled={busy || !input}>{busy ? <Dots /> : <><Icon name="replay" size={13} />{run ? 'Re-run' : 'Run'}</>}</button>
        {!full && <button className="btn btn-sm btn-ghost vz-fullbtn" onClick={() => setFull(true)} title="Full screen with your code (F)"><Icon name="maximize" size={13} />Full screen</button>}
      </div>

      <div className="vz-sub">
        <span className="vz-on">On {label}</span>
        {step && <span className={`vz-event is-${step.event}`}>{EVENT[step.event]} {step.event === 'line' ? <>line <b>{step.line}</b> in <code>{step.fn}</code></> : <code>{step.fn}</code>}</span>}
        {stale && <span className="vz-stale"><Icon name="alert" size={13} />Your code or input changed since this run.<button className="link-btn" onClick={go}>Re-run</button></span>}
        <span className="vz-legend"><i className="is-next" />runs next<i className="is-prev" />just ran</span>
      </div>

      {inputError && <p className="vz-msg is-bad">{inputError}</p>}
      {!run && !inputError && (busy ? <div className="vz-msg"><Dots /> Running your code step by step…</div>
        : <div className="vz-msg">Press <b>Run</b> to step through your code on {label}.</div>)}
      {run && steps.length === 0 && <p className="vz-msg is-bad">{run.res.error || 'Nothing ran. Does the class define the method this problem calls?'}</p>}

      {step && (
        <div className="vz-scroll">
          <div className="vz-canvas" ref={canvas} onMouseOver={hover} onMouseLeave={() => setFocus(null)}>
            <section className="vz-frames" aria-label="Frames">
              <h4>Frames</h4>
              {step.stack.map((f, fi) => {
                const pv = prevVars(fi)
                const top = fi === step.stack.length - 1
                return (
                  <div key={fi} className={`vz-frame ${top ? 'is-top' : ''}`}>
                    <header><code>{f.fn}</code>{!top && <small>waiting at line {f.line}</small>}</header>
                    {f.vars.length === 0 && <p className="vz-empty">no variables yet</p>}
                    <table><tbody>
                      {f.vars.map(([n, v]) => {
                        const isNew = pv && !(n in pv)
                        const changed = pv && n in pv && !same(pv[n], v)
                        return (
                          <tr key={n} className={isNew || changed ? 'is-changed' : ''}>
                            <td className="vz-name">{n}</td><td><Val v={v} hot={isNew || changed} heap={step.heap} /></td>
                          </tr>
                        )
                      })}
                      {top && step.event === 'return' && step.ret && (
                        <tr className="is-ret"><td className="vz-name">Return value</td><td><Val v={step.ret} hot heap={step.heap} /></td></tr>
                      )}
                    </tbody></table>
                  </div>
                )
              })}
              {step.exc && <div className="vz-exc"><Icon name="alert" size={14} />{step.exc}</div>}
            </section>
            <section className="vz-heap" aria-label="Objects">
              <h4>Objects</h4>
              {rows.length === 0 && <p className="vz-empty">Lists, dicts, sets and nodes appear here when a variable points to one.</p>}
              {rows.map((row, ri) => row.col ? (
                <div key={ri} className="vz-row is-tree" style={{ gridTemplateColumns: `repeat(${row.n}, var(--vz-col))` }}>
                  {row.ids.map((id) => <div key={id} className="vz-slot" style={{ gridColumn: row.col[id] + 1 }}><Obj id={id} o={step.heap[id]} prev={prev?.heap?.[id]} tags={tags[id]} focus={focus === id} heap={step.heap} /></div>)}
                </div>
              ) : (
                <div key={ri} className={`vz-row ${row.below ? 'is-graph' : ''}`}>
                  {row.ids.map((id) => row.below ? (
                    <div key={id} className="vz-stack">
                      <Obj id={id} o={step.heap[id]} prev={prev?.heap?.[id]} tags={tags[id]} focus={focus === id} heap={step.heap} />
                      {row.below[id] && <Obj id={row.below[id]} o={step.heap[row.below[id]]} prev={prev?.heap?.[row.below[id]]} heap={step.heap} />}
                    </div>
                  ) : <Obj key={id} id={id} o={step.heap[id]} prev={prev?.heap?.[id]} tags={tags[id]} focus={focus === id} heap={step.heap} />)}
                </div>
              ))}
            </section>
            <svg className={`vz-arrows ${focus ? 'has-focus' : ''}`} width={size.w} height={size.h} aria-hidden="true">
              <defs>
                <marker id="vz-head" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L8 4L0 8z" style={{ fill: "var(--muted)" }} /></marker>
                <marker id="vz-head-hot" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L8 4L0 8z" style={{ fill: "var(--blue)" }} /></marker>
              </defs>
              {paths.map((p, k) => <path key={k} d={p.d} className={`${p.hot ? 'is-hot' : ''} ${focus && p.to === focus ? 'is-focus' : ''}`} markerEnd={`url(#${p.hot ? 'vz-head-hot' : 'vz-head'})`} />)}
            </svg>
          </div>
        </div>
      )}

      {run && (printed || (i >= last && (run.res.error || 'result' in run.res))) && (
        <div className="vz-foot">
          {printed && <div className="vz-out"><span>Printed</span><pre>{printed}</pre></div>}
          {i >= last && run.res.error && <div className="vz-final is-bad"><Icon name="alert" size={14} />{run.res.error}</div>}
          {i >= last && !run.res.error && 'result' in run.res && <div className="vz-final"><span>Returned</span><code>{py(run.res.result)}</code></div>}
        </div>
      )}
    </div>
  )

  if (!full) return body
  const ran = run?.code ?? code
  return (
    <>
      <div className="vz-msg">Showing full screen. <button className="link-btn" onClick={() => setFull(false)}>Back here</button></div>
      {createPortal(
        <div className="vz-full" role="dialog" aria-modal="true" aria-label="Visualizer, full screen"
          style={codeW ? { gridTemplateColumns: `${codeW}px minmax(0, 1fr)` } : undefined}>
          <header className="vz-full-head">
            <span className="vz-full-ic"><Icon name="eye" size={16} /></span>
            <div><strong>{q.title}</strong><small>Step through your code · ← → to step · Space to play · F or Esc to leave</small></div>
            <button className="btn btn-sm btn-ghost" onClick={() => setFull(false)}><Icon name="close" size={14} />Exit full screen</button>
          </header>
          <section className="vz-full-code" aria-label="Your code" ref={codeBox}>
            <div className="vz-full-split" role="separator" aria-orientation="vertical" aria-label="Resize the code panel" tabIndex={0}
              title="Drag to resize · double-click to reset" onPointerDown={dragCode} onDoubleClick={() => saveW(null)} onKeyDown={keyCode} />
            <div className="vz-full-tab"><i className="py" />solution.py{stale && <span className="vz-stale-dot" title="Changed since this run" />}</div>
            <CodePane code={ran} hl={hl} next={step?.line} prev={prev?.line} />
          </section>
          <section className="vz-full-main">{body}</section>
        </div>, document.body)}
    </>
  )
}