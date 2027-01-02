import { Suspense, lazy, useEffect } from 'react'
import { Navigate, Outlet, createBrowserRouter, useRouteError } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { Button, PageLoader, hideSplash } from '@/components/ui'
import { Overlays } from '@/components/ui/Overlays'
import { LibraryHost } from '@/features/assets/Host'
import { AppShell } from '@/layouts/AppShell'
import { Home } from '@/pages/Home'
import { startCloud } from '@/stores/cloud'
import { loadLibrary, useLibrary } from '@/stores/library'
import { startWorkspace, useWorkspace } from '@/stores/workspace'
import '@/features/online/projects'
import '@/features/online/teamLibrary'

const Templates = lazy(() => import('@/pages/Templates'))
const Projects = lazy(() => import('@/pages/Projects'))
const Studio = lazy(() => import('@/features/studios/StudioPage'))
const Collections = lazy(() => import('@/pages/Collections'))
const Brand = lazy(() => import('@/features/brand-kit/BrandPage'))
const Library = lazy(() => import('@/features/assets/LibraryPage'))
const Manage = lazy(() => import('@/features/library-admin/ManagePage'))
const Editor = lazy(() => import('@/editor/EditorPage'))
const Video = lazy(() => import('@/features/video/VideoPage'))
const Document = lazy(() => import('@/features/documents/DocumentPage'))
const Sheet = lazy(() => import('@/features/sheets/SheetPage'))
const Email = lazy(() => import('@/features/email/EmailPage'))
const Emails = lazy(() => import('@/features/email/EmailsPage'))
const Print = lazy(() => import('@/features/print/PrintPage'))
const Photos = lazy(() => import('@/features/photos/PhotosPage'))
const Videos = lazy(() => import('@/features/video/VideosPage'))
const Import = lazy(() => import('@/features/import/ImportPage'))
const Market = lazy(() => import('@/features/market/MarketPage'))
const Interactive = lazy(() => import('@/features/interactive/InteractivePage'))
const Recordings = lazy(() => import('@/features/recording/RecordingsPage'))
const Record = lazy(() => import('@/features/recording/RecordPage'))
const Results = lazy(() => import('@/features/interactive/ResultsPage'))
const Sheets = lazy(() => import('@/features/sheets/SheetsPage'))
const SignIn = lazy(() => import('@/features/account/SignInPage'))
const Account = lazy(() => import('@/features/account/AccountPage'))
const Invite = lazy(() => import('@/features/account/InvitePage'))
const Social = lazy(() => import('@/features/social/SocialPage'))
const Team = lazy(() => import('@/features/teams/TeamPage'))
const Notifications = lazy(() => import('@/features/online/Notifications'))
const Shared = lazy(() => import('@/features/collaboration/SharedPage'))

function Failure() {
  const error = useRouteError()
  // A new release replaces the old code files, so a tab left open may ask for one that is gone.
  const stale = error instanceof Error && /dynamically imported module|Importing a module/.test(error.message)
  return (
    <main className="grid min-h-dvh place-items-center p-6 text-center">
      <div>
        <h1 className="text-xl font-semibold">{stale ? 'CANVIO has been updated' : 'Something went wrong here'}</h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-soft">
          {stale ? 'Reload to get the latest version. Your work is saved.' : 'Your saved designs are safe in this browser. Reload the page, or go back home.'}
        </p>
        <div className="mt-5 flex justify-center gap-2">
          <Button onClick={() => location.assign('/')}>Go home</Button>
          <Button variant="primary" onClick={() => location.reload()}>Reload</Button>
        </div>
      </div>
    </main>
  )
}

const NotFound = () => (
  <main className="grid place-items-center px-6 py-24 text-center">
    <div>
      <h1 className="text-xl font-semibold">This page does not exist</h1>
      <p className="mt-2 text-sm text-soft">The link may be old, or the design may have been deleted.</p>
      <Button variant="primary" className="mt-5" onClick={() => location.assign('/')}>Go home</Button>
    </div>
  </main>
)

/** Published pages come from the server and are not part of the app, for somebody who was sent here after signing in. */
function Outside() {
  useEffect(() => { location.replace(location.href) }, [])
  return <PageLoader />
}

