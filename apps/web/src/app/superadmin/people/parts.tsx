'use client'
// ─── Карточка человека: доступ к HUB клубов и платные разделы MafBoard/Studio ───
import { useState } from 'react'
import { hubIdAdminApi } from '@/lib/superadminApi'
import type { ClubListItem } from '../types'
import type { HubIdAccess, HubIdEntitlement, PAID_FEATURES } from '../panelTypes'
import { fmtWhen } from '../panelText'
import s from '../panel.module.css'

type Act = (run: () => Promise<unknown>) => Promise<void>

const ROLE_LABEL = { owner: 'Владелец клуба', staff: 'Сотрудник' } as const
const PAY_LABEL = { cash: 'наличными', invoice: 'по счёту', gift: 'в подарок' } as const

export function AccessCard({ accountId, access, clubs, act }: { accountId: string; access: HubIdAccess[]; clubs: ClubListItem[]; act: Act }) {
  const live = access.filter((x) => !x.revokedAt)
  const [clubId, setClubId] = useState('')
  const [role, setRole] = useState<'owner' | 'staff'>('staff')
  const clubName = (id: string) => clubs.find((c) => c.id === id)?.name ?? 'Клуб'
  const free = clubs.filter((c) => !live.some((x) => x.clubId === c.id))

  return (
    <section className={s.card} aria-label="Доступ к HUB">
      <h3 className={s.h2}>Доступ к HUB</h3>
      <div className={`${s.small} ${s.muted}`} style={{ margin: '6px 0 8px' }}>Только вручную. Права внутри клуба меняет владелец клуба в «Управлении».</div>
      {live.length === 0 && <div className={s.muted} style={{ padding: '8px 0' }}>Доступа к HUB нет.</div>}
      {live.map((x) => (
        <div key={x.id} className={s.line} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1.2fr) minmax(0,1fr) minmax(0,1fr) auto', gap: 12, alignItems: 'center' }}>
          <span style={{ fontWeight: 500 }}>{clubName(x.clubId)}</span>
          <span className={s.muted}>{ROLE_LABEL[x.role]}</span>
          <span className={`${s.small} ${s.muted}`}>с {fmtWhen(x.grantedAt)}</span>
          <button type="button" className={s.danger} onClick={() => { if (window.confirm(`Забрать доступ к HUB клуба «${clubName(x.clubId)}»?`)) void act(() => hubIdAdminApi.delete(`/accounts/${accountId}/hub-access/${x.clubId}`)) }}>Забрать</button>
        </div>
      ))}
      {free.length > 0 && (
        <form className={s.line} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 4 }}
          onSubmit={(e) => { e.preventDefault(); if (!clubId) return; void act(() => hubIdAdminApi.post(`/accounts/${accountId}/hub-access`, { clubId, role })).then(() => setClubId('')) }}>
          <select className={s.select} value={clubId} onChange={(e) => setClubId(e.target.value)} aria-label="Клуб">
            <option value="">Выберите клуб…</option>
            {free.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select className={s.select} value={role} onChange={(e) => setRole(e.target.value as 'owner' | 'staff')} aria-label="Роль">
            <option value="staff">Сотрудник</option>
            <option value="owner">Владелец клуба</option>
          </select>
          <button type="submit" className={s.neon} disabled={!clubId}>Выдать доступ</button>
        </form>
      )}
    </section>
  )
}

function termLabel(x: HubIdEntitlement): { text: string; tone: string } {
  if (x.kind === 'lifetime') return { text: 'навсегда', tone: '#6EE7B7' }
  if (!x.endsAt) return { text: 'подписка', tone: '#EDEAF7' }
  const ends = new Date(x.endsAt)
  if (ends.getTime() < Date.now()) return { text: `кончилась ${ends.toLocaleDateString('ru')}`, tone: '#F9A8D4' }
  return { text: `до ${ends.toLocaleDateString('ru')}`, tone: '#EDEAF7' }
}

