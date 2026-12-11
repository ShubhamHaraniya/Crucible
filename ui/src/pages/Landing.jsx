import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { runInBrowser } from '../api'
import { PROBLEMS, PROVIDERS } from '../data'
import { Dots, Icon, Logo, ThemeToggle, useScreen } from '../ui'
import { LiveCE, TraceView, highlight } from './Workspace'

/* ================================================================
   Break it (Studio Path landing): a real run, no sign-up. A buggy Two Sum, the same Python harness the app uses,
   running in this browser: the adversary hunts for an input, shrinks it, and traces the code on it.
   The reference and generators are Crucible's own Two Sum pack.
   ================================================================ */
const BI_SCHEMA = { fn: 'twoSum', params: [{ name: 'nums', type: 'List[int]' }, { name: 'target', type: 'int' }], returns: 'List[int]', compare: 'unordered' }
const BI_BUGGY = `class Solution:
    def twoSum(self, nums: List[int], target: int) -> List[int]:
        seen = {}
        for i, x in enumerate(nums):
            seen[x] = i
            if target - x in seen:
                return [seen[target - x], i]
        return []`
const BI_REF = `class Solution:
    def twoSum(self, nums: List[int], target: int) -> List[int]:
        seen = {}
        for i, x in enumerate(nums):
            need = target - x
            if need in seen:
                return [seen[need], i]
            seen[x] = i
        return []`
const BI_GEN = `def _plant(rng, nums):
    i, j = rng.sample(range(len(nums)), 2)
    return {'nums': nums, 'target': nums[i] + nums[j]}

def gen_small(rng, n):
    return _plant(rng, [rng.randint(-5, 5) for _ in range(rng.randint(2, n + 2))])

def gen_wide(rng, n):
    return _plant(rng, [rng.randint(-1000, 1000) for _ in range(rng.randint(2, n + 2))])

def valid(inp):
    nums, target = inp['nums'], inp['target']
    if not (isinstance(nums, list) and 2 <= len(nums) <= 10000 and isinstance(target, int)):
        return False
    return sum(1 for i in range(len(nums)) for j in range(i + 1, len(nums)) if nums[i] + nums[j] == target) == 1`

function BreakIt() {
  const [st, setSt] = useState('idle') // idle | loading | hunting | done | error
  const [res, setRes] = useState(null)
  const [line, setLine] = useState(null)
  const [tab, setTab] = useState('ce')
  const t0 = useRef(0)
  const go = async () => {
    setSt('loading'); setRes(null); setLine(null); setTab('ce')
    t0.current = performance.now()
    try {
      const timer = setTimeout(() => setSt((s) => (s === 'loading' ? 'hunting' : s)), 2500)
      const r = await runInBrowser({ kind: 'hunt', code: BI_BUGGY, reference: BI_REF, schema: BI_SCHEMA, generators: BI_GEN, budget: 400, seed: 3, trace: true })
      clearTimeout(timer)
      if (!r?.failure) throw new Error('no failure')
      setRes({ ...r, ms: Math.round(performance.now() - t0.current) })
      setSt('done')
    } catch { setSt('error') }
  }
  const busy = st === 'loading' || st === 'hunting'
  const lines = BI_BUGGY.split('\n')
  const bug = st === 'done' ? (line || 7) : null
  return (
    <div className={`bi2 is-${st}`}>
      <div className="bi2-win">
        <header className="bi2-bar">
          <span className="bi2-dots" aria-hidden="true"><i /><i /><i /></span>
          <span className="bi2-tab"><i />two_sum.py</span>
          <span className="bi2-q">{st === 'done' ? <>Bug on line <b>{bug}</b></> : 'Can you spot the bug?'}</span>
        </header>
        <pre className="bi2-code">{lines.map((l, i) => (
          <span key={i} className={bug === i + 1 ? 'is-hot' : ''}><b>{i + 1}</b>{highlight(l).map((t, j) => <i key={j} className={t.cls}>{t.t}</i>)}{'\n'}</span>
        ))}</pre>
        <footer className="bi2-run">
          <button className="bi2-go" onClick={go} disabled={busy}>
            {st === 'loading' ? <><Dots /> Loading Python</> : st === 'hunting' ? <><Dots /> Hunting</> : <><Icon name="bolt" size={15} fill />{st === 'done' ? 'Break it again' : 'Break it'}</>}
          </button>
          <span className="bi2-status">
            {st === 'idle' ? 'Runs in your browser · no account needed'
              : st === 'done' ? <><i className="ok" />Broken in {(res.ms / 1000).toFixed(1)} s after {res.tries} inputs</>
                : st === 'error' ? 'Python could not load here. Try again, or open the app.'
                  : <><i className="busy" />{st === 'loading' ? 'First run downloads Python (about 10 MB) once' : 'Trying inputs against the reference…'}</>}
          </span>
        </footer>
      </div>

      {st !== 'done' ? (
        <ol className="bi2-steps">
          {[['bolt', 'Fuzz', 'Up to 400 inputs vs a correct solution'], ['target', 'Shrink', 'Down to the smallest one that fails'], ['eye', 'Replay', 'Your code, step by step, on it']].map(([ic, t, d], i) => (
            <li key={t} className={busy ? 'is-busy' : ''} style={{ animationDelay: `${i * 0.25}s` }}><span><Icon name={ic} size={15} /></span><strong>{t}</strong><small>{d}</small></li>
          ))}
        </ol>
      ) : res && (
        <div className="bi2-res">
          <div className="bi2-tabs" role="tablist">
            <button role="tab" aria-selected={tab === 'ce'} className={tab === 'ce' ? 'is-on' : ''} onClick={() => setTab('ce')}><Icon name="target" size={14} />Smallest input</button>
            {res.trace && <button role="tab" aria-selected={tab === 'trace'} className={tab === 'trace' ? 'is-on' : ''} onClick={() => setTab('trace')}><Icon name="eye" size={14} />Step through</button>}
            <Link to="/signin?mode=signup" className="bi2-cta">Fix it in the app <Icon name="arrow" size={14} /></Link>
          </div>
          <div className="bi2-body">
            {tab === 'ce' ? <LiveCE ce={res.failure} /> : <TraceView trace={res.trace} schema={BI_SCHEMA} onLine={setLine} />}
          </div>
        </div>
      )}
    </div>
  )
}

