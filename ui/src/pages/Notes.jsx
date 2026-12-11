import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ApiError, api, chatStream } from '../api'
import { HERO_SLUG, NOTES, PROBLEMS, byPattern, findProblem, fromRows, lcUrl } from '../data'
import { Diff, Dots, Icon, Inline, Md, PatChip, StatusIcon, ago, humanize, useLive, useScreen, useUser } from '../ui'

/* ================================================================
   Notes (Studio Path): pattern tree | the article with a contents list | your history and habits here.
   The key insight and approach stay folded until you solve the problem (or choose Reveal).
   A Practise tab has flashcards and "explain it back", checked by your own model.
   ================================================================ */

const lines = (text, re) => (text || '').split('\n').map((l) => l.match(re)).filter(Boolean)

/* A pack's markdown sections -> the note shape the page renders. */
function fromSections(sec) {
  const [inv, check] = (sec.invariant || '').split(/\s*Executable:\s*/)
  const approach = sec.approach || ''
  return {
    summary: sec.summary, pattern: sec.pattern, insight: sec.key_insight,
    invariant: { text: inv, check: check || null },
    approach: lines(approach, /^\d+\.\s+(.*)$/).map((m) => m[1]),
    complexity: (approach.split('\n').find((l) => /^(Time|O\()/.test(l.trim())) || '').trim(),
    edges: lines(sec.edge_cases, /^-\s+(.*)$/).map((m) => m[1]),
    mistakes: lines(sec.mistakes, /^-\s+([\w-]+):\s+(.*)$/).map((m) => ({ tag: m[1], title: humanize(m[1]), symptom: m[2] })),
    related: lines(sec.related, /^-\s+([\w-]+)\s*$/).map((m) => m[1]),
  }
}

const SECTIONS = [['summary', 'In one line', 'book'], ['pattern', 'Pattern', 'layers'], ['insight', 'Key insight', 'spark'],
  ['invariant', 'Invariant', 'shield'], ['approach', 'Approach', 'list'], ['edges', 'Edge cases', 'alert'],
  ['mistakes', 'Common mistakes', 'target'], ['related', 'Related problems', 'arrow']]
const SIZES = [['s', 'Small'], ['m', 'Medium'], ['l', 'Large']]

/* "Time O(n), space O(n)." -> two chips; anything else stays a sentence. */
function Complexity({ text }) {
  const t = text.match(/time\s*:?\s*(O\([^)]*\))/i)
  const sp = text.match(/space\s*:?\s*(O\([^)]*\))/i)
  if (!t && !sp) return <p className="note-meta"><Icon name="clock" size={13} /><span><Inline text={text} /></span></p>
  return (
    <div className="nr-cx">
      {t && <span><small>Time</small><b>{t[1]}</b></span>}
      {sp && <span><small>Space</small><b>{sp[1]}</b></span>}
    </div>
  )
}
const SPOILERS = new Set(['insight', 'approach'])

function Folded({ title, onReveal }) {
  return (
    <div className="spoiler">
      <Icon name="eyeOff" size={16} />
      <div><strong>{title} is folded until you solve this problem</strong><p className="muted small">Try it first: the note is here when you need it.</p></div>
      <button className="btn btn-ghost btn-sm" onClick={onReveal}><Icon name="eye" size={14} />Reveal</button>
    </div>
  )
}

