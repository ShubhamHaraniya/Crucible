import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ApiError, api } from '../api'
import { Dots, Icon, Logo, ThemeToggle, useScreen, useUser } from '../ui'

/* A buggy binary search, stepped on nums = [1, 3, 5, 7, 9], target = 9.
   The loop is `while lo < hi`, so when lo meets hi at index 4 it stops without checking 9 and returns -1. */
const NUMS = [1, 3, 5, 7, 9]
const STEPS = [
  { lo: 0, hi: 4, mid: 2, note: '5 < 9, so lo = 3' },
  { lo: 3, hi: 4, mid: 3, note: '7 < 9, so lo = 4' },
  { lo: 4, hi: 4, mid: null, note: 'lo < hi is false: loop ends', bad: true },
]
const CODE = ['lo, hi = 0, len(nums) - 1', 'while lo < hi:', '    mid = (lo + hi) // 2', '    if nums[mid] < target: lo = mid + 1', '    else: hi = mid', 'return lo if nums[lo] == target else -1']

function Replay() {
  const [k, setK] = useState(-1)
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { setK(STEPS.length - 1); return }
    let i = -1
    const id = setInterval(() => {
      i = i >= STEPS.length + 2 ? -1 : i + 1
      setK(Math.min(i, STEPS.length - 1))
    }, 1500)
    return () => clearInterval(id)
  }, [])

  const on = k >= 0
  const s = STEPS[Math.max(k, 0)]
  const bad = on && s.bad
  return (
    <div className={`au-trace ${bad ? 'is-bad' : ''}`}>
      <div className="au-trace-h">
        <span><i />Binary search · target = 9</span>
        <b>step {on ? k + 1 : 0} / {STEPS.length}</b>
      </div>
      <pre className="au-code">{CODE.map((l, i) => <span key={i} className={bad && i === 1 ? 'is-bug' : ''}><b>{i + 1}</b>{l}{'\n'}</span>)}</pre>
      <div className="au-cells">
        {NUMS.map((n, i) => {
          const inRange = on && i >= s.lo && i <= s.hi
          return (
            <span key={i} className={`${inRange ? 'in' : 'out'} ${on && i === s.mid ? 'is-mid' : ''} ${bad && i === 4 ? 'bad' : ''}`}>
              {n}<small>{i}</small>
              {on && i === s.lo && <em className="au-ptr is-l">{i === s.hi ? 'lo = hi' : 'lo'}</em>}
              {on && i === s.hi && i !== s.lo && <em className="au-ptr is-l">hi</em>}
              {on && i === s.mid && <em className="au-ptr is-r">mid</em>}
            </span>
          )
        })}
      </div>
      <p className={`au-annot ${bad ? 'show' : ''}`}>9 is never checked: the loop stops one step early</p>
      <div className="au-rows">
        {STEPS.map((t, i) => (
          <div key={i} className={`${i <= k ? 'in' : ''} ${i === k ? 'now' : ''} ${t.bad && i <= k ? 'bad' : ''}`}>
            <span>{i + 1}</span><span>lo {t.lo}</span><span>hi {t.hi}</span><span>{t.mid === null ? 'no mid' : `mid ${t.mid}`}</span><span>{t.note}</span>
          </div>
        ))}
      </div>
      <p className="au-verdict">expected <b>4</b> · returned <b className="hot">-1</b></p>
    </div>
  )
}

