import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { BackIcon } from '../icons'

export function ToolScreen({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  const { t } = useTranslation()

  return (
    <div className="pt-4">
      <Link
        to="/tools"
        className="-ms-2 inline-flex items-center gap-1 rounded-lg px-2 py-1 text-sm font-medium text-brand-700 hover:bg-brand-50 dark:text-brand-500 dark:hover:bg-slate-900"
      >
        <BackIcon className="size-4 rtl:rotate-180" />
        {t('nav.tools')}
      </Link>
      <h1 className="mt-2 text-2xl font-semibold">{title}</h1>
      <p className="mb-5 mt-1 text-sm text-slate-500 dark:text-slate-400">{description}</p>
      <div className="flex flex-col gap-4">{children}</div>
    </div>
  )
}

export function Card({ children }: { children: ReactNode }) {
  return <section className="rounded-2xl border border-slate-900/8 bg-white p-4 dark:border-white/8 dark:bg-slate-900">{children}</section>
}

export function PrimaryButton({
  children,
  disabled,
  onClick,
}: {
  children: ReactNode
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="w-full rounded-xl bg-brand-700 px-4 py-3 font-medium text-white hover:bg-brand-800 disabled:cursor-not-allowed disabled:opacity-40"
    >
      {children}
    </button>
  )
}