function HabitRing() {
  const ref = useRef(null)
  const [on, setOn] = useState(false)
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setOn(true), { threshold: 0.6 })
    if (ref.current) io.observe(ref.current)
    return () => io.disconnect()
  }, [])
  const c = 2 * Math.PI * 52
  return (
    <div className="lp-habit" ref={ref}>
      <svg width="140" height="140" viewBox="0 0 140 140" aria-hidden="true">
        <circle cx="70" cy="70" r="52" fill="none" stroke="var(--rule)" strokeWidth="12" />
        <circle cx="70" cy="70" r="52" fill="none" stroke="var(--green-2)" strokeWidth="12" strokeLinecap="round" transform="rotate(-90 70 70)"
          strokeDasharray={`${on ? c : 0} ${c}`} style={{ transition: 'stroke-dasharray 1.6s var(--ease)' }} />
        <text x="70" y="78" textAnchor="middle" className="lp-habit-n">{on ? '3/3' : '0/3'}</text>
      </svg>
      <div>
        <span className="eyebrow">Your habits, remembered</span>
        <h3>"Off by one" — on Binary Search, Contains Duplicate and Two Sum II.</h3>
        <p className="muted">Crucible groups the same slip across problems and patterns. Three clean solves in a row and the habit is beaten.</p>
      </div>
    </div>
  )
}

const count = (list, d) => list.filter((p) => p.difficulty === d).length

