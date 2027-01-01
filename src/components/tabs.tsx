import * as m from 'framer-motion/m'
import { CircleUser, Eye, House, Images, Settings as Gear, Swords, Trophy } from 'lucide-react'
import { useEffect } from 'react'
import { Link, Outlet, useLocation } from 'react-router'
import { useMatches } from '../lib/data'
import { useLivePoll } from '../lib/useLive'
import { useVisits } from '../lib/visits'
import { InstallButton } from './shell'
import { buttonClass, cx } from './ui'

const TABS = [
  { to: '/', label: 'Home', icon: House, title: 'Choco Boyz | Friday Cricket: Live Scores, Photos and Rankings', also: null },
  { to: '/matches', label: 'Matches', icon: Swords, title: 'Matches · Choco Boyz Cricket', also: '/match/' },
  { to: '/rankings', label: 'Rankings', icon: Trophy, title: 'Rankings · Choco Boyz Cricket', also: null },
  { to: '/moments', label: 'Moments', icon: Images, title: 'Match moments · Choco Boyz Cricket', also: null },
  { to: '/players', label: 'Players', icon: CircleUser, title: 'Players · Choco Boyz Cricket', also: '/players/' },
] as const

/** Tapping the tab that is already open goes back to its top. */
function useTab() {
  const { pathname } = useLocation()
  return (t: (typeof TABS)[number]) => ({
    to: t.to,
    'aria-current': pathname === t.to ? 'page' as const : undefined,
    onClick: () => { if (pathname === t.to) scrollTo({ top: 0, behavior: 'smooth' }) },
    on: pathname === t.to || (!!t.also && pathname.startsWith(t.also)),
  })
}

/** Phones and tablets. From 1024 px on, the same links stand in the header. */
function BottomNav() {
  const tab = useTab()
  return (
    <nav aria-label="Main" className="tabbar fixed inset-x-0 bottom-0 z-30 border-t border-line bg-black pb-[env(safe-area-inset-bottom)] lg:hidden">
      <ul className="mx-auto flex h-16 max-w-xl">
        {TABS.map((t) => {
          const { on, ...link } = tab(t)
          return <li key={t.to} className="min-w-0 flex-1"><Link {...link} className={cx('relative flex h-full flex-col items-center justify-center gap-1 text-xs font-semibold', on ? 'text-bright' : 'text-dim')}>
            {on && <m.span layoutId="tab" aria-hidden className="gold-metal absolute inset-x-3 top-0 h-0.75 rounded-b" />}
            <t.icon aria-hidden size={23} strokeWidth={on ? 2.4 : 1.9} />{t.label}</Link></li>
        })}
      </ul>
    </nav>
  )
}

function VisitCount() {
  const total = useVisits((s) => s.total)
  if (total === null) return null
  const exact = total.toLocaleString('en-US')
  return (
    <p title={`${exact} total visits`} className="num flex shrink-0 flex-col items-center text-xs font-semibold leading-tight text-gold xl:flex-row xl:gap-1.5 xl:rounded-full xl:border xl:border-line xl:px-2.5 xl:py-1">
      <Eye aria-hidden size={14} /><span aria-hidden>{total < 10_000 ? exact : total.toLocaleString('en-US', { notation: 'compact', maximumFractionDigits: 1 })}</span><span className="sr-only">{exact} total visits</span>
    </p>
  )
}

/** The five main pages: shared header, one page at a time. */
export function TabPages() {
  const { pathname } = useLocation()
  const { matches } = useMatches()
  const tab = useTab()
  useLivePoll(matches)
  useEffect(() => { document.title = TABS.find((t) => t.to === pathname)?.title ?? TABS[0].title }, [pathname])
  return (
    <div className="flex min-h-dvh flex-col pb-(--tabbar)">
      <a href="#content" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-bright focus:p-3 focus:text-black">Skip to content</a>
      <header className="sticky top-0 z-30 border-b border-line bg-black pt-[env(safe-area-inset-top)]">
        <div className="wrap-x flex min-h-16 items-center gap-2">
          <Link to="/" aria-label="Choco Boyz, home" className="flex shrink-0 items-center gap-2.5"><img src="/brand/cb-sm.webp" alt="" width={46} height={46} className="shrink-0" /><span className="title hidden whitespace-nowrap text-2xl sm:block">Choco Boyz</span></Link>
          <div className="mr-auto"><VisitCount /></div>
          <nav aria-label="Main" className="hidden lg:block"><ul className="flex">{TABS.map((t) => {
            const { on, ...link } = tab(t)
            return <li key={t.to}><Link {...link} className={cx('relative flex min-h-16 items-center px-2.5 font-semibold xl:px-3.5', on ? 'text-bright' : 'text-dim hover:text-cream')}>{t.label}{on && <m.span layoutId="top-tab" aria-hidden className="gold-metal absolute inset-x-3 bottom-0 h-0.75 rounded-t" />}</Link></li>
          })}</ul></nav>
          <Link to="/settings" aria-label="Settings" className="-mx-2 grid size-12 shrink-0 place-items-center text-dim hover:text-cream"><Gear aria-hidden size={22} /></Link>
          <InstallButton short className="px-3.5" />
          <Link to="/start" className={buttonClass('gold', 'px-3 min-[350px]:whitespace-nowrap min-[350px]:px-3.5 sm:px-4')}>Start Match</Link>
        </div>
      </header>
      <main id="content" className="flex flex-1 flex-col">
        {pathname === '/' ? <Outlet /> : <m.div key={pathname} className="wrap-x pb-12 pt-7 md:pt-12" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}><Outlet /></m.div>}
      </main>
      <BottomNav />
    </div>
  )
}

/** Pages opened from a tab keep the bar, so that every tab stays one tap away. */
export function WithTabs() {
  return <div className="pb-(--tabbar)"><Outlet /><BottomNav /></div>
}
