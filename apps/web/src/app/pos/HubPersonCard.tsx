'use client'

import { useState } from 'react'
import { Icon } from '@/components/Icon'
import { api, ApiError } from '@/lib/api'

// ─────────────────────────────────────────────────────────────────────────────
// Человек из другого клуба MafHUB в поиске кассы: клиенты сквозные, по точному номеру касса
// видит его ник, фото и домашний клуб (бонусы и баланс других клубов не показываются).
// «Добавить в клуб» заводит здесь профиль, связанный с тем же HUB ID, и сразу отдаёт игрока,
// на которого можно открыть чек. Если ник в этом клубе занят — просим другой.
// ─────────────────────────────────────────────────────────────────────────────

export interface HubPerson {
  accountId: string
  nickname: string
  photoUrl: string | null
  homeClubName: string | null
}

export interface AttachedPlayer {
  id: string
  nickname: string
  clientTier: string
  balance: string
  bonusPoints: string
  photoUrl: string | null
}

interface Props {
  person: HubPerson
  phone: string
  onAttached: (player: AttachedPlayer) => void
}

export function HubPersonCard({ person, phone, onAttached }: Props) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [nickname, setNickname] = useState<string | null>(null)

  async function attach() {
    setBusy(true)
    setError(null)
    try {
      const body = nickname?.trim() ? { phone, nickname: nickname.trim() } : { phone }
      const res = await api.post<{ player: AttachedPlayer | null }>('/clients/hub-id/attach', body)
      if (!res.player) throw new Error('Не удалось добавить клиента')
      onAttached(res.player)
    } catch (e) {
      const data = e instanceof ApiError ? e.data : undefined
      if (data?.code === 'nickname_taken') setNickname((prev) => prev ?? `${person.nickname} 2`)
      setError(typeof data?.error === 'string' ? data.error : e instanceof Error ? e.message : 'Ошибка сети')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="glass-l2"
      style={{ borderRadius: 14, padding: 14, marginBottom: 16, border: '1px solid rgba(139,92,246,0.35)', background: 'rgba(139,92,246,0.06)' }}
    >
      <p style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em', color: '#A78BFA', margin: '0 0 10px' }}>
        Есть в MafHUB
      </p>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <div style={{
          width: 42, height: 42, borderRadius: '50%', flexShrink: 0, overflow: 'hidden',
          background: 'linear-gradient(135deg, rgba(139,92,246,0.35), rgba(76,215,246,0.35))',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          {person.photoUrl
            ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={person.photoUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            : <Icon name="person" size={20} color="#A78BFA" />}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ fontSize: 14, fontWeight: 700, margin: 0, color: 'var(--on-surface)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {person.nickname}
          </p>
          <p style={{ fontSize: 11, color: 'var(--on-surface-variant)', margin: '2px 0 0' }}>
            {person.homeClubName ? `Клуб: ${person.homeClubName}` : 'Нет в этом клубе'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void attach()}
          disabled={busy}
          style={{
            padding: '9px 12px', borderRadius: 10, border: 'none', cursor: busy ? 'default' : 'pointer',
            background: 'var(--primary, #8B5CF6)', color: '#fff', fontSize: 12, fontWeight: 700, flexShrink: 0, opacity: busy ? 0.6 : 1,
          }}
        >
          {busy ? 'Добавляю…' : 'Добавить в клуб'}
        </button>
      </div>
      {nickname !== null && (
        <input
          value={nickname}
          onChange={(e) => setNickname(e.target.value)}
          placeholder="Ник в этом клубе"
          className="glass-l2"
          style={{ width: '100%', marginTop: 10, padding: '10px 12px', borderRadius: 10, border: '1px solid rgba(255,255,255,0.12)', color: 'var(--on-surface)', fontSize: 14, outline: 'none', background: 'none' }}
        />
      )}
      {error && <p style={{ fontSize: 12, color: 'var(--error, #f87171)', margin: '8px 0 0' }}>{error}</p>}
    </div>
  )
}
