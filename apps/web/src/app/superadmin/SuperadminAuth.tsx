'use client'
// ─── Вход владельца в панель admin.mafhub.pro ─────────────────────────────────
//
// Основной вход — HUB ID (номер и пароль, ключ доступа или Telegram). Access-токен HUB ID
// сервер меняет на обычный токен суперадмина (POST /auth/hub-id), его пишем через
// setSaToken (ключ titan_sa_token) — дальше панель работает как раньше.
//
// Один раз HUB ID нужно привязать к суперадмину: сервер отвечает not_owner + canBind, и
// владелец подтверждает старым входом (логин, пароль, passkey суперадмина). После первого
// входа по HUB ID старый вход сервер выключает — ссылка на него здесь пропадает.
import { useState, useRef, useEffect } from 'react'
import { startRegistration, startAuthentication } from '@simplewebauthn/browser'
import { Icon } from '@/components/Icon'
import { saApi, setSaToken, SaApiError } from '@/lib/superadminApi'
import {
  HUB_ID_PAGE_URL,
  hubIdApi,
  hubIdErrorText,
  isPasskeyCancel,
  useHubIdTelegram,
  type HubIdSession,
} from '@/lib/hubId'
import type {
  BootstrapResult,
  HubIdOwnerStatus,
  LoginPasswordResult,
  LoginPasskeyVerifyResult,
  PasskeyRegisterVerifyResult,
  PublicKeyCredentialCreationOptionsJSON,
} from './types'
import { SaField, SaInput, SaPrimaryButton, SaErrorBanner } from './ui'

type Step = 'hubid' | 'bind' | 'legacy' | 'bootstrap' | 'passkey-register'

const DEVICE_NAME = 'Панель владельца'
const NEON = 'linear-gradient(135deg, #7645f3, #d946ef)'