export function EntitlementsCard({ accountId, entitlements, features, act }: { accountId: string; entitlements: HubIdEntitlement[]; features: typeof PAID_FEATURES; act: Act }) {
  const live = entitlements.filter((x) => !x.revokedAt)
  const [open, setOpen] = useState(false)
  const [featureKey, setFeatureKey] = useState(`${features[0]!.product}:${features[0]!.feature}`)
  const [kind, setKind] = useState<'subscription' | 'lifetime'>('subscription')
  const [until, setUntil] = useState('')
  const [method, setMethod] = useState<'cash' | 'invoice' | 'gift'>('cash')
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const label = (x: HubIdEntitlement) => features.find((f) => f.product === x.product && f.feature === x.feature)

  function grant(e: React.FormEvent) {
    e.preventDefault()
    const [product, feature] = featureKey.split(':')
    const endsAt = kind === 'subscription' && until ? new Date(`${until}T23:59:59+03:00`).toISOString() : null
    void act(() => hubIdAdminApi.post(`/accounts/${accountId}/entitlements`, {
      product, feature, kind, endsAt, paymentMethod: method,
      amount: amount ? Number(amount) : null, note: note.trim() || null,
    })).then(() => { setOpen(false); setAmount(''); setNote(''); setUntil('') })
  }

  return (
    <section className={s.card} aria-label="Платные разделы">
      <div className={s.row}>
        <h3 className={s.h2}>Платные разделы MafBoard и Studio</h3>
        <button type="button" className={s.btn} onClick={() => setOpen((v) => !v)}>{open ? 'Свернуть' : 'Открыть раздел'}</button>
      </div>
      <div className={`${s.small} ${s.muted}`} style={{ margin: '6px 0 8px' }}>Оплата — лично, наличными или по счёту. Здесь только открываем: подпиской до даты или навсегда.</div>
      {live.length === 0 && !open && <div className={s.muted} style={{ padding: '8px 0' }}>Платных разделов нет.</div>}
      {live.map((x) => {
        const term = termLabel(x)
        return (
          <div key={x.id} className={s.line} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1.2fr) minmax(0,1fr) minmax(0,1fr) auto', gap: 12, alignItems: 'center' }}>
            <span style={{ fontWeight: 500 }}>{label(x)?.label ?? x.feature}</span>
            <span className={s.muted}>{label(x)?.app ?? x.product} · {PAY_LABEL[x.paymentMethod]}{x.amount ? `, ${x.amount.toLocaleString('ru')} ₽` : ''}</span>
            <span style={{ color: term.tone }}>{term.text}</span>
            <button type="button" className={s.danger} onClick={() => { if (window.confirm(`Закрыть ${label(x)?.label ?? 'раздел'}?`)) void act(() => hubIdAdminApi.delete(`/entitlements/${x.id}`)) }}>Закрыть</button>
          </div>
        )
      })}
      {open && (
        <form onSubmit={grant} className={s.line} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10, marginTop: 6 }}>
          <label className={s.small} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>Раздел
            <select className={s.select} value={featureKey} onChange={(e) => setFeatureKey(e.target.value)}>
              {features.map((f) => <option key={`${f.product}:${f.feature}`} value={`${f.product}:${f.feature}`}>{f.label} — {f.app}</option>)}
            </select>
          </label>
          <label className={s.small} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>Срок
            <select className={s.select} value={kind} onChange={(e) => setKind(e.target.value as 'subscription' | 'lifetime')}>
              <option value="subscription">Подписка до даты</option>
              <option value="lifetime">Навсегда</option>
            </select>
          </label>
          {kind === 'subscription' && (
            <label className={s.small} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>До какого числа
              <input className={s.input} type="date" required value={until} onChange={(e) => setUntil(e.target.value)} />
            </label>
          )}
          <label className={s.small} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>Как оплатил
            <select className={s.select} value={method} onChange={(e) => setMethod(e.target.value as 'cash' | 'invoice' | 'gift')}>
              <option value="cash">Наличными</option>
              <option value="invoice">По счёту</option>
              <option value="gift">В подарок</option>
            </select>
          </label>
          <label className={s.small} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>Сумма, ₽
            <input className={s.input} type="number" min="0" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="необязательно" />
          </label>
          <label className={s.small} style={{ display: 'flex', flexDirection: 'column', gap: 4, gridColumn: '1 / -1' }}>Заметка
            <input className={s.input} value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder="например: договорились на турнире" />
          </label>
          <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end' }}>
            <button type="submit" className={s.neon}>Открыть раздел</button>
          </div>
        </form>
      )}
    </section>
  )
}