const STEPS = [
  ['code', 'Write', 'Solve in Python, right in the browser. A real editor with completions and indentation guides.',
    <pre key="a" className="ln-mini">{'for i, x in enumerate(nums):\n    seen[x] = i\n    if target - x in seen:'}</pre>],
  ['bolt', 'Break', 'An adversary fuzzes your code against a verified reference, then shrinks the failing input.',
    <div key="b" className="ln-ce"><code>nums = [3, 2, 4] · target = 6</code><span>expected <b>[1, 2]</b> · returned <b className="hot">[0, 0]</b></span></div>],
  ['eye', 'Trace', 'Step through your own code on that tiny input and watch the exact line where the rule breaks.',
    <div key="c" className="ln-trace">{['i = 0, x = 3', 'seen[3] = 0', '6 − 3 = 3 is in seen', 'return [0, 0]'].map((t) => <span key={t}>{t}</span>)}</div>],
  ['bulb', 'Hint', 'A hint written from your code, one level at a time. The answer only if you ask, and agree.',
    <p key="d" className="ln-hintq">“You store x before you check it. Can x pair with itself?”</p>],
]
const RUN = [
  ['run_tests', 'browser', 'Curated tests run in a Python sandbox on your machine.', '4 / 6 passed'],
  ['hunt_shrink', 'browser', 'Fuzzes against a verified reference, then shrinks the failing input.', '512 → 4 chars'],
  ['trace', 'browser', 'Records every step of your code on that tiny input.', '23 steps'],
  ['diagnose', 'your AI key', 'Proposes which rule broke, then checks it against the trace.', 'left moved back'],
  ['retrieve', 'notes + memory', 'Pulls the curated note and your past mistakes on this pattern.', '3rd time'],
  ['hint', 'your AI key', 'Writes a level-1 or level-2 hint from your own code.', '“Can left move back?”'],
]
const FAQ = [
  ['Do I need an API key?', 'Only for hints and diagnosis. Writing code, running tests, finding the failing input and tracing all work without one. Add a Gemini, Groq, Claude or OpenAI key whenever you like.'],
  ['Which languages can I use?', 'Python for now. Your code runs in a Python sandbox (Pyodide) inside your browser.'],
  ['Will it just give me the answer?', 'No. Hints climb from a nudge to a line pointer to an approach. The reference solution appears only if you ask and agree, and that problem is marked "assisted".'],
  ['Where do the problems come from?', 'The NeetCode 75 and 150 lists. Titles link to LeetCode for the full statement; the notes, examples and hints are written for Crucible.'],
  ['What can the AI tutor and coach do?', 'Ask AI sits next to your code and sees it, your last run and the smallest failing input, so it explains your bug instead of a generic one. The coach knows your streak, habits and reviews, and makes study plans. Neither writes the solution unless you ask and agree.'],
  ['Is it free?', 'Yes. You pay your own model provider for hint calls, and a typical failed attempt uses at most four of them.'],
]
const IDS = ['how', 'ai', 'run', 'features', 'lists', 'faq']
const NAV_LINKS = [['how', 'How it works'], ['ai', 'AI tutor & coach'], ['run', 'Under the hood'], ['features', 'Features'], ['lists', 'Problem sets'], ['faq', 'FAQ']]

/* Which section is on screen: the top-bar link for it is highlighted. Nothing is highlighted on the hero. */
function useSection(ids) {
  const [on, setOn] = useState(null)
  useEffect(() => {
    const els = ids.map((id) => document.getElementById(id)).filter(Boolean)
    const io = new IntersectionObserver((es) => {
      es.forEach((e) => { if (e.isIntersecting) setOn(e.target.id) })
    }, { rootMargin: '-40% 0px -55% 0px' })
    els.forEach((el) => io.observe(el))
    const top = () => { if (window.scrollY < window.innerHeight * 0.5) setOn(null) }
    window.addEventListener('scroll', top, { passive: true })
    return () => { io.disconnect(); window.removeEventListener('scroll', top) }
  }, [ids])
  return [on, setOn]
}
const TRY = [['two-sum', 'Two Sum', 'Arrays & Hashing', 'Easy', 'target'], ['valid-anagram', 'Valid Anagram', 'Arrays & Hashing', 'Easy', 'shuffle'], ['best-time-to-buy-and-sell-stock', 'Best Time to Buy and Sell Stock', 'Sliding Window', 'Easy', 'trend']]

