import { MenuDivider } from '@/components/ui'
import { setTheme, useTheme, type Theme } from '@/services/theme'
import { cx } from '@/utils'

const THEMES: { value: Theme; label: string; hint: string }[] = [
  { value: 'light', label: 'Light', hint: 'Always light' }, { value: 'dark', label: 'Dark', hint: 'Always dark' }, { value: 'system', label: 'System', hint: 'The same as this device' },
]

export function ThemePicker() {
  const theme = useTheme((s) => s.theme)
  return (
    <div role="radiogroup" aria-label="Theme" className="flex rounded-lg bg-ground p-0.5">
      {THEMES.map((t) => <button key={t.value} type="button" role="radio" aria-checked={theme === t.value} title={t.hint} onClick={() => setTheme(t.value)} className={cx('h-7 flex-1 rounded-md text-xs', theme === t.value ? 'bg-raise font-medium shadow-sm' : 'text-soft hover:text-ink')}>{t.label}</button>)}
    </div>
  )
}

/** The same choice at the end of an editor's File menu. */
export const ThemeItems = () => <><MenuDivider /><div className="p-1"><ThemePicker /></div></>