/* The official brand marks for the sign-in buttons: Google's four-colour G, and GitHub's Octocat in the text colour. */
function GoogleMark({ size = 20 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  )
}
function GitHubMark({ size = 20 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 98 96" aria-hidden="true">
      <path fill="currentColor" fillRule="evenodd" clipRule="evenodd" d="M48.854 0C21.839 0 0 22 0 49.217c0 21.756 13.993 40.172 33.405 46.69 2.427.49 3.316-1.059 3.316-2.362 0-1.141-.08-5.052-.08-9.127-13.59 2.934-16.42-5.867-16.42-5.867-2.184-5.704-5.42-7.17-5.42-7.17-4.448-3.015.324-3.015.324-3.015 4.934.326 7.523 5.052 7.523 5.052 4.367 7.496 11.404 5.378 14.235 4.074.404-3.178 1.699-5.378 3.074-6.6-10.839-1.141-22.243-5.378-22.243-24.283 0-5.378 1.94-9.778 5.014-13.2-.485-1.222-2.184-6.275.486-13.038 0 0 4.125-1.304 13.426 5.052a46.97 46.97 0 0 1 12.214-1.63c4.125 0 8.33.571 12.213 1.63 9.302-6.356 13.427-5.052 13.427-5.052 2.67 6.763.97 11.816.485 13.038 3.155 3.422 5.015 7.822 5.015 13.2 0 18.905-11.404 23.06-22.324 24.283 1.78 1.548 3.316 4.481 3.316 9.126 0 6.6-.08 11.897-.08 13.526 0 1.304.89 2.853 3.316 2.364 19.412-6.52 33.405-24.935 33.405-46.691C97.707 22 75.788 0 48.854 0z" />
    </svg>
  )
}

const DEMO = { email: 'demo@crucible.dev', password: 'crucible-demo' }

