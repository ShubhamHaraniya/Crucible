import { Suspense, lazy, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { HERO_SLUG, NOTES, findProblem, lcUrl } from '../data'
import { api, drive, providerName, readChoice, runInBrowser, userKey, warmRunner } from '../api'
import { ChatPanel, useLatestThread } from './Coach'
const CodeEditor = lazy(() => import('../CodeEditor'))
const Visualizer = lazy(() => import('../Visualizer'))
import { Diff, Dots, Icon, SolutionView, Ink, InkCircle, ReadingNote, editorPrefs, isKey, keyLabel, usePaletteActions, useShell, useShortcuts, useUser } from '../ui'

/* ================================================================
   Workspace — Studio Path IDE (live): problem panel (Understand, Description, Submissions), the editor with tests
   below, a result pane after a run and the AI pane on request. Monitor: result and AI side by side; laptop: one
   at a time; compact: they slide over the editor; phone: a read-only view with Send to laptop.
   The scripted hero demo (DemoWorkspace) still runs when there is no backend.
   ================================================================ */

const BUGGY = `class Solution:
    def lengthOfLongestSubstring(self, s: str) -> int:
        last = {}
        left = best = 0
        for right, c in enumerate(s):
            if c in last:
                left = last[c] + 1
            last[c] = right
            best = max(best, right - left + 1)
        return best`
const STARTER = (title) => `class Solution:
    def solve(self, *args):
        # ${title}
        # Write your attempt, then press Run.
        pass`
const BUG_LINE = 6
const HINT =
  'On "abba", follow left when you reach the last "a". It jumps from 2 back to 1, so the window "bba" holds a duplicate. Can the left edge of a sliding window ever move backward?'
const STEPS = [
  { id: 'run_tests', label: 'run_tests', sub: '6 curated tests in your browser', tag: 'browser' },
  { id: 'hunt', label: 'hunt_shrink', sub: 'fuzzing against the reference oracle', tag: 'browser' },
  { id: 'trace', label: 'trace', sub: 'settrace on the minimal input', tag: 'browser' },
  { id: 'diagnose', label: 'diagnose', sub: 'invariant proposed, validated in sandbox', tag: 'llm' },
  { id: 'retrieve', label: 'retrieve', sub: 'notes + your past mistakes', tag: 'rag' },
]

const CANCEL = Symbol('cancel')
const sleep = (ms, tok) => new Promise((res, rej) => setTimeout(() => (tok.cancelled ? rej(CANCEL) : res()), ms))
const jitter = (a, b) => a + Math.random() * (b - a)
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/* ---------- python highlighter ---------- */
const KW = new Set(['class', 'def', 'for', 'in', 'if', 'else', 'elif', 'return', 'while', 'not', 'and', 'or', 'None', 'True', 'False', 'is', 'lambda', 'pass', 'break', 'continue', 'import', 'from', 'as', 'with', 'try', 'except', 'yield'])
const BI = new Set(['max', 'min', 'len', 'range', 'enumerate', 'int', 'str', 'dict', 'set', 'list', 'print', 'sorted', 'sum', 'abs', 'zip'])
export function highlight(line) {
  const out = []
  const re = /(#.*$)|("[^"]*"?|'[^']*'?)|(\b\d+\b)|([A-Za-z_]\w*)|(\s+)|(->|[^\sA-Za-z_\d])/g
  let m
  let prev = ''
  while ((m = re.exec(line))) {
    const t = m[0]
    let cls = ''
    if (m[1]) cls = 'tk-com'
    else if (m[2]) cls = 'tk-str'
    else if (m[3]) cls = 'tk-num'
    else if (m[4]) {
      if (KW.has(t)) cls = 'tk-kw'
      else if (prev === 'def' || prev === 'class') cls = 'tk-fn'
      else if (BI.has(t)) cls = 'tk-bi'
      else if (t === 'self') cls = 'tk-self'
      else if (/^[A-Z]/.test(t)) cls = 'tk-type'
      prev = t
    } else if (m[6]) cls = 'tk-op'
    out.push({ t, cls })
  }
  return out
}

/* ---------- editor ---------- */
function Editor({ text, caret, bugLine, fixed, typing, editable, onEdit, onTakeOver }) {
  const lines = text.split('\n')
  let rest = caret
  let cl = 0
  while (cl < lines.length - 1 && rest > lines[cl].length) {
    rest -= lines[cl].length + 1
    cl++
  }
  const bodyRef = useRef(null)
  const taRef = useRef(null)

  useEffect(() => {
    if (editable) return
    const body = bodyRef.current
    const el = body?.querySelector('.caret')
    if (!el) return
    const b = body.getBoundingClientRect()
    const c = el.getBoundingClientRect()
    if (c.bottom > b.bottom - 8) body.scrollTop += c.bottom - b.bottom + 8
    else if (c.top < b.top + 8) body.scrollTop -= b.top + 8 - c.top
    const absX = c.right - b.left + body.scrollLeft
    if (absX < body.clientWidth - 24) body.scrollLeft = 0
    else if (c.right > b.right - 24) body.scrollLeft += c.right - b.right + 24
  }, [caret, editable])

  // focus the textarea when the user takes over (after the click's own focus handling)
  useEffect(() => {
    if (!editable) return
    const t = setTimeout(() => {
      const ta = taRef.current
      if (!ta || document.activeElement === ta) return
      ta.focus({ preventScroll: true })
      ta.setSelectionRange(caret, caret)
    }, 0)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editable])

  const onKeyDown = (e) => {
    if (e.key === 'Tab') {
      e.preventDefault()
      const ta = e.currentTarget
      const s = ta.selectionStart
      const n = editorPrefs().tab
      const v = ta.value.slice(0, s) + ' '.repeat(n) + ta.value.slice(ta.selectionEnd)
      onEdit(v, s + n)
      requestAnimationFrame(() => ta.setSelectionRange(s + n, s + n))
    } else if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
      e.preventDefault()
      const ta = e.currentTarget
      const s = ta.selectionStart
      const lineStart = ta.value.lastIndexOf('\n', s - 1) + 1
      const cur = ta.value.slice(lineStart, s)
      const indent = cur.match(/^ */)[0] + (cur.trimEnd().endsWith(':') ? ' '.repeat(editorPrefs().tab) : '')
      const v = ta.value.slice(0, s) + '\n' + indent + ta.value.slice(ta.selectionEnd)
      const pos = s + 1 + indent.length
      onEdit(v, pos)
      requestAnimationFrame(() => ta.setSelectionRange(pos, pos))
    }
  }

  return (
    <div className={`ed-body ${editable ? 'is-editable' : ''}`} ref={bodyRef} onMouseDown={(e) => { if (!editable) { e.preventDefault(); onTakeOver?.() } }}>
      <div className="ed-inner">
        {Array.from({ length: Math.max(lines.length, 11) }).map((_, i) => {
          const line = lines[i]
          return (
            <div key={i} className={`ed-line ${bugLine === i ? 'is-bug' : ''} ${fixed === i ? 'is-fixed' : ''} ${cl === i ? 'is-active' : ''}`}>
              <span className="ed-gutter">{bugLine === i ? <span className="ed-flag" title="collapse">●</span> : null}{i + 1}</span>
              <span className="ed-code">{line !== undefined && renderWithCaret(highlight(line), !editable && cl === i ? rest : -1, typing)}</span>
            </div>
          )
        })}
        {editable && (
          <textarea ref={taRef} className="ed-input" value={text} spellCheck={false} wrap="off"
            aria-label="Code editor" style={{ height: `${Math.max(lines.length, 11) * 23}px` }}
            onChange={(e) => onEdit(e.target.value, e.target.selectionStart)} onKeyDown={onKeyDown} />
        )}
      </div>
    </div>
  )
}
function renderWithCaret(tokens, col, typing) {
  const out = []
  let pos = 0
  let placed = col < 0
  tokens.forEach((tk, j) => {
    const end = pos + tk.t.length
    if (!placed && col >= pos && col < end) {
      const a = tk.t.slice(0, col - pos)
      const b = tk.t.slice(col - pos)
      if (a) out.push(<span key={j + 'a'} className={tk.cls}>{a}</span>)
      out.push(<span key="caret" className={`caret ${typing ? 'is-typing' : ''}`} />)
      out.push(<span key={j + 'b'} className={tk.cls}>{b}</span>)
      placed = true
    } else out.push(<span key={j} className={tk.cls}>{tk.t}</span>)
    pos = end
  })
  if (!placed) out.push(<span key="caret" className={`caret ${typing ? 'is-typing' : ''}`} />)
  return out
}

/* ---------- agent pieces ---------- */
/* ---------- recent submissions (mock until the runner is connected) ---------- */
const FIXED = BUGGY.replace('left = last[c] + 1', 'left = max(left, last[c] + 1)')
const BRUTE = `class Solution:
    def lengthOfLongestSubstring(self, s: str) -> int:
        best = 0
        for i in range(len(s)):
            for j in range(i, len(s)):
                if len(set(s[i:j + 1])) == j - i + 1:
                    best = max(best, j - i + 1)
        return best`
const VERDICT = {
  ac: { label: 'Accepted', cls: 'ok' },
  rte: { label: 'Runtime error', cls: 'bad' },
  wa: { label: 'Wrong answer', cls: 'bad' },
  tle: { label: 'Time limit', cls: 'warn' },
}

function submissionsFor(problem, isHero, solvedNow) {
  if (isHero) {
    const list = [
      { id: 'h2', v: 'wa', passed: 4, total: 6, when: 'today, 1:58 AM', hints: 2, input: '"abba"', expected: '2', got: '3', code: BUGGY, line: BUG_LINE },
      { id: 'h1', v: 'tle', passed: 5, total: 6, when: '2 days ago', hints: 0, input: 'random string, 50,000 chars', expected: 'under 2 s', got: 'over 9 s', code: BRUTE },
    ]
    return solvedNow ? [{ id: 'h3', v: 'ac', passed: 6, total: 6, when: 'just now', hints: 2, ms: 48, code: FIXED }, ...list] : list
  }
  const code = STARTER(problem.title).replace('pass', 'return None  # your accepted attempt')
  if (problem.status === 'solved') {
    return [
      { id: 's2', v: 'ac', passed: 8, total: 8, when: problem.lastTried, hints: problem.hints, ms: 61, code },
      { id: 's1', v: 'wa', passed: 6, total: 8, when: 'earlier', hints: 0, input: '[]', expected: '[]', got: 'None', code: STARTER(problem.title) },
    ]
  }
  if (problem.status === 'attempted') {
    return [{ id: 'a1', v: 'wa', passed: 3, total: 8, when: problem.lastTried, hints: problem.hints, input: '[1]', expected: '1', got: '0', code: STARTER(problem.title) }]
  }
  return []
}

function Submissions({ items, onLoad }) {
  const [open, setOpen] = useState(items[0]?.id)
  if (!items.length) {
    return (
      <div className="subs subs-empty">
        <Icon name="clock" size={22} />
        <strong>No submissions yet</strong>
        <span>Press Run and every attempt lands here: verdict, the input that broke it, and the exact code you ran.</span>
      </div>
    )
  }
  return (
    <div className="subs">
      {items.map((it, n) => {
        const v = VERDICT[it.v]
        const isOpen = open === it.id
        return (
          <div key={it.id} className={`sub ${isOpen ? 'is-open' : ''}`}>
            <button className="sub-row" onClick={() => setOpen(isOpen ? null : it.id)}>
              <span className="sub-n">#{items.length - n}</span>
              <span className={`sub-v sub-${v.cls}`}>{v.label}</span>
              <span className="sub-meta">{it.passed}/{it.total} tests</span>
              <span className="sub-meta">{it.ms ? `${it.ms} ms` : '—'}</span>
              <span className="sub-meta">{it.hints ? `${it.hints} hint${it.hints > 1 ? 's' : ''}` : 'no hints'}</span>
              <span className="sub-when">{it.when}</span>
              <Icon name="chevDown" size={14} />
            </button>
            {isOpen && (
              <div className="sub-body">
                {it.input && (
                  <div className="sub-io">
                    <span><em>input</em><code>{it.input}</code></span>
                    <span><em>expected</em><code>{it.expected}</code></span>
                    <span><em>got</em><code className="bad">{it.got}</code></span>
                  </div>
                )}
                <pre className="sub-code">
                  {it.code.split('\n').map((ln, i) => (
                    <span key={i} className={it.line === i ? 'is-bug' : ''}><b>{i + 1}</b>{highlight(ln).map((t, j) => <i key={j} className={t.cls}>{t.t}</i>)}{'\n'}</span>
                  ))}
                </pre>
                <div className="sub-actions">
                  <button className="btn btn-sm sub-load" onClick={() => onLoad(it.code)}><Icon name="replay" size={13} />Load into editor</button>
                </div>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

function StepList({ status, shrinkN }) {
  return (
    <ol className="steps">
      {STEPS.map((s) => {
        const st = status[s.id] || 'wait'
        return (
          <li key={s.id} className={`step is-${st}`}>
            <span className="step-dot">{st === 'done' ? <Icon name="check" size={12} stroke={2.6} /> : null}</span>
            <div className="step-main">
              <div className="step-top">
                <code>{s.label}</code>
                <span className={`tag tag-${s.tag}`}>{s.tag}</span>
                {st === 'run' && <Dots />}
              </div>
              <div className="step-sub">
                {s.id === 'hunt' && st !== 'wait' ? (
                  <span className="shrink">
                    <span className="shrink-cells">{Array.from({ length: Math.min(shrinkN, 40) }).map((_, i) => <i key={i} />)}</span>
                    <b>{shrinkN}</b>&nbsp;chars {st === 'done' ? '→ minimal' : 'shrinking'}
                  </span>
                ) : s.sub}
              </div>
            </div>
          </li>
        )
      })}
    </ol>
  )
}
function Counterexample({ moved }) {
  return (
    <div className="ce">
      <div className="ce-head">
        <span className="eyebrow">Counterexample</span>
        <span className="ce-io">expected <b>2</b> · returned <InkCircle>3</InkCircle></span>
      </div>
      <div className="ce-stage">
        <div className="ce-ghost" />
        <div className={`ce-win ${moved ? 'is-moved' : ''}`} />
        {['a', 'b', 'b', 'a'].map((c, i) => <div key={i} className={`ce-cell ${moved && i > 0 ? 'in' : ''}`}>{c}</div>)}
        <div className={`ce-ptr ${moved ? 'is-moved' : ''}`}><span>▲</span>left</div>
      </div>
      <div className="ce-foot">
        <span><i className="sw sw-solid" /> your window</span>
        <span><i className="sw sw-ghost" /> oracle window</span>
        <span className="ce-inv"><code>no_dup(s[left:right+1])</code> breaks at right = 3</span>
      </div>
    </div>
  )
}

/* ================================================================ */
function DemoWorkspace() {
  const { slug = HERO_SLUG } = useParams()
  const problem = findProblem(slug)
  const isHero = slug === HERO_SLUG
  const note = NOTES[slug]

  const [ed, setEd] = useState({ text: '', caret: 0 })
  const [editable, setEditable] = useState(false)
  const [typing, setTyping] = useState(false)
  const [phase, setPhase] = useState('idle')
  const [tests, setTests] = useState(null)
  const [tab, setTab] = useState('code')
  useEffect(() => setTab('code'), [slug])
  const [stepStatus, setStepStatus] = useState({})
  const [shrinkN, setShrinkN] = useState(512)
  const [showCE, setShowCE] = useState(false)
  const [moved, setMoved] = useState(false)
  const [hint, setHint] = useState('')
  const [bugLine, setBugLine] = useState(null)
  const [fixedLine, setFixedLine] = useState(null)
  const [solved, setSolved] = useState(false)
  const [runFlash, setRunFlash] = useState(false)
  const [notice, setNotice] = useState(null)
  const [run, setRun] = useState(0)
  const tokRef = useRef(null)
  const chatRef = useRef(null)

  // director
  useEffect(() => {
    const tok = { cancelled: false }
    tokRef.current = tok
    const insert = (str) => setEd((e) => ({ text: e.text.slice(0, e.caret) + str + e.text.slice(e.caret), caret: e.caret + str.length }))
    const typeText = async (str, speed = 1) => {
      setTyping(true)
      for (let i = 0; i < str.length; i++) {
        const ch = str[i]
        if (ch === '\n') {
          let j = i + 1
          while (str[j] === ' ') j++
          insert('\n' + ' '.repeat(j - i - 1))
          i = j - 1
          await sleep(jitter(140, 260) / speed, tok)
          continue
        }
        insert(ch)
        await sleep((ch === ' ' ? jitter(30, 60) : jitter(40, 100)) / speed, tok)
      }
      setTyping(false)
    }
    const reset = () => {
      setEd({ text: '', caret: 0 })
      setEditable(false)
      setPhase('idle')
      setTests(null)
      setStepStatus({})
      setShrinkN(512)
      setShowCE(false)
      setMoved(false)
      setHint('')
      setBugLine(null)
      setFixedLine(null)
      setSolved(false)
      setNotice(null)
    }
    const director = async () => {
      reset()
      if (!isHero) {
        setEd({ text: STARTER(problem?.title || 'Problem'), caret: 0 })
        setEditable(true)
        return
      }
      if (reducedMotion()) {
        setEd({ text: BUGGY, caret: BUGGY.length })
        setTests({ status: 'fail', passed: 4, total: 6 })
        setStepStatus(Object.fromEntries(STEPS.map((s) => [s.id, 'done'])))
        setShrinkN(4); setShowCE(true); setMoved(true); setHint(HINT); setBugLine(BUG_LINE); setPhase('hint')
        return
      }
      await sleep(700, tok)
      setPhase('typing')
      await typeText(BUGGY)
      await sleep(600, tok)
      setPhase('running')
      setRunFlash(true); await sleep(220, tok); setRunFlash(false)
      setTests({ status: 'running' })
      await sleep(1200, tok)
      setTests({ status: 'fail', passed: 4, total: 6 })
      await sleep(500, tok)
      setPhase('agent')
      for (const s of STEPS) {
        setStepStatus((p) => ({ ...p, [s.id]: 'run' }))
        if (s.id === 'hunt') {
          await sleep(900, tok)
          for (const n of [512, 256, 128, 64, 32, 16, 9, 6, 5, 4]) {
            setShrinkN(n)
            await sleep(170, tok)
          }
        } else await sleep(s.id === 'diagnose' ? 1500 : 800, tok)
        setStepStatus((p) => ({ ...p, [s.id]: 'done' }))
        if (s.id === 'trace') {
          setShowCE(true)
          await sleep(500, tok)
          setMoved(true)
        }
      }
      await sleep(400, tok)
      setPhase('hint')
      setBugLine(BUG_LINE)
      for (let i = 1; i <= HINT.length; i++) {
        setHint(HINT.slice(0, i))
        await sleep(HINT[i - 1] === ' ' ? 10 : 16, tok)
      }
      await sleep(2600, tok)
      setPhase('fixing')
      const lineStart = BUGGY.split('\n').slice(0, BUG_LINE).join('\n').length + 1
      const bugText = BUGGY.split('\n')[BUG_LINE]
      setEd((e) => ({ ...e, caret: lineStart + bugText.indexOf('last[c]') }))
      await sleep(600, tok)
      await typeText('max(left, ', 0.85)
      await sleep(250, tok)
      setEd((e) => ({ ...e, caret: lineStart + bugText.length + 'max(left, '.length }))
      await sleep(450, tok)
      await typeText(')', 0.85)
      setBugLine(null)
      setFixedLine(BUG_LINE)
      await sleep(700, tok)
      setRunFlash(true); await sleep(220, tok); setRunFlash(false)
      setTests({ status: 'running' })
      await sleep(1100, tok)
      setTests({ status: 'pass', passed: 6, total: 6 })
      setSolved(true)
      setPhase('solved')
      setEditable(true)
    }
    director().catch((e) => { if (e !== CANCEL) throw e })
    return () => { tok.cancelled = true }
  }, [run, isHero, problem?.title])

  useEffect(() => {
    const el = chatRef.current
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  }, [stepStatus, showCE, hint.length > 0, solved, notice])

  const takeOver = () => {
    if (tokRef.current) tokRef.current.cancelled = true
    setTyping(false)
    setPhase('editing')
    setEditable(true)
  }
  const runNow = () => {
    if (!editable) return
    setRunFlash(true)
    setTimeout(() => setRunFlash(false), 220)
    setTests({ status: 'running' })
    setTimeout(() => {
      setTests(null)
      setNotice('The Pyodide runner and the agent connect in the backend phase. This build is UI only.')
    }, 900)
  }

  const subs = problem ? submissionsFor(problem, isHero, solved) : []
  const loadSubmission = (code) => {
    takeOver()
    setBugLine(null)
    setFixedLine(null)
    setTests(null)
    setEd({ text: code, caret: code.length })
    setTab('code')
  }

  if (!problem) {
    return (
      <div className="page"><div className="empty-state glass"><h2>Problem not found</h2><Link to="/problems" className="btn btn-primary">Back to problems</Link></div></div>
    )
  }

  return (
    <div className="ws">
      <div className="work">
        <header className="top">
          <div className="crumbs">
            <Link to="/problems">NeetCode 150</Link><Icon name="chevRight" size={12} />
            <Link to={`/problems?pattern=${encodeURIComponent(problem.pattern)}`}>{problem.pattern}</Link><Icon name="chevRight" size={12} />
            <b>#{problem.id}</b>
          </div>
          <div className="top-right">
            <Link to="/problems" className="byok"><Icon name="chevLeft" size={14} />All problems</Link>
            <span className="timer"><Icon name="clock" size={14} /> 12:41</span>
            <button className={`btn btn-ghost ${runFlash ? 'is-pressed' : ''}`} onClick={runNow}><Icon name="play" size={13} fill /><span>Run</span></button>
            <button className="btn btn-brand" onClick={runNow}><Icon name="bolt" size={14} fill /><span>Break it</span></button>
          </div>
        </header>

        <section className="problem glass">
          <div className="problem-head">
            <h1>{problem.title}</h1>
            <Diff d={problem.difficulty} />
            <span className="pill">{problem.pattern}</span>
            <span className="problem-links">
              <Link to={`/notes/${slug}`} className="link-btn"><Icon name="book" size={14} />Notes</Link>
              <a href={lcUrl(slug)} target="_blank" rel="noreferrer" className="link-btn"><Icon name="external" size={13} />Full statement</a>
            </span>
          </div>
          <p>{note ? note.summary : 'Summary and examples come from this question\'s pack once it is published.'}</p>
          {isHero && (
            <div className="examples">
              <span><code>"tmmzuxt"</code> → <b>5</b></span>
              <span><code>"aab"</code> → <b>2</b></span>
              <span className="muted">0 ≤ len(s) ≤ 5·10⁴</span>
            </div>
          )}
        </section>

        <section className="editor glass">
          <div className="ed-head">
            <div className="ed-tabs">
              <button className={`ed-tab ${tab === 'code' ? 'is-active' : ''}`} onClick={() => setTab('code')}><i className="py" />solution.py</button>
              <Link to={`/notes/${slug}`} className="ed-tab">notes.md</Link>
              <button className={`ed-tab ${tab === 'subs' ? 'is-active' : ''}`} onClick={() => setTab('subs')} title="Recent submissions">
                <Icon name="clock" size={13} /><span className="ed-tab-txt">Recent submissions</span>{subs.length > 0 && <b className="ed-count">{subs.length}</b>}
              </button>
            </div>
            <div className="ed-status">
              {tests?.status === 'running' && <span className="st st-run"><Dots /> running in browser</span>}
              {tests?.status === 'fail' && <span className="st st-fail">{tests.passed}/{tests.total} passed · wrong answer</span>}
              {tests?.status === 'pass' && <span className="st st-pass"><Icon name="check" size={13} stroke={2.6} />{tests.passed}/{tests.total} passed · accepted</span>}
              {!tests && <span className="st">{phase === 'typing' ? 'typing… click to take over' : editable ? 'editing · Python 3.12' : 'Python 3.12 · Pyodide'}</span>}
              {isHero && <button className="icon-btn" onClick={() => setRun((r) => r + 1)} aria-label="Replay demo" title="Replay demo"><Icon name="replay" size={14} /></button>}
            </div>
          </div>
          {tab === 'code' ? (
            <Editor text={ed.text} caret={ed.caret} bugLine={bugLine} fixed={fixedLine} typing={typing} editable={editable}
              onEdit={(text, caret) => setEd({ text, caret })} onTakeOver={takeOver} />
          ) : (
            <Submissions key={slug + solved} items={subs} onLoad={loadSubmission} />
          )}
        </section>

      </div>

      <aside className="agent glass">
        <div className="agent-head">
          <div className="agent-title">
            <span className="spark"><Icon name="spark" size={18} /></span>
            <div><strong>Crucible agent</strong><span>LangGraph · proposes, the sandbox decides</span></div>
          </div>
        </div>
        <div className="chat" ref={chatRef}>
          {(phase === 'idle' || phase === 'typing') && !notice && (
            <div className="empty">
              <div className="empty-orb"><Icon name="spark" size={34} stroke={1.5} /></div>
              <h3>Ask Crucible anything</h3>
              <p>Run it and I'll look for the smallest input that breaks it, then explain why, one hint at a time.</p>
            </div>
          )}
          {phase === 'running' && <div className="msg msg-agent loading"><Dots /> <span className="shimmer">Running 6 tests in your browser…</span></div>}
          {Object.keys(stepStatus).length > 0 && (
            <div className="msg msg-agent">
              <div className="msg-title">Wrong answer on a hidden test. Hunting for the cause.</div>
              <StepList status={stepStatus} shrinkN={shrinkN} />
            </div>
          )}
          {showCE && <Counterexample moved={moved} />}
          {hint && (
            <div className="msg msg-hint">
              <div className="hint-head">
                <span className="eyebrow">Hint</span>
                <div className="ladder">{[1, 2, 3, 4, 5].map((l) => <span key={l} className={l === 2 ? 'is-on' : l < 2 ? 'is-used' : ''}>L{l}</span>)}</div>
              </div>
              <p>{hint}{hint.length < HINT.length && <span className="caret is-typing" />}</p>
              {hint.length === HINT.length && (
                <Link to="/review?tab=habits" className="blind">
                  <Icon name="target" size={15} />
                  <span><b>Third time</b> this window's left edge moved backward. Last time: <u>Minimum Window Substring</u>, 3 weeks ago.</span>
                </Link>
              )}
            </div>
          )}
          {solved && (
            <div className="msg msg-solved">
              <Icon name="check" size={16} stroke={2.6} />
              <div><strong>Accepted. The invariant holds at every step now.</strong><span>Solved with a level-2 hint · the editor is yours now</span></div>
            </div>
          )}
          {notice && <div className="msg msg-agent msg-note"><Icon name="browser" size={15} /> {notice}</div>}
        </div>
        <div className="composer">
          <div className="chips-label">Suggestions on what to ask</div>
          <div className="chips">
            <button>{isHero ? 'Why does it fail on "abba"?' : 'Where do I start?'}</button>
            <button>Next hint</button>
            <button>Explain the invariant</button>
          </div>
          <label className="ask">
            <input placeholder="Ask about your code…" />
            <span className="send"><Icon name="send" size={16} /></span>
          </label>
        </div>
      </aside>
    </div>
  )
}


/* ================================================================
   Live workspace: the real question, your code, the real agent.
   Browser steps (tests, hunt, shrink, trace, validate) run in the Pyodide worker.
   ================================================================ */
const LIVE_STEPS = [
  { id: 'run_tests', label: 'run_tests', sub: 'curated tests, in your browser', tag: 'browser' },
  { id: 'hunt_shrink', label: 'hunt_shrink', sub: 'fuzz against the reference, then shrink', tag: 'browser' },
  { id: 'trace', label: 'trace', sub: 'every step on the smallest input', tag: 'browser' },
  { id: 'diagnose', label: 'diagnose', sub: 'proposes which rule broke', tag: 'llm' },
  { id: 'validate', label: 'validate', sub: 'checks that rule by running your code', tag: 'browser' },
  { id: 'retrieve', label: 'retrieve', sub: 'notes + your past mistakes', tag: 'rag' },
  { id: 'hint', label: 'hint', sub: 'written from your own code', tag: 'llm' },
  { id: 'complexity', label: 'complexity', sub: 'your bounds against the best known', tag: 'llm' },
]
const V_SHORT = { accepted: 'ac', wrong_answer: 'wa', time_limit: 'tle', runtime_error: 'rte' }
const ago = (iso) => {
  const m = Math.round((Date.now() - new Date(iso)) / 60000)
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)}d ago`
}
const show = (v) => JSON.stringify(v)

function LiveSteps({ steps, info, only }) {
  return (
    <ol className="steps">
      {LIVE_STEPS.filter((s) => steps[s.id] && (!only || only.includes(s.id))).map((s) => {
        const st = steps[s.id]
        return (
          <li key={s.id} className={`step is-${st}`}>
            <span className="step-dot">{st === 'done' ? <Icon name="check" size={12} stroke={2.6} /> : null}</span>
            <div className="step-main">
              <div className="step-top"><code>{s.label}</code><span className={`tag tag-${s.tag}`}>{s.tag}</span>{st === 'run' && <Dots />}</div>
              <div className="step-sub">{info[s.id] || s.sub}</div>
            </div>
          </li>
        )
      })}
    </ol>
  )
}

export function LiveCE({ ce, rule, onVisualize }) {
  const input = Object.entries(ce.input || {})
  return (
    <div className="ce live-ce">
      <div className="ce-head">
        <span className="eyebrow">Smallest failing input</span>
        {'error' in ce
          ? <span className="ce-io">crashed</span>
          : <span className="ce-io">expected <b>{show(ce.expected)}</b> · returned <InkCircle key={show(ce.got)}>{show(ce.got)}</InkCircle></span>}
      </div>
      <div className="live-ce-in">
        {input.map(([k, v]) => <div key={k}><span className="muted mono">{k}</span><code>{show(v)}</code></div>)}
      </div>
      {'error' in ce && <p className="live-ce-err mono">{ce.error}</p>}
      {rule && <div className="ce-foot"><span className="ce-inv">Broken rule: {rule}</span></div>}
      {onVisualize && <button className="btn btn-sm btn-ghost ce-viz" onClick={onVisualize}><Icon name="eye" size={13} />Visualize this input step by step</button>}
    </div>
  )
}

/* ---------------------------------------------------------------- trace replay
   One visual per variable, chosen from its shape: array + index pointers, hash map, stack, linked list,
   tree (drawn from the input, current node lit), grid / DP table; anything else lands in the variable table. */
const PTR = /^(i|j|k|l|r|lo|hi|mid|left|right|start|end|slow|fast|p|q|p1|p2|idx|index|pos|ptr|row|col|w|read|write)$/
const HIDE = (name, v) => name === 'self' || name.startsWith('__') || (typeof v === 'string' && /^<(function|bound method|class)/.test(v))
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v)

function kindOf(name, v) {
  if (isObj(v)) {
    if ('ListNode' in v) return 'linked'
    if ('TreeNode' in v) return 'treenode'
    if ('set' in v) return 'set'
    if ('deque' in v) return 'queue'
    return 'map'
  }
  if (Array.isArray(v)) {
    if (v.length && v.every(Array.isArray)) return 'grid'
    if (/stack|^st$/i.test(name)) return 'stack'
    return 'array'
  }
  return 'scalar'
}

function levelTree(level) {
  if (!Array.isArray(level) || !level.length || level[0] === null) return null
  const nodes = level.map((v, i) => (v === null ? null : { v, i, kids: [] }))
  let k = 1
  for (const n of nodes) {
    if (!n) continue
    n.kids = [nodes[k] ?? null, nodes[k + 1] ?? null]
    k += 2
  }
  let x = 0
  const place = (n, d) => {
    if (!n) return
    place(n.kids[0], d + 1)
    n.x = x++
    n.d = d
    place(n.kids[1], d + 1)
  }
  place(nodes[0], 0)
  return nodes.filter(Boolean)
}

function TreeViz({ level, lit }) {
  const nodes = levelTree(level)
  if (!nodes) return <span className="muted mono small">empty tree</span>
  const W = Math.max(...nodes.map((n) => n.x)) + 1
  const H = Math.max(...nodes.map((n) => n.d)) + 1
  const cx = (n) => 22 + n.x * 38
  const cy = (n) => 20 + n.d * 46
  return (
    <svg className="tv-tree" viewBox={`0 0 ${W * 38 + 6} ${H * 46}`} width={Math.min(W * 38 + 6, 420)}>
      {nodes.flatMap((n) => n.kids.filter(Boolean).map((c) => <line key={`${n.i}-${c.i}`} x1={cx(n)} y1={cy(n)} x2={cx(c)} y2={cy(c)} />))}
      {nodes.map((n) => (
        <g key={n.i} className={lit.has(n.v) ? 'is-lit' : ''}>
          <circle cx={cx(n)} cy={cy(n)} r={15} />
          <text x={cx(n)} y={cy(n) + 4.5}>{String(n.v)}</text>
        </g>
      ))}
    </svg>
  )
}

function ArrayViz({ arr, ptrs, changed }) {
  return (
    <div className="tv-arr">
      {arr.map((v, i) => {
        const at = ptrs.filter(([, p]) => p === i).map(([n]) => n)
        return (
          <div key={i} className={`tv-cell ${at.length ? 'is-ptr' : ''}`}>
            <span className="tv-idx">{i}</span>
            <code className={changed ? 'is-changed' : ''}>{typeof v === 'object' ? show(v) : String(v)}</code>
            <span className="tv-ptr">{at.join(' ')}</span>
          </div>
        )
      })}
      {arr.length === 0 && <span className="muted mono small">[ ]</span>}
    </div>
  )
}

function GridViz({ grid, ptrs }) {
  const pairs = [['i', 'j'], ['r', 'c'], ['row', 'col']]
  const at = pairs.map(([a, b]) => [ptrs.get(a), ptrs.get(b)]).find(([a, b]) => a !== undefined && b !== undefined)
  return (
    <table className="tv-grid"><tbody>
      {grid.map((row, r) => (
        <tr key={r}>{row.map((v, c) => <td key={c} className={at && at[0] === r && at[1] === c ? 'is-ptr' : ''}>{typeof v === 'object' ? show(v) : String(v)}</td>)}</tr>
      ))}
    </tbody></table>
  )
}

function VarViz({ name, v, kind, ptrs, prev, trees }) {
  const changed = prev !== undefined && JSON.stringify(prev) !== JSON.stringify(v)
  const ptrList = [...ptrs.entries()].filter(([n]) => n !== name)
  let body
  if (kind === 'array') body = <ArrayViz arr={v} ptrs={ptrList} changed={false} />
  else if (kind === 'grid') body = <GridViz grid={v} ptrs={ptrs} />
  else if (kind === 'stack') {
    body = <div className="tv-stack">{[...v].reverse().map((x, i) => <code key={i} className={i === 0 ? 'is-top' : ''}>{show(x)}</code>)}{!v.length && <span className="muted small">empty</span>}</div>
  } else if (kind === 'map') {
    const before = isObj(prev) ? prev : {}
    body = (
      <table className="tv-map"><tbody>
        {Object.entries(v).map(([k, x]) => <tr key={k} className={JSON.stringify(before[k]) !== JSON.stringify(x) ? 'is-changed' : ''}><td>{k}</td><td>{show(x)}</td></tr>)}
        {!Object.keys(v).length && <tr><td className="muted">empty</td></tr>}
      </tbody></table>
    )
  } else if (kind === 'linked') {
    const vals = v.ListNode || []
    body = <div className="tv-ll">{vals.map((x, i) => <span key={i}><code>{String(x)}</code><i>→</i></span>)}<span className="muted mono">None</span></div>
  } else if (kind === 'treenode') {
    body = trees.length ? null : <code>TreeNode({String(v.TreeNode)})</code>
  } else if (kind === 'set' || kind === 'queue') {
    body = <div className="tv-chips">{(v.set || v.deque).map((x, i) => <code key={i}>{show(x)}</code>)}{!(v.set || v.deque).length && <span className="muted small">empty</span>}</div>
  }
  if (!body) return null
  return (
    <div className={`tv-var ${changed ? 'is-changed' : ''}`}>
      <span className="tv-name mono">{name}<small>{kind === 'treenode' ? 'node' : kind}</small></span>
      {body}
    </div>
  )
}

export function TraceView({ trace, schema, onLine }) {
  const steps = trace?.steps || []
  const [at, setAt] = useState(Math.max(0, steps.length - 1))
  const cur = steps[at]
  useEffect(() => { onLine(cur?.line ?? null) }, [cur, onLine])
  useEffect(() => () => onLine(null), [onLine])
  if (!steps.length) return <div className="msg msg-agent msg-note"><Icon name="alert" size={15} /> {trace?.error || 'No trace for this run.'}</div>
  const locals = Object.entries(cur.locals || {}).filter(([n, v]) => !HIDE(n, v))
  const prev = steps[at - 1]?.locals || {}
  const ptrs = new Map(locals.filter(([n, v]) => Number.isInteger(v) && PTR.test(n)).map(([n, v]) => [n, v]))
  const trees = (schema?.params || []).filter((p) => p.type === 'TreeNode' && Array.isArray(trace.input?.[p.name]))
  const lit = new Set(locals.filter(([, v]) => isObj(v) && 'TreeNode' in v).map(([, v]) => v.TreeNode))
  const rich = locals.map(([n, v]) => [n, v, kindOf(n, v)]).filter(([, , k]) => k !== 'scalar')
  const scalars = locals.filter(([n, v]) => kindOf(n, v) === 'scalar')
  return (
    <div className="tv glass">
      <div className="tv-head">
        <span className="eyebrow">Trace on the smallest input</span>
        <span className="mono small">step {at + 1}/{steps.length} · line {cur.line}{cur.event === 'return' ? ' · return' : ''}</span>
      </div>
      <div className="tv-ctl">
        <button className="btn btn-ghost btn-sm" onClick={() => setAt(0)} disabled={!at} aria-label="First step">⏮</button>
        <button className="btn btn-ghost btn-sm" onClick={() => setAt(at - 1)} disabled={!at} aria-label="Previous step"><Icon name="chevLeft" size={14} /></button>
        <input type="range" min={0} max={steps.length - 1} value={at} onChange={(e) => setAt(+e.target.value)} aria-label="Trace step" />
        <button className="btn btn-ghost btn-sm" onClick={() => setAt(at + 1)} disabled={at >= steps.length - 1} aria-label="Next step"><Icon name="chevRight" size={14} /></button>
        <button className="btn btn-ghost btn-sm" onClick={() => setAt(steps.length - 1)} disabled={at >= steps.length - 1} aria-label="Last step">⏭</button>
      </div>
      {trees.map((p) => (
        <div key={p.name} className="tv-var"><span className="tv-name mono">{p.name}<small>tree</small></span><TreeViz level={trace.input[p.name]} lit={lit} /></div>
      ))}
      {rich.map(([n, v, k]) => <VarViz key={n} name={n} v={v} kind={k} ptrs={ptrs} prev={prev[n]} trees={trees} />)}
      {scalars.length > 0 && (
        <table className="tv-vars"><tbody>
          {scalars.map(([n, v]) => <tr key={n} className={n in prev && JSON.stringify(prev[n]) !== JSON.stringify(v) ? 'is-changed' : ''}><td className="mono">{n}</td><td className="mono">{show(v)}</td></tr>)}
        </tbody></table>
      )}
      {cur.event === 'return' && 'value' in cur && <p className="mono small">returned {show(cur.value)}</p>}
      {trace.truncated && <p className="muted small">Trace cut at {steps.length} steps.</p>}
    </div>
  )
}

/* ---------------------------------------------------------------- LeetCode-style live workspace
   Left: Description | Result | Ask AI | Submissions. Right: editor, then a console with Testcase / Test Result.
   Run = the visible cases (examples + your own) in the browser. Submit = every test + the adversary, saved.
   No AI runs unless the user asks: hint, complexity and chat are buttons. */
const paramNames = (schema) => (schema.params ? schema.params.map((p) => p.name)
  : schema.kind === 'codec' ? [schema.param] : ['ops', 'args'])
const VERDICT_LABEL = { accepted: 'Accepted', wrong_answer: 'Wrong Answer', runtime_error: 'Runtime Error', time_limit: 'Time Limit Exceeded' }
const toCase = (input, output, custom = false) => ({
  text: Object.fromEntries(Object.entries(input).map(([k, v]) => [k, JSON.stringify(v)])), output, custom, orig: input,
})

function Description({ q, slug }) {
  const names = paramNames(q.schema)
  return (
    <div className="lc-desc">
      <div className="lc-title">
        <h1>{q.title}</h1>
        <div className="row-gap">
          <Diff d={q.difficulty} />
          <span className="pill">{q.pattern}</span>
          <a href={q.lc_url} target="_blank" rel="noreferrer" className="link-btn"><Icon name="external" size={13} />LeetCode</a>
          <Link to={`/notes/${slug}`} className="link-btn"><Icon name="book" size={14} />Notes</Link>
        </div>
      </div>
      <p className="lc-summary">{q.summary}</p>
      {q.schema.kind === 'design' && (
        <p className="muted small">Calls arrive as two lists: <code>ops</code> (method names, the first is the constructor) and <code>args</code> (their arguments). The output lists each call's return value.</p>
      )}
      {q.examples.map((ex, i) => (
        <div key={i} className="lc-example">
          <strong>Example {i + 1}</strong>
          <pre><b>Input:</b> {names.map((n) => `${n} = ${JSON.stringify(ex.input[n])}`).join(', ')}{'\n'}<b>Output:</b> {JSON.stringify(ex.output)}</pre>
        </div>
      ))}
      {q.constraints?.length > 0 && (
        <div className="lc-cons">
          <strong>Constraints</strong>
          <ul>{q.constraints.map((c) => <li key={c}><code>{c}</code></li>)}</ul>
        </div>
      )}
      <p className="muted small lc-own">Statement written for Crucible; the original is on LeetCode.</p>
    </div>
  )
}

function CaseView({ names, c, onEdit, editable }) {
  return (
    <div className="case-fields">
      {names.map((n) => (
        <label key={n} className="case-field">
          <span>{n} =</span>
          {editable
            ? <textarea rows={1} spellCheck={false} value={c.text[n] ?? ''} onChange={(e) => onEdit(n, e.target.value)} />
            : <code>{c.text[n]}</code>}
        </label>
      ))}
    </div>
  )
}

function Console({ q, cases, setCases, result, tab, setTab, sel, setSel, viz }) {
  const names = paramNames(q.schema)
  const edit = (i, n, v) => setCases((cs) => cs.map((c, j) => (j === i ? { ...c, text: { ...c.text, [n]: v } } : c)))
  const add = () => {
    setCases((cs) => [...cs, { ...cs[sel], custom: true, output: undefined }])
    setSel(cases.length)
  }
  const remove = (i) => {
    setCases((cs) => cs.filter((_, j) => j !== i))
    setSel(0)
  }
  const r = result?.results?.[sel]
  return (
    <section className="console glass">
      <div className="con-tabs">
        <button className={tab === 'cases' ? 'is-on' : ''} onClick={() => setTab('cases')}><Icon name="check" size={13} />Testcase</button>
        <button className={tab === 'result' ? 'is-on' : ''} onClick={() => setTab('result')}><Icon name="bolt" size={13} />Test Result</button>
        <button className={tab === 'viz' ? 'is-on' : ''} onClick={() => setTab('viz')}><Icon name="eye" size={13} />Visualize</button>
      </div>
      <div className="con-body">
        {tab === 'cases' && (
          <>
            <div className="case-pills">
              {cases.map((c, i) => (
                <span key={i} className={`case-pill ${sel === i ? 'is-on' : ''}`}>
                  <button onClick={() => setSel(i)}>Case {i + 1}</button>
                  {c.custom && <button className="case-x" aria-label={`Remove case ${i + 1}`} onClick={() => remove(i)}>×</button>}
                </span>
              ))}
              {cases.length < 8 && <button className="case-add" onClick={add} title="Add a case (copies the selected one)">+</button>}
            </div>
            {cases[sel] && <CaseView names={names} c={cases[sel]} editable onEdit={(n, v) => edit(sel, n, v)} />}
          </>
        )}
        {tab === 'viz' && viz && (() => {
          let input = null
          let inputError = null
          let label = ''
          if (viz.src === 'ce' && viz.ce) { input = viz.ce; label = 'the smallest failing input' }
          else if (cases[sel]) {
            label = `Case ${sel + 1}`
            try { input = Object.fromEntries(Object.entries(cases[sel].text).map(([k, v]) => [k, JSON.parse(v)])) }
            catch { inputError = `Case ${sel + 1} is not valid JSON. Fix it in the Testcase tab.` }
          }
          return (
            <>
              <div className="case-pills vz-src">
                <span className="muted small">Input</span>
                {cases.map((_, i) => (
                  <button key={i} className={`case-pill ${viz.src !== 'ce' && sel === i ? 'is-on' : ''}`} onClick={() => { viz.setSrc('case'); setSel(i) }}>Case {i + 1}</button>
                ))}
                {viz.ce && <button className={`case-pill is-ce ${viz.src === 'ce' ? 'is-on' : ''}`} onClick={() => viz.setSrc('ce')}><i className="dot-bad" />Smallest failing input</button>}
              </div>
              <Suspense fallback={<Dots />}>
                <Visualizer q={q} code={viz.code} input={input} inputError={inputError} label={label} token={`${viz.token}|${viz.src}|${sel}`} onLine={viz.onLine} hl={highlight} />
              </Suspense>
            </>
          )
        })()}
        {tab === 'result' && !result && <p className="muted small con-empty">Run your code to see each case here.</p>}
        {tab === 'result' && result && (
          <>
            <div className="con-verdict">
              <strong className={result.verdict === 'accepted' ? 'v-ok' : 'v-bad'}>{VERDICT_LABEL[result.verdict] || result.verdict}</strong>
              {result.ms != null && <span className="muted small">Runtime: {result.ms} ms</span>}
              {result.error && <span className="v-bad small">{result.error}</span>}
            </div>
            <div className="case-pills">
              {result.cases.map((_, i) => {
                const rr = result.results?.[i]
                return (
                  <button key={i} className={`case-pill ${sel === i ? 'is-on' : ''} ${rr ? (rr.ok ? 'ok' : 'bad') : ''}`} onClick={() => setSel(i)}>
                    {rr && <i className={rr.ok ? 'dot-ok' : 'dot-bad'} />}Case {i + 1}
                  </button>
                )
              })}
            </div>
            {result.cases[sel] && (
              <div className="case-out">
                <span className="case-lbl">Input</span>
                <CaseView names={names} c={result.cases[sel]} />
                <span className="case-lbl">Output</span>
                <code className={`case-val ${r && !r.ok ? 'bad' : ''}`}>{!r ? '—' : 'error' in r ? r.error : JSON.stringify(r.got)}</code>
                <span className="case-lbl">Expected</span>
                <code className="case-val">{JSON.stringify(result.cases[sel].output)}</code>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  )
}

function ComplexityCard({ c, accepted }) {
  return (
    <div className="msg msg-agent cx">
      <span className="eyebrow">Complexity</span>
      <table className="cx-table"><tbody>
        <tr><td /><th>Time</th><th>Space</th></tr>
        {c.source === 'llm' && <tr><td>Your code</td><td className={c.optimal ? 'v-ok' : 'v-bad'}><code>{c.your_time}</code></td><td><code>{c.your_space}</code></td></tr>}
        <tr><td>Best known</td><td><code>{c.best_time || '—'}</code></td><td><code>{c.best_space || '—'}</code></td></tr>
      </tbody></table>
      {c.source === 'llm' ? (
        <>
          <p>{c.explanation}</p>
          {c.optimal && accepted && <p className="v-ok"><Icon name="check" size={13} stroke={2.6} /> Correct and already optimal.</p>}
          {c.optimal && !accepted && (
            <p className="cx-improve cx-warn"><Icon name="alert" size={14} /> The speed is already optimal, but the code still fails tests.
              Fix the logic first; complexity only matters once the answers are right.</p>
          )}
          {!c.optimal && c.improve && <p className="cx-improve"><Icon name="bulb" size={14} /> {c.improve}</p>}
        </>
      ) : <p className="muted small">{c.message}</p>}
    </div>
  )
}

function LiveWorkspace({ slug }) {
  const draftKey = userKey(`code.${slug}`)
  const { user, refresh } = useUser()
  const [q, setQ] = useState(null)
  const [missing, setMissing] = useState(false)
  const [ed, setEd] = useState({ text: '', caret: 0 })
  const { reading, screen, ai, setAi, zen, setZen, slot } = useShell()
  const seenKey = userKey(`seen.${slug}`)
  const [left, setLeft] = useState(() => (localStorage.getItem(seenKey) ? 'desc' : 'understand'))
  const [leftOpen, setLeftOpen] = usePref('crucible.ws.left', true)
  const [testsOpen, setTestsOpen] = usePref('crucible.ws.tests', true)
  const [testsH, setTestsH] = usePref('crucible.ws.testsH', 230)
  const [lw, setLw] = usePref('crucible.ws.lw', null)
  const [pw, setPw] = usePref('crucible.ws.pw', null)
  const leftRef = useRef(null)
  const rightRef = useRef(null)
  const clampW = (w) => Math.round(Math.max(280, Math.min(window.innerWidth * 0.5, w)))
  const [showResult, setShowResult] = useState(true)
  const keys = useShortcuts()
  const navigate = useNavigate()
  const [order, setOrder] = useState([])
  const toggleResultRef = useRef(null)
  const vizRef = useRef(null)
  const goRef = useRef(null)
  const [attempts, setAttempts] = useState([])
  const [runner, setRunner] = useState('loading')
  const [busy, setBusy] = useState(null) // 'run' | 'submit' | 'ai'
  const [cases, setCases] = useState([])
  const [runRes, setRunRes] = useState(null)
  const [conTab, setConTab] = useState('cases')
  const [sel, setSel] = useState(0)
  const [r, setR] = useState(null) // the current submission's view
  const [traceLine, setTraceLine] = useState(null)
  const [chatDraft, setChatDraft] = useState(null)
  const expCache = useRef({})

  useEffect(() => {
    api.question(slug).then((d) => {
      setQ(d)
      setCases(d.examples.map((ex) => toCase(ex.input, ex.output)))
      const text = localStorage.getItem(draftKey) || d.starter
      setEd({ text, caret: text.length })
    }).catch(() => setMissing(true))
    api.attempts(slug).then(setAttempts).catch(() => {})
    // the track's published problems in list order, for previous / next
    api.questions(user.track || 'nc150')
      .then((l) => setOrder(l.filter((x) => x.published !== false).sort((a, b) => (a.position ?? 0) - (b.position ?? 0))))
      .catch(() => {})
    warmRunner().then(() => setRunner('ready')).catch(() => setRunner('error'))
    try {
      const recent = JSON.parse(localStorage.getItem(userKey('recent')) || '[]').filter((x) => x !== slug)
      localStorage.setItem(userKey('recent'), JSON.stringify([slug, ...recent].slice(0, 8)))
    } catch { /* storage unavailable */ }
  }, [slug, draftKey])
  useEffect(() => {
    if (q) localStorage.setItem(draftKey, ed.text)
  }, [ed.text, q, draftKey])

  // ---- Run: visible cases only, in the browser
  const runCases = async () => {
    if (busy || runner !== 'ready') return
    setBusy('run')
    setConTab('result')
    const parsed = []
    try {
      for (const c of cases) {
        const input = {}
        for (const [k, v] of Object.entries(c.text)) {
          try { input[k] = JSON.parse(v) } catch { throw new Error(`Case ${parsed.length + 1}: ${k} is not valid JSON`) }
        }
        let output = c.output
        const changed = JSON.stringify(input) !== JSON.stringify(c.orig)
        if (output === undefined || changed) {
          const key = JSON.stringify(input)
          if (!(key in expCache.current)) {
            try { expCache.current[key] = (await api.expected(slug, input)).output } catch (e) {
              throw new Error(`Case ${parsed.length + 1}: ${e.detail?.message || 'could not compute the expected output'}`)
            }
          }
          output = expCache.current[key]
        }
        parsed.push({ ...c, output, orig: input })
      }
      const t0 = performance.now()
      const res = await runInBrowser({ kind: 'tests', code: ed.text, schema: q.schema, tests: parsed.map((c) => ({ input: c.orig, output: c.output })) })
      setCases(parsed)
      setRunRes({ verdict: res.verdict, results: res.results, cases: parsed, ms: Math.round(performance.now() - t0), error: res.error })
    } catch (e) {
      setRunRes({ verdict: 'runtime_error', results: [], cases: parsed.length ? parsed : cases, error: e.message })
    }
    setSel(0)
    setBusy(null)
    setTestsOpen(true)
  }

  // ---- Submit: the whole judge (all tests + adversary), saved; AI only on request
  const handle = (ev) => setR((v) => {
    const n = { ...v, steps: { ...v.steps }, info: { ...v.info } }
    const d = ev.data
    if (ev.event === 'step') {
      n.steps[d.id] = d.status === 'done' ? 'done' : 'run'
      if (d.id === 'run_tests' && d.status === 'done') { n.tests = d; n.info.run_tests = `${d.passed}/${d.total} passed` }
      if (d.id === 'run_tests' && d.note) { n.hunted = true; n.info.run_tests = `${d.passed}/${d.total} passed, but hunting found a failing input` }
      if (d.id === 'hunt_shrink' && d.status === 'done' && d.found === false) { n.info.hunt_shrink = `${d.tries} adversarial inputs, none broke it`; n.tries = d.tries }
      if (d.id === 'validate' && d.status === 'done') n.info.validate = d.valid ? `confirmed: ${d.invariant || 'the crash itself'}` : 'no rule confirmed yet'
      if (d.id === 'validate' && d.valid) n.rule = d.invariant
      if (d.id === 'fingerprint' && d.status === 'done') n.info.validate = d.matched ? `behaves exactly like a known mistake: ${d.matched}` : 'no known mistake matched'
      if (d.id === 'diagnose' && d.status === 'done') n.info.diagnose = d.mode === 'llm' ? 'your model proposed a rule' : d.mode === 'executed' ? 'found by running your code' : d.mistake_tag ? 'time limit: the approach is too slow' : 'no key: checking the curated rules instead'
      if (d.id === 'retrieve' && d.status === 'done') n.info.retrieve = `${d.chunks} notes${d.personal ? ' + your history' : ''}`
      if (d.id === 'hint' && d.status === 'rejected') n.rejections = [...(n.rejections || []), ...(d.problems || [])]
    } else if (ev.event === 'browser' && d.kind === 'tests') n.firstFail = d.result.first_fail
    else if (ev.event === 'browser' && (d.kind === 'trace' || d.result?.trace)) n.trace = d.kind === 'trace' ? d.result : d.result.trace
    else if (ev.event === 'ce') n.ce = d
    else if (ev.event === 'result') { n.verdict = d.verdict; if (n.t0) n.ms = Math.round(performance.now() - n.t0) }
    else if (ev.event === 'hint') {
      n.hints = [...n.hints, d]
      n.info.hint = d.source === 'llm' ? 'written by your model from your code'
        : d.source === 'reference' ? 'reference solution, marked assisted'
          : n.rejections?.length || n.warnings?.length ? "your model's drafts did not pass the guard, so this one is curated"
            : 'a curated hint (add an API key for hints written from your code)'
    } else if (ev.event === 'complexity') {
      n.complexity = d
      n.info.complexity = d.source === 'llm' ? 'your model compared your code with the best bounds' : 'no key: the best known bounds only'
    }
    else if (ev.event === 'warning') n.warnings = [...(n.warnings || []), d.message]
    else if (ev.event === 'abstain') n.abstain = d.message
    else if (ev.event === 'interrupt' && d.await) n.awaiting = { ...d.await, run_id: d.run_id }
    else if (ev.event === 'error') n.error = d.message
    return n
  })
  const go = async (path, body, kind) => {
    setBusy(kind)
    try {
      for await (const ev of drive(path, body)) handle(ev)
    } catch (e) {
      setR((v) => ({ ...v, error: e.status === 429 ? 'Too many submissions. Wait a minute.' : (e.message || 'Submit failed') }))
    }
    setBusy(null)
    api.attempts(slug).then(setAttempts).catch(() => {})
    refresh()
  }
  const submit = () => {
    if (busy || runner !== 'ready') return
    setR({ steps: {}, info: {}, hints: [], t0: performance.now() })
    setShowResult(true)
    go('/runs', { slug, code: ed.text }, 'submit')
  }
  const act = (action) => {
    if (action === 'reveal' && !window.confirm('Show the reference solution? This problem will be marked as assisted.')) return
    const runId = r.awaiting.run_id
    setR((v) => ({ ...v, awaiting: null }))
    go(`/runs/${runId}/resume`, { value: { action } }, 'ai')
  }
  const askAI = (draft) => {
    setChatDraft(draft)
    setAi(true)
  }
  const thread = useLatestThread('problem', slug)
  const [chatKey, setChatKey] = useState(0)
  const [vizToken, setVizToken] = useState(0)
  const [vizSrc, setVizSrc] = useState('case')
  const [exec, setExec] = useState(null)
  const [clearing, setClearing] = useState(false)
  // Conversations are kept per problem; this deletes every saved one for this problem and starts fresh.
  const clearChat = async () => {
    if (!window.confirm(`Clear your conversation about ${q?.title || 'this problem'}? The saved messages are deleted; your attempts, hints and habits stay.`)) return
    setClearing(true)
    const list = await api.chats('problem', slug).catch(() => [])
    await Promise.all(list.map((t) => api.deleteChat(t.id).catch(() => {})))
    thread.set(null)
    setChatKey((k) => k + 1)
    setClearing(false)
  }
  // Open the Visualize tab (taller panel) and run it on a case or on the smallest failing input
  const openViz = (src) => {
    setVizSrc(src)
    setTestsOpen(true)
    setConTab('viz')
    setTestsH((h) => Math.max(h, Math.round(window.innerHeight * 0.5)))
    setVizToken((t) => t + 1)
  }
  vizRef.current = () => openViz('case')


  // ---- shortcuts and palette actions (declared before any early return)
  const runRef = useRef(null)
  const submitRef = useRef(null)
  runRef.current = runCases
  submitRef.current = submit
  useEffect(() => {
    if (reading) return undefined
    const onKey = (e) => {
      const act = { run: () => runRef.current?.(), submit: () => submitRef.current?.(), tests: () => setTestsOpen((v) => !v),
        result: () => toggleResultRef.current?.(), problem: () => setLeftOpen((v) => !v), zen: () => setZen((v) => !v),
        visualize: () => vizRef.current?.(), next: () => goRef.current?.(1), prev: () => goRef.current?.(-1) }
      const id = Object.keys(act).find((k) => isKey(e, k))
      if (id) { e.preventDefault(); act[id]() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [reading, setZen, setTestsOpen, setLeftOpen])
  usePaletteActions([
    { label: 'Run the examples', keys: keyLabel(keys.run), icon: 'play', run: () => runRef.current?.() },
    { label: 'Submit (all tests + adversary)', keys: keyLabel(keys.submit), icon: 'bolt', run: () => submitRef.current?.() },
    { label: 'Visualize your code step by step', keys: keyLabel(keys.visualize), icon: 'eye', run: () => vizRef.current?.() },
    { label: 'Show the last result', keys: keyLabel(keys.result), icon: 'panelRight', run: () => toggleResultRef.current?.() },
    { label: 'Next problem', keys: keyLabel(keys.next), icon: 'arrow', run: () => goRef.current?.(1) },
    { label: 'Previous problem', keys: keyLabel(keys.prev), icon: 'chevLeft', run: () => goRef.current?.(-1) },
    { label: 'Ask AI about this problem', keys: keyLabel(keys.ai), icon: 'spark', run: () => setAi(true) },
    { label: 'Toggle zen mode', keys: keyLabel(keys.zen), icon: 'maximize', run: () => setZen((v) => !v) },
    { label: 'Toggle the tests panel', keys: keyLabel(keys.tests), icon: 'panelBottom', run: () => setTestsOpen((v) => !v) },
    { label: 'Toggle the problem panel', keys: keyLabel(keys.problem), icon: 'panelLeft', run: () => setLeftOpen((v) => !v) },
    { label: 'Open the notes', icon: 'book', to: `/notes/${slug}` },
  ], [slug, keys])
  const startCoding = () => {
    localStorage.setItem(seenKey, '1')
    setLeft('desc')
    document.querySelector('.ed-input')?.focus()
  }

  // zen = the browser's own full screen too; leaving it (Esc, F11) leaves zen
  useEffect(() => {
    const el = document.documentElement
    if (zen && !document.fullscreenElement) el.requestFullscreen?.().catch(() => {})
    if (!zen && document.fullscreenElement) document.exitFullscreen?.().catch(() => {})
  }, [zen])
  useEffect(() => {
    const sync = () => { if (!document.fullscreenElement) setZen(false) }
    document.addEventListener('fullscreenchange', sync)
    return () => { document.removeEventListener('fullscreenchange', sync); if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {}) }
  }, [setZen])
  if (missing) {
    return <div className="page"><div className="empty-state glass"><h2>Not published yet</h2><p className="muted">This question's pack is still being written and verified.</p><Link to="/problems" className="btn btn-primary">Back to problems</Link></div></div>
  }
  if (!q) return <div className="page"><div className="empty-state glass"><Dots /></div></div>

  const subs = attempts.map((a) => ({
    id: a.id, v: V_SHORT[a.verdict], passed: a.passed, total: a.total, when: ago(a.created_at), hints: a.hint_level,
    ms: a.runtime_ms, code: a.code, input: a.ce && show(a.ce.input), expected: a.ce && show(a.ce.expected),
    got: a.ce && ('error' in a.ce ? a.ce.error : show(a.ce.got)),
  }))
  const lastHint = r?.hints?.at(-1)
  const aw = r?.awaiting
  const lastRun = r?.verdict
    ? { verdict: r.verdict, passed: r.tests?.passed, total: r.tests?.total, ce: r.ce, mistake: r.rule,
        complexity: r.complexity?.your_time && `yours ${r.complexity.your_time} time / ${r.complexity.your_space} space; best ${r.complexity.best_time} / ${r.complexity.best_space}` }
    : runRes && { verdict: runRes.verdict, passed: runRes.results?.filter((x) => x.ok).length, total: runRes.cases.length,
        ce: (() => { const i = runRes.results?.findIndex((x) => !x.ok); return i >= 0 ? { input: runRes.cases[i].orig, expected: runRes.cases[i].output, ...('error' in runRes.results[i] ? { error: runRes.results[i].error } : { got: runRes.results[i].got }) } : null })() }
  const ready = runner === 'ready'

  if (reading) return <ReadingProblem q={q} slug={slug} attempts={attempts} />
  const result = (r || busy === 'submit') && showResult
  const aiPane = ai
  const resultShown = !!(r && showResult && (screen === 'monitor' || !ai))
  const at = order.findIndex((x) => x.slug === slug)
  const prevQ = at > 0 ? order[at - 1] : null
  const nextQ = at >= 0 && at < order.length - 1 ? order[at + 1] : null
  goRef.current = (dir) => { const t = dir > 0 ? nextQ : prevQ; if (t) navigate(`/problems/${t.slug}`) }
  const toggleResult = () => {
    if (!r) return
    if (resultShown) { setShowResult(false); return }
    setShowResult(true)
    if (screen !== 'monitor') setAi(false)  // one right pane at a time below a monitor
  }
  toggleResultRef.current = toggleResult
  // laptop and compact: one right pane at a time (AI wins while open); monitor: both
  const both = screen === 'monitor'
  const showRes = result && (both || !aiPane)
  const overlay = screen === 'compact'
  const crumbs = slot && createPortal(
    <div className="ws-bar">
      <div className="ws-crumbs">
        <Link to={`/problems?pattern=${encodeURIComponent(q.pattern)}`}>{q.pattern}</Link><Icon name="chevRight" size={12} />
        <strong>{q.title}</strong><Diff d={q.difficulty} />
        {at >= 0 && (
          <span className="ws-qnav">
            <button className="icon-btn" disabled={!prevQ} onClick={() => goRef.current(-1)} aria-label="Previous problem"
              title={prevQ ? `Previous: ${prevQ.title} (${keyLabel(keys.prev)})` : 'This is the first problem'}><Icon name="chevLeft" size={15} /></button>
            <span className="ws-qpos">{at + 1} / {order.length}</span>
            <button className="icon-btn" disabled={!nextQ} onClick={() => goRef.current(1)} aria-label="Next problem"
              title={nextQ ? `Next: ${nextQ.title} (${keyLabel(keys.next)})` : 'This is the last problem'}><Icon name="chevRight" size={15} /></button>
          </span>
        )}
      </div>
      <div className="ws-run">
        {!ready && <span className="muted small">{runner === 'error' ? 'Python failed to load' : 'Loading Python…'}</span>}
        <button className="btn btn-ghost btn-sm" onClick={runCases} disabled={!!busy || !ready} title={`Run the examples (${keyLabel(keys.run)})`}>
          {busy === 'run' ? <Dots /> : <><Icon name="play" size={12} fill /><span>Run</span><kbd>{keyLabel(keys.run)}</kbd></>}
        </button>
        <button className="btn btn-brand btn-sm" onClick={submit} disabled={!!busy || !ready} title={`Submit (${keyLabel(keys.submit)})`}>
          {busy === 'submit' ? <Dots /> : <><Icon name="bolt" size={13} fill /><span>Submit</span><kbd className="kbd-on-brand">{keyLabel(keys.submit)}</kbd></>}
        </button>
      </div>
      <div className="ws-toggles">
        <button className={`icon-btn ${leftOpen ? 'is-on' : ''}`} aria-pressed={leftOpen} onClick={() => setLeftOpen((v) => !v)} title={`Problem panel (${keyLabel(keys.problem)})`} aria-label="Problem panel"><Icon name="panelLeft" size={16} /></button>
        <button className={`icon-btn ${testsOpen ? 'is-on' : ''}`} aria-pressed={testsOpen} onClick={() => setTestsOpen((v) => !v)} title={`Tests (${keyLabel(keys.tests)})`} aria-label="Tests panel"><Icon name="panelBottom" size={16} /></button>
        <button className={`icon-btn ${resultShown ? 'is-on' : ''}`} aria-pressed={resultShown} disabled={!r} onClick={toggleResult} title={r ? `Last result (${keyLabel(keys.result)})` : 'No result yet: submit first'} aria-label="Result pane"><Icon name="panelRight" size={16} /></button>
        <button className="icon-btn" onClick={() => setZen((v) => !v)} title={`Zen mode (${keyLabel(keys.zen)})`} aria-label="Zen mode"><Icon name="maximize" size={16} /></button>
      </div>
    </div>, slot)

  const resultPane = showRes && (
    <section className={`ide-pane ide-result ${overlay ? 'is-over' : ''}`} aria-label="Result">
      <header className="pane-head">
        <strong><Icon name="bolt" size={14} />Result</strong>
        {r?.verdict && <span className={r.verdict === 'accepted' ? 'v-ok' : 'v-bad'}>{VERDICT_LABEL[r.verdict]}</span>}
        <button className="icon-btn" aria-label="Close result" onClick={() => setShowResult(false)}><Icon name="close" size={14} /></button>
      </header>
      <div className="pane-body lc-result">
        {!r?.verdict && !r?.error && <div className="lc-judging"><Dots /> Judging in your browser: every test, then the adversary…</div>}
        {r?.verdict && (() => {
          const ok = r.verdict === 'accepted'
          const stats = [
            r.tests && { k: 'Tests', v: `${r.tests.passed}/${r.tests.total}`, ic: 'check' },
            ok && r.tries && { k: 'Adversary', v: `${r.tries} tries`, sub: 'none broke it', ic: 'shield' },
            r.ms != null && { k: 'Judged in', v: r.ms < 1000 ? `${r.ms} ms` : `${(r.ms / 1000).toFixed(1)} s`, ic: 'clock' },
            subs.length > 0 && { k: 'Attempts', v: subs.length, ic: 'replay' },
          ].filter(Boolean)
          return (
            <div className={`rs-hero ${ok ? 'is-ok' : 'is-bad'}`}>
              <div className="rs-top">
                <span className="rs-ic"><Icon name={ok ? 'check' : 'close'} size={20} stroke={2.6} /></span>
                <div>
                  <strong>{VERDICT_LABEL[r.verdict]}</strong>
                  <span>{ok ? `${q.title} solved` : r.hunted ? 'Your tests pass, but the adversary found a failing input' : r.tests ? `${r.tests.total - r.tests.passed} of ${r.tests.total} tests failed` : 'See the failing test below'}</span>
                </div>
              </div>
              {stats.length > 0 && <div className="rs-stats" data-n={stats.length}>{stats.map((x) => (
                <div key={x.k}><span><Icon name={x.ic} size={12} />{x.k}</span><b>{x.v}</b>{x.sub && <small>{x.sub}</small>}</div>))}</div>}
            </div>
          )
        })()}
        {r?.verdict === 'accepted' && nextQ && (
          <Link to={`/problems/${nextQ.slug}`} className="rs-next is-main">
            <span className="rs-next-tx">
              <small>Up next</small>
              <b>{nextQ.title}</b>
              <span className="rs-next-meta"><i className={`dif dif-${(nextQ.difficulty || '').toLowerCase()}`}>{nextQ.difficulty}</i>{nextQ.pattern}</span>
            </span>
            <span className="rs-next-go"><Icon name="arrow" size={16} /></span>
          </Link>
        )}
        {r?.firstFail && r.verdict !== 'accepted' && (
          <div className="lc-failcase">
            <span className="eyebrow">First failing test</span>
            <div className="case-out">
              <span className="case-lbl">Input</span>
              <code className="case-val">{paramNames(q.schema).map((n) => `${n} = ${JSON.stringify(r.firstFail.input?.[n])}`).join(', ')}</code>
              <span className="case-lbl">Output</span>
              <code className="case-val bad">{'error' in r.firstFail ? r.firstFail.error : JSON.stringify(r.firstFail.got)}</code>
              <span className="case-lbl">Expected</span>
              <code className="case-val">{JSON.stringify(r.firstFail.expected)}</code>
            </div>
          </div>
        )}
        {r?.ce && <LiveCE ce={r.ce} rule={r.rule} onVisualize={() => openViz('ce')} />}
        {r?.trace && <TraceView trace={r.trace} schema={q.schema} onLine={setTraceLine} />}
        {r && Object.keys(r.steps).some((k) => ['diagnose', 'validate', 'retrieve', 'hint', 'complexity'].includes(k)) && (
          <div className="msg msg-agent"><div className="msg-title">AI steps you asked for</div>
            <LiveSteps steps={r.steps} info={r.info} only={['diagnose', 'validate', 'fingerprint', 'retrieve', 'hint', 'complexity']} /></div>
        )}
        {r?.abstain && <div className="msg msg-agent msg-note"><Icon name="browser" size={15} /> {r.abstain}</div>}
        {[...new Set(r?.warnings || [])].map((w, i) => <div key={`w${i}`} className="msg msg-agent msg-note"><Icon name="alert" size={15} /> {w}</div>)}
        {r?.rejections?.length > 0 && (
          <details className="msg msg-agent msg-note guard-log">
            <summary><Icon name="alert" size={15} /> The guard rejected {r.rejections.length} draft problem{r.rejections.length === 1 ? '' : 's'}</summary>
            <ul>{r.rejections.map((x, i) => <li key={i}>{x}</li>)}</ul>
          </details>
        )}
        {r?.hints.length > 0 && (
          <div className="ladder-steps" aria-label="Hint ladder">
            {[1, 2, 3, 4, 5].map((l) => <span key={l} className={l <= lastHint.level ? 'is-on' : ''}>{l === 5 ? 'Solution' : `Hint ${l}`}</span>)}
          </div>
        )}
        {r?.hints.map((h, i) => (
          <div key={i} className="msg msg-hint">
            <div className="hint-head">
              <span className="eyebrow">{h.level === 5 ? 'Solution' : `Hint ${h.level}`}{h.level < 5 && <span className="hint-src"> · {h.source === 'llm' ? 'from your code' : 'curated'}</span>}</span>
            </div>
            {h.level === 5 ? <SolutionView text={h.text} /> : <p>{h.text}</p>}
            {h.personal && <Link to="/review?tab=habits" className="blind"><Icon name="target" size={15} /><span>{h.personal}</span></Link>}
          </div>
        ))}
        {r?.complexity && <ComplexityCard c={r.complexity} accepted={r.verdict === 'accepted'} />}
        {busy === 'ai' && <div className="lc-judging"><Dots /> Working on it…</div>}
        {aw && (() => {
          const ok = r.verdict === 'accepted'
          const rows = [
            aw.stage === 'result' && aw.can_hint && { ic: 'bulb', t: 'Get a hint', d: 'A nudge written from your code', on: () => act('hint'), main: true },
            aw.stage === 'hint' && aw.can_next && { ic: 'bulb', t: `Next hint (${lastHint.level + 1})`, d: 'A little more direct than the last one', on: () => act('next'), main: true },
            aw.can_complexity && !r.complexity && { ic: 'trend', t: 'Analyze complexity', d: 'Time and space, next to the best known bounds', on: () => act('complexity') },
            { ic: 'spark', t: 'Ask AI', d: ok ? 'Can my solution be improved?' : 'Why does my code fail on the smallest input?', on: () => askAI(ok ? 'Can my solution be improved?' : 'Why does my code fail on the smallest failing input?') },
            { ic: 'eye', t: 'Visualize a run', d: 'Step through your code line by line', on: () => openViz('case') },
            aw.stage === 'hint' && aw.can_reveal && { ic: 'book', t: 'Show solution', d: 'Marks this problem as assisted', on: () => act('reveal') },
          ].filter(Boolean)
          return (
            <div className="rs-acts">
              <span className="eyebrow">{ok ? 'Keep learning from it' : 'Want help? Nothing runs until you choose'}</span>
              {rows.map((x) => (
                <button key={x.t} className={`rs-act ${x.main ? 'is-main' : ''}`} onClick={x.on} disabled={busy === 'ai'}>
                  <span className="rs-act-ic"><Icon name={x.ic} size={15} /></span>
                  <span className="rs-act-tx"><b>{x.t}</b><small>{x.d}</small></span>
                  <Icon name="chevRight" size={14} />
                </button>
              ))}
            </div>
          )
        })()}
        {r?.error && <div className="msg msg-agent msg-note"><Icon name="alert" size={15} /> {r.error}</div>}
        {r?.verdict && r.verdict !== 'accepted' && nextQ && (
          <Link to={`/problems/${nextQ.slug}`} className="rs-skip">Stuck? Skip to <b>{nextQ.title}</b><Icon name="arrow" size={13} /></Link>
        )}
      </div>
    </section>
  )

  const aiPaneEl = aiPane && (
    <section className={`ide-pane ide-ai ${overlay ? 'is-over' : ''}`} aria-label="AI">
      <header className="pane-head">
        <strong><Icon name="spark" size={14} />Ask AI</strong>
        <span className="muted small">{keyLabel(keys.ai)}</span>
        {thread.id && <button className="btn btn-sm btn-ghost ai-clear" onClick={clearChat} disabled={clearing} title="Delete this conversation and start a new one">
          <Icon name="trash" size={13} />{clearing ? 'Clearing…' : 'Clear chat'}</button>}
        <button className="icon-btn" aria-label="Close AI" onClick={() => setAi(false)}><Icon name="close" size={14} /></button>
      </header>
      {thread.ready ? (
        <ChatPanel key={`${slug}-${chatKey}`} autoFocus mode="problem" offers={aw && ((aw.stage === 'result' && aw.can_hint) || (aw.stage === 'hint' && aw.can_next))
          ? { onHint: () => act(aw.stage === 'hint' ? 'next' : 'hint') } : null} slug={slug} threadId={thread.id} onThread={thread.set} draft={chatDraft} onDraftUsed={() => setChatDraft(null)}
          extra={() => ({ slug, code: ed.text, last_run: lastRun || null })}
          placeholder="Ask about this problem or your code… (Enter to send)"
          intro={<><h3>Ask about {q.title}</h3><p className="muted small">The AI sees the problem, your current code and your last result. It guides you; it won't hand you the solution until you solve it.</p></>}
          suggestions={['Why does my code fail?', 'What edge cases should I test?', 'Explain the pattern behind this problem', 'Is my approach efficient enough?']} />
      ) : <div className="pane-body"><Dots /></div>}
    </section>
  )

  const lastMs = runRes?.ms
  return (
    <div className={`ide ${leftOpen ? '' : 'left-closed'} is-${screen}`}
      style={{ ...(leftOpen && lw ? { '--lw': `${lw}px` } : {}), ...(pw ? { '--pw': `${pw}px` } : {}) }}>
      {crumbs}
      {zen && (
        <div className="zen-bar" role="toolbar" aria-label="Zen mode">
          <span className="zen-title">{q.title}</span>
          <button className="btn btn-ghost btn-sm" onClick={runCases} disabled={!!busy || !ready} title={`Run the examples (${keyLabel(keys.run)})`}>
            {busy === 'run' ? <Dots /> : <><Icon name="play" size={12} fill />Run</>}
          </button>
          <button className="btn btn-brand btn-sm" onClick={submit} disabled={!!busy || !ready} title={`Submit (${keyLabel(keys.submit)})`}>
            {busy === 'submit' ? <Dots /> : <><Icon name="bolt" size={13} fill />Submit</>}
          </button>
          <button className="btn btn-ghost btn-sm" onClick={() => setZen(false)} title={`Leave zen mode (${keyLabel(keys.zen)} or Esc)`}><Icon name="close" size={13} />Exit</button>
        </div>
      )}
      <section ref={leftRef} className={`ide-left ${leftOpen ? '' : 'is-closed'}`} aria-label="Problem">
        {leftOpen && <VSplit side="left" label="Resize the problem panel" onReset={() => setLw(null)}
          onDrag={(dx) => setLw((w) => clampW((w ?? leftRef.current?.offsetWidth ?? 400) + dx))} />}
        {leftOpen ? (
          <>
            <div className="lc-tabs">
              <button className={left === 'understand' ? 'is-on' : ''} onClick={() => setLeft('understand')} title="Read the problem and predict an example before coding"><Icon name="brain" size={14} />Understand</button>
              <button className={left === 'desc' ? 'is-on' : ''} onClick={() => setLeft('desc')}><Icon name="book" size={14} />Description</button>
              <button className={left === 'subs' ? 'is-on' : ''} onClick={() => setLeft('subs')}>
                <Icon name="clock" size={14} />Submissions{subs.length > 0 && <b className="ed-count">{subs.length}</b>}
              </button>
              <button className="icon-btn lc-collapse" aria-label={`Collapse (${keyLabel(keys.problem)})`} title={`Collapse (${keyLabel(keys.problem)})`} onClick={() => setLeftOpen(false)}><Icon name="chevLeft" size={15} /></button>
            </div>
            <div className="lc-pane">
              {left === 'understand' && <Understand q={q} onStart={startCoding} />}
              {left === 'desc' && <Description q={q} slug={slug} />}
              {left === 'subs' && <Submissions key={subs.length} items={subs} onLoad={(code) => setEd({ text: code, caret: code.length })} />}
            </div>
          </>
        ) : (
          <div className="ide-strip">
            <button className="icon-btn" aria-label={`Open the problem (${keyLabel(keys.problem)})`} title={`Problem (${keyLabel(keys.problem)})`} onClick={() => setLeftOpen(true)}><Icon name="chevRight" size={15} /></button>
            <button className="icon-btn" aria-label="Description" title="Description" onClick={() => { setLeft('desc'); setLeftOpen(true) }}><Icon name="book" size={15} /></button>
            <button className="icon-btn" aria-label="Submissions" title="Submissions" onClick={() => { setLeft('subs'); setLeftOpen(true) }}><Icon name="clock" size={15} /></button>
          </div>
        )}
      </section>

      <section className="ide-center">
        <div className="editor ide-editor">
          <div className="ed-head">
            <div className="ed-tabs"><span className="ed-tab is-active"><i className="py" />solution.py</span></div>
            {traceLine !== null && <Ink tone="red" size="sm" arrow="down" className="ed-flagnote" key={traceLine}>line {traceLine} is where it goes wrong</Ink>}
            {r?.verdict && !resultShown && (
              <button className={`btn btn-sm ed-lastres ${r.verdict === 'accepted' ? 'is-ok' : 'is-bad'}`} onClick={toggleResult} title={`Show the last result (${keyLabel(keys.result)})`}>
                <i />{VERDICT_LABEL[r.verdict]}<Icon name="chevRight" size={13} />
              </button>
            )}
            <button className="btn btn-sm btn-ghost ed-viz" title={`Step through your code line by line (${keyLabel(keys.visualize)})`} onClick={() => openViz('case')}><Icon name="eye" size={13} />Visualize</button>
            <button className="btn btn-sm btn-ghost ed-reset" title="Put the starting template back" disabled={ed.text === q.starter}
              onClick={() => { if (ed.text.trim() === '' || window.confirm('Reset to the starting template? Your current code in this editor will be replaced.')) { setEd({ text: q.starter, caret: q.starter.length }); setTraceLine(null) } }}>
              <Icon name="replay" size={13} />Reset template
            </button>
          </div>
          <Suspense fallback={<div className="cm-host cm-loading"><Dots /></div>}>
            <CodeEditor value={ed.text} onChange={(text, caret) => setEd({ text, caret })} bugLine={traceLine === null ? null : traceLine - 1} exec={conTab === 'viz' && testsOpen ? exec : null}
              tab={editorPrefs().tab} label={`Your solution to ${q.title}`} />
          </Suspense>
        </div>
        {testsOpen && (
          <>
            <Splitter onDrag={(dy) => setTestsH((h) => Math.max(120, Math.min(window.innerHeight * 0.6, h - dy)))} />
            <div className="ide-tests" style={{ height: testsH }}>
              <Console q={q} cases={cases} setCases={setCases} result={runRes} tab={conTab} setTab={setConTab} sel={sel} setSel={setSel}
                viz={{ code: ed.text, token: vizToken, src: vizSrc, setSrc: setVizSrc, ce: r?.ce?.input || null, onLine: setExec }} />
            </div>
          </>
        )}
      </section>

      {(resultPane || aiPaneEl) && (
        <div ref={rightRef} className={`ide-right ${resultPane && aiPaneEl ? 'is-two' : ''}`}>
          {!overlay && <VSplit side="right" label="Resize the result and AI panel" onReset={() => setPw(null)}
            onDrag={(dx) => setPw((w) => clampW((w ?? rightRef.current?.firstElementChild?.nextElementSibling?.offsetWidth ?? 400) - dx))} />}
          {resultPane}{aiPaneEl}
        </div>
      )}

      <footer className="ide-status">
        <span className={ready ? 'st-ok' : runner === 'error' ? 'st-bad' : ''}><i />{ready ? 'Python ready' : runner === 'error' ? 'Python failed to load' : 'Loading Python…'}</span>
        {lastMs != null && <span>Last run {lastMs} ms</span>}
        {busy === 'submit' && <span className="st-busy"><Dots /> Adversary hunting for a failing input…</span>}
        <span>{(() => { const c = readChoice(); return c ? `AI: your ${providerName(c.provider)} key` : 'AI: no key (curated hints only)' })()}</span>
        <span className="st-right">Saved in this browser · {keyLabel(keys.palette)} commands · <Link to="/settings?tab=keys">Shortcuts</Link></span>
      </footer>
    </div>
  )
}

/* Drag handle between the editor and the tests. */
function Splitter({ onDrag }) {
  const down = (e) => {
    e.preventDefault()
    let y = e.clientY
    document.body.classList.add('is-resizing-y')
    const move = (ev) => { onDrag(ev.clientY - y); y = ev.clientY }
    const up = () => { document.body.classList.remove('is-resizing-y'); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  return <div className="ide-split" role="separator" aria-orientation="horizontal" aria-label="Resize the tests panel" onPointerDown={down} />
}

/* Drag handle on a side panel's edge; double-click puts the width back. */
function VSplit({ side, label, onDrag, onReset }) {
  const down = (e) => {
    e.preventDefault()
    let x = e.clientX
    document.body.classList.add('is-resizing')
    const move = (ev) => { onDrag(ev.clientX - x); x = ev.clientX }
    const up = () => { document.body.classList.remove('is-resizing'); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  const key = (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); onDrag((e.key === 'ArrowRight' ? 1 : -1) * 24) }
  }
  return <div className={`ide-vsplit is-${side}`} role="separator" aria-orientation="vertical" aria-label={label} tabIndex={0}
    title="Drag to resize · double-click to reset" onPointerDown={down} onDoubleClick={onReset} onKeyDown={key} />
}

/* A layout choice remembered in this browser. */
function usePref(key, initial) {
  const [v, setV] = useState(() => {
    try { const x = localStorage.getItem(key); return x === null ? initial : JSON.parse(x) } catch { return initial }
  })
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(v)) } catch { /* storage unavailable */ } }, [key, v])
  return [v, setV]
}

/* First visit: read the problem and predict one example before coding. One click skips it. */
function Understand({ q, onStart }) {
  const ex = q.examples[0]
  const names = paramNames(q.schema)
  const [guess, setGuess] = useState('')
  const [verdict, setVerdict] = useState(null)
  const check = () => {
    let g
    try { g = JSON.parse(guess) } catch { g = guess.trim() }
    setVerdict(JSON.stringify(g) === JSON.stringify(ex.output) ? 'ok' : 'no')
  }
  return (
    <div className="lc-desc understand">
      <span className="eyebrow">Before you code</span>
      <h1>{q.title}</h1>
      <p className="lc-summary">{q.summary}</p>
      {ex && (
        <div className="predict">
          <strong>Predict the output</strong>
          <pre>{names.map((n) => `${n} = ${JSON.stringify(ex.input[n])}`).join('\n')}</pre>
          <label className="predict-row">
            <span className="sr-only">Your answer</span>
            <input value={guess} onChange={(e) => { setGuess(e.target.value); setVerdict(null) }} placeholder="Your answer, e.g. [0, 1]"
              onKeyDown={(e) => { if (e.key === 'Enter' && guess.trim()) check() }} />
            <button className="btn btn-ghost btn-sm" onClick={check} disabled={!guess.trim()}>Check</button>
          </label>
          {verdict === 'ok' && <p className="v-ok"><Icon name="check" size={13} stroke={2.6} /> Right. You understand the task.</p>}
          {verdict === 'no' && <p className="v-bad">Not quite: it returns <code>{JSON.stringify(ex.output)}</code>. Reread the summary with that in mind.</p>}
        </div>
      )}
      {q.constraints?.length > 0 && <div className="lc-cons"><strong>Constraints</strong><ul>{q.constraints.map((c) => <li key={c}><code>{c}</code></li>)}</ul></div>}
      <div className="understand-go">
        <button className="btn btn-primary" onClick={onStart}><Icon name="code" size={14} />Start coding</button>
        <button className="link-btn" onClick={onStart}>Skip</button>
      </div>
    </div>
  )
}

/* Phone: the problem, your last submission and hints, read-only; Send to laptop pins it to Today. */
function ReadingProblem({ q, slug, attempts }) {
  const [pinned, setPinned] = useState(false)
  const last = attempts[0]
  const names = paramNames(q.schema)
  const pin = async () => { try { await api.pin(slug); setPinned(true) } catch { /* offline */ } }
  return (
    <div className="page read-problem">
      <ReadingNote>Reading mode. Code, run and get hints on a laptop.</ReadingNote>
      <h1 className="reading-h1">{q.title}</h1>
      <div className="row-gap"><Diff d={q.difficulty} /><span className="pill">{q.pattern}</span></div>
      <button className={`btn ${pinned ? 'btn-ghost' : 'btn-primary'} read-pin`} onClick={pin} disabled={pinned}>
        <Icon name={pinned ? 'check' : 'laptop'} size={15} />{pinned ? 'Pinned to the top of Today' : 'Send to laptop'}
      </button>
      <p className="lc-summary">{q.summary}</p>
      {q.examples.map((ex, i) => (
        <div key={i} className="lc-example"><strong>Example {i + 1}</strong>
          <pre><b>Input:</b> {names.map((n) => `${n} = ${JSON.stringify(ex.input[n])}`).join(', ')}{'\n'}<b>Output:</b> {JSON.stringify(ex.output)}</pre></div>
      ))}
      {q.constraints?.length > 0 && <div className="lc-cons"><strong>Constraints</strong><ul>{q.constraints.map((c) => <li key={c}><code>{c}</code></li>)}</ul></div>}
      {last && (
        <section className="read-last">
          <h2 className="sec-h">Your last submission · {ago(last.created_at)}</h2>
          <p className={last.verdict === 'accepted' ? 'v-ok' : 'v-bad'}><strong>{VERDICT_LABEL[last.verdict]}</strong> · {last.passed}/{last.total} tests{last.hint_level ? ` · ${last.hint_level} hint${last.hint_level > 1 ? 's' : ''}` : ''}</p>
          {last.ce && <p className="small">Fails on <code>{JSON.stringify(last.ce.input)}</code>: expected <code>{JSON.stringify(last.ce.expected)}</code>, got <code>{'error' in last.ce ? last.ce.error : JSON.stringify(last.ce.got)}</code></p>}
          <pre className="read-code">{last.code}</pre>
        </section>
      )}
      <Link to={`/notes/${slug}`} className="btn btn-ghost"><Icon name="book" size={14} />Read the notes</Link>
    </div>
  )
}

export default function Workspace() {
  const { slug = HERO_SLUG } = useParams()
  const { mode } = useUser()
  if (mode === 'live') return <LiveWorkspace key={slug} slug={slug} />
  return <DemoWorkspace key={slug} />
}