export function SuperadminAuth({
  needsBootstrap,
  onAuthed,
}: {
  needsBootstrap: boolean
  onAuthed: () => void
}) {
  const [step, setStep] = useState<Step>(needsBootstrap ? 'bootstrap' : 'hubid')
  const [legacyEnabled, setLegacyEnabled] = useState(false)
  // Access-токен HUB ID, который ждёт привязки к суперадмину (после старого входа).
  const pendingHubId = useRef<string | null>(null)

  useEffect(() => {
    let alive = true
    saApi
      .get<HubIdOwnerStatus>('/auth/hub-id/status')
      .then((status) => {
        if (!alive) return
        setLegacyEnabled(status.legacyEnabled)
        // HUB ID не настроен на сервере — остаётся только старый вход.
        if (!status.available && !needsBootstrap) setStep('legacy')
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [needsBootstrap])

  async function enterWithHubId(session: HubIdSession) {
    try {
      const res = await saApi.post<{ token: string }>('/auth/hub-id', { accessToken: session.accessToken })
      setSaToken(res.token)
      onAuthed()
    } catch (e) {
      const data = e instanceof SaApiError ? e.data : undefined
      if (data?.['code'] === 'not_owner' && data['canBind'] === true) {
        pendingHubId.current = session.accessToken
        setStep('bind')
        return
      }
      throw e
    }
  }

  // Старый вход прошёл: если ждёт HUB ID — привязываем его и входим уже по нему.
  async function afterLegacy() {
    const accessToken = pendingHubId.current
    if (!accessToken) {
      onAuthed()
      return
    }
    const res = await saApi.post<{ token: string }>('/auth/hub-id/bind', { accessToken })
    pendingHubId.current = null
    setSaToken(res.token)
    onAuthed()
  }

  return (
    <AuthLayout>
      {step === 'hubid' && (
        <HubIdForm onSession={enterWithHubId} onLegacy={legacyEnabled ? () => setStep('legacy') : undefined} />
      )}
      {step === 'bind' && (
        <>
          <BindNotice />
          <PasswordForm onAuthed={afterLegacy} onNeedRegister={() => setStep('passkey-register')} />
        </>
      )}
      {step === 'legacy' && (
        <PasswordForm onAuthed={afterLegacy} onNeedRegister={() => setStep('passkey-register')} />
      )}
      {step === 'bootstrap' && <BootstrapForm onNext={() => setStep('passkey-register')} />}
      {step === 'passkey-register' && <PasskeyRegisterStep onDone={() => void afterLegacy()} />}
    </AuthLayout>
  )
}

// ─── HUB ID: номер и пароль, ключ доступа, Telegram ───────────────────────────

function HubIdForm({ onSession, onLegacy }: { onSession: (session: HubIdSession) => Promise<void>; onLegacy?: () => void }) {
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [loading, setLoading] = useState<'password' | 'passkey' | null>(null)
  const [error, setError] = useState('')
  const phoneRef = useRef<HTMLInputElement>(null)

  async function finish(session: HubIdSession) {
    try {
      await onSession(session)
    } catch (e) {
      setError(hubIdErrorText(e, 'Не удалось войти в панель'))
    }
  }

  const telegram = useHubIdTelegram('web', DEVICE_NAME, (session) => void finish(session))

  useEffect(() => {
    phoneRef.current?.focus()
  }, [])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!phone || !password) return
    setLoading('password')
    setError('')
    try {
      await finish(await hubIdApi.login(phone, password, 'web', DEVICE_NAME))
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
      await finish(await hubIdApi.passkey('web', DEVICE_NAME))
    } catch (err) {
      if (!isPasskeyCancel(err)) setError(hubIdErrorText(err))
    } finally {
      setLoading(null)
    }
  }

  const shownError = error || telegram.error

  return (
    <FormShell icon="badge" title="Вход через HUB ID" subtitle="Номер телефона и пароль HUB ID, ключ доступа или Telegram">
      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <SaField label="Телефон">
          <SaInput
            ref={phoneRef}
            type="tel"
            inputMode="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            autoComplete="username"
            placeholder="+7 900 000-00-00"
          />
        </SaField>
        <SaField label="Пароль">
          <div style={{ position: 'relative' }}>
            <SaInput
              type={show ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              placeholder="Пароль HUB ID"
              style={{ paddingRight: 46 }}
            />
            <PwToggle show={show} onToggle={() => setShow((v) => !v)} />
          </div>
        </SaField>
        {shownError && <SaErrorBanner message={shownError} />}
        <SaPrimaryButton type="submit" loading={loading === 'password'} disabled={!phone || !password || loading !== null} style={{ background: NEON, boxShadow: '0 0 22px rgba(118,69,243,0.5)' }}>
          {loading === 'password' ? 'Вход…' : 'Войти'}
        </SaPrimaryButton>
      </form>

      <Divider />

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <NeonOutlineButton icon="fingerprint" onClick={passkey} disabled={loading !== null}>
          {loading === 'passkey' ? 'Ждём ключ…' : 'Войти с ключом доступа'}
        </NeonOutlineButton>
        {telegram.botUrl ? (
          <div style={{ textAlign: 'center', fontSize: 13, color: 'rgba(255,255,255,0.55)', lineHeight: 1.5 }}>
            Подтвердите вход в боте.{' '}
            <a href={telegram.botUrl} target="_blank" rel="noreferrer" style={{ color: '#d946ef' }}>
              Открыть бота
            </a>
            {' · '}
            <button type="button" onClick={telegram.cancel} style={linkButton}>
              Отмена
            </button>
          </div>
        ) : (
          <NeonOutlineButton icon="send" onClick={() => void telegram.start()} disabled={loading !== null || telegram.loading}>
            Войти через Telegram
          </NeonOutlineButton>
        )}
      </div>

      <div style={{ marginTop: 18, display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 12 }}>
        <a href={HUB_ID_PAGE_URL} target="_blank" rel="noreferrer" style={{ color: 'rgba(255,255,255,0.45)' }}>
          Регистрация и сброс пароля
        </a>
        {onLegacy && (
          <button type="button" onClick={onLegacy} style={linkButton}>
            Старый вход
          </button>
        )}
      </div>
    </FormShell>
  )
}

function BindNotice() {
  return (
    <div
      style={{
        marginBottom: 18,
        padding: '12px 14px',
        borderRadius: 14,
        fontSize: 13,
        lineHeight: 1.5,
        color: 'rgba(255,255,255,0.75)',
        background: 'rgba(217,70,239,0.08)',
        border: '1px solid rgba(217,70,239,0.3)',
      }}
    >
      Этот HUB ID ещё не привязан к панели. Подтвердите один раз старым входом — после этого он выключится и
      входить можно будет только через HUB ID.
    </div>
  )
}

const linkButton: React.CSSProperties = {
  background: 'none',
  border: 'none',
  padding: 0,
  cursor: 'pointer',
  color: 'rgba(255,255,255,0.45)',
  fontSize: 'inherit',
  textDecoration: 'underline',
}

function Divider() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '18px 0', color: 'rgba(255,255,255,0.3)', fontSize: 12 }}>
      <div style={{ flex: 1, height: 1, background: 'rgba(255,255,255,0.08)' }} />
      или
      <div style={{ flex: 1, height: 1, background: 'rgba(255,255,255,0.08)' }} />
    </div>
  )
}

