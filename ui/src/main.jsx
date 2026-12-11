import { lazy, StrictMode, Suspense, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import '@fontsource/urbanist/400.css'
import '@fontsource/urbanist/500.css'
import '@fontsource/urbanist/600.css'
import '@fontsource/urbanist/700.css'
import '@fontsource/caveat/600.css'
import '@fontsource/geist-mono/400.css'
import '@fontsource/geist-mono/500.css'
import './styles.css'
import './pages.css'
import { Crash, Loading, PAGES, Shell, UserProvider, applyEditorPrefs } from './ui'

// every page is its own download, fetched the first time it opens (see PAGES in ui.jsx)
const Landing = lazy(PAGES.landing)
const SignIn = lazy(PAGES.signin)
const EmailLink = lazy(() => PAGES.signin().then((m) => ({ default: m.EmailLink })))
const Onboarding = lazy(PAGES.onboarding)
const Today = lazy(PAGES.today)
const Problems = lazy(PAGES.problems)
const Workspace = lazy(PAGES.workspace)
const Notes = lazy(PAGES.notes)
const Review = lazy(PAGES.review)
const Coach = lazy(PAGES.coach)
const Settings = lazy(PAGES.settings)
const Profile = lazy(PAGES.profile)
const NotFound = lazy(PAGES.notfound)
const Privacy = lazy(() => PAGES.notfound().then((m) => ({ default: m.Privacy })))

/*  Route map (mirrors the FastAPI resources it will call later)
    /                  landing
    /signin            OAuth (Google, GitHub) + email link
    /onboarding        username → avatar → API key
    /today             next problem + queue, roadmap, week goal, habits (/dashboard redirects here)
    /problems          NeetCode 75 / 150 (?list, ?pattern, ?status)
    /problems/:slug    workspace (IDE: problem, editor, tests, result, AI)
    /notes/:slug?      curated notes
    /review            spaced review queue (1, 3, 7 days) + hint history (/hints redirects here)
    /habits            mistake families across problems (/blind-spots redirects here)
    /settings          ?tab=key|profile|prefs|account
    /u/:username       public profile                                   */

function ScrollTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
    document.querySelector('.main')?.scrollTo(0, 0)
  }, [pathname])
  return null
}

function CrashAtRoute({ children }) {
  const { pathname } = useLocation()
  return <Crash resetKey={pathname}>{children}</Crash>
}

applyEditorPrefs()
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <UserProvider>
      <BrowserRouter>
        <ScrollTop />
        <CrashAtRoute>
        <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/signin" element={<SignIn />} />
          <Route path="/reset" element={<EmailLink kind="reset" />} />
          <Route path="/verify" element={<EmailLink kind="verify" />} />
          <Route path="/onboarding" element={<Onboarding />} />
          <Route path="/u/:username" element={<Profile />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route element={<Shell />}>
            <Route path="/today" element={<Today />} />
            <Route path="/dashboard" element={<Navigate to="/today" replace />} />
            <Route path="/problems" element={<Problems />} />
            <Route path="/problems/:slug" element={<Workspace />} />
            <Route path="/notes" element={<Notes />} />
            <Route path="/notes/:slug" element={<Notes />} />
            <Route path="/review" element={<Review />} />
            <Route path="/hints" element={<Navigate to="/review" replace />} />
            <Route path="/habits" element={<Navigate to="/review?tab=habits" replace />} />
            <Route path="/blind-spots" element={<Navigate to="/review?tab=habits" replace />} />
            <Route path="/coach" element={<Coach />} />
            <Route path="/settings" element={<Settings />} />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Routes>
        </Suspense>
        </CrashAtRoute>
      </BrowserRouter>
    </UserProvider>
  </StrictMode>,
)
