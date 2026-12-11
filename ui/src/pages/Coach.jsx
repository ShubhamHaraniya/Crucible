import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ApiError, api, chatStream } from '../api'
import { CoachMark, Dots, Icon, Md, ReadingNote, ago, humanize, keyLabel, shortcuts, useShell, useUser } from '../ui'

/* ================================================================
   Chat: the tutor (on a problem) and the coach (everywhere else).
   Conversations are saved on the server as threads, so a chat started on the laptop can be read on the phone.
   Replies stream in token by token from the learner's own model.
   ================================================================ */

/* What a reply drew on: curated notes from other problems and the learner's own past mistakes (chat RAG). */
function Sources({ items }) {
  return (
    <div className="cmsg-src">
      <span>Based on</span>
      {items.map((s, i) => (s.kind === 'note'
        ? <Link key={i} to={`/notes/${s.slug}`} title="Curated notes"><Icon name="book" size={12} />{s.title} · {s.section.replace('_', ' ')}</Link>
        : <Link key={i} to="/review?tab=habits" className="is-mine" title="Your past mistake"><Icon name="target" size={12} />your slip on {s.title} · {s.when}</Link>))}
    </div>
  )
}

/* Chats saved in this browser before threads moved to the server: uploaded once, then removed. */
async function migrateLocal(key, mode, slug) {
  let old = []
  try { old = JSON.parse(localStorage.getItem(key) || '[]') } catch { /* unreadable: nothing to move */ }
  if (!old.length) return null
  const t = await api.newChat({ mode, slug, messages: old.filter((m) => m.content) })
  localStorage.removeItem(key)
  return t.id
}

/* The thread for one problem, or the latest coach thread: { id, ready, set }. */
export function useLatestThread(mode, slug) {
  const { user } = useUser()
  const [id, setId] = useState(null)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let live = true
    setReady(false)
    api.chats(mode, slug).then(async (list) => {
      const legacy = mode === 'problem' ? `crucible.chat.${user.username}.${slug}` : `crucible.coach.${user.username}`
      const found = list[0]?.id || await migrateLocal(legacy, mode, slug).catch(() => null)
      if (live) { setId(found); setReady(true) }
    }).catch(() => live && setReady(true))
    return () => { live = false }
  }, [mode, slug, user.username])
  return { id, ready, set: setId }
}

/* An icon for a suggested question, from its words. */
const SUGG_IC = [[/plan|week/i, 'calendar'], [/weak/i, 'target'], [/next/i, 'arrow'], [/mistake|wrong|bug/i, 'alert'],
  [/explain|example|how|why/i, 'bulb'], [/hint/i, 'bulb'], [/complex|fast|slow/i, 'clock']]
const suggIcon = (s) => SUGG_IC.find(([re]) => re.test(s))?.[1] || 'spark'

/* Copy with a brief tick. */
function CopyBtn({ text, label = 'Copy' }) {
  const [ok, setOk] = useState(false)
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setOk(true); setTimeout(() => setOk(false), 1400) } catch { /* clipboard blocked */ }
  }
  return <button type="button" className="cmsg-act" onClick={copy} title={label}><Icon name={ok ? 'check' : 'copy'} size={13} />{ok ? 'Copied' : label}</button>
}

