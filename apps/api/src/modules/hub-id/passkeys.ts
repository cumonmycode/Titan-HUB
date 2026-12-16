import { randomUUID } from 'node:crypto'
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server'
import type { AuthenticatorTransportFuture } from '@simplewebauthn/server'
import { isoBase64URL, isoUint8Array } from '@simplewebauthn/server/helpers'
import type { AppKey, Contour } from './catalog.js'
import { PASSKEY_CHALLENGE_TTL_SEC, type HubIdConfig } from './config.js'
import type { Account, HubIdRepo, StoredPasskey } from './repo.js'
import { HubIdError, type IssuedSession, type HubIdService } from './service.js'

// ─────────────────────────────────────────────────────────────────────────────
// Passkey HUB ID — один ключ на оба контура (решение владельца 2026-12-15). Домен ключа
// (rpId) — mafhub.pro; mafboard.com подключён связанным доменом (WebAuthn Related Origin
// Requests: https://mafhub.pro/.well-known/webauthn), приложения — через
// webcredentials:mafhub.pro и assetlinks.json. Вход — без номера: устройство само
// предлагает ключи (discoverable credentials). Challenge одноразовый, живёт 5 минут.
// Старые ключи mafboard.com (до общего ключа) входить не дают: просим создать новый.
// ─────────────────────────────────────────────────────────────────────────────

/** Одноразовое хранилище challenge: прод — Redis, тесты — память. */
export interface ChallengeStore {
  put(key: string, value: string, ttlSec: number): Promise<void>
  /** Прочитать и сразу удалить. */
  take(key: string): Promise<string | null>
}

/** Библиотека WebAuthn — подменяется в тестах (настоящий ключ в тесте не сделать). */
export interface WebAuthn {
  generateRegistrationOptions: typeof generateRegistrationOptions
  verifyRegistrationResponse: typeof verifyRegistrationResponse
  generateAuthenticationOptions: typeof generateAuthenticationOptions
  verifyAuthenticationResponse: typeof verifyAuthenticationResponse
}

export const simpleWebAuthn: WebAuthn = {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
}

const NOT_HUB_ID_KEY = 'Этот ключ не от HUB ID. Войдите по паролю или через Telegram — и создайте Passkey в профиле'

const regKey = (accountId: string) => `hid:pk:reg:${accountId}`
const authKey = (challengeId: string) => `hid:pk:auth:${challengeId}`

/**
 * Адреса, с которых принимаем ключ. В настройках можно указать «https://*.mafhub.pro» —
 * тогда подходит любой поддомен (панель admin.mafhub.pro, HUB клубов). Подпись WebAuthn
 * всё равно сверяет адрес из ответа браузера, а rpId (mafhub.pro) не даст чужому домену.
 */
export function expectedOrigins(response: unknown, origins: string[]): string[] {
  const exact = origins.filter((o) => !o.includes('*'))
  const wildcards = origins.filter((o) => o.includes('*'))
  if (!wildcards.length) return exact
  let origin = ''
  try {
    const clientData = (response as { response?: { clientDataJSON?: unknown } } | null)?.response?.clientDataJSON
    if (typeof clientData === 'string') origin = String(JSON.parse(Buffer.from(clientData, 'base64url').toString('utf8'))['origin'] ?? '')
  } catch {
    return exact
  }
  const matches = wildcards.some((pattern) => {
    const [scheme, host] = pattern.split('://*.')
    if (!scheme || !host) return false
    return origin.startsWith(`${scheme}://`) && origin.endsWith(`.${host}`) && /^[a-z0-9.-]+$/i.test(origin.slice(scheme.length + 3))
  })
  return matches ? [...exact, origin] : exact
}

export class HubIdPasskeys {
  constructor(
    private readonly service: HubIdService,
    private readonly repo: HubIdRepo,
    private readonly config: HubIdConfig,
    private readonly challenges: ChallengeStore,
    private readonly now: () => Date,
    private readonly webauthn: WebAuthn = simpleWebAuthn,
  ) {}

  async registrationOptions(account: Account) {
    const rp = this.config.passkey
    // Старые ключи mafboard.com в исключения не идут: у них другой домен, браузер их не узнает.
    const existing = (await this.repo.passkeysFor(account.id)).filter((p) => p.rpId === rp.rpId)
    const options = await this.webauthn.generateRegistrationOptions({
      rpName: rp.rpName,
      rpID: rp.rpId,
      userID: isoUint8Array.fromUTF8String(account.id),
      userName: account.phone,
      userDisplayName: account.displayName ?? account.phone,
      attestationType: 'none',
      excludeCredentials: existing.map((p) => ({ id: p.credentialId, transports: p.transports as AuthenticatorTransportFuture[] })),
      authenticatorSelection: { residentKey: 'required', userVerification: 'preferred' },
    })
    await this.challenges.put(regKey(account.id), options.challenge, PASSKEY_CHALLENGE_TTL_SEC)
    return options
  }

