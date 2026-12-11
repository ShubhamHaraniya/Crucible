import { useEffect, useState } from 'react'
import { api, keysApi, llmChoice } from '../api'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { PROVIDERS } from '../data'
import { Avatar, EDITOR_KEYS, Icon, ReadingNote, SHORTCUTS, applyEditorPrefs, comboOf, editorPrefs, keyLabel, saveShortcuts, useShell, useShortcuts, useTheme, useUser } from '../ui'
import { AvatarPicker, KeyForm, UsernameField, useUsernameCheck } from './Onboarding'

/* Phone (reading mode): the account, read-only, and Sign out. Everything else is set on a laptop. */
function ReadingSettings() {
  const { user, signOut } = useUser()
  const nav = useNavigate()
  return (
    <div className="page read-settings">
      <ReadingNote>Reading mode. Change settings and your API key on a laptop.</ReadingNote>
      <h1 className="reading-h1">Settings</h1>
      <div className="read-last">
        <div className="row-gap"><Avatar cfg={user.avatar} size={44} ring={false} /><div><strong>@{user.username}</strong><p className="muted small">{user.email || ''}</p></div></div>
        <p className="small">Track: NeetCode {user.track === 'nc75' ? '75' : '150'}</p>
      </div>
      <button className="btn btn-ghost" onClick={async () => { await signOut(); nav('/signin') }}><Icon name="logout" size={15} />Sign out</button>
    </div>
  )
}

export default function Settings() {
  const { reading } = useShell()
  return reading ? <ReadingSettings /> : <SettingsDesk />
}

const SECTIONS = [['account', 'Account', 'user'], ['look', 'Appearance', 'sun'], ['key', 'AI model', 'key'], ['plan', 'Study plan', 'calendar'], ['editor', 'Editor', 'code'], ['keys', 'Shortcuts', 'keyboard'], ['data', 'Data and privacy', 'shield']]
const INTERVIEW = [['month', 'Within a month'], ['quarter', 'In 1–3 months'], ['later', 'Later'], ['none', 'Just practising']]
const PATTERNS = ['Arrays & Hashing', 'Two Pointers', 'Stack', 'Binary Search', 'Sliding Window', 'Linked List', 'Trees', 'Tries',
  'Heap / Priority Queue', 'Backtracking', 'Graphs', 'Advanced Graphs', '1-D DP', '2-D DP', 'Greedy', 'Intervals', 'Math & Geometry', 'Bit Manipulation']