function NeonOutlineButton({
  icon,
  children,
  onClick,
  disabled,
}: {
  icon: string
  children: React.ReactNode
  onClick: () => void
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      style={{
        width: '100%',
        padding: '12px',
        borderRadius: 14,
        border: '1px solid rgba(217,70,239,0.45)',
        background: 'rgba(118,69,243,0.08)',
        color: 'rgba(255,255,255,0.9)',
        fontWeight: 600,
        fontSize: 14,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 10,
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.5 : 1,
        boxShadow: '0 0 14px rgba(217,70,239,0.15)',
      }}
    >
      <Icon name={icon} size={18} color="#d946ef" />
      {children}
    </button>
  )
}

// ─── Шаг 1а: создание суперадмина (bootstrap) ─────────────────────────────────

function BootstrapForm({ onNext }: { onNext: () => void }) {
  const [login, setLogin] = useState('superadmin')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (password.length < 8) {
      setError('Пароль не короче 8 символов')
      return
    }
    setLoading(true)
    setError('')
    try {
      // POST /auth/bootstrap → { token, needsPasskey:true }. Сохраняем короткий
      // токен — он нужен для следующего шага (регистрация пасскея).
      const res = await saApi.post<BootstrapResult>('/auth/bootstrap', { login, password })
      setSaToken(res.token)
      onNext()
    } catch (e) {
      setError(e instanceof SaApiError ? e.message : 'Не удалось создать суперадмина')
    } finally {
      setLoading(false)
    }
  }

  return (
    <FormShell
      icon="person"
      title="Создать суперадмина"
      subtitle="Платформа ещё не настроена. Задайте логин и пароль первого суперадмина."
    >
      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <SaField label="Логин">
          <SaInput value={login} onChange={(e) => setLogin(e.target.value)} autoComplete="username" placeholder="superadmin" />
        </SaField>
        <SaField label="Пароль" hint="Минимум 8 символов">
          <div style={{ position: 'relative' }}>
            <SaInput
              type={show ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              placeholder="Новый пароль"
              style={{ paddingRight: 46 }}
            />
            <PwToggle show={show} onToggle={() => setShow((v) => !v)} />
          </div>
        </SaField>
        {error && <SaErrorBanner message={error} />}
        <SaPrimaryButton type="submit" loading={loading} disabled={!login || !password}>
          {loading ? 'Создание…' : 'Создать и продолжить'}
        </SaPrimaryButton>
      </form>
    </FormShell>
  )
}

// ─── Шаг 1б: вход по логину+паролю ────────────────────────────────────────────