export default function Landing() {
  const screen = useScreen()
  const phone = screen === 'phone'
  const [active, setActive] = useSection(IDS)
  const [menu, setMenu] = useState(false)
  const nc75 = PROBLEMS.filter((p) => p.nc75)

  return (
    <div className="ln">
      <div className="ln-announce">
        <span>Free with your own AI key</span><i />
        <span>AI tutor &amp; coach that know your code</span><i />
        <span>NeetCode <b>75</b> &amp; <b>150</b></span>
      </div>

      <nav className="ln-nav">
        <Logo size={36} />
        <div className="ln-links">
          {NAV_LINKS.map(([id, label]) => (
            <a key={id} href={`#${id}`} className={active === id ? 'is-on' : ''} aria-current={active === id ? 'true' : undefined} onClick={() => setActive(id)}>{label}</a>
          ))}
        </div>
        <div className="ln-cta">
          <ThemeToggle />
          <Link to="/signin" className="btn btn-ghost btn-sm">Sign in</Link>
          <Link to="/signin?mode=signup" className="btn btn-primary btn-sm">Get started</Link>
          <button className="icon-btn ln-burger" aria-label="Menu" aria-expanded={menu} onClick={() => setMenu((v) => !v)}><Icon name={menu ? 'close' : 'menu'} size={18} /></button>
        </div>
        {menu && (
          <div className="ln-menu">
            {NAV_LINKS.map(([id, label]) => <a key={id} href={`#${id}`} className={active === id ? 'is-on' : ''} onClick={() => { setActive(id); setMenu(false) }}>{label}<Icon name="chevRight" size={15} /></a>)}
            <Link to="/signin" className="btn btn-ghost">Sign in</Link>
          </div>
        )}
      </nav>

      {/* ---------- hero: a big card on the left, the live demo and two small cards on the right ---------- */}
      <section className="ln-hero">
        <div className="ln-hero-main">
          <span className="ln-chip">A practice lab for NeetCode 75 &amp; 150</span>
          <h1>Find the exact line<br /><span>where your logic <em>breaks.</em></span></h1>
          <p>When your solution fails, Crucible finds the smallest input that breaks it, replays your code on it step by step, and an AI tutor that reads your code hints at the rule you broke, without handing you the answer.</p>
          <div className="ln-hero-btns">
            <Link to="/signin?mode=signup" className="btn btn-primary btn-lg">Start practicing <Icon name="arrow" size={16} /></Link>
            {!phone ? <a href="#demo" className="btn btn-ghost btn-lg"><Icon name="bolt" size={15} />Try the live demo</a>
              : <Link to="/signin" className="btn btn-ghost btn-lg">Sign in</Link>}
          </div>
          <div className="ln-try">
            <span className="ln-try-h"><i />Start with one of these</span>
            <div className="ln-try-row">
              {TRY.map(([slug, title, pat, d, ic]) => (
                <Link key={slug} to="/signin?mode=signup" className="ln-try-card" title={`${title} · ${pat}`}>
                  <span className="ln-try-top">
                    <span className="ln-try-ic"><Icon name={ic} size={20} /></span>
                    <span className="ln-try-d">{d}</span>
                    <span className="ln-try-go"><Icon name="arrow" size={14} /></span>
                  </span>
                  <strong className="ln-try-t">{title}</strong>
                  <small className="ln-try-p">{pat}</small>
                </Link>
              ))}
            </div>
          </div>
          <div className="ln-stats">
            <div><b>150</b><span>NeetCode problems</span></div>
            <div><b>18</b><span>patterns, arrays to bits</span></div>
            <div><b>5</b><span>hint levels before the answer</span></div>
          </div>
        </div>

        <div className="ln-hero-side">
          <div className="ln-demo" id="demo">
            <span className="ln-demo-tag"><i />Live demo · no account</span>
            {phone ? (
              <div className="lp-phone-note">
                <Icon name="laptop" size={20} />
                <p><strong>Practice needs a laptop.</strong> Crucible runs Python in your browser with a full editor. On a phone you can read your progress, notes and reviews.</p>
              </div>
            ) : <BreakIt />}
          </div>
          <div className="ln-mini-row">
            <div className="ln-dark">
              <span className="ln-small-h">Smallest failing input <em>+4 chars</em></span>
              <div className="ln-cells">{['a', 'b', 'b', 'a'].map((c, i) => <span key={i} className={i === 3 ? 'is-hot' : ''}>{c}</span>)}</div>
              <small>expected <b>2</b> · returned <b className="hot">3</b></small>
            </div>
            <div className="ln-lime">
              <span className="ln-small-h">Hints that climb</span>
              <strong>Nudge first.<br />Answer last.</strong>
              <div className="ln-ladder">{[1, 2, 3, 4, 5].map((l) => <span key={l} className={l <= 2 ? 'is-on' : ''}>{l === 5 ? 'Sol' : `L${l}`}</span>)}</div>
            </div>
          </div>
        </div>
      </section>

      {/* ---------- how it works ---------- */}
      <section className="ln-sec" id="how">
        <header className="ln-sec-h">
          <span className="ln-chip">How it works</span>
          <h2>From “Wrong Answer” to the <em>reason</em>,<br /><span>in four steps.</span></h2>
        </header>
        <div className="ln-steps">
          {STEPS.map(([icon, t, d, art], i) => (
            <article key={t} className="ln-step">
              <div className="ln-step-top"><span className="ln-step-ic"><Icon name={icon} size={18} /></span><span className="ln-step-n">0{i + 1}</span></div>
              <h3>{t}</h3>
              <p>{d}</p>
              <div className="ln-step-art">{art}</div>
            </article>
          ))}
        </div>
      </section>

      {/* ---------- the AI: a tutor beside your code, a coach on every page ---------- */}
      <section className="ln-sec" id="ai">
        <header className="ln-sec-h">
          <span className="ln-chip">AI tutor &amp; coach</span>
          <h2>Two AIs that know <em>your</em> work,<br /><span>not just the problem.</span></h2>
          <p>Both use your own key (Gemini, Groq, Claude or OpenAI). Both remember what you got wrong before.</p>
        </header>
        <div className="ln-ai">
          <article className="ln-ai-card">
            <div className="ln-ai-top">
              <span className="ln-ai-av"><Icon name="code" size={18} /></span>
              <div><h3>Ask AI</h3><small>Beside your code in the editor · Ctrl J</small></div>
            </div>
            <div className="ln-sees">
              <span>It sees</span>
              {['your code', 'your last run', 'the smallest failing input', 'the trace'].map((x) => <i key={x}>{x}</i>)}
            </div>
            <div className="ln-chat">
              <p className="ln-b is-me">Why does my code fail on <code>[0, 0]</code>?</p>
              <p className="ln-b">Look at <b>line 5</b>: you store <code>x</code> before you check it. With <code>nums = [0, 0]</code> and <code>target = 0</code>, what does <code>seen</code> hold when <code>i = 0</code>?</p>
              <p className="ln-b is-me">Just give me the full code</p>
              <div className="ln-consent">
                <strong><Icon name="lock" size={14} />The full solution is ready.</strong>
                <span>Seeing it marks the problem as assisted, and it comes back in Review.</span>
                <div><span className="ln-c-yes"><Icon name="eye" size={13} />Yes, I agree, show it</span><span className="ln-c-no">No, keep me thinking</span></div>
              </div>
            </div>
          </article>

          <article className="ln-ai-card is-dark">
            <div className="ln-ai-top">
              <span className="ln-ai-av is-lime"><Icon name="spark" size={18} /></span>
              <div><h3>Coach</h3><small>On every page, and its own page · Ctrl J</small></div>
            </div>
            <div className="ln-sees">
              <span>It knows</span>
              {['your streak', 'habits to break', 'reviews due', 'weak patterns'].map((x) => <i key={x}>{x}</i>)}
            </div>
            <div className="ln-chat">
              <p className="ln-b is-me">Make me a plan for this week</p>
              <div className="ln-b ln-plan">
                <span>You are strong on Arrays, but <b>Sliding Window</b> keeps tripping you (left pointer moves back). Five days:</span>
                <ol>
                  <li><b>Mon</b>Longest Substring Without Repeating Characters</li>
                  <li><b>Tue</b>Longest Repeating Character Replacement</li>
                  <li><b>Wed</b>Redo Maximum Subarray without hints</li>
                  <li><b>Thu</b>Minimum Window Substring</li>
                  <li><b>Fri</b>Review what is due</li>
                </ol>
              </div>
            </div>
          </article>

          <div className="ln-ai-facts">
            <div><Icon name="shield" size={18} /><strong>Answers held back</strong><span>If a reply starts writing the solution, it waits for your yes.</span></div>
            <div><Icon name="brain" size={18} /><strong>Remembers you</strong><span>Notes and your past mistakes on the pattern are pulled into every answer.</span></div>
            <div><Icon name="trash" size={18} /><strong>Your chats, your call</strong><span>Kept across devices; clear any conversation in one click.</span></div>
          </div>
        </div>
      </section>

      {/* ---------- what a run does: one dark card ---------- */}
      <section className="ln-sec" id="run">
        <div className="ln-run">
          <header>
            <span className="ln-chip is-lime">Under the hood</span>
            <h2>What happens when you press <em>Run</em>.</h2>
            <p>Six steps, in order. The first three never leave your machine; the AI only sees what a hint needs.</p>
          </header>
          <ol className="ln-run-grid">
            {RUN.map(([name, where, d, out], i) => (
              <li key={name}>
                <div className="ln-run-top"><span className="ln-run-n">{i + 1}</span><code>{name}</code><span className={`ln-where ${where === 'browser' ? 'is-local' : ''}`}>{where}</span></div>
                <p>{d}</p>
                <span className="ln-run-out">{out}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ---------- features ---------- */}
      <section className="ln-sec" id="features">
        <header className="ln-sec-h">
          <span className="ln-chip">Features</span>
          <h2>Built to teach <em>why</em>,<br /><span>not just what.</span></h2>
        </header>
        <div className="ln-feat">
          <article className="ln-f ln-f-habit"><HabitRing /></article>
          <article className="ln-f">
            <span className="ln-f-ic"><Icon name="book" size={20} /></span>
            <h3>Notes for every question</h3>
            <p>Key insight, the invariant, edge cases and common mistakes, each with a tiny failing example.</p>
          </article>
          <article className="ln-f">
            <span className="ln-f-ic"><Icon name="eye" size={20} /></span>
            <h3>See your code run</h3>
            <p>A step-by-step visualizer for frames, lists, trees and linked lists, built into the editor.</p>
          </article>
          <article className="ln-f">
            <span className="ln-f-ic"><Icon name="replay" size={20} /></span>
            <h3>Review that sticks</h3>
            <p>Problems you needed help on come back after 1, 3 and 7 days. Three clean solves and they leave.</p>
          </article>
          <article className="ln-f">
            <span className="ln-f-ic"><Icon name="key" size={20} /></span>
            <h3>Bring your own key</h3>
            <div className="ln-prov">{PROVIDERS.map((p) => <span key={p.id}>{p.name}</span>)}</div>
          </article>
          <article className="ln-f ln-f-wide">
            <span className="ln-f-ic is-lime"><Icon name="shield" size={20} /></span>
            <div>
              <h3>Your code runs in your browser</h3>
              <p>Tests, fuzzing and tracing happen in a sandboxed Python worker on your machine. Only what a hint needs is sent to the model, using your own key.</p>
            </div>
          </article>
        </div>
      </section>

      {/* ---------- problem sets ---------- */}
      <section className="ln-sec" id="lists">
        <header className="ln-sec-h">
          <span className="ln-chip">Problem sets</span>
          <h2>Start small or go <em>all</em> the way.</h2>
        </header>
        <div className="ln-lists">
          {[
            ['NeetCode 75', nc75, 'A focused first pass across the core patterns.', false],
            ['NeetCode 150', PROBLEMS, 'The full set: 18 patterns from arrays to bit tricks.', true],
          ].map(([name, list, d, dark]) => (
            <Link to="/signin?mode=signup" key={name} className={`ln-list ${dark ? 'is-dark' : ''}`}>
              <div className="ln-list-top"><h3>{name}</h3><span className="ln-list-go"><Icon name="arrow" size={18} /></span></div>
              <p>{d}</p>
              <div className="ln-list-n"><b>{list.length}</b><span>problems</span></div>
              <div className="ln-list-diff">
                <span className="diff diff-e">{count(list, 'Easy')} easy</span>
                <span className="diff diff-m">{count(list, 'Medium')} medium</span>
                <span className="diff diff-h">{count(list, 'Hard')} hard</span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* ---------- FAQ ---------- */}
      <section className="ln-sec ln-faq" id="faq">
        <header className="ln-sec-h">
          <span className="ln-chip">Questions</span>
          <h2>Before you <em>start.</em></h2>
          <p>Anything else? The coach inside the app answers questions about your own progress.</p>
        </header>
        <div className="ln-faq-list">
          {FAQ.map(([qq, a], i) => (
            <details key={qq} open={i === 0}>
              <summary>{qq}<span className="ln-faq-ic"><Icon name="plus" size={16} /></span></summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="ln-sec">
        <div className="ln-final">
          <div>
            <h2>Your next wrong answer is the <em>useful</em> one.</h2>
            <p>Free to use with your own API key. Set up in about a minute.</p>
          </div>
          <Link to="/signin?mode=signup" className="btn btn-primary btn-lg">Start practicing <Icon name="arrow" size={16} /></Link>
        </div>
      </section>

      {active && <Link to="/signin?mode=signup" className="btn btn-primary ln-float"><Icon name="play" size={12} fill />Start practicing</Link>}
      <footer className="ln-foot">
        <Logo size={26} />
        <span>Problem titles link to LeetCode. Notes and hints are written for Crucible.</span>
        <div><a href="#how">How it works</a><a href="#ai">AI tutor &amp; coach</a><a href="#faq">FAQ</a><Link to="/privacy">Privacy</Link><Link to="/signin">Sign in</Link></div>
      </footer>
    </div>
  )
}
