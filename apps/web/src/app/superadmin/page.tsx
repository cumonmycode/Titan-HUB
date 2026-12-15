'use client'
// ─── /superadmin — обзор платформы: MafHUB и MafBoard в одном месте ───
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { saApi, SaApiError } from '@/lib/superadminApi'
import type { PlatformOverview } from './types'
import type { PanelInbox, PanelOverview } from './panelTypes'
import { useSaUnauthorized } from './saAuth'
import { AREA_LABEL, auditLine, countLabel, fmtWhen } from './panelText'
import { SaSpinner } from './ui'
import s from './panel.module.css'

interface TodoItem { title: string; sub: string; href: string; tone: 'magenta' | 'warn' | 'bad' }

const TONE_COLOR = { magenta: '#D946EF', warn: '#FCD34D', bad: '#F472B6' } as const

export default function OverviewPage() {
  const signalUnauthorized = useSaUnauthorized()
  const [clubs, setClubs] = useState<PlatformOverview | null>(null)
  const [panel, setPanel] = useState<PanelOverview | null>(null)
  const [inbox, setInbox] = useState<PanelInbox | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const [c, p, i] = await Promise.all([
          saApi.get<PlatformOverview>('/overview'),
          saApi.get<PanelOverview>('/panel/overview'),
          saApi.get<PanelInbox>('/panel/inbox'),
        ])
        if (!alive) return
        setClubs(c); setPanel(p); setInbox(i)
      } catch (e) {
        if (!alive) return
        if (e instanceof SaApiError && e.status === 401) return signalUnauthorized()
        setError(e instanceof SaApiError ? e.message : 'Не удалось загрузить обзор')
      } finally {
        if (alive) setLoading(false)
      }
    })()
    return () => { alive = false }
  }, [signalUnauthorized])

  if (loading) return <SaSpinner label="Собираю обзор…" />
  if (error || !clubs || !panel) return <div className={s.banner}>{error || 'Не удалось загрузить обзор'}</div>

  const todo: TodoItem[] = [
    ...(inbox?.mafboard.applications ?? []).map((a) => ({
      title: `Клуб «${a.name}» просится в MafBoard`,
      sub: `${a.applicant?.name ?? 'Игрок MafBoard'}${a.city ? ` · ${a.city}` : ''} · ${fmtWhen(a.createdAt)}`,
      href: '/superadmin/inbox',
      tone: 'magenta' as const,
    })),
    ...(clubs.subscriptions.overdue ? [{ title: `Подписка просрочена у ${countLabel(clubs.subscriptions.overdue, 'клуба', 'клубов', 'клубов')}`, sub: 'продлить или приостановить', href: '/superadmin/clubs', tone: 'bad' as const }] : []),
    ...(clubs.subscriptions.expiringSoon ? [{ title: `Подписка кончается на неделе у ${countLabel(clubs.subscriptions.expiringSoon, 'клуба', 'клубов', 'клубов')}`, sub: 'напомнить или продлить', href: '/superadmin/clubs', tone: 'warn' as const }] : []),
  ]

  const kpis = [
    { label: 'Клубы MafHUB', value: String(clubs.clubs.active), note: `${clubs.clubs.trial} на пробном · ${clubs.clubs.suspended} приостановлено`, href: '/superadmin/clubs' },
    { label: 'Доход за месяц', value: `${clubs.revenueMonth.toLocaleString('ru')} ₽`, note: 'подписки клубов', href: '/superadmin/clubs' },
    { label: 'Люди в HUB ID', value: panel.hubId ? panel.hubId.accounts.toLocaleString('ru') : '—', note: panel.hubId ? (panel.hubId.blocked ? `${panel.hubId.blocked} заблокировано` : 'единый вход во все приложения') : 'HUB ID ещё не включён на сервере', href: '/superadmin/people' },
    { label: 'Партии MafBoard', value: panel.mafboard ? panel.mafboard.gamesDay.toLocaleString('ru') : '—', note: panel.mafboard ? `сегодня · ${panel.mafboard.gamesWeek.toLocaleString('ru')} за 7 дней` : 'MafBoard на сервере выключен', href: '/superadmin/mafboard' },
    { label: 'MafBoard', value: panel.mafboard ? panel.mafboard.users.toLocaleString('ru') : '—', note: panel.mafboard ? `игроков · ${countLabel(panel.mafboard.clubs, 'клуб', 'клуба', 'клубов')}` : '—', href: '/superadmin/mafboard' },
  ]

  return (
    <>
      <div className={s.row} style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div>
          <h1 className={s.h1}>Обзор платформы</h1>
          <div className={s.muted} style={{ marginTop: 6 }}>MafHUB и MafBoard — в одной панели</div>
        </div>
        <Link href="/superadmin/new" className={s.neon} style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}>Новый клуб</Link>
      </div>

      <div className={s.grid4}>
        {kpis.map((k) => (
          <Link key={k.label} href={k.href} className={s.card}>
            <div className={s.kpiLabel}>{k.label}</div>
            <div className={s.kpiValue}>{k.value}</div>
            <div className={`${s.small} ${s.muted}`}>{k.note}</div>
          </Link>
        ))}
      </div>

      <div className={s.grid2}>
        <section className={s.card} aria-labelledby="todo-title">
          <div className={s.row} style={{ marginBottom: 10 }}>
            <h2 id="todo-title" className={s.h2}>Ждёт вашего решения</h2>
            <Link href="/superadmin/inbox" className={s.small}>Все заявки</Link>
          </div>
          {todo.length === 0 ? (
            <div className={s.muted} style={{ padding: '18px 0' }}>Всё решено — новых заявок нет.</div>
          ) : todo.map((t) => (
            <Link key={t.title + t.sub} href={t.href} className={s.line} style={{ display: 'flex', gap: 12, alignItems: 'center', color: 'inherit', textDecoration: 'none' }}>
              <span className={s.dot} style={{ background: TONE_COLOR[t.tone], boxShadow: `0 0 8px ${TONE_COLOR[t.tone]}` }} />
              <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                <span style={{ fontWeight: 500 }}>{t.title}</span>
                <span className={`${s.small} ${s.muted}`}>{t.sub}</span>
              </span>
            </Link>
          ))}
        </section>

        <section className={s.card} aria-labelledby="journal-title">
          <div className={s.row} style={{ marginBottom: 10 }}>
            <h2 id="journal-title" className={s.h2}>Журнал</h2>
            <Link href="/superadmin/journal" className={s.small}>Весь журнал</Link>
          </div>
          {panel.audit.length === 0 ? (
            <div className={s.muted} style={{ padding: '18px 0' }}>Здесь появится, кто и что менял в панели.</div>
          ) : panel.audit.map((r, i) => (
            <div key={i} className={s.line} style={{ display: 'grid', gridTemplateColumns: '110px minmax(0,1fr) auto', gap: 12, alignItems: 'baseline' }}>
              <span className={`${s.small} ${s.muted}`}>{fmtWhen(r.at)}</span>
              <span>{auditLine(r)}</span>
              <span className={`${s.pill} ${s.ok}`}>{AREA_LABEL[r.area] ?? r.area}</span>
            </div>
          ))}
        </section>
      </div>

      {clubs.recentPayments.length > 0 && (
        <section className={s.card} aria-labelledby="pay-title">
          <h2 id="pay-title" className={s.h2} style={{ marginBottom: 10 }}>Последние оплаты подписок</h2>
          {clubs.recentPayments.map((p, i) => (
            <div key={i} className={`${s.line} ${s.row}`}>
              <span>{p.clubName ?? 'Клуб'}</span>
              <span className={s.muted}>{fmtWhen(p.paidAt)}</span>
              <span style={{ fontWeight: 600 }}>{Number(p.amount).toLocaleString('ru')} ₽</span>
            </div>
          ))}
        </section>
      )}
    </>
  )
}