  async verifyRegistration(account: Account, contour: Contour, response: unknown, name: string) {
    const expectedChallenge = await this.challenges.take(regKey(account.id))
    if (!expectedChallenge) throw new HubIdError('ticket_expired', 'Время на добавление ключа вышло — попробуйте снова')
    const rp = this.config.passkey
    let verification: Awaited<ReturnType<WebAuthn['verifyRegistrationResponse']>>
    try {
      verification = await this.webauthn.verifyRegistrationResponse({
        response: response as Parameters<WebAuthn['verifyRegistrationResponse']>[0]['response'],
        expectedChallenge,
        expectedOrigin: expectedOrigins(response, rp.origins),
        expectedRPID: rp.rpId,
      })
    } catch {
      throw new HubIdError('invalid_credentials', 'Ключ не прошёл проверку')
    }
    if (!verification.verified || !verification.registrationInfo) {
      throw new HubIdError('invalid_credentials', 'Ключ не прошёл проверку')
    }
    const { credential } = verification.registrationInfo
    const now = this.now()
    const stored = await this.repo.addPasskey({
      accountId: account.id,
      contour,
      rpId: rp.rpId,
      credentialId: credential.id,
      publicKey: isoBase64URL.fromBuffer(credential.publicKey),
      counter: credential.counter,
      transports: (credential.transports as string[] | undefined) ?? [],
      name: name.trim().slice(0, 60) || 'Ключ доступа',
      createdAt: now,
    })
    await this.repo.audit({ accountId: account.id, actor: account.id, action: 'passkey_added', details: { contour } }, now)
    return { id: stored.id, name: stored.name }
  }

  /** Начало входа: challenge без номера, устройство само выберет ключ. Контур — куда выдать сессию. */
  async loginOptions(contour: Contour) {
    const rp = this.config.passkey
    const options = await this.webauthn.generateAuthenticationOptions({ rpID: rp.rpId, userVerification: 'preferred' })
    const challengeId = randomUUID()
    await this.challenges.put(authKey(challengeId), JSON.stringify({ challenge: options.challenge, contour }), PASSKEY_CHALLENGE_TTL_SEC)
    return { challengeId, options }
  }

  async verifyLogin(input: { challengeId: string; response: unknown; contour: Contour; app: AppKey; deviceName: string }): Promise<IssuedSession> {
    const raw = await this.challenges.take(authKey(input.challengeId))
    if (!raw) throw new HubIdError('ticket_expired', 'Время на вход вышло — попробуйте снова')
    const saved = JSON.parse(raw) as { challenge: string; contour: Contour }
    // Challenge одного контура не годится для входа в другой.
    if (saved.contour !== input.contour) throw new HubIdError('invalid_credentials', 'Ключ не подходит')

    const credentialId = (input.response as { id?: unknown } | null)?.id
    if (typeof credentialId !== 'string') throw new HubIdError('invalid_credentials', NOT_HUB_ID_KEY)
    const rp = this.config.passkey
    const passkey = (await this.repo.passkeyByCredentialId(credentialId)) ?? (await this.importOwnerPanelKey(credentialId, input.contour))
    if (!passkey) throw new HubIdError('invalid_credentials', NOT_HUB_ID_KEY)
    if (passkey.rpId !== rp.rpId) {
      throw new HubIdError('passkey_outdated', 'Этот ключ создан для mafboard.com и больше не подходит. Войдите по паролю или через Telegram и создайте ключ заново')
    }

    let verification: Awaited<ReturnType<WebAuthn['verifyAuthenticationResponse']>>
    try {
      verification = await this.webauthn.verifyAuthenticationResponse({
        response: input.response as Parameters<WebAuthn['verifyAuthenticationResponse']>[0]['response'],
        expectedChallenge: saved.challenge,
        expectedOrigin: expectedOrigins(input.response, rp.origins),
        expectedRPID: rp.rpId,
        credential: {
          id: passkey.credentialId,
          publicKey: isoBase64URL.toBuffer(passkey.publicKey),
          counter: passkey.counter,
          transports: passkey.transports as AuthenticatorTransportFuture[],
        },
      })
    } catch {
      throw new HubIdError('invalid_credentials', 'Ключ не прошёл проверку')
    }
    if (!verification.verified) throw new HubIdError('invalid_credentials', 'Ключ не прошёл проверку')
    // Ключ панели владельца подписал вход — теперь он и ключ HUB ID (дальше находится сразу).
    const storedId = passkey.id ?? (await this.adoptOwnerPanelKey(passkey, input.contour)).id

    const account = await this.repo.accountById(passkey.accountId)
    if (!account) throw new HubIdError('invalid_credentials', 'Ключ не найден — войдите по паролю')
    if (account.status === 'blocked') throw new HubIdError('blocked')
    if (account.status === 'pending' || account.status === 'unclaimed') throw new HubIdError('not_confirmed')
    await this.repo.touchPasskey(storedId, verification.authenticationInfo.newCounter, this.now())
    return this.service.issueSession(account, input.contour, input.app, input.deviceName, 'passkey')
  }

  /**
   * Ключ панели владельца (тот же домен mafhub.pro) — кандидат в ключи HUB ID. Без id: в HUB ID
   * он появится, только если подпись пройдёт проверку.
   */
  private async importOwnerPanelKey(credentialId: string, contour: Contour): Promise<(Omit<StoredPasskey, 'id'> & { id: string | null }) | null> {
    const legacy = await this.repo.ownerPanelPasskey(credentialId)
    if (!legacy) return null
    return { ...legacy, id: null, contour, rpId: this.config.passkey.rpId, name: 'Ключ панели владельца', createdAt: this.now(), lastUsedAt: null }
  }

  private async adoptOwnerPanelKey(candidate: Omit<StoredPasskey, 'id'>, contour: Contour): Promise<StoredPasskey> {
    const { lastUsedAt: _unused, ...fresh } = candidate
    const stored = await this.repo.addPasskey(fresh)
    await this.repo.audit({ accountId: stored.accountId, actor: stored.accountId, action: 'passkey_added', details: { contour, from: 'owner_panel' } }, this.now())
    return stored
  }

  async remove(account: Account, passkeyId: string): Promise<void> {
    if (!(await this.repo.deletePasskey(account.id, passkeyId))) throw new HubIdError('not_found')
    await this.repo.audit({ accountId: account.id, actor: account.id, action: 'passkey_removed' }, this.now())
  }
}
