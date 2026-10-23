import type { ComponentType, SVGProps } from 'react'
import { useTranslation } from 'react-i18next'
import { NavLink, Outlet } from 'react-router'
import { DocumentsIcon, ScanIcon, SettingsIcon, ToolsIcon } from './icons'

type NavItem = {
  to: string
  labelKey: string
  icon: ComponentType<SVGProps<SVGSVGElement>>
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', labelKey: 'nav.documents', icon: DocumentsIcon },
  { to: '/scan', labelKey: 'nav.scan', icon: ScanIcon },
  { to: '/tools', labelKey: 'nav.tools', icon: ToolsIcon },
  { to: '/settings', labelKey: 'nav.settings', icon: SettingsIcon },
]

export function Layout() {
  const { t } = useTranslation()

  return (
    <div className="flex h-full flex-col">
      <main className="flex-1 overflow-y-auto pt-[env(safe-area-inset-top)]">
        <div className="mx-auto w-full max-w-2xl px-4 pb-6">
          <Outlet />
        </div>
      </main>

      <nav className="border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
        <ul className="mx-auto flex max-w-2xl items-stretch justify-around">
          {NAV_ITEMS.map(({ to, labelKey, icon: IconComponent }) => (
            <li key={to} className="flex-1">
              <NavLink
                to={to}
                end={to === '/'}
                className={({ isActive }) =>
                  `flex flex-col items-center gap-1 py-2 text-xs font-medium transition-colors ${
                    isActive
                      ? 'text-brand-700 dark:text-brand-500'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    {/* Same size for every tab; the active one gets a pill behind its icon. */}
                    <span
                      className={`flex h-8 w-14 items-center justify-center rounded-full transition-colors ${
                        isActive ? 'bg-brand-50 dark:bg-brand-800/40' : ''
                      }`}
                    >
                      <IconComponent className="size-6" />
                    </span>
                    {t(labelKey)}
                  </>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}
