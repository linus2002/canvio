import { Compass, Heart, PackagePlus, ShieldCheck, Store, Wand2, type LucideIcon } from 'lucide-react'
import { Suspense, lazy } from 'react'
import { Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router'
import { EmptyState, Spinner } from '@/components/ui'
import { useTitle } from '@/hooks'
import { useWorkspace } from '@/stores/workspace'
import { cx } from '@/utils'
import { MyPlaceProvider, useMyPlace } from './place'
import Discover from './Discover'

const Item = lazy(() => import('./ItemPage'))
const CreatorView = lazy(() => import('./CreatorPage'))
const CollectionView = lazy(() => import('./CollectionPage'))
const Yours = lazy(() => import('./Yours'))
const Studio = lazy(() => import('./Studio'))
const Publish = lazy(() => import('./Publish'))
const Manage = lazy(() => import('./Manage'))

function Tabs() {
  const { place } = useMyPlace(), { pathname } = useLocation()
  const tabs: [string, string, LucideIcon][] = [['/market', 'Discover', Compass], ['/market/yours', 'Saved and yours', Heart], ['/market/studio', 'Creator studio', Wand2], ...(place?.staff ? [['/market/manage', 'Review', ShieldCheck] as [string, string, LucideIcon]] : [])]
  return (
    <div className="mb-6 flex flex-wrap items-end gap-x-3 border-b border-line">
      <nav aria-label="Marketplace" className="order-last flex min-w-0 basis-full overflow-x-auto sm:order-none sm:flex-1 sm:basis-0 sm:gap-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">{tabs.map(([to, label, Icon]) => {
        const here = to === '/market' ? !/^\/market\/(yours|studio|manage|publish)/.test(pathname) : pathname.startsWith(to)
        return <NavLink key={to} to={to} aria-current={here ? 'page' : undefined} className={cx('flex shrink-0 items-center gap-2 border-b-2 px-2 py-2.5 text-[13px] sm:px-3', here ? 'border-brand font-medium text-brand-deep' : 'border-transparent text-soft hover:text-ink')}><Icon size={15} className="hidden sm:block" />{label}</NavLink>
      })}</nav>
      {!pathname.startsWith('/market/publish') && <Link to="/market/publish" className="brand-action mb-2 ml-auto inline-flex h-9 shrink-0 items-center gap-2 rounded-lg px-3 text-[13px] font-medium text-white"><PackagePlus size={15} />Publish</Link>}
    </div>
  )
}

/** Screens that only make sense with an account. */
function Signed({ children, title, body }: { children: React.ReactNode; title: string; body: string }) {
  const phase = useWorkspace((s) => s.phase), at = useLocation()
  if (phase === 'out') return <EmptyState icon={Store} title={title} body={body} action={<Link to={`/signin?next=${encodeURIComponent(at.pathname + at.search)}`} className="brand-action inline-flex h-9 items-center rounded-lg px-4 text-[13px] font-medium text-white">Sign in or create an account</Link>} />
  return phase === 'checking' ? <Spinner /> : children
}

export default function MarketPage() {
  const phase = useWorkspace((s) => s.phase)
  useTitle('Marketplace')
  if (phase === 'off') return <EmptyState icon={Store} title="The marketplace needs the CANVIO server" body="This copy of CANVIO runs without its server, so there is no place where people can share their work. CANVIO's own templates are still under Templates." />
  if (phase === 'checking') return <Spinner label="Opening the marketplace" />
  return (
    <MyPlaceProvider>
      <Tabs />
      <Suspense fallback={<Spinner />}>
        <Routes>
          <Route index element={<Discover />} />
          <Route path="item/:id" element={<Item />} />
          <Route path="creator/:name" element={<CreatorView />} />
          <Route path="collection/:id" element={<CollectionView />} />
          <Route path="yours/*" element={<Signed title="Sign in to keep resources" body="What you save, get and follow stays with your account, so you find it again on every computer."><Yours /></Signed>} />
          <Route path="studio/*" element={<Signed title="Sign in to share your work" body="Your resources, followers and numbers belong to your account."><Studio /></Signed>} />
          <Route path="publish" element={<Signed title="Sign in to publish" body="People see your name next to what you share, so it needs an account."><Publish /></Signed>} />
          <Route path="manage/*" element={<Signed title="Sign in to review" body="Only reviewers and administrators can open this."><Manage /></Signed>} />
          <Route path="*" element={<Navigate to="/market" replace />} />
        </Routes>
      </Suspense>
    </MyPlaceProvider>
  )
}
