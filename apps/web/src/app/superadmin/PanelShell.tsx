'use client'
// ─── Оболочка панели владельца: шапка с логотипом MafHUB, поиск людей, меню разделов ───
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { saApi } from '@/lib/superadminApi'
import type { PanelInbox } from './panelTypes'
import s from './panel.module.css'

const ICONS: Record<string, string> = {
  overview: 'M3 13h8V3H3zM13 21h8v-8h-8zM13 3v6h8V3zM3 21h8v-4H3z',
  inbox: 'M22 12h-6l-2 3h-4l-2-3H2M5.5 5h13l3.5 7v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6z',
  clubs: 'M3 21h18M5 21V7l7-4 7 4v14M9 21v-6h6v6',
  people: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
  games: 'M6 12h4M8 10v4M15 13h.01M18 11h.01M17.3 5H6.7a4 4 0 0 0-4 3.6L2 15a3 3 0 0 0 5.2 2.1L9 15h6l1.8 2.1A3 3 0 0 0 22 15l-.7-6.4a4 4 0 0 0-4-3.6',
  team: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1',
  judges: 'M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.4 6.8 19.1l1-5.8L3.5 9.2l5.9-.9z',
  journal: 'M4 4h16v16H4zM8 9h8M8 13h8M8 17h5',
}

interface NavItem { label: string; href: string; icon: string; badge?: number }

function isActive(pathname: string, href: string): boolean {
  if (href === '/superadmin') return pathname === '/superadmin' || pathname === '/superadmin/'
  // «Новый клуб» и карточка клуба — тоже раздел «Клубы».
  if (href === '/superadmin/clubs') return pathname.startsWith('/superadmin/clubs') || pathname.startsWith('/superadmin/new')
  // «Игры и Академия» — только сама страница: у «Пользователей MafBoard» свой пункт.
  if (href === '/superadmin/mafboard') return pathname === href || pathname === `${href}/`
  return pathname.startsWith(href)
}

export function PanelShell({ children, onLogout }: { children: React.ReactNode; onLogout: () => void }) {
  const pathname = usePathname() ?? '/superadmin'
  const router = useRouter()
  const [query, setQuery] = useState('')
  const [inboxCount, setInboxCount] = useState(0)

  // Счётчик заявок — при каждом переходе: решили заявку → цифра в меню сразу меньше.
  useEffect(() => {
    let alive = true
    saApi.get<PanelInbox>('/panel/inbox')
      .then((inbox) => { if (alive) setInboxCount(inbox.mafboard.applications.length) })
      .catch(() => { /* меню работает и без счётчика */ })
    return () => { alive = false }
  }, [pathname])

  const groups: Array<{ title: string; items: NavItem[] }> = [
    { title: 'Платформа', items: [
      { label: 'Обзор', href: '/superadmin', icon: ICONS.overview! },
      { label: 'Заявки', href: '/superadmin/inbox', icon: ICONS.inbox!, badge: inboxCount },
    ] },
    { title: 'MafHUB', items: [
      { label: 'Клубы', href: '/superadmin/clubs', icon: ICONS.clubs! },
      { label: 'Люди клубов', href: '/superadmin/club-people', icon: ICONS.team! },
      { label: 'Люди · HUB ID', href: '/superadmin/people', icon: ICONS.people! },
    ] },
    { title: 'MafBoard', items: [
      { label: 'Игры и Академия', href: '/superadmin/mafboard', icon: ICONS.games! },
      { label: 'Пользователи', href: '/superadmin/mafboard/users', icon: ICONS.judges! },
    ] },
    { title: 'Учёт', items: [
      { label: 'Журнал', href: '/superadmin/journal', icon: ICONS.journal! },
    ] },
  ]

  function search(e: React.FormEvent) {
    e.preventDefault()
    const q = query.trim()
    router.push(q ? `/superadmin/people?q=${encodeURIComponent(q)}` : '/superadmin/people')
  }

  return (
    <div className={s.shell}>
      {/* eslint-disable-next-line @next/next/no-page-custom-font */}
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Montserrat:wght@700;800&display=swap" />
      <header className={s.header}>
        <Link href="/superadmin" className={s.brand} aria-label="MafHUB — обзор">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/mafhub-logo.png" alt="" className={s.brandLogo} />
          <span className={s.brandName}>Maf<span className={s.brandHub}>HUB</span></span>
        </Link>
        <span className={s.brandTag}>Панель владельца</span>
        <form className={s.search} onSubmit={search} role="search">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Человек: имя, телефон или @telegram" aria-label="Поиск людей HUB ID" />
        </form>
        <button type="button" className={s.btn} onClick={onLogout} style={{ marginLeft: 'auto' }}>Выйти</button>
      </header>
      <div className={s.body}>
        <nav className={s.nav} aria-label="Разделы панели">
          {groups.map((group) => (
            <div key={group.title} className={s.navGroup}>
              <div className={s.navTitle}>{group.title}</div>
              {group.items.map((item) => {
                const active = isActive(pathname, item.href)
                return (
                  <Link key={item.href} href={item.href} className={`${s.navLink} ${active ? s.navActive : ''}`} aria-current={active ? 'page' : undefined}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={item.icon} /></svg>
                      {item.label}
                    </span>
                    {item.badge ? <span className={s.navBadge}>{item.badge}</span> : null}
                  </Link>
                )
              })}
            </div>
          ))}
        </nav>
        <main className={s.main}>{children}</main>
      </div>
    </div>
  )
}