function Article({ note, p, rows, solved }) {
  const [shown, setShown] = useState(false)
  const open = solved || shown
  const rel = (s) => rows.find((x) => x.slug === s) || findProblem(s)
  const body = {
    summary: <p className="nr-lead"><Inline text={note.summary} /></p>,
    pattern: <p><Inline text={note.pattern} /></p>,
    insight: open ? <p className="note-key-text"><Inline text={note.insight} /></p> : <Folded title="The key insight" onReveal={() => setShown(true)} />,
    invariant: (
      <>
        <p><Inline text={note.invariant.text} /></p>
        {note.invariant.check && (
          <p className="nr-check"><span><Icon name="check" size={13} stroke={2.4} />Checked by running</span><span className="nr-check-t"><Inline text={note.invariant.check} /></span></p>
        )}
      </>
    ),
    approach: open ? (
      <>
        <ol className="nr-steps">{note.approach.map((st, i) => <li key={i}><span>{i + 1}</span><p><Inline text={st} /></p></li>)}</ol>
        {note.complexity && <Complexity text={note.complexity} />}
      </>
    ) : <Folded title="The approach" onReveal={() => setShown(true)} />,
    edges: <ul className="nr-edges">{note.edges.map((e) => <li key={e}><Icon name="check" size={13} stroke={2.4} /><span><Inline text={e} /></span></li>)}</ul>,
    mistakes: (
      <div className="nr-mistakes">
        {note.mistakes.map((m) => (
          <div key={m.tag} className="nr-mistake"><strong>{m.title}</strong><p><Inline text={m.symptom} /></p></div>
        ))}
      </div>
    ),
    related: (
      <div className="related">
        {note.related.map((r) => <Link key={r} to={`/notes/${r}`} className="rel"><span>{rel(r)?.title || r}</span><Diff d={rel(r)?.difficulty || 'Medium'} /><Icon name="arrow" size={13} /></Link>)}
      </div>
    ),
  }
  return (
    <div className="nr-body">
      {SECTIONS.map(([k, label, ic]) => (
        <section key={k} id={`n-${k}`} className={`nr-sec ${k === 'insight' ? 'is-key' : ''}`}>
          <h2><span className="nr-h-ic"><Icon name={ic} size={14} /></span>{label}</h2>
          {body[k]}
        </section>
      ))}
      {!open && <p className="muted small">{p.status === 'solved' ? '' : 'Solved it? Everything unfolds once your solution is accepted.'}</p>}
    </div>
  )
}

/* Flashcards from the note, and "explain it back" checked by the learner's own model (tutor chat, problem mode). */
function Practise({ note, slug, title, solved }) {
  const cards = [['What is the pattern, and why does it fit?', note.pattern], ['What is the key insight?', note.insight],
    ['What must stay true at every step?', note.invariant.text], ['Name an edge case that breaks naive code.', note.edges.join(' · ')]].filter(([, a]) => a)
  const [i, setI] = useState(0)
  const [flip, setFlip] = useState(false)
  const [text, setText] = useState('')
  const [reply, setReply] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const ctl = useRef(null)
  const check = async () => {
    setBusy(true); setReply(''); setError(null)
    ctl.current = new AbortController()
    const content = `Here is my explanation of how to solve ${title}, in my own words:\n\n${text}\n\nWhat did I get right, what did I miss, and is anything wrong? Be brief.`
    try {
      for await (const ev of chatStream({ mode: 'problem', slug, messages: [{ role: 'user', content }] }, ctl.current.signal)) {
        if (ev.event === 'token') setReply((r) => r + ev.data.t)
        else if (ev.event === 'redacted') setReply(ev.data.text || '')
        else if (ev.event === 'error') setError(ev.data.message)
      }
    } catch (e) {
      setError(e instanceof ApiError && e.detail?.reason === 'no_key' ? 'no_key' : (e.message || 'Something went wrong.'))
    }
    setBusy(false)
  }
  const card = cards[i]
  const spoil = !solved && card && /insight/.test(card[0])
  return (
    <div className="practise">
      <section className="flash">
        <span className="eyebrow">Card {i + 1} of {cards.length}</span>
        <button className={`flash-card ${flip ? 'is-flipped' : ''}`} onClick={() => setFlip((f) => !f)} aria-label="Flip the card">
          {!flip ? <strong>{card?.[0]}</strong> : spoil ? <span className="muted">Solve the problem first: this card shows the key insight.</span> : <span>{card?.[1]}</span>}
          <small className="muted">{flip ? 'Click to see the question' : 'Click to see the answer'}</small>
        </button>
        <div className="flash-nav">
          <button className="btn btn-ghost btn-sm" disabled={i === 0} onClick={() => { setI(i - 1); setFlip(false) }}><Icon name="chevLeft" size={14} />Back</button>
          <button className="btn btn-ghost btn-sm" disabled={i === cards.length - 1} onClick={() => { setI(i + 1); setFlip(false) }}>Next<Icon name="chevRight" size={14} /></button>
        </div>
      </section>
      <section className="explain desk-only">
        <span className="eyebrow">Explain it back</span>
        <p className="muted small">Write the idea in your own words. Your model says what you missed.</p>
        <textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder="The trick is…" aria-label="Your explanation" />
        <div className="row-gap">
          <button className="btn btn-primary btn-sm" onClick={check} disabled={busy || text.trim().length < 20}>{busy ? <Dots /> : <><Icon name="spark" size={14} />Check it</>}</button>
          {text.trim().length < 20 && <span className="muted small">At least a sentence or two.</span>}
        </div>
        {error === 'no_key' && <p className="small">This uses your own model. <Link to="/settings">Add an API key in Settings</Link>.</p>}
        {error && error !== 'no_key' && <p className="v-bad small">{error}</p>}
        {reply && <div className="explain-reply"><Md text={reply} /></div>}
      </section>
    </div>
  )
}