export default function SignIn() {
  const nav = useNavigate()
  const [params] = useSearchParams()
  const { mode, refresh } = useUser()
  const [busy, setBusy] = useState(null)
  const [devName, setDevName] = useState('')
  const [form, setForm] = useState({ email: '', password: '' })
  const [stage, setStage] = useState('email') // email → password (account exists) | create (new address)
  const [showPw, setShowPw] = useState(false)
  const screen = useScreen()
  const wide = screen === 'monitor' || screen === 'laptop' // the story panel beside the form
  const [error, setError] = useState({
    oauth: 'Sign-in was cancelled or failed. Try again.',
    oauth_off: 'That sign-in option is not set up on this server yet. Use email instead.',
  }[params.get('error')] || '')
  // Only the Google / GitHub buttons whose OAuth app is configured on the server (else they lead to an error page)
  const [providers, setProviders] = useState(mode === 'demo' ? { google: true, github: true } : null)
  useEffect(() => {
    if (mode === 'demo') return
    api.providers().then(setProviders).catch(() => setProviders({ google: false, github: false }))
  }, [mode])
  const social = ['google', 'github'].filter((p) => providers?.[p])
  // Forgot password: the same answer whether or not the address has an account
  const [forgot, setForgot] = useState(null) // null | 'ask' | { mail, dev_link }
  const askReset = async (e) => {
    e.preventDefault()
    setError(''); setBusy('forgot')
    try { setForgot(await api.forgot(form.email.trim())) } catch (err) { setError(err.detail?.message || 'Something went wrong.') }
    setBusy(null)
  }
  const signup = params.get('mode') === 'signup'

  // Email first: ask the API whether this address has an account, then ask for the password or create one.
  const checkEmail = async (e) => {
    e.preventDefault()
    setError('')
    if (mode === 'demo') return setStage(signup ? 'create' : 'password')
    setBusy('email')
    try {
      const { exists } = await api.emailCheck(form.email.trim())
      setStage(exists ? 'password' : 'create')
    } catch (err) {
      setError(err instanceof ApiError ? err.detail?.message || (err.status === 0 ? 'The API is not reachable.' : 'Something went wrong.') : 'Something went wrong.')
    }
    setBusy(null)
  }
  // Email + password: the API sets the session cookie; a new account goes to onboarding next.
  const emailAuth = async (e, creds = form, create = stage === 'create') => {
    e?.preventDefault()
    setError('')
    setBusy(creds === DEMO ? 'demo' : 'email')
    if (mode === 'demo') return setTimeout(() => nav(create ? '/onboarding' : '/today'), 600) // static preview
    try {
      await (create ? api.emailSignup : api.emailLogin)(creds.email.trim(), creds.password)
      const me = await refresh()
      nav(me?.onboarded ? '/today' : '/onboarding')
    } catch (err) {
      const msg = err instanceof ApiError ? err.detail?.message : null
      setError(creds === DEMO && err.status === 401
        ? 'The demo account is not set up yet: run "python build.py demo-user" in backend.'
        : msg || (err.status === 0 ? 'The API is not reachable.' : 'Something went wrong. Try again.'))
      setBusy(null)
    }
  }

  // Google / GitHub: a full-page redirect through FastAPI (Authlib), which sets the session cookie.
  const oauth = (p) => {
    setBusy(p)
    if (mode === 'demo') return setTimeout(() => nav('/onboarding'), 600) // static preview, no backend
    window.location.href = api.loginUrl(p)
  }
  // Local development only: the API exposes /auth/dev-login when ENV=dev.
  const devLogin = async (e) => {
    e.preventDefault()
    setBusy('dev')
    try {
      await api.devLogin(devName.trim() || 'dev')
      const me = await refresh()
      nav(me?.onboarded ? '/today' : '/onboarding')
    } catch {
      setError('Dev sign-in needs the API running locally with ENV=dev.')
      setBusy(null)
    }
  }

  const back = () => { setStage('email'); setForm({ ...form, password: '' }); setError('') }
  return (
    <div className={`au ${wide ? '' : 'is-single'}`}>
      <section className="au-form-side">
        <header className="au-top">
          <Logo size={34} />
          <span className="au-top-r"><ThemeToggle /><Link to="/" className="au-back"><Icon name="arrow" size={15} className="flip" />Back to home</Link></span>
        </header>

        <div className="au-body">
          <h1>{stage === 'create' ? 'Create your account' : signup ? 'Start your practice' : 'Welcome back'}</h1>
          <p className="au-sub">{signup || stage === 'create'
            ? 'Practice NeetCode with an adversary that finds the smallest input your code fails on.'
            : 'Sign in to pick up where you left off: your notes, hints and habits are waiting.'}</p>

          {stage === 'email' ? (
            <form className="au-fields" onSubmit={checkEmail}>
              <label className="au-field">
                <span className="au-label">Email address</span>
                <span className="au-input"><Icon name="mail" size={18} />
                  <input type="email" autoComplete="email" required autoFocus value={form.email} placeholder="you@example.com"
                    onChange={(e) => setForm({ ...form, email: e.target.value })} />
                </span>
              </label>
              <button className="btn btn-primary btn-lg au-submit" type="submit" disabled={!!busy || !form.email.includes('@')}>
                {busy === 'email' ? <Dots /> : <>Continue <Icon name="arrow" size={16} /></>}
              </button>
            </form>
          ) : (
            <form className="au-fields" onSubmit={emailAuth}>
              <div className="au-who">
                <span className="au-who-av">{form.email[0]?.toUpperCase()}</span>
                <span className="au-who-t"><strong>{form.email}</strong><small>{stage === 'create' ? 'New here: choose a password' : 'Welcome back'}</small></span>
                <button type="button" className="link-btn" onClick={back}>Change</button>
              </div>
              <label className="au-field">
                <span className="au-label">{stage === 'create' ? 'Choose a password' : 'Password'}{stage === 'create' && <small>8+ characters</small>}</span>
                <span className="au-input"><Icon name="lock" size={18} />
                  <input type={showPw ? 'text' : 'password'} autoFocus autoComplete={stage === 'create' ? 'new-password' : 'current-password'} required minLength={stage === 'create' ? 8 : 1}
                    value={form.password} placeholder={stage === 'create' ? 'At least 8 characters' : 'Enter your password'} onChange={(e) => setForm({ ...form, password: e.target.value })} />
                  <button type="button" className="au-eye" onClick={() => setShowPw((v) => !v)} aria-label={showPw ? 'Hide password' : 'Show password'}><Icon name={showPw ? 'eyeOff' : 'eye'} size={18} /></button>
                </span>
              </label>
              <button className="btn btn-primary btn-lg au-submit" type="submit" disabled={!!busy}>
                {busy === 'email' ? <Dots /> : stage === 'create' ? 'Create account' : 'Sign in'}
              </button>
              {stage === 'password' && mode !== 'demo' && !forgot && (
                <button type="button" className="link-btn au-forgot" onClick={() => setForgot('ask')}>Forgot your password?</button>
              )}
            </form>
          )}
          {forgot === 'ask' && (
            <form className="au-reset" onSubmit={askReset}>
              <p>We'll email a link to <b>{form.email}</b> to choose a new password. It works for 30 minutes.</p>
              <div className="row-gap">
                <button className="btn btn-primary btn-sm" type="submit" disabled={!!busy}>{busy === 'forgot' ? <Dots /> : 'Email me a link'}</button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setForgot(null)}>Cancel</button>
              </div>
            </form>
          )}
          {forgot && forgot !== 'ask' && (
            <div className="au-reset is-done">
              <Icon name={forgot.mail ? 'mail' : 'alert'} size={18} />
              <p>{forgot.mail
                ? <>If <b>{form.email}</b> has an account, a reset link is on its way. Check your inbox (and spam).</>
                : <>Email isn't set up on this server yet, so no link could be sent.{forgot.dev_link && <> Local dev: <a href={forgot.dev_link}>open the reset link</a>.</>}</>}</p>
            </div>
          )}
          {error && <p className="au-error"><Icon name="alert" size={16} />{error}</p>}

          {social.length > 0 && (
            <>
              <div className="au-or"><span>or continue with</span></div>
              <div className={`au-oauth ${social.length === 1 ? 'is-one' : ''}`}>
                {social.includes('google') && <button onClick={() => oauth('google')} disabled={!!busy}>{busy === 'google' ? <Dots /> : <><GoogleMark />Google</>}</button>}
                {social.includes('github') && <button onClick={() => oauth('github')} disabled={!!busy}>{busy === 'github' ? <Dots /> : <><GitHubMark />GitHub</>}</button>}
              </div>
            </>
          )}
          <button type="button" className="au-demo" onClick={() => emailAuth(null, DEMO, false)} disabled={!!busy}>
            {busy === 'demo' ? <Dots /> : <><Icon name="bolt" size={16} fill /><span><strong>Try the demo account</strong><small>A full account with real history. No sign-up.</small></span><Icon name="arrow" size={16} /></>}
          </button>

          {import.meta.env.DEV && (
            <details className="au-dev">
              <summary><Icon name="code" size={15} />Local dev sign-in</summary>
              <form onSubmit={devLogin}>
                <input value={devName} onChange={(e) => setDevName(e.target.value)} placeholder="Any name" aria-label="Any name" />
                <button className="btn btn-ghost btn-sm" type="submit" disabled={!!busy}>{busy === 'dev' ? <Dots /> : 'Sign in'}</button>
              </form>
            </details>
          )}
          <p className="au-fine">{social.length ? `${social.map((p) => (p === 'google' ? 'Google' : 'GitHub')).join(' and ')} ${social.length > 1 ? 'create' : 'creates'} your account on first sign-in. Either way, you` : 'You'} pick a username and avatar next.</p>
        </div>

        <footer className="au-foot">
          <span><Icon name="lock" size={14} />Passwords are salted and hashed</span>
          <span><Icon name="key" size={14} />Your API key stays on your account</span>
        </footer>
      </section>

      {wide && (
        <aside className="au-stage" aria-hidden="true">
          <span className="au-chip">Your practice lab</span>
          <h2>Watch the exact step where your logic <em>breaks.</em></h2>
          <Replay />
          <div className="au-hint">
            <div className="au-hint-top">
              <span className="au-hint-ic"><Icon name="bulb" size={18} /></span>
              <span><strong>Hint 2 · from your code</strong><small>Binary Search · line 2</small></span>
              <span className="au-hint-tag">No answer yet</span>
            </div>
            <p>“When <b>lo</b> meets <b>hi</b>, is there still one number left to check?”</p>
            <div className="au-ladder">{['Nudge', 'Line', 'Approach', 'Pseudocode', 'Solution'].map((l, i) => <span key={l} className={i < 2 ? 'is-on' : ''}><i />{l}</span>)}</div>
          </div>
          <div className="au-facts">
            <span><b>150</b> NeetCode problems</span>
            <span><b>18</b> patterns</span>
            <span><b>Python</b> in your browser</span>
          </div>
        </aside>
      )}
    </div>
  )
}