function PasswordForm({ onAuthed, onNeedRegister }: { onAuthed: () => void | Promise<void>; onNeedRegister: () => void }) {
  const [login, setLogin] = useState('superadmin')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const loginRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    loginRef.current?.focus()
  }, [])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!login || !password) return
    setLoading(true)
    setError('')
    try {
      // Ответ — один из двух вариантов:
      const res = await saApi.post<LoginPasswordResult>('/auth/login/password', { login, password })

      if (res.token && !res.challengeId) {
        // Пароль верный, пасскеев ещё нет → сохраняем короткий токен и идём
        // регистрировать пасскей (обязательный второй фактор).
        setSaToken(res.token)
        onNeedRegister()
        return
      }

      if (res.challengeId && res.options) {
        // Есть пасскеи → второй фактор. Запускаем церемонию аутентификации,
        // тело verify = { challengeId, response: <результат церемонии> }.
        const response = await startAuthentication({ optionsJSON: res.options })
        const verified = await saApi.post<LoginPasskeyVerifyResult>('/auth/login/passkey/verify', {
          challengeId: res.challengeId,
          response,
        })
        setSaToken(verified.token)
        await onAuthed()
        return
      }

      setError('Неожиданный ответ сервера')
    } catch (e: unknown) {
      const name = (e as { name?: string } | undefined)?.name
      if (name === 'NotAllowedError' || name === 'AbortError') {
        // Пользователь отменил системный диалог пасскея — тихо выходим.
        setError('')
      } else {
        setError(e instanceof SaApiError ? e.message : 'Неверный логин или пароль')
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <FormShell icon="lock" title="Старый вход" subtitle="Логин, пароль и passkey суперадмина">
      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <SaField label="Логин">
          <SaInput ref={loginRef} value={login} onChange={(e) => setLogin(e.target.value)} autoComplete="username" placeholder="superadmin" />
        </SaField>
        <SaField label="Пароль">
          <div style={{ position: 'relative' }}>
            <SaInput
              type={show ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              placeholder="Ваш пароль"
              style={{ paddingRight: 46 }}
            />
            <PwToggle show={show} onToggle={() => setShow((v) => !v)} />
          </div>
        </SaField>
        {error && <SaErrorBanner message={error} />}
        <SaPrimaryButton type="submit" loading={loading} disabled={!login || !password}>
          {loading ? 'Вход…' : 'Войти'}
        </SaPrimaryButton>
      </form>
    </FormShell>
  )
}

// ─── Шаг 2: регистрация пасскея (есть короткий saToken) ───────────────────────

function PasskeyRegisterStep({ onDone }: { onDone: () => void }) {
  const [loading, setLoading] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')

  async function register() {
    setLoading(true)
    setError('')
    try {
      // saToken уже в localStorage — saApi подставит Authorization сам.
      const options = await saApi.post<PublicKeyCredentialCreationOptionsJSON>('/auth/passkey/register/options', {})
      const attResp = await startRegistration({ optionsJSON: options })
      // ВАЖНО: тело verify = результат startRegistration() ЦЕЛИКОМ.
      await saApi.post<PasskeyRegisterVerifyResult>('/auth/passkey/register/verify', attResp)
      setDone(true)
      setTimeout(onDone, 1000)
    } catch (e: unknown) {
      const name = (e as { name?: string } | undefined)?.name
      if (name === 'NotAllowedError' || name === 'AbortError') {
        // Отмена системного диалога — остаёмся на шаге, даём повторить.
        setLoading(false)
        return
      }
      setError(e instanceof SaApiError ? e.message : 'Не удалось зарегистрировать Passkey')
      setLoading(false)
    }
  }

  return (
    <FormShell
      icon="fingerprint"
      title="Регистрация Passkey"
      subtitle="Привяжите Face ID / Touch ID или ключ безопасности — это обязательный второй фактор для входа."
    >
      {done ? (
        <div style={{ textAlign: 'center', padding: '12px 0' }}>
          <div
            style={{
              width: 64,
              height: 64,
              borderRadius: '50%',
              margin: '0 auto 12px',
              background: 'rgba(52,211,153,0.15)',
              border: '2px solid #34D399',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="check_circle" size={34} color="#34D399" />
          </div>
          <p style={{ fontSize: 16, fontWeight: 700, color: '#34D399', margin: 0 }}>Passkey зарегистрирован!</p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ textAlign: 'center', padding: '4px 0' }}>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 88,
                height: 88,
                borderRadius: 24,
                background: 'linear-gradient(135deg, rgba(139,92,246,0.15), rgba(76,215,246,0.1))',
                border: '1px solid rgba(139,92,246,0.25)',
              }}
            >
              <Icon name="fingerprint" size={44} color="#A78BFA" />
            </div>
          </div>
          {error && <SaErrorBanner message={error} />}
          <SaPrimaryButton onClick={register} loading={loading} icon="fingerprint">
            {loading ? 'Регистрация…' : 'Зарегистрировать Passkey'}
          </SaPrimaryButton>
        </div>
      )}
    </FormShell>
  )
}

