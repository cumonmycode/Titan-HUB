'use client'
// Вход в HUB через HUB ID: номер и пароль, ключ доступа (mafhub.pro) или Telegram (бот Tai).
// Сессию HUB ID меняем на обычный токен кассы — /auth/hub-id/exchange (app 'hub'): тот же
// профиль, роль и PIN, что и при старом входе. Старые входы (Telegram, passkey, пароль) — ниже.
import { useState } from 'react'
import { api, ApiError } from '@/lib/api'
import { HidIcon, HubMarkIcon } from './HubIdChrome'
import { HUB_ID_PAGE_URL, hubIdApi, hubIdErrorText, isPasskeyCancel, useHubIdTelegram, type HubIdSession } from '@/lib/hubId'

interface ExchangeResult {
  token: string
  user: unknown
  hasPin: boolean
}

const KEY_FAIL_MS = 1800

/** Поле с префиксом +7: десять цифр без кода страны дополняем до полного номера. */
function fullPhone(value: string): string {
  const digits = value.replace(/\D/g, '')
  return digits.length === 10 ? `+7${digits}` : value.trim()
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
  const [keyFailed, setKeyFailed] = useState(false)
  const [shakeKey, setShakeKey] = useState(0)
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
      await exchange(await hubIdApi.login(fullPhone(phone), password, 'hub', device))
    } catch (err) {
      setError(hubIdErrorText(err))
      setShakeKey((k) => k + 1)
    } finally {
      setLoading(null)
    }
  }

  async function passkey() {
    setLoading('passkey')
    setError('')
    setKeyFailed(false)
    try {
      await exchange(await hubIdApi.passkey('hub', device))
    } catch (err) {
      if (isPasskeyCancel(err)) setError('Можно войти через Telegram')
      else {
        setError(hubIdErrorText(err))
        setKeyFailed(true)
        setTimeout(() => setKeyFailed(false), KEY_FAIL_MS)
      }
    } finally {
      setLoading(null)
    }
  }

  const shownError = error || telegram.error
  const keyLabel = loading === 'passkey' ? 'Подтвердите лицом' : keyFailed ? 'Ключ не подошёл' : 'Passkey'

  if (telegram.botUrl) {
    return (
      <div className="hid-view hid-wait">
        <div className="hid-pulse" aria-hidden="true"><span /><span /><span /><i><HidIcon.telegram color="#fff" size={26} /></i></div>
        <strong>Подтвердите в Telegram</strong>
        <p>Откройте Tai и нажмите «Войти» — касса откроется здесь сама</p>
        <a className="hid-btn hid-tg" href={telegram.botUrl} target="_blank" rel="noreferrer"><HidIcon.telegram color="#fff" />Открыть бота</a>
        <button type="button" className="hid-link" onClick={telegram.cancel}>Отмена</button>
      </div>
    )
  }

  return (
    <div className="hid-view">
      <h1 className="hid-h1">Вход в <em className="hid-accent">MafHUB</em></h1>
      <p className="hid-sub">Один HUB ID для MafHUB, My HUB и MafBoard</p>

      <form onSubmit={submit} key={shakeKey} className={shakeKey ? 'hid-shake' : undefined}>
        <label className="hid-label" htmlFor="hid-phone">Номер телефона</label>
        <div className="hid-field">
          <HidIcon.phone /><b>+7</b>
          <input id="hid-phone" type="tel" inputMode="tel" value={phone} placeholder="999 000-00-00" autoComplete="username webauthn"
            onChange={(e) => { setPhone(e.target.value); setError('') }} />
        </div>
        <label className="hid-label" htmlFor="hid-pass">Пароль HUB ID</label>
        <div className="hid-field">
          <HidIcon.lock />
          <input id="hid-pass" type="password" value={password} autoComplete="current-password"
            onChange={(e) => { setPassword(e.target.value); setError('') }} />
        </div>
        <button type="submit" className="hid-btn" disabled={loading !== null || !phone.trim() || !password}>
          <span className="hid-sheen" />
          {loading === 'password' ? 'Входим…' : 'Продолжить →'}
        </button>
      </form>

      <div className="hid-or">ИЛИ ВОЙТИ ЧЕРЕЗ</div>
      <div className="hid-row">
        <button type="button" className={`hid-btn hid-ghost${loading === 'passkey' ? ' wait' : ''}${keyFailed ? ' bad' : ''}`} onClick={passkey} disabled={loading !== null}>
          <HidIcon.face />{keyLabel}
        </button>
        <button type="button" className="hid-btn hid-ghost" onClick={() => void telegram.start()} disabled={loading !== null || telegram.loading}>
          <HidIcon.telegram />Telegram
        </button>
      </div>

      {shownError && (
        <div role="alert" className="hid-msg">
          {shownError}
          {linkUrl && <div style={{ marginTop: 8 }}><a href={linkUrl} target="_blank" rel="noreferrer">Открыть бота и связать профиль</a></div>}
        </div>
      )}

      <a className="hid-link" href={HUB_ID_PAGE_URL} target="_blank" rel="noreferrer">Нет HUB ID? <b>Создать</b></a>

      <div className="hid-foot">
        <span><HubMarkIcon />HUB ID · mafhub.pro</span>
        <button type="button" onClick={onLegacy}>Другие способы входа</button>
      </div>
    </div>
  )
}
