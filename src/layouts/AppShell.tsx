import { CalendarClock, Camera, Clapperboard, Check, ChevronsUpDown, FolderOpen, House, Import, LayoutTemplate, LibraryBig, Mail, Menu as MenuIcon, MousePointerClick, Palette, Plus, Printer, Star, Store, Table2, Trash2, Users, Video, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, ScrollRestoration, useLocation, useNavigate } from 'react-router'
import { Button, IconButton, Logo, Menu, MenuDivider, MenuItem } from '@/components/ui'
import { ThemePicker } from '@/components/ui/ThemePicker'
import { NotificationBell } from '@/features/online/Notifications'
import { Avatar, ROLE_LABEL, TeamLogo } from '@/features/online/parts'
import { CreateTeam } from '@/features/teams/CreateTeam'
import { CreateDialog } from '@/features/projects/CreateDialog'
import { useProfile } from '@/stores/profile'
import { askText, useUi } from '@/stores/ui'
import { setActive, useTeam, useWorkspace } from '@/stores/workspace'
import { cx, formatBytes } from '@/utils'

const NAV = [
  { to: '/', label: 'Home', icon: House },
  { to: '/templates', label: 'Templates', icon: LayoutTemplate },
  { to: '/projects', label: 'Your projects', icon: FolderOpen },
  { to: '/import', label: 'Import', icon: Import },
  { to: '/sheets', label: 'Sheets', icon: Table2 },
  { to: '/emails', label: 'Email', icon: Mail },
  { to: '/photos', label: 'Photo Studio', icon: Camera },
  { to: '/videos', label: 'Video Studio', icon: Clapperboard },
  { to: '/print', label: 'Print', icon: Printer },
  { to: '/market', label: 'Marketplace', icon: Store },
  { to: '/interactive', label: 'Interactive', icon: MousePointerClick },
  { to: '/recordings', label: 'Recordings', icon: Video },
  { to: '/social', label: 'Social media', icon: CalendarClock },
  { to: '/starred', label: 'Starred', icon: Star },
  { to: '/shared', label: 'Shared with you', icon: Users },
  { to: '/brand', label: 'Brand kit', icon: Palette },
  { to: '/library', label: 'Media library', icon: LibraryBig },
  { to: '/deleted', label: 'Recently deleted', icon: Trash2 },
]

const teamNav = (id: string) => [
  { to: '/', label: 'Home', icon: House },
  { to: '/projects', label: 'Team projects', icon: FolderOpen },
  { to: '/import', label: 'Import', icon: Import },
  { to: '/sheets', label: 'Sheets', icon: Table2 },
  { to: '/emails', label: 'Email', icon: Mail },
  { to: '/photos', label: 'Photo Studio', icon: Camera },
  { to: '/videos', label: 'Video Studio', icon: Clapperboard },
  { to: '/print', label: 'Print', icon: Printer },
  { to: '/market', label: 'Marketplace', icon: Store },
  { to: '/interactive', label: 'Interactive', icon: MousePointerClick },
  { to: '/recordings', label: 'Recordings', icon: Video },
  { to: '/social', label: 'Social media', icon: CalendarClock },
  { to: '/templates', label: 'Templates', icon: LayoutTemplate },
  { to: '/brand', label: 'Brand kit', icon: Palette },
  { to: '/library', label: 'Team files', icon: LibraryBig },
  { to: `/team/${id}`, label: 'Members and activity', icon: Users },
  { to: '/deleted', label: 'Recently deleted', icon: Trash2 },
]

/** Whose work is on screen: your own, or a team's. */
function Switcher({ onCreate }: { onCreate: () => void }) {
  const { me, teams } = useWorkspace(), team = useTeam(), go = useNavigate()
  if (!me) return null
  const pick = (id: string | null) => { setActive(id); void go('/') }
  return (
    <div className="mb-3">
      <Menu width={188} trigger={({ open, toggle }) => (
        <button type="button" aria-expanded={open} onClick={toggle} className="flex w-full items-center gap-2 rounded-lg border border-line px-2 py-1.5 text-left hover:bg-ground"><span className="sr-only">Switch workspace, now </span>
          {team ? <TeamLogo team={team} size={24} /> : <Avatar person={me} size={24} />}
          <span className="min-w-0 flex-1"><span className="block truncate text-xs font-medium">{team?.name ?? 'Personal'}</span><span className="block text-[11px] text-soft">{team ? ROLE_LABEL[team.role] : 'Only you'}</span></span>
          <ChevronsUpDown size={15} className="shrink-0 text-soft" />
        </button>
      )}>
        <MenuItem icon={team ? undefined : Check} onSelect={() => pick(null)}>Personal</MenuItem>
        {teams.map((t) => <MenuItem key={t.id} icon={t.id === team?.id ? Check : undefined} onSelect={() => pick(t.id)}>{t.name}</MenuItem>)}
        <MenuDivider />
        <MenuItem icon={Plus} onSelect={onCreate}>Create a team</MenuItem>
      </Menu>
    </div>
  )
}

