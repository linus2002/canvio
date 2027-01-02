import { CalendarDays, ChartNoAxesColumn, FileText, FolderKanban, Images, LayoutDashboard, Library, PencilLine, PlugZap, Settings2, type LucideIcon } from 'lucide-react'
import { Suspense, lazy, useEffect, useRef } from 'react'
import { Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router'
import { Strip } from '@/components/Strip'
import { Button, EmptyState, Spinner } from '@/components/ui'
import { useTitle } from '@/hooks'
import { useWorkspace } from '@/stores/workspace'
import { cx } from '@/utils'
import { SocialProvider, useSocial } from './store'

const Overview = lazy(() => import('./Overview'))
const Calendar = lazy(() => import('./CalendarPage'))
const Lists = lazy(() => import('./Lists'))
const Post = lazy(() => import('./PostPage'))
const Campaigns = lazy(() => import('./Campaigns'))
const Accounts = lazy(() => import('./Accounts'))
const Analytics = lazy(() => import('./Analytics'))
const Media = lazy(() => import('./MediaPage'))
const Saved = lazy(() => import('./SavedPage'))
const Settings = lazy(() => import('./SettingsPage'))

const TABS: { to: string; label: string; icon: LucideIcon; on?: string[] }[] = [
  { to: '/social', label: 'Overview', icon: LayoutDashboard }, { to: '/social/calendar', label: 'Calendar', icon: CalendarDays },
  { to: '/social/posts', label: 'Posts', icon: FileText, on: ['/social/drafts', '/social/review', '/social/scheduled', '/social/published', '/social/failed', '/social/post'] },
  { to: '/social/campaigns', label: 'Campaigns', icon: FolderKanban }, { to: '/social/analytics', label: 'Analytics', icon: ChartNoAxesColumn }, { to: '/social/accounts', label: 'Accounts', icon: PlugZap },
  { to: '/social/media', label: 'Media', icon: Images }, { to: '/social/saved', label: 'Saved', icon: Library }, { to: '/social/settings', label: 'Settings', icon: Settings2 },
]

function Tabs() {
  const { pathname } = useLocation(), { may } = useSocial(), row = useRef<HTMLElement>(null)
  // On a narrow screen the tab one is on may lie outside the row.
  useEffect(() => { const n = row.current, t = n?.querySelector<HTMLElement>('[aria-current="page"]'); if (n && t) n.scrollLeft = t.offsetLeft - (n.clientWidth - t.offsetWidth) / 2 }, [pathname])
  return (
    <div className="mb-6 flex items-end gap-3 border-b border-line">
      <Strip as="nav" ref={row} aria-label="Social media" className="relative flex min-w-0 flex-1 gap-1">
        {TABS.map(({ to, label, icon: Icon, on }) => {
          const now = on?.some((x) => pathname.startsWith(x))
          return <NavLink key={to} to={to} end={to === '/social'} aria-current={now ? 'page' : undefined} className={({ isActive }) => cx('flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-[13px]', isActive || now ? 'border-brand font-medium text-brand-deep' : 'border-transparent text-soft hover:text-ink')}><Icon size={16} />{label}</NavLink>
        })}
      </Strip>
      {may('create') && !pathname.startsWith('/social/post/') && <Link to="/social/new" className="brand-action mb-2 inline-flex h-9 shrink-0 items-center gap-2 rounded-lg px-3 text-[13px] font-medium text-white"><PencilLine size={16} />Create post</Link>}
    </div>
  )
}
const ToNew = () => <Navigate to={`/social/post/new${useLocation().search}`} replace />

export default function SocialPage() {
  const phase = useWorkspace((s) => s.phase)
  useTitle('Social media')
  if (phase === 'out') return <EmptyState icon={CalendarDays} title="Sign in to plan social media posts" body="CANVIO sends planned posts from its server, also when your browser is closed. For that it needs an account to keep them in." action={<Link to="/signin?next=/social" className="brand-action inline-flex h-9 items-center rounded-lg px-3.5 text-[13px] font-medium text-white">Sign in or create an account</Link>} />
  if (phase === 'off') return <EmptyState icon={CalendarDays} title="Social media needs the CANVIO server" body="This copy of CANVIO runs without its server, so there is nothing that could send posts at their time." />
  if (phase !== 'in' && phase !== 'away') return <Spinner label="Opening your social media" />
  return (
    <SocialProvider fallback={(error, again) => (error ? <EmptyState title="Social media could not be opened" body={error.message} action={<Button onClick={again}>Try again</Button>} /> : <Spinner label="Opening your social media" />)}>
      <Tabs />
      <Suspense fallback={<Spinner />}>
        <Routes>
          <Route index element={<Overview />} />
          <Route path="calendar" element={<Calendar />} />
          <Route path="new" element={<ToNew />} />
          <Route path="posts" element={<Lists list="posts" />} />
          {(['drafts', 'review', 'scheduled', 'published', 'failed'] as const).map((l) => <Route key={l} path={l} element={<Lists list={l} />} />)}
          <Route path="post/:postId" element={<Post />} />
          <Route path="campaigns" element={<Campaigns />} />
          <Route path="campaigns/:campaignId" element={<Campaigns />} />
          <Route path="accounts" element={<Accounts />} />
          <Route path="analytics" element={<Analytics />} />
          <Route path="media" element={<Media />} />
          <Route path="saved" element={<Saved />} />
          <Route path="settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="/social" replace />} />
        </Routes>
      </Suspense>
    </SocialProvider>
  )
}
