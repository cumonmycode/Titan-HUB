'use client'
// ─── /superadmin/people — люди HUB ID: вход, доступ к HUB клубов, платные разделы ───
import { Suspense, useCallback, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { hubIdAdminApi, saApi, SaApiError } from '@/lib/superadminApi'
import type { ClubsResponse, ClubListItem } from '../types'
import { PAID_FEATURES, type HubIdAccountDetail, type HubIdPublicAccount } from '../panelTypes'
import { useSaUnauthorized } from '../saAuth'
import { HUB_ID_ACTIONS, fmtWhen } from '../panelText'
import { SaSpinner } from '../ui'
import { AccessCard, EntitlementsCard } from './parts'
import s from '../panel.module.css'

export default function PeoplePage() {
  return (
    <Suspense fallback={<SaSpinner label="Загружаю людей…" />}>
      <People />
    </Suspense>
  )
}

function initials(name: string | null, phone: string): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean)
  if (parts.length) return parts.slice(0, 2).map((p) => p[0]!.toUpperCase()).join('')
  return phone.slice(-2)
}

function People() {
  const signalUnauthorized = useSaUnauthorized()
  const router = useRouter()
  const params = useSearchParams()
  const q = params.get('q') ?? ''
  const [query, setQuery] = useState(q)
  const [list, setList] = useState<HubIdPublicAccount[] | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(params.get('id'))
  const [detail, setDetail] = useState<HubIdAccountDetail | null>(null)
  const [clubs, setClubs] = useState<ClubListItem[]>([])
  const [error, setError] = useState('')
  const [unavailable, setUnavailable] = useState('')

  const fail = useCallback((e: unknown, fallback: string) => {
    if (e instanceof SaApiError && e.status === 401) return signalUnauthorized()
    if (e instanceof SaApiError && e.status === 503) return setUnavailable(e.message)
    setError(e instanceof SaApiError ? e.message : fallback)
  }, [signalUnauthorized])

  useEffect(() => { setQuery(q) }, [q])

  useEffect(() => {
    setList(null)
    hubIdAdminApi.get<{ accounts: HubIdPublicAccount[] }>(`/accounts?q=${encodeURIComponent(q)}`)
      .then((res) => {
        setList(res.accounts)
        setSelectedId((cur) => cur ?? res.accounts[0]?.id ?? null)
      })
      .catch((e) => { setList([]); fail(e, 'Не удалось загрузить людей') })
  }, [q, fail])

  useEffect(() => {
    saApi.get<ClubsResponse>('/clubs').then((res) => setClubs(res.clubs.filter((c) => c.status !== 'deleted'))).catch(() => {})
  }, [])

  const loadDetail = useCallback((id: string) => {
    hubIdAdminApi.get<HubIdAccountDetail>(`/accounts/${id}`).then(setDetail).catch((e) => fail(e, 'Не удалось открыть карточку'))
  }, [fail])

  useEffect(() => {
    setDetail(null)
    if (selectedId) loadDetail(selectedId)
  }, [selectedId, loadDetail])

  /** Действие в карточке: выполнить, перечитать карточку, ошибку — в баннер. */
  const act = useCallback(async (run: () => Promise<unknown>) => {
    setError('')
    try {
      await run()
    } catch (e) {
      fail(e, 'Не получилось')
    } finally {
      if (selectedId) loadDetail(selectedId)
    }
  }, [fail, loadDetail, selectedId])

  if (unavailable) {
    return (
      <>
        <h1 className={s.h1}>Люди · HUB ID</h1>
        <div className={s.note}>HUB ID на сервере ещё не включён: {unavailable}</div>
      </>
    )
  }

  return (
    <>
      <div className={s.row} style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div>
          <h1 className={s.h1}>Люди · HUB ID</h1>
          <div className={s.muted} style={{ marginTop: 6 }}>Один HUB ID — все приложения: MafHUB, приложения клубов, MafBoard и Studio</div>
        </div>
        <form onSubmit={(e) => { e.preventDefault(); router.push(`/superadmin/people?q=${encodeURIComponent(query.trim())}`) }} style={{ display: 'flex', gap: 8 }}>
          <input className={s.input} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Имя, телефон или @telegram" aria-label="Поиск человека" />
          <button type="submit" className={s.btn}>Найти</button>
        </form>
      </div>
      {error && <div className={s.banner} role="alert">{error}</div>}

      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <section className={s.card} style={{ flex: '1 1 300px', maxWidth: 400, padding: 10 }} aria-label="Список людей">
          {list === null && <SaSpinner />}
          {list?.length === 0 && <div className={s.muted} style={{ padding: 12 }}>{q ? 'Никого не нашли.' : 'В HUB ID пока никого нет.'}</div>}
          {list?.map((p) => {
            const active = p.id === selectedId
            return (
              <button key={p.id} type="button" onClick={() => setSelectedId(p.id)} aria-current={active ? 'true' : undefined}
                style={{ display: 'flex', gap: 12, alignItems: 'center', width: '100%', padding: 10, borderRadius: 12, cursor: 'pointer', textAlign: 'left', font: 'inherit', color: 'inherit',
                  border: `1px solid ${active ? 'rgba(217,70,239,.45)' : 'transparent'}`, background: active ? 'linear-gradient(90deg, rgba(118,69,243,.22), rgba(217,70,239,.06))' : 'transparent' }}>
                <span style={{ width: 36, height: 36, borderRadius: '50%', background: '#221D33', color: '#CFC9FF', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 600, flex: 'none' }}>{initials(p.displayName, p.phone)}</span>
                <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                  <span style={{ fontWeight: 500 }}>{p.displayName || 'Без имени'}</span>
                  <span className={`${s.small} ${s.muted}`}>{p.phone}{p.telegram.username ? ` · @${p.telegram.username}` : ''}</span>
                </span>
              </button>
            )
          })}
        </section>

        <div style={{ flex: '999 1 520px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
          {!selectedId && <div className={s.muted}>Выберите человека слева.</div>}
          {selectedId && !detail && <SaSpinner label="Открываю карточку…" />}
          {detail && <PersonCard detail={detail} clubs={clubs} act={act} />}
        </div>
      </div>
    </>
  )
}

function PersonCard({ detail, clubs, act }: { detail: HubIdAccountDetail; clubs: ClubListItem[]; act: (run: () => Promise<unknown>) => Promise<void> }) {
  const a = detail.account
  const [password, setPassword] = useState('')
  const [askPassword, setAskPassword] = useState(false)
  const blocked = a.status === 'blocked'
  const statusPill = blocked ? s.bad : a.status === 'active' ? s.ok : s.warn
  const statusLabel = blocked ? 'заблокирован' : a.status === 'active' ? 'активен' : 'телефон не подтверждён'

  return (
    <>
      <section className={s.card}>
        <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap' }}>
          <span style={{ width: 56, height: 56, borderRadius: '50%', background: '#2B2140', color: '#CFC9FF', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, fontWeight: 600 }}>{initials(a.displayName, a.phone)}</span>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
            <h2 className={s.h2} style={{ fontSize: 22 }}>{a.displayName || 'Без имени'}</h2>
            <div className={s.muted}>{a.phone} — логин HUB ID · {a.telegram.linked ? (a.telegram.username ? `@${a.telegram.username}` : 'Telegram привязан') : 'Telegram не привязан'} · с {fmtWhen(a.createdAt)}</div>
            <div><span className={`${s.pill} ${statusPill}`}>{statusLabel}</span></div>
          </div>
          <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className={s.btn} onClick={() => setAskPassword((v) => !v)}>Задать пароль</button>
            <button type="button" className={blocked ? s.btn : s.danger}
              onClick={() => { if (blocked || window.confirm(`Заблокировать ${a.displayName || a.phone}? Все его входы во всех приложениях закроются.`)) void act(() => hubIdAdminApi.post(`/accounts/${a.id}/block`, { blocked: !blocked })) }}>
              {blocked ? 'Разблокировать' : 'Заблокировать'}
            </button>
          </div>
        </div>
        {askPassword && (
          <form style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap' }}
            onSubmit={(e) => { e.preventDefault(); if (!password) return; void act(() => hubIdAdminApi.post(`/accounts/${a.id}/password`, { password })).then(() => { setPassword(''); setAskPassword(false) }) }}>
            <input className={s.input} type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Новый пароль" aria-label="Новый пароль" style={{ flex: '1 1 220px' }} />
            <button type="submit" className={s.neon} disabled={!password}>Сохранить</button>
            <span className={`${s.small} ${s.muted}`} style={{ flexBasis: '100%' }}>Все входы человека закроются — войдёт заново с новым паролем.</span>
          </form>
        )}
      </section>

      <div className={s.grid2}>
        <section className={s.card}>
          <h3 className={s.h2} style={{ marginBottom: 8 }}>Как входит</h3>
          {[
            ['Пароль', a.hasPassword ? 'задан' : 'нет'],
            ['Passkey MafHUB', detail.passkeys.mafhub ? `${detail.passkeys.mafhub} шт.` : 'нет'],
            ['Passkey MafBoard', detail.passkeys.mafboard ? `${detail.passkeys.mafboard} шт.` : 'нет'],
            ['Telegram', a.telegram.linked ? 'привязан' : 'не привязан'],
          ].map(([k, v]) => (
            <div key={k} className={`${s.row} ${s.line}`}><span className={s.muted}>{k}</span><span>{v}</span></div>
          ))}
        </section>
        <section className={s.card}>
          <h3 className={s.h2} style={{ marginBottom: 8 }}>Где сейчас вошёл</h3>
          {detail.sessions.length === 0 && <div className={s.muted}>Открытых входов нет.</div>}
          {detail.sessions.slice(0, 6).map((x) => (
            <div key={x.id} className={`${s.row} ${s.line}`}><span>{x.deviceName || x.app}</span><span className={`${s.small} ${s.muted}`}>{fmtWhen(x.lastUsedAt)}</span></div>
          ))}
        </section>
      </div>

      <AccessCard accountId={a.id} access={detail.hubAccess} clubs={clubs} act={act} />
      <EntitlementsCard accountId={a.id} entitlements={detail.entitlements} features={PAID_FEATURES} act={act} />

      <section className={s.card}>
        <h3 className={s.h2} style={{ marginBottom: 8 }}>История</h3>
        {detail.audit.length === 0 && <div className={s.muted}>Пока пусто.</div>}
        {detail.audit.slice(0, 20).map((r) => (
          <div key={r.id} className={s.line} style={{ display: 'grid', gridTemplateColumns: '130px minmax(0,1fr) auto', gap: 12 }}>
            <span className={`${s.small} ${s.muted}`}>{fmtWhen(r.at)}</span>
            <span>{HUB_ID_ACTIONS[r.action] ?? r.action}</span>
            <span className={`${s.small} ${s.muted}`}>{r.actor.startsWith('sa:') ? 'владелец' : r.actor === a.id ? 'сам' : r.actor}</span>
          </div>
        ))}
      </section>
    </>
  )
}
