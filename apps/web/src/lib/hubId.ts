// ─── HUB ID в браузере: вход по номеру и паролю, ключу доступа или через Telegram ───
//
// Ручки — /api/hub-id/v1 (контур mafhub: HUB, приложения клубов, панель владельца).
// Результат входа — сессия HUB ID; её access-токен вызывающий меняет на свой токен
// (панель владельца — /api/superadmin/auth/hub-id, HUB клуба — /api/auth/hub-id/exchange).
import { useCallback, useEffect, useRef, useState } from 'react'
import { startAuthentication, type PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/browser'

const API_ROOT = process.env.NEXT_PUBLIC_API_URL ?? '/api'
const HUB_ID_URL = `${API_ROOT}/hub-id/v1`
const POLL_EVERY_MS = 2000

/** Страница регистрации и восстановления пароля HUB ID. */
export const HUB_ID_PAGE_URL = `${API_ROOT}/hub-id/?contour=mafhub`

export type HubIdApp = 'web' | 'hub' | 'club_app'

export interface HubIdSession {
  sessionId: string
  accessToken: string
  refreshToken: string
  account: { id: string; phone: string; displayName: string | null }
}

export class HubIdApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message)
    this.name = 'HubIdApiError'
  }
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${HUB_ID_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>
  if (!res.ok) {
    const message = typeof json['message'] === 'string' ? json['message'] : 'HUB ID сейчас недоступен'
    throw new HubIdApiError(res.status, String(json['error'] ?? 'error'), message)
  }
  return json as T
}

interface StartedTicket {
  ticketId: string
  pollSecret: string
  botUrl: string
}

type PollResult =
  | { status: 'pending' | 'rejected' | 'expired' | 'claimed' }
  | { status: 'confirmed'; kind: 'register' | 'telegram'; session: HubIdSession }

export const hubIdApi = {
  login: (phone: string, password: string, app: HubIdApp, deviceName: string) =>
    post<HubIdSession>('/login', { phone, password, contour: 'mafhub', app, deviceName }),

  async passkey(app: HubIdApp, deviceName: string): Promise<HubIdSession> {
    const { challengeId, options } = await post<{ challengeId: string; options: PublicKeyCredentialRequestOptionsJSON }>(
      '/passkeys/login/options',
      { contour: 'mafhub' },
    )
    const response = await startAuthentication({ optionsJSON: options })
    return post<HubIdSession>('/passkeys/login/verify', { challengeId, response, contour: 'mafhub', app, deviceName })
  },

  telegramStart: (app: HubIdApp, deviceName: string) => post<StartedTicket>('/telegram/start', { contour: 'mafhub', app, deviceName }),

  poll: (ticketId: string, secret: string) => post<PollResult>('/tickets/poll', { ticketId, secret }),
}

/** Пользователь закрыл системное окно ключа доступа — это не ошибка. */
export function isPasskeyCancel(error: unknown): boolean {
  const name = (error as { name?: string } | undefined)?.name
  return name === 'NotAllowedError' || name === 'AbortError'
}

export function hubIdErrorText(error: unknown, fallback = 'Не удалось войти'): string {
  return error instanceof HubIdApiError || error instanceof Error ? error.message || fallback : fallback
}

/**
 * Вход через Telegram: билет, ссылка на бота и ожидание подтверждения.
 * `start()` открывает бота, по подтверждении вызывается onSession.
 */
export function useHubIdTelegram(app: HubIdApp, deviceName: string, onSession: (session: HubIdSession) => void) {
  const [botUrl, setBotUrl] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)
  const done = useRef(onSession)
  done.current = onSession

  const stop = useCallback(() => {
    if (timer.current) clearInterval(timer.current)
    timer.current = null
  }, [])

  useEffect(() => stop, [stop])

  const start = useCallback(async () => {
    stop()
    setError('')
    setLoading(true)
    try {
      const ticket = await hubIdApi.telegramStart(app, deviceName)
      setBotUrl(ticket.botUrl)
      window.open(ticket.botUrl, '_blank', 'noopener')
      timer.current = setInterval(async () => {
        try {
          const result = await hubIdApi.poll(ticket.ticketId, ticket.pollSecret)
          if (result.status === 'pending') return
          stop()
          setBotUrl(null)
          if (result.status === 'confirmed') done.current(result.session)
          else setError(result.status === 'rejected' ? 'Вход отклонён в Telegram' : 'Ссылка устарела — начните заново')
        } catch (e) {
          stop()
          setBotUrl(null)
          setError(hubIdErrorText(e))
        }
      }, POLL_EVERY_MS)
    } catch (e) {
      setError(hubIdErrorText(e))
    } finally {
      setLoading(false)
    }
  }, [app, deviceName, stop])

  const cancel = useCallback(() => {
    stop()
    setBotUrl(null)
  }, [stop])

  return { start, cancel, botUrl, error, loading }
}