// ─── Обёртки/хелперы вида ──────────────────────────────────────────────────────

function PwToggle({ show, onToggle }: { show: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={show ? 'Скрыть пароль' : 'Показать пароль'}
      style={{
        position: 'absolute',
        right: 12,
        top: '50%',
        transform: 'translateY(-50%)',
        background: 'none',
        border: 'none',
        cursor: 'pointer',
        color: 'rgba(255,255,255,0.3)',
        padding: 4,
      }}
    >
      <Icon name={show ? 'visibility_off' : 'visibility'} size={18} />
    </button>
  )
}

function FormShell({
  icon,
  title,
  subtitle,
  children,
}: {
  icon: string
  title: string
  subtitle: string
  children: React.ReactNode
}) {
  return (
    <div>
      <div style={{ textAlign: 'center', marginBottom: 24 }}>
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 52,
            height: 52,
            borderRadius: 14,
            marginBottom: 14,
            background: 'linear-gradient(135deg, rgba(139,92,246,0.2), rgba(76,215,246,0.1))',
            border: '1px solid rgba(139,92,246,0.3)',
          }}
        >
          <Icon name={icon} size={26} color="#A78BFA" />
        </div>
        <h2 style={{ fontSize: 20, fontWeight: 800, color: 'rgba(255,255,255,0.95)', margin: '0 0 6px' }}>{title}</h2>
        <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.4)', margin: 0, lineHeight: 1.5 }}>{subtitle}</p>
      </div>
      {children}
    </div>
  )
}

// Полноэкранная обёртка экрана входа (фикс-фон, центрирование) — как LoginLayout.
function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        minHeight: '100dvh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'radial-gradient(ellipse 80% 60% at 50% -10%, rgba(217,70,239,0.16) 0%, transparent 70%), #09080d',
        padding: '20px 16px',
      }}
    >
      <div style={{ position: 'fixed', inset: 0, pointerEvents: 'none', overflow: 'hidden' }}>
        <div style={{ position: 'absolute', top: '-10%', left: '20%', width: 400, height: 400, borderRadius: '50%', background: 'rgba(139,92,246,0.08)', filter: 'blur(80px)' }} />
        <div style={{ position: 'absolute', bottom: '10%', right: '15%', width: 350, height: 350, borderRadius: '50%', background: 'rgba(76,215,246,0.06)', filter: 'blur(80px)' }} />
      </div>

      <div style={{ width: '100%', maxWidth: 420, position: 'relative', zIndex: 1 }}>
        <div style={{ textAlign: 'center', marginBottom: 28 }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- статичный логотип, оптимизация не нужна */}
          <img
            src="/brand/mafhub-logo.png"
            alt="MafHUB"
            width={72}
            height={72}
            style={{ display: 'block', margin: '0 auto 12px', borderRadius: 18, filter: 'drop-shadow(0 0 24px rgba(217,70,239,0.55))' }}
          />
          <h1
            style={{
              fontSize: 22,
              fontWeight: 900,
              margin: '0 0 4px',
              background: NEON,
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
            }}
          >
            MafHUB
          </h1>
          <p style={{ fontSize: 12, color: 'rgba(255,255,255,0.4)', margin: 0 }}>Панель владельца</p>
        </div>

        <div
          style={{
            background: 'rgba(255,255,255,0.04)',
            border: '1px solid rgba(255,255,255,0.08)',
            borderRadius: 28,
            padding: '32px 28px',
            backdropFilter: 'blur(20px)',
            WebkitBackdropFilter: 'blur(20px)',
            boxShadow: '0 24px 64px rgba(0,0,0,0.5)',
          }}
        >
          {children}
        </div>
      </div>
    </div>
  )
}