/* /reset?token=… (choose a new password) and /verify?token=… (confirm an email address): the links Crucible emails. */
export function EmailLink({ kind }) {
  const nav = useNavigate()
  const [params] = useSearchParams()
  const { refresh } = useUser()
  const token = params.get('token') || ''
  const [pw, setPw] = useState('')
  const [state, setState] = useState(kind === 'verify' ? 'busy' : 'ask') // ask | busy | done | error
  const [msg, setMsg] = useState('')
  useEffect(() => {
    if (kind !== 'verify') return
    api.verifyEmail(token).then(() => { setState('done'); refresh().catch(() => {}) })
      .catch((e) => { setMsg(e.detail?.message || 'This link did not work.'); setState('error') })
  }, [kind, token]) // eslint-disable-line react-hooks/exhaustive-deps
  const reset = async (e) => {
    e.preventDefault()
    setState('busy'); setMsg('')
    try {
      await api.resetPassword(token, pw)
      const me = await refresh()
      nav(me?.onboarded ? '/today' : '/onboarding')
    } catch (err) { setMsg(err.detail?.message || 'Something went wrong.'); setState(err.status === 400 ? 'error' : 'ask') }
  }
  return (
    <main className="au-link">
      <Link to="/" className="au-link-logo"><Logo /></Link>
      <section className="card au-link-card">
        {kind === 'verify' ? (
          <>
            <span className={`au-link-ic ${state === 'error' ? 'is-bad' : ''}`}><Icon name={state === 'error' ? 'alert' : 'mail'} size={22} /></span>
            <h1>{state === 'busy' ? 'Confirming…' : state === 'done' ? 'Email confirmed' : 'Link not valid'}</h1>
            <p className="muted">{state === 'done' ? 'Thanks. Your address is confirmed, so you can reset your password with it if you ever need to.' : state === 'error' ? msg : ''}</p>
            {state !== 'busy' && <Link className="btn btn-primary" to="/today">Go to Crucible<Icon name="arrow" size={15} /></Link>}
          </>
        ) : state === 'error' ? (
          <>
            <span className="au-link-ic is-bad"><Icon name="alert" size={22} /></span>
            <h1>Link not valid</h1>
            <p className="muted">{msg}</p>
            <Link className="btn btn-primary" to="/signin">Back to sign in</Link>
          </>
        ) : (
          <form onSubmit={reset}>
            <span className="au-link-ic"><Icon name="lock" size={22} /></span>
            <h1>Choose a new password</h1>
            <p className="muted">At least 8 characters. You'll be signed in afterwards.</p>
            <input className="au-link-in" type="password" autoFocus autoComplete="new-password" minLength={8} required
              value={pw} onChange={(e) => setPw(e.target.value)} placeholder="New password" aria-label="New password" />
            {msg && <p className="au-error"><Icon name="alert" size={16} />{msg}</p>}
            <button className="btn btn-primary" type="submit" disabled={state === 'busy' || pw.length < 8}>{state === 'busy' ? <Dots /> : 'Save and sign in'}</button>
          </form>
        )}
      </section>
    </main>
  )
}