function SettingsDesk() {
  const [params, setParams] = useSearchParams()
  const tab = SECTIONS.some(([k]) => k === params.get('tab')) ? params.get('tab') : params.get('tab') === 'profile' ? 'account' : 'account'
  const { user, update, save, signOut, mode } = useUser()
  const nav = useNavigate()
  const [keyInfo, setKeyInfo] = useState(null)
  const [flashMsg, setFlashMsg] = useState('')
  const [saveError, setSaveError] = useState('')
  const [saving, setSaving] = useState(false)
  // Account and Study plan edit a draft; the save bar appears when it differs from what is saved
  const base = { username: user.username, avatar: user.avatar, track: user.track || 'nc150', week_goal: user.prefs?.week_goal || 5,
    interview: user.prefs?.interview || null, weak: user.prefs?.weak || [] }
  const [d, setD] = useState(base)
  const nameState = useUsernameCheck(d.username, user.username)
  const dirty = JSON.stringify(d) !== JSON.stringify(base)
  const [ed, setEd] = useState(editorPrefs)
  const set = (patch) => setD((x) => ({ ...x, ...patch }))
  const flash = (m = 'Saved') => { setFlashMsg(m); setTimeout(() => setFlashMsg(''), 1800) }

  const loadKeyInfo = async () => {
    let choice = null
    try { choice = JSON.parse(localStorage.getItem('crucible.llm') || 'null') } catch { /* ignore */ }
    const saved = await keysApi.list().catch(() => [])
    const row = choice && saved.find((k) => k.provider === choice.provider)
    const usable = choice && (choice.mode === 'saved' ? !!row : Object.keys(llmChoice().headers).length > 0)
    setKeyInfo({ choice, row, usable })
  }
  useEffect(() => { if (mode === 'live') loadKeyInfo() }, [mode])
  const removeKey = async () => {
    const c = keyInfo?.choice
    if (c?.mode === 'saved') await keysApi.remove(c.provider).catch(() => {})
    localStorage.removeItem('crucible.llm')
    sessionStorage.removeItem('crucible.key')
    await loadKeyInfo()
    flash('Key removed')
  }
  const liveProv = keyInfo?.choice && PROVIDERS.find((p) => ({ gemini: 'google_genai' }[p.id] || p.id) === keyInfo.choice.provider)
  const commit = async () => {
    setSaving(true); setSaveError('')
    try {
      await save({ username: d.username, avatar: d.avatar, track: d.track, prefs: { week_goal: d.week_goal, weak: d.weak, ...(d.interview ? { interview: d.interview } : {}) } })
      flash()
    } catch (e) { setSaveError(e.status === 409 ? 'That username was just taken.' : 'Could not save. Try again.') }
    setSaving(false)
  }
  const setEditor = (patch) => { const n = { ...ed, ...patch }; setEd(n); localStorage.setItem('crucible.editor', JSON.stringify(n)); applyEditorPrefs(n) }
  const clearChats = async () => {
    if (!window.confirm('Delete every coach and tutor conversation? This cannot be undone.')) return
    const all = [...await api.chats('coach').catch(() => []), ...await api.chats('problem').catch(() => [])]
    await Promise.all(all.map((t) => api.deleteChat(t.id).catch(() => {})))
    flash(`Deleted ${all.length} conversation${all.length === 1 ? '' : 's'}`)
  }
  const plan = user.prefs?.plan

  return (
    <div className="page set2">
      <header className="rv-head">
        <div><span className="eyebrow">Settings</span><h1>Settings</h1></div>
        {flashMsg && <span className="ok-note"><Icon name="check" size={14} stroke={2.6} /> {flashMsg}</span>}
      </header>
      <div className="set2-grid">
        <nav className="set2-nav" aria-label="Settings sections">
          {SECTIONS.map(([k, l, ic]) => (
            <button key={k} className={tab === k ? 'is-on' : ''} aria-current={tab === k ? 'page' : undefined} onClick={() => setParams({ tab: k })}><Icon name={ic} size={16} />{l}</button>
          ))}
        </nav>
        <div className="set2-body">
          {tab === 'account' && (
            <section className="card glass set2-sec">
              <h2>Account</h2>
              <div className="set2-acct">
                <div className="pe-left"><Avatar cfg={d.avatar} size={96} /><strong>@{d.username}</strong><span className="muted small">{user.email || ''}</span></div>
                <div className="set2-fields">
                  <UsernameField value={d.username} onChange={(v) => set({ username: v })} state={nameState} />
                  <div>
                    <span className="pf-label">Track</span>
                    <div className="seg"><button className={d.track === 'nc75' ? 'is-on' : ''} onClick={() => set({ track: 'nc75' })}>NeetCode 75</button><button className={d.track === 'nc150' ? 'is-on' : ''} onClick={() => set({ track: 'nc150' })}>NeetCode 150</button></div>
                  </div>
                </div>
              </div>
              <span className="pf-label">Avatar</span>
              <AvatarPicker value={d.avatar} onChange={(v) => set({ avatar: v })} />
            </section>
          )}
          {tab === 'account' && user.authProvider === 'email' && !user.emailVerified && <VerifyEmail />}
          {tab === 'key' && (
            <>
              <section className="card glass key-status">
                <div className="ks-main">
                  <span className="prov-dot lg" style={{ background: liveProv?.color || 'var(--rule-2)' }} />
                  <div>
                    <strong>{liveProv ? liveProv.name : 'No key yet'}</strong>
                    <span className="muted small mono">{keyInfo?.choice
                      ? `${keyInfo.choice.mode === 'saved' ? `••••${keyInfo.row?.last4 || '----'} · saved, encrypted` : 'this session only'} · ${keyInfo.choice.reasoning_model}`
                      : 'Hints use curated seeds until you add a key.'}</span>
                  </div>
                </div>
                {keyInfo?.usable ? <span className="ok-note"><i className="live" /> Ready</span> : keyInfo?.choice ? <span className="bad-note">Session key expired: add it again</span> : null}
                {keyInfo?.choice && <button className="btn btn-ghost" onClick={removeKey}><Icon name="trash" size={14} />Remove</button>}
              </section>
              <section className="card glass set2-sec">
                <h2>{keyInfo?.choice ? 'Change provider or key' : 'Set up your AI model'}</h2>
                <p className="muted small">Hints, the tutor and the coach use this key. Tests, the adversary and traces run in your browser and never need it.</p>
                <KeyForm checklist initialProvider={user.provider} onSaved={(k) => { update(k); flash('Key saved'); loadKeyInfo() }} />
              </section>
              <section className="card glass info">
                <Icon name="shield" size={18} />
                <div>
                  <strong>How your key is handled</strong>
                  <ul className="edges">
                    <li>Never written to logs, traces or error messages.</li>
                    <li>Saved keys are encrypted with AES-256-GCM. The master key lives only on the server.</li>
                    <li>Rate limits are per user, so a leaked session can't burn through your quota.</li>
                  </ul>
                </div>
              </section>
            </>
          )}
          {tab === 'plan' && (
            <section className="card glass set2-sec">
              <h2>Study plan</h2>
              <label className="range-row">
                <div><strong>Weekly goal</strong><span className="muted small">{d.week_goal} problems a week · Today's ring counts toward it</span></div>
                <input type="range" min="1" max="30" value={d.week_goal} onChange={(e) => set({ week_goal: +e.target.value })} />
              </label>
              <span className="pf-label">Interview</span>
              <div className="ob-chips">{INTERVIEW.map(([k, l]) => <button key={k} className={d.interview === k ? 'is-on' : ''} aria-pressed={d.interview === k} onClick={() => set({ interview: k })}>{l}</button>)}</div>
              <span className="pf-label">Patterns to focus on</span>
              <div className="ob-chips is-multi">
                {PATTERNS.map((p) => <button key={p} className={d.weak.includes(p) ? 'is-on' : ''} aria-pressed={d.weak.includes(p)} onClick={() => set({ weak: d.weak.includes(p) ? d.weak.filter((x) => x !== p) : [...d.weak, p] })}>{p}</button>)}
              </div>
              {plan && <p className="muted small">This week's plan started {new Date(plan.start).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} with {plan.days.flat().length} problems; each day's problems show on Today.</p>}
            </section>
          )}
          {tab === 'look' && <Appearance />}
          {tab === 'keys' && <ShortcutSettings />}
          {tab === 'editor' && (
            <section className="card glass set2-sec">
              <h2>Editor</h2>
              <p className="muted small">Saved in this browser and applied at once.</p>
              <label className="range-row">
                <div><strong>Font size</strong><span className="muted small">{ed.size}px</span></div>
                <input type="range" min="12" max="16" step="0.5" value={ed.size} onChange={(e) => setEditor({ size: +e.target.value })} />
              </label>
              <div>
                <span className="pf-label">Tab inserts</span>
                <div className="seg"><button className={ed.tab === 2 ? 'is-on' : ''} onClick={() => setEditor({ tab: 2 })}>2 spaces</button><button className={ed.tab === 4 ? 'is-on' : ''} onClick={() => setEditor({ tab: 4 })}>4 spaces</button></div>
              </div>
              <pre className="read-code" style={{ fontSize: `${ed.size}px` }}>{`class Solution:\n${' '.repeat(ed.tab)}def twoSum(self, nums, target):\n${' '.repeat(ed.tab * 2)}seen = {}`}</pre>
            </section>
          )}
          {tab === 'data' && (
            <>
              <section className="card glass set2-sec">
                <h2>What Crucible keeps</h2>
                <ul className="edges">
                  <li>Your attempts: the code you submitted, its result, the smallest failing input and its trace.</li>
                  <li>Hints you asked for, and confirmed mistakes (your habits) for memory across problems.</li>
                  <li>Coach and tutor conversations, so you can read them on any device.</li>
                  <li>Your API key only if you chose "Save encrypted".</li>
                </ul>
                <div className="row-gap"><button className="btn btn-ghost" onClick={clearChats}><Icon name="trash" size={14} />Delete all conversations</button></div>
              </section>
              <AccountData username={user.username} email={user.email} />
              <section className="card glass set2-sec">
                <h2>Session</h2>
                <p className="muted small">Signed in {user.email ? `as ${user.email}` : ''}.</p>
                <div className="row-gap"><button className="btn btn-ghost" onClick={async () => { await signOut(); nav('/signin') }}><Icon name="logout" size={14} />Sign out</button></div>
              </section>
            </>
          )}
        </div>
      </div>
      {dirty && ['account', 'plan'].includes(tab) && (
        <div className="savebar" role="region" aria-label="Unsaved changes">
          <span>You have unsaved changes</span>
          {saveError && <span className="auth-error">{saveError}</span>}
          <button className="btn btn-ghost btn-sm" onClick={() => setD(base)}>Discard</button>
          <button className="btn btn-primary btn-sm" disabled={saving || !['ok', 'current'].includes(nameState)} onClick={commit}>{saving ? 'Saving…' : 'Save changes'}</button>
        </div>
      )}
    </div>
  )
}

