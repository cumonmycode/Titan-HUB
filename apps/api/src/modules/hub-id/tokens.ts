import { createHash, randomBytes } from 'node:crypto'
import { signScopedJwt, verifyScopedJwt } from '@titan/auth'
import { CONTOURS, isAppKey, isContour, type AppKey, type Contour } from './catalog.js'
import { ACCESS_TOKEN_TTL_SEC, JWT_ISSUER, jwtAudience, type HubIdConfig } from './config.js'

// Токены HUB ID: короткий access-JWT (свой ключ, issuer «hub-id», audience — контур)
// и длинный refresh — случайная строка, в БД хранится только её SHA-256.
// Токен контура MafBoard не проходит в контуре MafHUB и наоборот (разные audience).

const SCOPE = 'hub-id'

export interface AccessClaims {
  accountId: string
  sessionId: string
  contour: Contour
  app: AppKey
}

export async function issueAccessToken(
  claims: AccessClaims,
  config: Pick<HubIdConfig, 'jwtSecret'>,
  now: Date,
): Promise<{ token: string; expiresAt: Date }> {
  const token = await signScopedJwt(
    { sub: claims.accountId, sid: claims.sessionId, app: claims.app, scope: SCOPE },
    `${ACCESS_TOKEN_TTL_SEC}s`,
    { secret: config.jwtSecret, issuer: JWT_ISSUER, audience: jwtAudience(claims.contour) },
  )
  return { token, expiresAt: new Date(now.getTime() + ACCESS_TOKEN_TTL_SEC * 1000) }
}

/** Владелец действующего access-токена любого контура или null. */
export async function verifyAccessToken(token: string, config: Pick<HubIdConfig, 'jwtSecret'>): Promise<AccessClaims | null> {
  for (const contour of CONTOURS) {
    try {
      const claims = await verifyScopedJwt(token, { secret: config.jwtSecret, issuer: JWT_ISSUER, audience: jwtAudience(contour) })
      const { sub, sid, app } = claims
      if (claims['scope'] !== SCOPE || typeof sub !== 'string' || typeof sid !== 'string') return null
      if (typeof app !== 'string' || !isAppKey(app) || !isContour(contour)) return null
      return { accountId: sub, sessionId: sid, contour, app }
    } catch {
      // Не этот контур (или токен плохой) — пробуем следующий.
    }
  }
  return null
}

/** Случайный секрет: refresh-токен, секрет ожидания билета. */
export function newSecret(bytes = 32): string {
  return randomBytes(bytes).toString('base64url')
}

/** Код для ссылки t.me/<бот>?start=hid_<код>: 24 символа base64url (лимит payload — 64). */
export function newTicketCode(): string {
  return randomBytes(18).toString('base64url')
}

export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}