export default function Notes() {
  const { slug: picked } = useParams()
  const slug = picked || HERO_SLUG
  const screen = useScreen()
  const { user } = useUser()
  const [q, setQ] = useState('')
  const [tab, setTab] = useState('read')
  const [size, setSize] = useState(() => { try { return localStorage.getItem('crucible.noteSize') || 'm' } catch { return 'm' } })
  const pickSize = (v) => { setSize(v); try { localStorage.setItem('crucible.noteSize', v) } catch { /* private mode */ } }
  const [at, setAt] = useState('summary')
  const [prog, setProg] = useState(0)
  const rows = useLive(() => api.questions(user.track || 'nc150').then((r) => fromRows(r, ago)), [user.track])
  const live = useLive(() => api.notes(slug).then((d) => fromSections(d.sections)).catch((e) => (e.status === 404 ? false : Promise.reject(e))), [slug])
  const side = useLive(() => Promise.all([api.attempts(slug).catch(() => []), api.habits().catch(() => ({ habits: [] }))]), [slug])
  useEffect(() => setTab('read'), [slug])
  // where you are in the note: the contents list follows, and a thin bar fills as you read
  useEffect(() => {
    const onScroll = () => {
      const el = document.querySelector('.nr-main')
      if (!el) return
      const r = el.getBoundingClientRect()
      const total = r.height - window.innerHeight
      setProg(total > 0 ? Math.min(1, Math.max(0, -r.top / total)) : 1)
      let cur = 'summary'
      for (const [k] of SECTIONS) {
        const s_ = document.getElementById(`n-${k}`)
        if (s_ && s_.getBoundingClientRect().top < 160) cur = k
      }
      setAt(cur)
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    document.querySelector('.main')?.addEventListener('scroll', onScroll, { passive: true })
    return () => { window.removeEventListener('scroll', onScroll); document.querySelector('.main')?.removeEventListener('scroll', onScroll) }
  }, [slug, tab])
  const ALL = rows.data || PROBLEMS
  const p = ALL.find((x) => x.slug === slug) || findProblem(slug)
  const note = live.live ? live.data || null : NOTES[slug]
  const published = (x) => (rows.data ? x.published : !!NOTES[x.slug])
  const groups = byPattern(ALL.filter((x) => !q || x.title.toLowerCase().includes(q.toLowerCase())))
  const solved = p?.status === 'solved'
  const [attempts, habits] = side.data || [[], { habits: [] }]
  const here = habits.habits.filter((h) => h.problems.some((x) => x.slug === slug))
  const reading = screen === 'phone'

  const tree = !reading && (
    <aside className="nr-tree">
      <label className="search"><Icon name="search" size={15} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search notes" aria-label="Search notes" /></label>
      <div className="nr-tree-scroll">
        {groups.map(({ pattern, items }) => (
          <div key={pattern} className="nl-group">
            <span className="pf-label nl-pat">{pattern}</span>
            {items.map((x) => (
              <Link key={x.slug} to={`/notes/${x.slug}`} className={`nl-item ${x.slug === slug ? 'is-active' : ''} ${published(x) ? '' : 'is-draft'}`}>
                <StatusIcon status={x.status || 'todo'} /><span>{x.title}</span>
              </Link>
            ))}
          </div>
        ))}
      </div>
    </aside>
  )

  if (reading && !picked) {
    return (
      <div className="page probs-phone">
        <h1 className="reading-h1">Notes</h1>
        <label className="search"><Icon name="search" size={15} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search notes" aria-label="Search notes" /></label>
        {groups.map(({ pattern, items }) => (
          <section key={pattern} className="pp-group">
            <h2 className="sec-h">{pattern}</h2>
            {items.filter(published).map((x) => <Link key={x.slug} to={`/notes/${x.slug}`} className="pp-row"><StatusIcon status={x.status || 'todo'} /><span>{x.title}</span><Diff d={x.difficulty} /></Link>)}
          </section>
        ))}
      </div>
    )
  }
  return (
    <div className={`notes-studio is-${screen}`}>
      {tree}
      <article className={`nr-main nr-size-${size}`}>
        <i className="nr-progress" style={{ transform: `scaleX(${prog})` }} aria-hidden="true" />
        {!p ? <div className="empty-state glass"><h3>Note not found</h3></div> : (
          <>
            <header className="nr-head">
              <span className="row-gap"><span className="eyebrow">Curated note</span><PatChip pattern={p.pattern} /></span>
              <h1>{p.title}</h1>
              <div className="row-gap">
                <Diff d={p.difficulty} />
                {solved && <span className="pill pill-ok">Solved</span>}
                <span className="grow" />
                <a href={lcUrl(p.slug)} target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm desk-only"><Icon name="external" size={13} />LeetCode</a>
                {published(p) && <Link to={`/problems/${p.slug}`} className="btn btn-primary btn-sm desk-only"><Icon name="play" size={12} fill />Practice</Link>}
              </div>
              {note && (
                <div className="nr-tabs nr-mode" role="tablist">
                  <button role="tab" aria-selected={tab === 'read'} className={tab === 'read' ? 'is-on' : ''} onClick={() => setTab('read')}><Icon name="book" size={14} />Read</button>
                  <button role="tab" aria-selected={tab === 'practise'} className={tab === 'practise' ? 'is-on' : ''} onClick={() => setTab('practise')}><Icon name="brain" size={14} />Practise</button>
                </div>
              )}
            </header>
            {live.loading ? <Dots /> : !note ? (
              <section className="nr-sec"><h2>This note is being written</h2><p className="muted">Every note is checked against the reference solution and the planted bugs before it is published.</p></section>
            ) : tab === 'read' ? <Article key={slug} note={note} p={p} rows={ALL} solved={solved} />
              : <Practise key={slug} note={note} slug={slug} title={p.title} solved={solved} />}
          </>
        )}
      </article>
      {!reading && note && (
        <aside className="nr-rail">
          {tab === 'read' && (
            <>
              <div className="nr-size" role="group" aria-label="Text size">
                <span className="pf-label">Text size</span>
                <div className="seg">{SIZES.map(([k, l]) => <button key={k} type="button" className={`is-${k} ${size === k ? 'is-on' : ''}`} onClick={() => pickSize(k)} aria-label={l} title={l}>A</button>)}</div>
              </div>
              <nav className="nr-toc" aria-label="Contents">
                <span className="pf-label">Contents</span>
                {SECTIONS.map(([k, label]) => <a key={k} href={`#n-${k}`} className={at === k ? 'is-on' : ''}>{label}{SPOILERS.has(k) && !solved && <Icon name="lock" size={11} />}</a>)}
              </nav>
            </>
          )}
          <section className="nr-side">
            <span className="pf-label">Your history</span>
            {attempts.length === 0 ? <p className="muted small">Not tried yet.</p> : attempts.slice(0, 5).map((a) => (
              <div key={a.id} className="pv-att">
                <span className={a.verdict === 'accepted' ? 'v-ok' : 'v-bad'}>{a.verdict === 'accepted' ? 'Accepted' : a.verdict.replace('_', ' ')}</span>
                <span className="muted small">{a.hint_level ? `${a.hint_level} hint${a.hint_level > 1 ? 's' : ''}` : 'no hints'} · {ago(a.created_at)}</span>
              </div>
            ))}
          </section>
          {here.length > 0 && (
            <section className="nr-side">
              <span className="pf-label">Your habits here</span>
              {here.map((h) => <Link key={h.family || h.tag} to="/review?tab=habits" className="nr-habit"><Icon name="target" size={13} />{humanize(h.family || h.tag)}</Link>)}
            </section>
          )}
        </aside>
      )}
    </div>
  )
}
