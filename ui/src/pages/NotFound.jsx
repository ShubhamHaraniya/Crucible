import { Link } from 'react-router-dom'
import { Icon, Logo } from '../ui'

export default function NotFound() {
  return (
    <div className="nf">
      <div className="nf-card glass">
        <Logo size={30} />
        <div className="nf-code">404<span>.</span></div>
        <h1>This page fell outside the window.</h1>
        <p className="muted">Like a left pointer that moved backward, this link points somewhere that no longer exists.</p>
        <div className="row-gap center">
          <Link to="/" className="btn btn-ghost">Home</Link>
          <Link to="/today" className="btn btn-primary">Today <Icon name="arrow" size={15} /></Link>
        </div>
      </div>
    </div>
  )
}

/* /privacy: what Crucible stores and why. Linked from the landing footer and from Google's sign-in screen. */
const PRIVACY = [
  ['What we store', [
    'Your account: email address, username, avatar, and your name if you sign in with Google. With email sign-up, a scrypt hash of your password (never the password itself).',
    'Your practice: the code you submit, each verdict, the smallest failing input and trace, the hints you asked for, your progress, and the mistakes the app confirmed (used for Review, Habits and hints).',
    'Your settings and study plan, and the chats you have with the tutor and the coach.',
    'An AI key only if you choose "save" in Settings. It is stored encrypted (AES-256-GCM) and only its last 4 characters are ever shown. In session mode the key stays in your browser tab and is never stored.',
  ]],
  ['Google sign-in', [
    'Crucible asks Google only for your name, email address and profile picture, to create and identify your account. It does not read your Gmail, Drive, contacts or anything else.',
  ]],
  ['Where your code runs', [
    'Your code runs in your own browser (Python in WebAssembly). It is sent to our server only to be saved with your attempt.',
    'When you ask for AI help, your code, the failing input and your message are sent to the AI provider whose key you added (Google, Groq, Anthropic or OpenAI), under that provider\'s own terms. Without a key, nothing goes to any AI provider.',
  ]],
  ['Cookies and browser storage', [
    'One sign-in cookie keeps you signed in for 30 days, and a short-lived cookie protects Google sign-in. Your browser also keeps drafts and display settings. There are no ads, analytics or third-party trackers.',
  ]],
  ['Who can see what', [
    'Your public profile at /u/your-username shows your username, avatar, solved counts, activity and top mistake families. Your code, hints and chats are private to you.',
    'We do not sell or share your data. It is hosted by Vercel (website), Render (server) and Neon (database, Singapore), only to run Crucible.',
  ]],
  ['Your choices', [
    'Settings → Data and privacy lets you download everything we store about you as a file, or delete your account. Deleting removes your attempts, progress, mistakes, chats and saved keys.',
    'Emails are only sent for your account: verifying your address and resetting your password.',
  ]],
]

export function Privacy() {
  return (
    <div className="legal">
      <header className="legal-head"><Logo size={28} /><Link to="/" className="btn btn-ghost btn-sm">Home</Link></header>
      <article className="legal-body">
        <span className="eyebrow">Last updated 11 December 2026</span>
        <h1>Privacy</h1>
        <p className="muted">Crucible is a practice app for coding interview problems. This page says what it keeps about you and why.</p>
        {PRIVACY.map(([h, items]) => (
          <section key={h}><h2>{h}</h2>{items.map((t) => <p key={t}>{t}</p>)}</section>
        ))}
        <section><h2>Contact</h2><p>Crucible is built by Shubham Haraniya. For questions about your data, reach out through <a href="https://github.com/ShubhamHaraniya" target="_blank" rel="noreferrer">github.com/ShubhamHaraniya</a>.</p></section>
      </article>
    </div>
  )
}
