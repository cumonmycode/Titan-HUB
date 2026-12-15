import type { Contour } from './catalog.js'

// ─────────────────────────────────────────────────────────────────────────────
// Настройки HUB ID. Читаются лениво: без CONTROL_DATABASE_URL или HUB_ID_JWT_SECRET
// модуль выключен (ручки → 503), остальной API работает как раньше.
//
// У каждого контура свои: домен passkey (rpId), адреса страниц (origins) и бот, в котором
// человек подтверждает номер. Пароль и запись о человеке — общие.
// ─────────────────────────────────────────────────────────────────────────────

export interface ContourConfig {
  /** Домен passkey: mafhub.pro или mafboard.com. */
  rpId: string
  rpName: string
  /** Адреса страниц и приложений, которым разрешено подтверждать passkey. */
  origins: string[]
  /** Бот подтверждения без «@». null — регистрация и вход через Telegram в контуре выключены. */
  botUsername: string | null
}

export interface HubIdConfig {
  controlDatabaseUrl: string
  jwtSecret: Uint8Array
  contours: Record<Contour, ContourConfig>
}

export type HubIdConfigResult = { ok: true; config: HubIdConfig } | { ok: false; error: string }

export const JWT_ISSUER = 'hub-id'
export const jwtAudience = (contour: Contour): string => `hub-id:${contour}`
export const ACCESS_TOKEN_TTL_SEC = 60 * 60
export const REFRESH_TOKEN_TTL_DAYS = 90
export const TICKET_TTL_MIN = 15
export const PASSKEY_CHALLENGE_TTL_SEC = 5 * 60
export const PASSWORD_MIN_LENGTH = 8
export const PASSWORD_MAX_LENGTH = 128

const MIN_SECRET_LENGTH = 32

function list(value: string | undefined, fallback: string[]): string[] {
  const items = (value ?? '').split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean)
  return items.length ? items : fallback
}

const bot = (value: string | undefined): string | null => value?.trim().replace(/^@/, '') || null

export function readHubIdConfig(env: NodeJS.ProcessEnv = process.env): HubIdConfigResult {
  const controlDatabaseUrl = env['CONTROL_DATABASE_URL']?.trim()
  if (!controlDatabaseUrl) return { ok: false, error: 'CONTROL_DATABASE_URL не задан' }
  const secret = env['HUB_ID_JWT_SECRET'] ?? ''
  if (secret.length < MIN_SECRET_LENGTH) {
    return { ok: false, error: `HUB_ID_JWT_SECRET должен быть не короче ${MIN_SECRET_LENGTH} символов` }
  }
  // Общий ключ стёр бы границу: verifyToken HUB не проверяет issuer/audience.
  if (secret === env['JWT_SECRET'] || secret === env['MAFBOARD_JWT_SECRET']) {
    return { ok: false, error: 'HUB_ID_JWT_SECRET должен отличаться от JWT_SECRET и MAFBOARD_JWT_SECRET' }
  }
  return {
    ok: true,
    config: {
      controlDatabaseUrl,
      jwtSecret: new TextEncoder().encode(secret),
      contours: {
        mafhub: {
          rpId: env['HUB_ID_MAFHUB_RP_ID']?.trim() || 'mafhub.pro',
          rpName: 'HUB ID',
          origins: list(env['HUB_ID_MAFHUB_ORIGINS'], ['https://mafhub.pro', 'https://*.mafhub.pro']),
          botUsername: bot(env['HUB_ID_MAFHUB_BOT']) ?? 'tigran_ai_bot',
        },
        mafboard: {
          rpId: env['HUB_ID_MAFBOARD_RP_ID']?.trim() || 'mafboard.com',
          rpName: 'MafBoard',
          origins: list(env['HUB_ID_MAFBOARD_ORIGINS'], ['https://mafboard.com', 'https://*.mafboard.com']),
          botUsername: bot(env['HUB_ID_MAFBOARD_BOT']) ?? bot(env['MAFBOARD_BOT_USERNAME']),
        },
      },
    },
  }
}
