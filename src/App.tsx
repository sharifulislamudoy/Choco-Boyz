import { LazyMotion, MotionConfig } from 'framer-motion'
import { Component, lazy, type ReactNode, Suspense, useEffect } from 'react'
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router'
import { InstallHelp, LoginSheet, Toaster, UpdateToast } from './components/shell'
import { TabPages, WithTabs } from './components/tabs'
import { buttonClass } from './components/ui'
import { Intro } from './intro/Intro'
import { Landing } from './landing/Landing'
import { Matches } from './landing/Matches'
import { Moments } from './landing/Moments'
import { Rankings } from './landing/Rankings'
import { Squad } from './landing/Squad'

const Setup = lazy(() => import('./setup/Setup'))
const Score = lazy(() => import('./score/Score'))
const MatchPage = lazy(() => import('./pages/MatchPage'))
const PlayerPage = lazy(() => import('./pages/PlayerPage'))
const Settings = lazy(() => import('./pages/Settings'))
const motionFeatures = () => import('./lib/motion').then((m) => m.default)

function Scroll() {
  const { pathname, hash } = useLocation()
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView()
    else scrollTo(0, 0)
  }, [pathname, hash])
  return null
}

function Message({ title, text, children }: { title: string; text: string; children?: ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center p-6 text-center">
      <div>
        <img src="/brand/cb.webp" alt="" width={110} height={110} className="mx-auto mb-5" />
        <h1 className="title mb-3 text-5xl text-gold">{title}</h1>
        <p className="mb-6 text-dim">{text}</p>
        {children}
      </div>
    </main>
  )
}

class Guard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <Message title="Something broke" text="Every ball you scored is saved on this device.">
        <button type="button" className={buttonClass()} onClick={() => location.reload()}>Reload</button>
      </Message>
    )
  }
}

export function App() {
  return (
    <Guard>
      <Intro />
      <MotionConfig reducedMotion="user">
        <LazyMotion features={motionFeatures} strict>
          <BrowserRouter>
            <Scroll />
            <Suspense fallback={<div className="grid min-h-dvh place-items-center" role="status"><img src="/brand/cb.webp" alt="Loading" width={96} height={96} className="animate-[pulse-op_1.2s_infinite]" /></div>}>
              <Routes>
                <Route element={<TabPages />}>
                  <Route path="/" element={<Landing />} />
                  <Route path="/matches" element={<Matches />} />
                  <Route path="/rankings" element={<Rankings />} />
                  <Route path="/moments" element={<Moments />} />
                  <Route path="/players" element={<Squad />} />
                </Route>
                <Route element={<WithTabs />}>
                  <Route path="/match/:id" element={<MatchPage />} />
                  <Route path="/players/:id" element={<PlayerPage />} />
                  <Route path="/settings" element={<Settings />} />
                </Route>
                <Route path="/history" element={<Navigate to="/matches" replace />} />
                <Route path="/start" element={<Setup />} />
                <Route path="/score/:id" element={<Score />} />
                <Route path="*" element={<Message title="Wide ball" text="This page does not exist."><Link to="/" className={buttonClass()}>Go home</Link></Message>} />
              </Routes>
            </Suspense>
            <UpdateToast />
          </BrowserRouter>
          <LoginSheet />
          <InstallHelp />
          <Toaster />
        </LazyMotion>
      </MotionConfig>
    </Guard>
  )
}