function StorageMeter() {
  const [use, setUse] = useState<{ used: number; quota: number }>()
  const { pathname } = useLocation()
  useEffect(() => {
    void navigator.storage?.estimate?.().then((e) => setUse({ used: e.usage ?? 0, quota: e.quota ?? 0 }))
  }, [pathname])
  if (!use?.quota) return null
  return (
    <Link to="/library?view=storage" className="block rounded-lg px-2.5 py-1 text-[11px] text-soft hover:text-ink">
      <div className="mb-1.5 h-1 overflow-hidden rounded-full bg-line"><div className="h-full min-w-1 rounded-full bg-brand" style={{ width: `${Math.min(100, (use.used / use.quota) * 100)}%` }} /></div>
      {formatBytes(use.used)} stored in this browser
    </Link>
  )
}

export function AppShell() {
  const [open, setOpen] = useState(false)
  const { pathname } = useLocation()
  const { createOpen, setCreateOpen } = useUi()
  const name = useProfile((s) => s.name)
  const { me, phase } = useWorkspace(), team = useTeam()
  const [teamOpen, setTeamOpen] = useState(false)
  useEffect(() => setOpen(false), [pathname])

  const rename = async () => {
    const next = await askText({ title: 'Your name', label: 'Shown on comments and on designs you share', value: name, confirmLabel: 'Save' })
    if (next) useProfile.getState().setName(next)
  }

  return (
    <div className="min-h-dvh lg:pl-52">
      <a href="#content" className="sr-only z-50 rounded-lg bg-shade px-4 py-2 text-white focus:not-sr-only focus:fixed focus:left-3 focus:top-3">Skip to content</a>
      <header className="brand-bar sticky top-0 z-30 flex h-14 items-center justify-between px-3 lg:hidden">
        <div className="flex items-center gap-1">
          <IconButton icon={MenuIcon} label="Open menu" tip="none" aria-expanded={open} onClick={() => setOpen(true)} />
          <Link to="/" aria-label="CANVIO home" className="rounded-lg"><Logo /></Link>
        </div>
        <div className="flex items-center gap-1.5">{me && <NotificationBell />}<Button variant="primary" size="sm" icon={Plus} onClick={() => setCreateOpen(true)}>Create</Button></div>
      </header>

      {open && <div className="fixed inset-0 z-40 bg-scrim/40 lg:hidden" onClick={() => setOpen(false)} />}
      <aside className={cx('thin-scroll fixed inset-y-0 left-0 z-40 flex w-52 flex-col overflow-y-auto border-r border-line bg-card px-2.5 py-4 transition-transform lg:visible lg:translate-x-0', open ? 'translate-x-0' : 'invisible -translate-x-full')}>
        <div className="mb-4 flex items-center justify-between px-1.5">
          <Link to="/" aria-label="CANVIO home" className="rounded-lg"><Logo /></Link>
          {me && <span className="hidden lg:block"><NotificationBell /></span>}
          <IconButton icon={X} label="Close menu" tip="none" className="lg:hidden" onClick={() => setOpen(false)} />
        </div>
        <Switcher onCreate={() => setTeamOpen(true)} />
        {(!team || team.can.includes('create')) && <Button variant="primary" icon={Plus} className="mb-4 w-full" onClick={() => setCreateOpen(true)}>Create a design</Button>}
        <nav aria-label="Main" className="flex flex-col gap-0.5">
          {(team ? teamNav(team.id) : NAV).map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => cx('flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px]', isActive ? 'bg-brand-tint font-medium text-brand-deep' : 'hover:bg-ground')}>
              <Icon size={16} />{label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto space-y-4 pt-6">
          <ThemePicker />
          <StorageMeter />
          {phase === 'out' && <Link to="/signin" className="block rounded-lg border border-field px-2.5 py-1.5 text-center text-xs font-medium hover:bg-ground">Sign in to work together</Link>}
          {me ? <Link to="/account" className="flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 hover:bg-ground"><Avatar person={me} size={28} /><span className="min-w-0"><span className="block truncate text-[13px] font-medium">{me.name}</span><span className="block truncate text-[11px] text-soft">{phase === 'away' ? 'Working offline' : `@${me.username}`}</span></span></Link> : <button type="button" onClick={() => void rename()} className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left hover:bg-ground">
            <span className="grid size-7 shrink-0 place-items-center rounded-full brand-action text-xs font-semibold text-white">{(name || 'You')[0].toLocaleUpperCase()}</span>
            <span className="min-w-0"><span className="block truncate text-[13px] font-medium">{name || 'Add your name'}</span><span className="block text-[11px] text-soft">Local workspace</span></span>
          </button>}
        </div>
      </aside>

      <main id="content" className="mx-auto max-w-[1320px] px-4 pb-20 pt-6 sm:px-8 lg:pt-8"><Outlet /></main>
      {createOpen && <CreateDialog onClose={() => setCreateOpen(false)} />}
      {teamOpen && <CreateTeam onClose={() => setTeamOpen(false)} />}
      <ScrollRestoration />
    </div>
  )
}
