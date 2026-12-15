'use client'
// Вход в HUB через HUB ID: номер и пароль, ключ доступа (mafhub.pro) или Telegram (бот Tai).
// Сессию HUB ID меняем на обычный токен кассы — /auth/hub-id/exchange (app 'hub'): тот же
// профиль, роль и PIN, что и при старом входе. Старые входы (Telegram, passkey, пароль) — ниже.
import { useState } from 'react'
import { api, ApiError } from '@/lib/api'
import { Icon } from '@/components/Icon'
import { HUB_ID_PAGE_URL, hubIdApi, hubIdErrorText, isPasskeyCancel, useHubIdTelegram, type HubIdSession } from '@/lib/hubId'

interface ExchangeResult {
  token: string
  user: unknown
  hasPin: boolean
}

const inputStyle: React.CSSProperties = {
  width: '100%', boxSizing: 'border-box', padding: '14px 16px', borderRadius: 14,
  border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.05)',
  color: '#fff', fontSize: 16, outline: 'none',
}

const secondaryButton: React.CSSProperties = {
  width: '100%', padding: '13px', borderRadius: 14,
  border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.04)',
  color: 'rgba(255,255,255,0.8)', fontWeight: 600, fontSize: 14, cursor: 'pointer',
  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
}

function deviceName(): string {
  const ua = navigator.userAgent
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : 'компьютер'
  return `HUB в браузере · ${os}`
}

export function HubIdLogin({
  onSuccess,
  onLegacy,
}: {
  onSuccess: (token: string, user: any, hasPin: boolean) => void
  /** Старые входы: Telegram через Tai, passkey кассы, логин и пароль. */
  onLegacy: () => void
}) {
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState<'password' | 'passkey' | null>(null)
  const [error, setError] = useState('')
  const [linkUrl, setLinkUrl] = useState<string | null>(null)
  const [device] = useState(() => (typeof navigator === 'undefined' ? 'HUB в браузере' : deviceName()))

  async function exchange(session: HubIdSession) {
    setLinkUrl(null)
    try {
      const r = await api.post<ExchangeResult>('/auth/hub-id/exchange', { accessToken: session.accessToken, app: 'hub' })
      onSuccess(r.token, r.user, r.hasPin)
    } catch (err) {
      if (err instanceof ApiError && err.data?.['code'] === 'needs_link') {
        setLinkUrl(typeof err.data['botUrl'] === 'string' ? err.data['botUrl'] : null)
      }
      setError(err instanceof ApiError ? err.message : 'Не удалось войти')
    }
  }

  const telegram = useHubIdTelegram('hub', device, (session) => void exchange(session))

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!phone.trim() || !password) return
    setLoading('password')
    setError('')
    try {
      await exchange(await hubIdApi.login(phone.trim(), password, 'hub', device))
    } catch (err) {
      setError(hubIdErrorText(err))
    } finally {
      setLoading(null)
    }
  }

  async function passkey() {
    setLoading('passkey')
    setError('')
    try {
      await exchange(await hubIdApi.passkey('hub', device))
    } catch (err) {
      if (!isPasskeyCancel(err)) setError(hubIdErrorText(err))
    } finally {
      setLoading(null)
    }
  }

  const shownError = error || telegram.error

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <form onSubmit={submit} style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <p style={{ fontSize: 17, fontWeight: 700, color: 'rgba(255,255,255,0.9)', margin: '0 0 6px', textAlign: 'center' }}>
          Вход через HUB ID
        </p>
        <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.4)', margin: '0 0 22px', textAlign: 'center', lineHeight: 1.5 }}>
          Один номер и пароль для HUB, приложений клуба и MafBoard
        </p>
        <input
          style={{ ...inputStyle, marginBottom: 10 }}
          type="tel"
          inputMode="tel"
          value={phone}
          onChange={(e) => { setPhone(e.target.value); setError('') }}
          placeholder="Телефон"
          autoComplete="username"
          aria-label="Телефон"
        />
        <input
          style={inputStyle}
          type="password"
          value={password}
          onChange={(e) => { setPassword(e.target.value); setError('') }}
          placeholder="Пароль HUB ID"
          autoComplete="current-password"
          aria-label="Пароль HUB ID"
        />
        <button type="submit" disabled={loading !== null || !phone.trim() || !password}
          style={{ width: '100%', marginTop: 16, padding: 16, borderRadius: 16, border: 'none', background: 'linear-gradient(135deg, #7645f3, #d946ef)', color: '#fff', fontWeight: 800, fontSize: 16, cursor: 'pointer', opacity: loading === 'password' ? 0.7 : 1 }}>
          {loading === 'password' ? 'Входим…' : 'Войти'}
        </button>
      </form>

      {shownError && (
        <div role="alert" style={{ width: '100%', boxSizing: 'border-box', padding: '10px 14px', borderRadius: 12, background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.25)', color: '#FCA5A5', fontSize: 13, marginTop: 14, textAlign: 'center' }}>
          {shownError}
          {linkUrl && (
            <div style={{ marginTop: 8 }}>
              <a href={linkUrl} target="_blank" rel="noreferrer" style={{ color: '#d946ef', fontWeight: 700 }}>Открыть бота и связать профиль</a>
            </div>
          )}
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, width: '100%', marginTop: 18 }}>
        <button type="button" style={secondaryButton} onClick={passkey} disabled={loading !== null}>
          <Icon name="fingerprint" size={18} />
          {loading === 'passkey' ? 'Ждём ключ…' : 'Войти с ключом доступа'}
        </button>
        {telegram.botUrl ? (
          <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.55)', textAlign: 'center', margin: 0 }}>
            Подтвердите вход в Telegram.{' '}
            <a href={telegram.botUrl} target="_blank" rel="noreferrer" style={{ color: '#d946ef' }}>Открыть бота</a>
          </p>
        ) : (
          <button type="button" style={secondaryButton} onClick={() => void telegram.start()} disabled={loading !== null || telegram.loading}>
            <Icon name="send" size={18} />
            Войти через Telegram
          </button>
        )}
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', marginTop: 18, fontSize: 13 }}>
        <a href={HUB_ID_PAGE_URL} target="_blank" rel="noreferrer" style={{ color: 'rgba(255,255,255,0.45)' }}>
          Регистрация и сброс пароля
        </a>
        <button type="button" onClick={onLegacy} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'rgba(255,255,255,0.45)', fontSize: 13, padding: 0 }}>
          Другие способы входа
        </button>
      </div>
    </div>
  )
}