/* Keyboard shortcuts: click Change, press the new keys. Needs Ctrl (⌘ on a Mac) or Alt so typing never triggers it. */
function ShortcutSettings() {
  const keys = useShortcuts()
  const [rec, setRec] = useState(null)
  const [msg, setMsg] = useState(null)
  useEffect(() => {
    if (!rec) return undefined
    const on = (e) => {
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Escape') { setRec(null); setMsg(null); return }
      const combo = comboOf(e)
      if (!combo || /^(Shift\+)?[^+]+$/.test(combo)) { setMsg({ id: rec, text: 'Hold Ctrl or Alt with the key, so normal typing never triggers it.' }); return }
      if (EDITOR_KEYS.has(combo)) { setMsg({ id: rec, text: `${keyLabel(combo)} is used by the code editor. Pick another.` }); return }
      const other = SHORTCUTS.find(([id]) => id !== rec && keys[id] === combo)
      if (other) { setMsg({ id: rec, text: `${keyLabel(combo)} is already "${other[1]}". Change that one first.` }); return }
      saveShortcuts({ ...keys, [rec]: combo })
      setMsg({ id: rec, text: `Saved: ${keyLabel(combo)}`, ok: true })
      setRec(null)
    }
    window.addEventListener('keydown', on, true)
    return () => window.removeEventListener('keydown', on, true)
  }, [rec, keys])
  const defaults = Object.fromEntries(SHORTCUTS.map(([id, , d]) => [id, d]))
  const changed = SHORTCUTS.some(([id]) => keys[id] !== defaults[id])
  return (
    <section className="card glass set2-sec">
      <h2>Keyboard shortcuts</h2>
      <p className="muted small">Saved in this browser and used at once. Click Change, then press the keys you want (Esc cancels).</p>
      <table className="sc-table"><tbody>
        {SHORTCUTS.map(([id, label, def]) => (
          <tr key={id} className={rec === id ? 'is-rec' : ''}>
            <td><div className="sc-label">{label}{msg?.id === id && <small className={msg.ok ? "sc-ok" : "sc-bad"}>{msg.text}</small>}</div></td>
            <td>{rec === id ? <span className="sc-press">Press keys…</span> : <kbd className="sc-kbd">{keyLabel(keys[id])}</kbd>}</td>
            <td className="sc-act">
              <button className="btn btn-sm btn-ghost" onClick={() => { setMsg(null); setRec(rec === id ? null : id) }}>{rec === id ? 'Cancel' : 'Change'}</button>
              {keys[id] !== def && rec !== id && <button className="link-btn" onClick={() => saveShortcuts({ ...keys, [id]: def })} title={`Back to ${keyLabel(def)}`}>Reset</button>}
            </td>
          </tr>
        ))}
      </tbody></table>
      {changed && <button className="btn btn-sm btn-ghost sc-all" onClick={() => { saveShortcuts(defaults); setMsg(null) }}><Icon name="replay" size={13} />Reset all to defaults</button>}
    </section>
  )
}