const page = (el: React.ReactNode) => <Suspense fallback={<PageLoader />}>{el}</Suspense>

/** Around every screen. The library has links in it, so it has to sit inside the router. */
const Root = () => <><Outlet /><LibraryHost /></>

const router = createBrowserRouter([{ element: <Root />, errorElement: <Failure />, children: [
  {
    element: <AppShell />, errorElement: <Failure />,
    children: [
      { index: true, element: <Home /> },
      { path: 'templates', element: page(<Templates />) },
      { path: 'studio/:id', element: page(<Studio />) },
      { path: 'projects', element: page(<Projects />) },
      { path: 'projects/:folderId', element: page(<Projects />) },
      { path: 'starred', element: page(<Collections view="starred" />) },
      { path: 'shared', element: page(<Collections view="shared" />) },
      { path: 'deleted', element: page(<Collections view="deleted" />) },
      { path: 'brand', element: page(<Brand />) },
      { path: 'library', element: page(<Library />) },
      { path: 'library/manage', element: page(<Manage />) },
      { path: 'uploads', element: <Navigate to="/library" replace /> },
      { path: 'sheets', element: page(<Sheets />) },
      { path: 'emails', element: page(<Emails />) },
      { path: 'photos', element: page(<Photos />) },
      { path: 'videos', element: page(<Videos />) },
      { path: 'print', element: page(<Print />) },
      { path: 'import', element: page(<Import />) },
      { path: 'market/*', element: page(<Market />) },
      { path: 'interactive', element: page(<Interactive />) },
      { path: 'interactive/:id/results', element: page(<Results />) },
      { path: 'recordings', element: page(<Recordings />) },
      { path: 'account', element: page(<Account />) },
      { path: 'account/confirm', element: page(<Account />) },
      { path: 'notifications', element: page(<Notifications />) },
      { path: 'social/*', element: page(<Social />) },
      { path: 'team/:id', element: page(<Team />) },
      { path: 'team/:id/:tab', element: page(<Team />) },
      { path: '*', element: <NotFound /> },
    ],
  },
  { path: 'design/:id', element: page(<Editor />), errorElement: <Failure /> },
  { path: 'animation/:id', element: page(<Editor />), errorElement: <Failure /> },
  { path: 'whiteboard/:id', element: page(<Editor />), errorElement: <Failure /> },
  { path: 'document/:id', element: page(<Document />), errorElement: <Failure /> },
  { path: 'sheet/:id', element: page(<Sheet />), errorElement: <Failure /> },
  { path: 'email/:id', element: page(<Email />), errorElement: <Failure /> },
  { path: 'record', element: page(<Record />), errorElement: <Failure /> },
  { path: 'video/:id', element: page(<Video />), errorElement: <Failure /> },
  { path: 'signin', element: page(<SignIn />), errorElement: <Failure /> },
  { path: 'signin/reset', element: page(<SignIn />), errorElement: <Failure /> },
  { path: 'invite/:token', element: page(<Invite />), errorElement: <Failure /> },
  { path: 'p/:slug', element: <Outside /> },
  { path: 's/:token', element: page(<Shared />), errorElement: <Failure /> },
] }])

export function App() {
  const { ready, error } = useLibrary()
  useEffect(() => { void loadLibrary().then(() => { void startCloud(); void startWorkspace() }) }, [])
  useEffect(() => { if (ready || error) hideSplash() }, [ready, error])
  // Favourites and lists follow an account. That code is only fetched once somebody is signed in.
  const me = useWorkspace((s) => s.me?.id)
  useEffect(() => { if (me) void import('@/features/discover/sync').then((m) => m.keepInSync()) }, [me])
  if (error) {
    return (
      <main className="grid min-h-dvh place-items-center p-6 text-center">
        <div>
          <h1 className="text-xl font-semibold">CANVIO could not open its storage</h1>
          <p className="mx-auto mt-2 max-w-md text-sm text-soft">{error}</p>
          <Button variant="primary" className="mt-5" onClick={() => location.reload()}>Try again</Button>
        </div>
      </main>
    )
  }
  return (
    <>
      {ready ? <RouterProvider router={router} /> : <PageLoader label="Opening CANVIO" />}
      <Overlays />
    </>
  )
}