export function ChatPanel({ mode, slug, threadId, onThread, extra = () => ({}), suggestions = [], intro, placeholder, draft, onDraftUsed, readOnly, offers, autoFocus }) {
  const [msgs, setMsgs] = useState([])
  const { refresh } = useUser()
  const [loading, setLoading] = useState(!!threadId)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const stop = useRef(null)
  const end = useRef(null)
  const own = useRef(null) // the thread this panel created itself: no reload needed when it appears

  useEffect(() => {
    if (!threadId) { setMsgs([]); setLoading(false); return }
    if (own.current === threadId) return
    stick.current = true
    setLoading(true)
    api.chat(threadId).then((t) => setMsgs(t.messages || [])).catch(() => setMsgs([])).finally(() => setLoading(false))
  }, [threadId])
  // Follow new text only while the reader is at the bottom; once they scroll up, leave them there.
  const log = useRef(null)
  const stick = useRef(true)
  const [away, setAway] = useState(false)
  const onScroll = () => {
    const el = log.current
    if (!el) return
    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60
    setAway(!stick.current)
  }
  const toBottom = (smooth) => {
    const el = log.current
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })
    stick.current = true
    setAway(false)
  }
  useEffect(() => { if (stick.current) toBottom(false) }, [msgs])
  useEffect(() => {
    if (draft) {
      setText(draft)
      onDraftUsed?.()
    }
  }, [draft, onDraftUsed])

  const persist = useCallback(async (all) => {
    const clean = all.filter((m) => m.content || m.note).map(({ streaming, ...m }) => m)
    try {
      if (threadId) await api.saveChat(threadId, clean)
      else {
        const t = await api.newChat({ mode, slug: mode === 'problem' ? slug : undefined, messages: clean })
        own.current = t.id
        onThread?.(t.id)
      }
    } catch { /* offline: the chat still shows, it just is not saved */ }
  }, [threadId, mode, slug, onThread])

  // Human in the loop: a reply that wrote the solution waits for an explicit yes before it is shown.
  const [revealing, setRevealing] = useState(null)
  const decide = async (i, yes) => {
    const m = msgs[i]
    if (!m?.held || m.held === 'pending') return
    let next
    if (yes) {
      setRevealing(i)
      try {
        const r = await api.chatReveal(m.held)
        next = msgs.map((x, j) => (j === i ? { ...x, content: r.text, note: undefined, held: undefined, revealed: r.assisted ? 'assisted' : 'shown' } : x))
        refresh?.()
      } catch (e) {
        next = msgs.map((x, j) => (j === i ? { ...x, held: undefined, note: e.detail?.message || 'That reply has expired. Ask for it again.' } : x))
      }
      setRevealing(null)
    } else {
      next = msgs.map((x, j) => (j === i ? { ...x, held: undefined, declined: true, note: 'You kept the solution hidden. Keep going, or ask for a hint.' } : x))
    }
    setMsgs(next)
    persist(next)
  }

  const box = useRef(null)
  // opened with Ctrl+J or the AI button: the cursor is already in the box (it can appear a moment after the panel)
  useEffect(() => {
    if (!autoFocus || readOnly) return undefined
    const ts = [0, 120, 400].map((ms) => setTimeout(() => {
      if (box.current && document.activeElement !== box.current) box.current.focus({ preventScroll: true })
    }, ms))
    return () => ts.forEach(clearTimeout)
  }, [autoFocus, readOnly])
  // the box grows with what you type, up to about eight lines
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`
  }, [text])

  const send = async (content, base = msgs) => {
    const q = (content ?? text).trim()
    if (!q || busy) return
    setText('')
    setError(null)
    stick.current = true // your own message: follow the reply
    const history = [...base, { role: 'user', content: q }]
    let reply = { role: 'assistant', content: '', streaming: true }
    setMsgs([...history, reply])
    setBusy(true)
    const ctl = new AbortController()
    stop.current = ctl
    const patch = (fn) => {
      reply = fn(reply)
      setMsgs([...history, reply])
    }
    try {
      const body = { mode, slug, messages: history.map(({ role, content: c }) => ({ role, content: c })), ...extra() }
      for await (const ev of chatStream(body, ctl.signal)) {
        if (ev.event === 'token') patch((m) => ({ ...m, content: m.content + ev.data.t }))
        else if (ev.event === 'sources') patch((m) => ({ ...m, sources: ev.data.sources }))
        else if (ev.event === 'redacted') patch((m) => ({ ...m, content: ev.data.text ?? '', note: ev.data.message, held: ev.data.held ? 'pending' : undefined }))
        else if (ev.event === 'held') patch((m) => ({ ...m, held: ev.data.id }))
        else if (ev.event === 'error') setError(ev.data.message)
      }
    } catch (e) {
      if (e.name !== 'AbortError') {
        setError(e instanceof ApiError && e.detail?.reason === 'no_key' ? 'no_key'
          : e instanceof ApiError && e.status === 429 ? 'Too many messages. Wait a minute.'
            : e.status === 0 ? 'The API is not reachable.' : (e.detail?.message || e.message || 'Something went wrong.'))
      }
    }
    patch((m) => ({ ...m, streaming: false }))
    const final = reply.content || reply.note ? [...history, reply] : history
    setMsgs(final)
    setBusy(false)
    if (reply.content || reply.note) persist(final)
    box.current?.focus()
  }
  // ask the last question again (a fresh reply replaces the old one)
  const retry = () => {
    const at = msgs.map((m) => m.role).lastIndexOf('user')
    if (at >= 0) send(msgs[at].content, msgs.slice(0, at))
  }
  // put a question back in the box to change it; the conversation continues from before it
  const edit = (i) => {
    setText(msgs[i].content)
    setMsgs(msgs.slice(0, i))
    setError(null)
    requestAnimationFrame(() => box.current?.focus())
  }
  const who = mode === 'problem' ? 'Tutor' : 'Coach'

  const lastAi = msgs.map((m) => m.role).lastIndexOf('assistant')
  return (
    <div className="chatp">
      <div className="chatp-log" ref={log} onScroll={onScroll}>
        {loading && <div className="chatp-intro"><Dots /></div>}
        {!loading && msgs.length === 0 && (
          <div className="chatp-intro">
            <span className="chatp-intro-av"><CoachMark size={56} /></span>
            {intro}
            {!readOnly && suggestions.length > 0 && (
              <div className="chatp-sugg">
                {suggestions.map((q) => (
                  <button key={q} onClick={() => send(q)}><span><Icon name={suggIcon(q)} size={15} /></span>{q}<Icon name="arrow" size={13} /></button>
                ))}
              </div>
            )}
          </div>
        )}
        {msgs.map((m, i) => (m.role === 'user' ? (
          <div key={i} className="cmsg cmsg-user">
            <p>{m.content}</p>
            {!readOnly && !busy && (
              <div className="cmsg-acts"><CopyBtn text={m.content} /><button type="button" className="cmsg-act" onClick={() => edit(i)}>Edit</button></div>
            )}
          </div>
        ) : (
          <div key={i} className={`cmsg cmsg-assistant ${m.streaming ? 'is-streaming' : ''} ${i === lastAi ? 'is-last' : ''}`}>
            <span className="cmsg-av" aria-hidden="true"><CoachMark size={30} think={!!m.streaming} /></span>
            <div className="cmsg-body">
              {m.streaming && !m.content && !m.note ? (
                <span className="cmsg-think"><i /><i /><i />{who} is thinking</span>
              ) : !m.redacted && <Md text={m.content} />}
              {m.streaming && m.content && <span className="caret-blink" />}
              {m.held && !readOnly ? (
                <div className="cmsg-hold" role="group" aria-label="Show the solution?">
                  <strong><Icon name="lock" size={14} />{m.content ? 'The rest of this reply is the full solution.' : 'The full solution is ready.'}</strong>
                  <p>Do you want to see it? {mode === 'problem' ? 'This marks the problem as assisted, and it comes back in Review so you can solve it again on your own.' : 'It may give away a problem you have not solved yet.'}</p>
                  <div className="cmsg-hold-btns">
                    <button className="btn btn-sm btn-primary" disabled={m.held === 'pending' || revealing === i} onClick={() => decide(i, true)}>
                      {m.held === 'pending' ? <><Dots /> Finishing the reply…</> : revealing === i ? <Dots /> : <><Icon name="eye" size={13} />Yes, I agree, show it</>}
                    </button>
                    <button className="btn btn-sm btn-ghost" disabled={m.held === 'pending' || revealing === i} onClick={() => decide(i, false)}>No, keep me thinking</button>
                  </div>
                </div>
              ) : (m.note || m.redacted) && <p className="cmsg-cut"><Icon name="alert" size={13} /> {m.note || m.content}</p>}
              {m.revealed && <p className="cmsg-revealed"><Icon name="eye" size={12} />Solution shown{m.revealed === 'assisted' ? ' · marked as assisted, back in Review tomorrow' : ''}</p>}
              {offers?.onHint && i === msgs.length - 1 && !m.held && !m.revealed && (m.note || m.redacted || m.declined) && (
                <div className="cmsg-offers">
                  <button className="btn btn-sm btn-primary" onClick={offers.onHint}><Icon name="bulb" size={13} />Get a hint</button>
                  {offers.onReveal && !m.declined && <button className="btn btn-sm btn-ghost" onClick={offers.onReveal}><Icon name="eye" size={13} />Show solution</button>}
                </div>
              )}
              {m.sources?.length > 0 && !m.streaming && <Sources items={m.sources} />}
              {!m.streaming && m.content && !m.held && (
                <div className="cmsg-acts">
                  <CopyBtn text={m.content} />
                  {!readOnly && !busy && i === lastAi && <button type="button" className="cmsg-act" onClick={retry}><Icon name="replay" size={13} />Try again</button>}
                </div>
              )}
            </div>
          </div>
        )))}
        {error === 'no_key' && (
          <div className="cmsg cmsg-note">Chat uses your own model. <Link to="/settings">Add an API key in Settings</Link>, then ask again.</div>
        )}
        {error && error !== 'no_key' && (
          <div className="cmsg cmsg-note"><Icon name="alert" size={14} /> {error}
            {msgs.some((m) => m.role === 'user') && <button type="button" className="cmsg-act" onClick={retry}><Icon name="replay" size={13} />Try again</button>}
          </div>
        )}
        <div ref={end} />
        {away && msgs.length > 0 && (
          <button type="button" className="chatp-jump" onClick={() => toBottom(true)}><Icon name="chevDown" size={14} />{busy ? 'New reply below' : 'Jump to latest'}</button>
        )}
      </div>
      {readOnly ? <ReadingNote>Reading mode. Continue this chat on your laptop.</ReadingNote> : (
        <form className="chatp-box" onSubmit={(e) => { e.preventDefault(); send() }}>
          <div className={`chatp-field ${busy ? 'is-busy' : ''}`}>
            <textarea ref={box} value={text} rows={1} placeholder={placeholder} aria-label={`Message the ${who.toLowerCase()}`}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send() }
                if (e.key === 'Escape' && busy) { e.preventDefault(); stop.current?.abort() }
              }} />
            {busy
              ? <button type="button" className="chatp-send is-stop" onClick={() => stop.current?.abort()} aria-label="Stop the reply" title="Stop (Esc)"><i /></button>
              : <button type="submit" className="chatp-send" disabled={!text.trim()} aria-label="Send" title="Send (Enter)"><Icon name="arrow" size={16} stroke={2.4} /></button>}
          </div>
          <p className="chatp-hint">{busy ? <>Writing a reply · <kbd>Esc</kbd> to stop</> : <><kbd>Enter</kbd> to send · <kbd>Shift</kbd>+<kbd>Enter</kbd> new line</>}</p>
        </form>
      )}
    </div>
  )
}

const COACH_SUGGESTIONS = ['Make me a 2-week study plan', 'Which patterns am I weakest at?', 'What should I solve next, and why?',
  'Explain sliding window with an example', 'What mistakes do I keep making?']
const coachIntro = <><h3>What do you want to work on?</h3><p className="muted">I can see your progress, habits and recent attempts, and I search the notes for you.</p></>

/* The coach in the AI drawer (Ctrl+J): the latest conversation, and a button for a fresh one. */
export function CoachDrawer() {
  const t = useLatestThread('coach')
  const [fresh, setFresh] = useState(0) // bumps only for "New chat", so a new thread getting its id never remounts
  if (!t.ready) return <div className="chatp-intro"><Dots /></div>
  return (
    <>
      {t.id && <button className="link-btn drawer-new" onClick={() => { t.set(null); setFresh((n) => n + 1) }}><Icon name="plus" size={13} />New chat</button>}
      <ChatPanel key={fresh} mode="coach" threadId={t.id} onThread={t.set} intro={coachIntro} suggestions={COACH_SUGGESTIONS}
        placeholder="Ask your coach…" autoFocus />
    </>
  )
}

/* Conversations by when they were last used. */
function groups(list) {
  const day = 86400000
  const start = new Date().setHours(0, 0, 0, 0)
  const out = [['Today', []], ['This week', []], ['Earlier', []]]
  for (const t of list) {
    const at = new Date(t.updated_at).getTime()
    out[at >= start ? 0 : at >= start - 6 * day ? 1 : 2][1].push(t)
  }
  return out.filter(([, items]) => items.length)
}

/* The coach page: conversations on the left, the chat in the middle, what the coach can see on the right. */
export default function Coach() {
  const { mode } = useUser()
  const [params, setParams] = useSearchParams()
  const ask = params.get('q') || ''
  const { reading } = useShell()
  const [threads, setThreads] = useState(null)
  const [cur, setCur] = useState(null)
  const [panel, setPanel] = useState('new') // changes only when you pick or start a conversation
  const pick = (id) => { setCur(id); setPanel(id || `new-${Date.now()}`) }
  const [today, setToday] = useState(null)
  const load = useCallback(() => api.chats('coach').then((l) => { setThreads(l); return l }).catch(() => setThreads([])), [])
  useEffect(() => {
    if (mode !== 'live') return
    load().then((l) => { if (l?.length && !reading && !ask) pick(l[0].id) })
    api.today().then(setToday).catch(() => {})
  }, [mode, load, reading])

  if (mode !== 'live') {
    return <div className="page"><div className="empty-state glass"><h3>Sign in to chat</h3><p className="muted">The coach reads your progress from the server and answers with your own model.</p></div></div>
  }
  const remove = async (id) => {
    if (!window.confirm('Delete this conversation?')) return
    await api.deleteChat(id).catch(() => {})
    if (cur === id) pick(null)
    load()
  }
  const list = (
    <aside className="coach-threads">
      {!reading && <button className="btn btn-primary btn-sm coach-new" onClick={() => pick(null)}><Icon name="plus" size={14} />New chat</button>}
      {threads === null && <Dots />}
      {threads?.length === 0 && <p className="coach-none">No conversations yet. Ask anything and it is saved here.</p>}
      {groups(threads || []).map(([label, items]) => (
        <div key={label} className="coach-group">
          <span className="coach-group-h">{label}</span>
          {items.map((t) => (
            <div key={t.id} className={`coach-thread ${cur === t.id ? 'is-on' : ''}`}>
              <button onClick={() => pick(t.id)}><strong>{t.title}</strong><span>{ago(t.updated_at)} · {t.count} messages</span></button>
              {!reading && <button className="icon-btn coach-del" aria-label={`Delete ${t.title}`} onClick={() => remove(t.id)}><Icon name="trash" size={13} /></button>}
            </div>
          ))}
        </div>
      ))}
    </aside>
  )
  if (reading) {
    return (
      <div className="page coach-page">
        {cur ? (
          <>
            <button className="link-btn" onClick={() => pick(null)}><Icon name="chevLeft" size={14} />All conversations</button>
            <div className="coach-read"><ChatPanel key={cur} mode="coach" threadId={cur} readOnly /></div>
          </>
        ) : <><h1 className="reading-h1">Coach</h1>{list}</>}
      </div>
    )
  }
  return (
    <div className="coach-studio">
      {list}
      <section className="coach-chat glass">
        <header className="coach-head">
          <span className="coach-av"><CoachMark size={44} /></span>
          <div><strong>Coach</strong><small><i />Knows your progress, habits and recent attempts</small></div>
          <span className="coach-key">{keyLabel(shortcuts().ai)} anywhere</span>
        </header>
        <ChatPanel key={panel} mode="coach" threadId={cur} onThread={(id) => { setCur(id); load() }} intro={coachIntro}
          draft={ask} onDraftUsed={() => setParams({}, { replace: true })}
          suggestions={COACH_SUGGESTIONS} placeholder="Ask your coach anything…" />
      </section>
      <aside className="coach-sees">
        <span className="eyebrow">What the coach sees</span>
        {!today ? <Dots /> : (
          <>
            <div className="sees-row"><span>Streak</span><strong>{today.streak} days</strong></div>
            <div className="sees-row"><span>This week</span><strong>{today.week_solved} / {today.week_goal} solved</strong></div>
            <div className="sees-row"><span>Track</span><strong>NeetCode {today.track.slice(2)}</strong></div>
            {today.habits.length > 0 && (
              <div className="sees-block">
                <span className="muted small">Habits</span>
                {today.habits.map((h) => <p key={h.family}><strong>{humanize(h.family)}</strong> · {h.count}× on {h.problems.slice(0, 2).join(', ')}</p>)}
              </div>
            )}
            <div className="sees-block">
              <span className="muted small">Plus</span>
              <p>Your recent attempts, unsolved problems by pattern, and the notes it finds for each message (shown under the reply).</p>
            </div>
          </>
        )}
      </aside>
    </div>
  )
}