/* An email sign-up that hasn't opened its confirmation link yet: send it again. */
function VerifyEmail() {
  const [state, setState] = useState(null) // null | busy | { sent, dev_link } | error text
  const send = async () => {
    setState('busy')
    try { setState(await api.sendVerify()) } catch (e) { setState(e.detail?.message || 'Could not send it. Try again later.') }
  }
  return (
    <section className="card glass set2-sec set2-verify">
      <span className="set2-verify-ic"><Icon name="mail" size={18} /></span>
      <div>
        <h2>Confirm your email</h2>
        <p className="muted small">We sent a link when you signed up. A confirmed address is how you get back in if you forget your password.</p>
        {state && typeof state === 'object' && <p className="small">{state.sent ? 'Sent. Check your inbox (and spam).' : <>Email isn't set up on this server yet.{state.dev_link && <> Local dev: <a href={state.dev_link}>open the link</a>.</>}</>}</p>}
        {typeof state === 'string' && state !== 'busy' && <p className="small auth-error">{state}</p>}
      </div>
      <button className="btn btn-ghost btn-sm" onClick={send} disabled={state === 'busy'}>{state === 'busy' ? 'Sending…' : 'Send the link again'}</button>
    </section>
  )
}

/* Download everything as JSON, or delete the account for good (type the username to confirm). */
function AccountData({ username, email }) {
  const { signOut } = useUser()
  const nav = useNavigate()
  const [confirm, setConfirm] = useState('')
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const who = username || email || ''
  const remove = async () => {
    setBusy(true); setErr('')
    try {
      await api.deleteAccount(confirm.trim())
      await signOut().catch(() => {})
      nav('/', { replace: true })
    } catch (e) { setErr(e.detail?.message || 'Could not delete the account.'); setBusy(false) }
  }
  return (
    <section className="card glass set2-sec">
      <h2>Your data</h2>
      <p className="muted small">One JSON file with your account, progress, every attempt and its code, hints, mistake memory and chats. Saved API keys show only their last 4 characters.</p>
      <div className="row-gap"><a className="btn btn-ghost" href="/api/me/export" download><Icon name="external" size={14} />Download my data</a></div>
      <div className="danger-zone">
        <div>
          <strong>Delete account</strong>
          <p className="muted small">Removes your account and everything above, at once and for good. This can't be undone.</p>
        </div>
        {!open ? <button className="btn btn-ghost btn-danger" onClick={() => setOpen(true)}><Icon name="trash" size={14} />Delete account</button> : (
          <div className="danger-confirm">
            <label className="small">Type <b>{who}</b> to confirm</label>
            <input value={confirm} onChange={(e) => setConfirm(e.target.value)} autoFocus aria-label={`Type ${who} to confirm`} />
            {err && <p className="small auth-error">{err}</p>}
            <div className="row-gap">
              <button className="btn btn-danger-solid" onClick={remove} disabled={busy || confirm.trim().toLowerCase() !== who.toLowerCase()}>{busy ? 'Deleting…' : 'Delete my account'}</button>
              <button className="btn btn-ghost" onClick={() => { setOpen(false); setConfirm(''); setErr('') }}>Cancel</button>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}

/* Light, dark, or whatever the computer uses. The sun/moon switch in the top bar flips light and dark too. */
const THEMES = [['system', 'Match my computer', 'monitor', 'Light or dark, following your system setting'], ['light', 'Light', 'sun', 'Soft grey page, white cards'], ['dark', 'Dark', 'moon', 'Near-black page, easy on the eyes at night']]
function Appearance() {
  const { pref, dark, set } = useTheme()
  return (
    <section className="card glass set2-sec">
      <h2>Appearance</h2>
      <p className="muted small">Saved in this browser and applied at once. Right now Crucible is {dark ? 'dark' : 'light'}.</p>
      <div className="theme-pick" role="radiogroup" aria-label="Theme">
        {THEMES.map(([k, label, icon, sub]) => (
          <button key={k} role="radio" aria-checked={pref === k} className={`theme-opt is-${k} ${pref === k ? 'is-on' : ''}`} onClick={() => set(k)}>
            <span className="theme-prev" aria-hidden="true"><i /><i /><i /></span>
            <span className="theme-opt-txt"><strong><Icon name={icon} size={15} />{label}</strong><small>{sub}</small></span>
            <span className="theme-opt-tick"><Icon name="check" size={13} stroke={2.6} /></span>
          </button>
        ))}
      </div>
    </section>
  )
}
