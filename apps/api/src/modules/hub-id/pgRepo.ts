import { sql, type Database } from '@titan/database'
import type { SQL } from 'drizzle-orm'
import type { ClubState } from './can.js'
import type { AppKey, ClubRole, Contour, EntitlementKind, PaymentMethod, Product } from './catalog.js'
import {
  PhoneTakenError,
  TelegramTakenError,
  type Account,
  type AccountPatch,
  type AccountStatus,
  type AuditEntry,
  type LinkKind,
  type PlatformOwner,
  type StoredLink,
  type LoginMethod,
  type Session,
  type StoredAuditEntry,
  type StoredEntitlement,
  type StoredHubAccess,
  type LegacyPasskey,
  type StoredPasskey,
  type Ticket,
  type TicketKind,
  type TicketPatch,
  type TicketStatus,
  type HubIdRepo,
} from './repo.js'

// Хранилище HUB ID в control-БД (raw SQL, как modules/mafboard/pgRepo.ts). Даты передаём
// строкой ISO с приведением ::timestamptz — объект Date postgres-js в шаблоне не сериализует.

type Row = Record<string, unknown>

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function rows(res: unknown): Row[] {
  return (Array.isArray(res) ? res : ((res as { rows?: Row[] }).rows ?? [])) as Row[]
}

const str = (v: unknown): string | null => (v == null ? null : String(v))
const num = (v: unknown): number | null => (v == null ? null : Number(v))
const date = (v: unknown): Date => (v instanceof Date ? v : new Date(String(v)))
const dateOrNull = (v: unknown): Date | null => (v == null ? null : date(v))
const iso = (d: Date): string => d.toISOString()
const isoOrNull = (d: Date | null | undefined): string | null => (d ? d.toISOString() : null)

/** Нарушение уникальности Postgres: имя ограничения подсказывает, что занято. */
function uniqueViolation(error: unknown): string | null {
  const e = error as { code?: string; constraint_name?: string; constraint?: string; cause?: unknown }
  const pg = (e.code === '23505' ? e : (e.cause as typeof e | undefined)) ?? null
  if (!pg || pg.code !== '23505') return null
  return String(pg.constraint_name ?? pg.constraint ?? '')
}

function rethrowTaken(error: unknown): never {
  const constraint = uniqueViolation(error)
  if (constraint?.includes('phone')) throw new PhoneTakenError()
  if (constraint?.includes('tg_id')) throw new TelegramTakenError()
  throw error
}

function toLink(r: Row): StoredLink {
  return {
    id: String(r['id']),
    accountId: String(r['account_id']),
    kind: String(r['kind']) as LinkKind,
    clubId: str(r['club_id']),
    externalId: String(r['external_id']),
    consentAt: date(r['consent_at']),
    createdAt: date(r['created_at']),
  }
}

function toOwner(r: Row): PlatformOwner {
  return {
    accountId: String(r['account_id']),
    superadminId: String(r['superadmin_id']),
    boundAt: date(r['bound_at']),
    lastLoginAt: dateOrNull(r['last_login_at']),
  }
}

function toAccount(r: Row): Account {
  return {
    id: String(r['id']),
    phone: String(r['phone']),
    phoneKey: String(r['phone_key']),
    displayName: str(r['display_name']),
    passwordHash: str(r['password_hash']),
    tgId: num(r['tg_id']),
    tgUsername: str(r['tg_username']),
    status: String(r['status']) as AccountStatus,
    phoneConfirmedAt: dateOrNull(r['phone_confirmed_at']),
    consentAt: dateOrNull(r['consent_at']),
    homeClubId: str(r['home_club_id']),
    createdAt: date(r['created_at']),
    updatedAt: date(r['updated_at']),
  }
}

function toSession(r: Row): Session {
  return {
    id: String(r['id']),
    accountId: String(r['account_id']),
    contour: String(r['contour']) as Contour,
    app: String(r['app']) as AppKey,
    deviceName: String(r['device_name'] ?? ''),
    method: String(r['method']) as LoginMethod,
    createdAt: date(r['created_at']),
    lastUsedAt: date(r['last_used_at']),
    expiresAt: date(r['expires_at']),
    revokedAt: dateOrNull(r['revoked_at']),
  }
}

function toTicket(r: Row): Ticket {
  return {
    id: String(r['id']),
    code: String(r['code']),
    pollHash: String(r['poll_hash']),
    kind: String(r['kind']) as TicketKind,
    contour: String(r['contour']) as Contour,
    app: String(r['app']) as AppKey,
    deviceName: String(r['device_name'] ?? ''),
    accountId: str(r['account_id']),
    status: String(r['status']) as TicketStatus,
    tgId: num(r['tg_id']),
    createdAt: date(r['created_at']),
    expiresAt: date(r['expires_at']),
    confirmedAt: dateOrNull(r['confirmed_at']),
    claimedAt: dateOrNull(r['claimed_at']),
  }
}

/** Панель владельца хранит способы связи JSON-массивом строкой. */
function parseTransports(raw: unknown): string[] {
  try {
    const list: unknown = JSON.parse(String(raw ?? '[]'))
    return Array.isArray(list) ? list.filter((t): t is string => typeof t === 'string') : []
  } catch {
    return []
  }
}

function toPasskey(r: Row): StoredPasskey {
  const transports = str(r['transports'])
  return {
    id: String(r['id']),
    accountId: String(r['account_id']),
    contour: String(r['contour']) as Contour,
    rpId: String(r['rp_id'] ?? ''),
    credentialId: String(r['credential_id']),
    publicKey: String(r['public_key']),
    counter: Number(r['counter'] ?? 0),
    transports: transports ? transports.split(',').filter(Boolean) : [],
    name: String(r['name'] ?? ''),
    createdAt: date(r['created_at']),
    lastUsedAt: dateOrNull(r['last_used_at']),
  }
}

function toHubAccess(r: Row): StoredHubAccess {
  return {
    id: String(r['id']),
    accountId: String(r['account_id']),
    clubId: String(r['club_id']),
    role: String(r['role']) as ClubRole,
    grantedBy: String(r['granted_by']),
    grantedAt: date(r['granted_at']),
    revokedAt: dateOrNull(r['revoked_at']),
  }
}

function toEntitlement(r: Row): StoredEntitlement {
  return {
    id: String(r['id']),
    accountId: String(r['account_id']),
    product: String(r['product']) as Product,
    feature: String(r['feature']),
    kind: String(r['kind']) as EntitlementKind,
    endsAt: dateOrNull(r['ends_at']),
    paymentMethod: String(r['payment_method']) as PaymentMethod,
    amount: num(r['amount']),
    note: str(r['note']),
    grantedBy: String(r['granted_by']),
    grantedAt: date(r['granted_at']),
    revokedAt: dateOrNull(r['revoked_at']),
    revokedBy: str(r['revoked_by']),
  }
}

/** Колонки аккаунта, которые можно менять через updateAccount. */
const ACCOUNT_COLUMNS: Record<keyof AccountPatch, string> = {
  displayName: 'display_name',
  passwordHash: 'password_hash',
  tgId: 'tg_id',
  tgUsername: 'tg_username',
  status: 'status',
  phoneConfirmedAt: 'phone_confirmed_at',
  consentAt: 'consent_at',
  homeClubId: 'home_club_id',
}

function sqlValue(value: unknown): unknown {
  return value instanceof Date ? value.toISOString() : value
}

export class PgHubIdRepo implements HubIdRepo {
  constructor(private readonly db: Database) {}

  private async all(query: SQL): Promise<Row[]> {
    return rows(await this.db.execute(query))
  }

  private async one(query: SQL): Promise<Row | null> {
    return (await this.all(query))[0] ?? null
  }

  async accountById(id: string): Promise<Account | null> {
    if (!UUID.test(id)) return null
    const r = await this.one(sql`SELECT * FROM hub_id_accounts WHERE id = ${id}::uuid`)
    return r ? toAccount(r) : null
  }

  async accountByPhoneKey(phoneKey: string): Promise<Account | null> {
    const r = await this.one(sql`SELECT * FROM hub_id_accounts WHERE phone_key = ${phoneKey}`)
    return r ? toAccount(r) : null
  }

  async accountByTgId(tgId: number): Promise<Account | null> {
    const r = await this.one(sql`SELECT * FROM hub_id_accounts WHERE tg_id = ${tgId}`)
    return r ? toAccount(r) : null
  }

  async createAccount(input: Parameters<HubIdRepo['createAccount']>[0]): Promise<Account> {
    try {
      const r = await this.one(sql`
        INSERT INTO hub_id_accounts
          (phone, phone_key, display_name, password_hash, status, tg_id, tg_username, phone_confirmed_at, consent_at, home_club_id, created_at, updated_at)
        VALUES (${input.phone}, ${input.phoneKey}, ${input.displayName}, ${input.passwordHash}, ${input.status},
                ${input.tgId ?? null}, ${input.tgUsername ?? null}, ${isoOrNull(input.phoneConfirmedAt)}::timestamptz,
                ${isoOrNull(input.consentAt)}::timestamptz, ${input.homeClubId ?? null}::uuid, ${iso(input.at)}::timestamptz, ${iso(input.at)}::timestamptz)
        RETURNING *
      `)
      if (!r) throw new Error('[hub-id] аккаунт не создан')
      return toAccount(r)
    } catch (error) {
      rethrowTaken(error)
    }
  }

  async updateAccount(id: string, patch: AccountPatch, at: Date): Promise<Account> {
    const sets = (Object.keys(patch) as (keyof AccountPatch)[])
      .filter((key) => patch[key] !== undefined)
      .map((key) => sql`${sql.raw(ACCOUNT_COLUMNS[key])} = ${sqlValue(patch[key])}`)
    sets.push(sql`updated_at = ${iso(at)}::timestamptz`)
    try {
      const r = await this.one(sql`
        UPDATE hub_id_accounts SET ${sql.join(sets, sql`, `)} WHERE id = ${id}::uuid RETURNING *
      `)
      if (!r) throw new Error('[hub-id] аккаунт не найден')
      return toAccount(r)
    } catch (error) {
      rethrowTaken(error)
    }
  }

  async searchAccounts(query: string, limit: number): Promise<Account[]> {
    const q = query.trim()
    if (!q) {
      return (await this.all(sql`SELECT * FROM hub_id_accounts ORDER BY created_at DESC LIMIT ${limit}`)).map(toAccount)
    }
    const digits = q.replace(/\D/g, '')
    const like = `%${q.replace(/^@/, '').replace(/[%_\\]/g, (m) => `\\${m}`)}%`
    return (
      await this.all(sql`
        SELECT * FROM hub_id_accounts
        WHERE display_name ILIKE ${like} OR tg_username ILIKE ${like}
           OR (${digits.length >= 3} AND phone_key LIKE ${`%${digits.slice(-10)}%`})
        ORDER BY created_at DESC
        LIMIT ${limit}
      `)
    ).map(toAccount)
  }

  async createTicket(input: Parameters<HubIdRepo['createTicket']>[0]): Promise<Ticket> {
    const r = await this.one(sql`
      INSERT INTO hub_id_tickets (code, poll_hash, kind, contour, app, device_name, account_id, created_at, expires_at)
      VALUES (${input.code}, ${input.pollHash}, ${input.kind}, ${input.contour}, ${input.app}, ${input.deviceName},
              ${input.accountId}::uuid, ${iso(input.createdAt)}::timestamptz, ${iso(input.expiresAt)}::timestamptz)
      RETURNING *
    `)
    if (!r) throw new Error('[hub-id] билет не создан')
    return toTicket(r)
  }

  async ticketById(id: string): Promise<Ticket | null> {
    if (!UUID.test(id)) return null
    const r = await this.one(sql`SELECT * FROM hub_id_tickets WHERE id = ${id}::uuid`)
    return r ? toTicket(r) : null
  }

  async ticketByCode(code: string): Promise<Ticket | null> {
    const r = await this.one(sql`SELECT * FROM hub_id_tickets WHERE code = ${code}`)
    return r ? toTicket(r) : null
  }

  async updateTicket(id: string, expected: TicketStatus, patch: TicketPatch): Promise<Ticket | null> {
    const r = await this.one(sql`
      UPDATE hub_id_tickets SET
        status       = COALESCE(${patch.status ?? null}, status),
        account_id   = COALESCE(${patch.accountId ?? null}::uuid, account_id),
        tg_id        = COALESCE(${patch.tgId ?? null}::bigint, tg_id),
        confirmed_at = COALESCE(${isoOrNull(patch.confirmedAt)}::timestamptz, confirmed_at),
        claimed_at   = COALESCE(${isoOrNull(patch.claimedAt)}::timestamptz, claimed_at)
      WHERE id = ${id}::uuid AND status = ${expected}
      RETURNING *
    `)
    return r ? toTicket(r) : null
  }

  async bindTicketTelegram(id: string, tgId: number): Promise<Ticket | null> {
    if (!UUID.test(id)) return null
    const r = await this.one(sql`
      UPDATE hub_id_tickets SET tg_id = ${tgId}::bigint
      WHERE id = ${id}::uuid AND status = 'pending' AND (tg_id IS NULL OR tg_id = ${tgId}::bigint)
      RETURNING *
    `)
    return r ? toTicket(r) : null
  }

  async pendingTicketForTelegram(tgId: number, contour: Contour, now: Date): Promise<Ticket | null> {
    const r = await this.one(sql`
      SELECT * FROM hub_id_tickets
      WHERE tg_id = ${tgId}::bigint AND contour = ${contour} AND status = 'pending' AND expires_at > ${iso(now)}::timestamptz
      ORDER BY created_at DESC LIMIT 1
    `)
    return r ? toTicket(r) : null
  }

  async createSession(input: Parameters<HubIdRepo['createSession']>[0]): Promise<Session> {
    const r = await this.one(sql`
      INSERT INTO hub_id_sessions (account_id, contour, app, device_name, method, refresh_hash, created_at, last_used_at, expires_at)
      VALUES (${input.accountId}::uuid, ${input.contour}, ${input.app}, ${input.deviceName}, ${input.method}, ${input.refreshHash},
              ${iso(input.createdAt)}::timestamptz, ${iso(input.createdAt)}::timestamptz, ${iso(input.expiresAt)}::timestamptz)
      RETURNING *
    `)
    if (!r) throw new Error('[hub-id] сессия не создана')
    return toSession(r)
  }

  async sessionById(id: string): Promise<Session | null> {
    if (!UUID.test(id)) return null
    const r = await this.one(sql`SELECT * FROM hub_id_sessions WHERE id = ${id}::uuid`)
    return r ? toSession(r) : null
  }

  async sessionByRefreshHash(hash: string): Promise<Session | null> {
    const r = await this.one(sql`SELECT * FROM hub_id_sessions WHERE refresh_hash = ${hash}`)
    return r ? toSession(r) : null
  }

  async rotateRefresh(sessionId: string, oldHash: string, newHash: string, at: Date, expiresAt: Date): Promise<boolean> {
    const r = await this.one(sql`
      UPDATE hub_id_sessions
      SET refresh_hash = ${newHash}, last_used_at = ${iso(at)}::timestamptz, expires_at = ${iso(expiresAt)}::timestamptz
      WHERE id = ${sessionId}::uuid AND refresh_hash = ${oldHash} AND revoked_at IS NULL
      RETURNING id
    `)
    return r !== null
  }

  async revokeSession(id: string, at: Date): Promise<void> {
    if (!UUID.test(id)) return
    await this.db.execute(sql`
      UPDATE hub_id_sessions SET revoked_at = ${iso(at)}::timestamptz WHERE id = ${id}::uuid AND revoked_at IS NULL
    `)
  }

  async revokeAllSessions(accountId: string, at: Date): Promise<number> {
    const result = await this.all(sql`
      UPDATE hub_id_sessions SET revoked_at = ${iso(at)}::timestamptz
      WHERE account_id = ${accountId}::uuid AND revoked_at IS NULL
      RETURNING id
    `)
    return result.length
  }

  async liveSessions(accountId: string, now: Date): Promise<Session[]> {
    return (
      await this.all(sql`
        SELECT * FROM hub_id_sessions
        WHERE account_id = ${accountId}::uuid AND revoked_at IS NULL AND expires_at > ${iso(now)}::timestamptz
        ORDER BY last_used_at DESC
      `)
    ).map(toSession)
  }

  async addPasskey(input: Parameters<HubIdRepo['addPasskey']>[0]): Promise<StoredPasskey> {
    const r = await this.one(sql`
      INSERT INTO hub_id_passkeys (account_id, contour, rp_id, credential_id, public_key, counter, transports, name, created_at)
      VALUES (${input.accountId}::uuid, ${input.contour}, ${input.rpId}, ${input.credentialId}, ${input.publicKey}, ${input.counter},
              ${input.transports.join(',')}, ${input.name}, ${iso(input.createdAt)}::timestamptz)
      RETURNING *
    `)
    if (!r) throw new Error('[hub-id] passkey не сохранён')
    return toPasskey(r)
  }

  async passkeysFor(accountId: string): Promise<StoredPasskey[]> {
    return (
      await this.all(sql`
        SELECT * FROM hub_id_passkeys WHERE account_id = ${accountId}::uuid ORDER BY created_at
      `)
    ).map(toPasskey)
  }

  async passkeyByCredentialId(credentialId: string): Promise<StoredPasskey | null> {
    const r = await this.one(sql`SELECT * FROM hub_id_passkeys WHERE credential_id = ${credentialId}`)
    return r ? toPasskey(r) : null
  }

  async ownerPanelPasskey(credentialId: string): Promise<LegacyPasskey | null> {
    const r = await this.one(sql`
      SELECT po.account_id, sp.credential_id, sp.public_key, sp.counter, sp.transports
      FROM superadmin_passkeys sp
      JOIN hub_id_platform_owners po ON po.superadmin_id = sp.superadmin_id
      WHERE sp.credential_id = ${credentialId}
      LIMIT 1
    `)
    if (!r) return null
    return {
      accountId: String(r['account_id']),
      credentialId: String(r['credential_id']),
      publicKey: String(r['public_key']),
      counter: Number(r['counter'] ?? 0),
      transports: parseTransports(r['transports']),
    }
  }

  async touchPasskey(id: string, counter: number, at: Date): Promise<void> {
    await this.db.execute(sql`
      UPDATE hub_id_passkeys SET counter = ${counter}, last_used_at = ${iso(at)}::timestamptz WHERE id = ${id}::uuid
    `)
  }

  async deletePasskey(accountId: string, id: string): Promise<boolean> {
    if (!UUID.test(id)) return false
    const r = await this.one(sql`
      DELETE FROM hub_id_passkeys WHERE id = ${id}::uuid AND account_id = ${accountId}::uuid RETURNING id
    `)
    return r !== null
  }

  async hubAccessFor(accountId: string): Promise<StoredHubAccess[]> {
    return (
      await this.all(sql`
        SELECT * FROM hub_id_hub_access WHERE account_id = ${accountId}::uuid AND revoked_at IS NULL ORDER BY granted_at
      `)
    ).map(toHubAccess)
  }

  async grantHubAccess(input: { accountId: string; clubId: string; role: ClubRole; grantedBy: string; at: Date }): Promise<StoredHubAccess> {
    const result = await this.db.transaction(async (tx) => {
      await tx.execute(sql`
        UPDATE hub_id_hub_access SET revoked_at = ${iso(input.at)}::timestamptz
        WHERE account_id = ${input.accountId}::uuid AND club_id = ${input.clubId}::uuid AND revoked_at IS NULL
      `)
      return rows(
        await tx.execute(sql`
          INSERT INTO hub_id_hub_access (account_id, club_id, role, granted_by, granted_at)
          VALUES (${input.accountId}::uuid, ${input.clubId}::uuid, ${input.role}, ${input.grantedBy}, ${iso(input.at)}::timestamptz)
          RETURNING *
        `),
      )[0]
    })
    if (!result) throw new Error('[hub-id] доступ к HUB не выдан')
    return toHubAccess(result)
  }

  async revokeHubAccess(accountId: string, clubId: string, at: Date): Promise<boolean> {
    if (!UUID.test(clubId)) return false
    const r = await this.one(sql`
      UPDATE hub_id_hub_access SET revoked_at = ${iso(at)}::timestamptz
      WHERE account_id = ${accountId}::uuid AND club_id = ${clubId}::uuid AND revoked_at IS NULL
      RETURNING id
    `)
    return r !== null
  }

  async entitlementsFor(accountId: string): Promise<StoredEntitlement[]> {
    return (
      await this.all(sql`SELECT * FROM hub_id_entitlements WHERE account_id = ${accountId}::uuid ORDER BY granted_at DESC`)
    ).map(toEntitlement)
  }

  async grantEntitlement(input: Parameters<HubIdRepo['grantEntitlement']>[0]): Promise<StoredEntitlement> {
    const r = await this.one(sql`
      INSERT INTO hub_id_entitlements
        (account_id, product, feature, kind, ends_at, payment_method, amount, note, granted_by, granted_at)
      VALUES (${input.accountId}::uuid, ${input.product}, ${input.feature}, ${input.kind}, ${isoOrNull(input.endsAt)}::timestamptz,
              ${input.paymentMethod}, ${input.amount}, ${input.note}, ${input.grantedBy}, ${iso(input.grantedAt)}::timestamptz)
      RETURNING *
    `)
    if (!r) throw new Error('[hub-id] доступ не выдан')
    return toEntitlement(r)
  }

  async revokeEntitlement(id: string, by: string, at: Date): Promise<StoredEntitlement | null> {
    if (!UUID.test(id)) return null
    const r = await this.one(sql`
      UPDATE hub_id_entitlements SET revoked_at = ${iso(at)}::timestamptz, revoked_by = ${by}
      WHERE id = ${id}::uuid AND revoked_at IS NULL
      RETURNING *
    `)
    return r ? toEntitlement(r) : null
  }

  async linksFor(accountId: string): Promise<StoredLink[]> {
    if (!UUID.test(accountId)) return []
    return (await this.all(sql`SELECT * FROM hub_id_links WHERE account_id = ${accountId}::uuid ORDER BY created_at`)).map(toLink)
  }

  async linkByTarget(kind: LinkKind, clubId: string | null, externalId: string): Promise<StoredLink | null> {
    const r = await this.one(sql`
      SELECT * FROM hub_id_links
      WHERE kind = ${kind} AND coalesce(club_id::text, '') = ${clubId ?? ''} AND external_id = ${externalId}
    `)
    return r ? toLink(r) : null
  }

  async addLink(input: { accountId: string; kind: LinkKind; clubId: string | null; externalId: string; consentAt: Date }): Promise<StoredLink | null> {
    const r = await this.one(sql`
      INSERT INTO hub_id_links (account_id, kind, club_id, external_id, consent_at)
      VALUES (${input.accountId}::uuid, ${input.kind}, ${input.clubId}::uuid, ${input.externalId}, ${iso(input.consentAt)}::timestamptz)
      ON CONFLICT DO NOTHING
      RETURNING *
    `)
    return r ? toLink(r) : null
  }

  async platformOwners(): Promise<PlatformOwner[]> {
    return (await this.all(sql`SELECT * FROM hub_id_platform_owners ORDER BY bound_at`)).map(toOwner)
  }

  async bindPlatformOwner(accountId: string, superadminId: string, at: Date): Promise<PlatformOwner> {
    const r = await this.one(sql`
      INSERT INTO hub_id_platform_owners (account_id, superadmin_id, bound_at)
      VALUES (${accountId}::uuid, ${superadminId}::uuid, ${iso(at)}::timestamptz)
      ON CONFLICT (account_id) DO UPDATE SET account_id = EXCLUDED.account_id
      RETURNING *
    `)
    if (!r) throw new Error('[hub-id] владелец не привязан')
    return toOwner(r)
  }

  async touchPlatformOwner(accountId: string, at: Date): Promise<void> {
    await this.db.execute(sql`UPDATE hub_id_platform_owners SET last_login_at = ${iso(at)}::timestamptz WHERE account_id = ${accountId}::uuid`)
  }

  async clubState(clubId: string): Promise<ClubState | null> {
    if (!UUID.test(clubId)) return null
    const club = await this.one(sql`SELECT id, status FROM clubs WHERE id = ${clubId}::uuid`)
    if (!club) return null
    const sub = await this.one(sql`
      SELECT status, paid_until FROM subscriptions WHERE club_id = ${clubId}::uuid ORDER BY created_at DESC LIMIT 1
    `)
    const modules = await this.all(sql`SELECT module_key, enabled FROM club_modules WHERE club_id = ${clubId}::uuid`)
    return {
      id: String(club['id']),
      status: String(club['status']),
      subscription: sub ? { status: String(sub['status']), paidUntil: dateOrNull(sub['paid_until']) } : null,
      modules: Object.fromEntries(modules.map((m) => [String(m['module_key']), m['enabled'] === true])),
    }
  }

  async audit(entry: AuditEntry, at: Date): Promise<void> {
    await this.db.execute(sql`
      INSERT INTO hub_id_audit (account_id, actor, action, details, at)
      VALUES (${entry.accountId}::uuid, ${entry.actor}, ${entry.action}, ${JSON.stringify(entry.details ?? {})}::jsonb,
              ${iso(at)}::timestamptz)
    `)
  }

  async auditFor(accountId: string, limit: number): Promise<StoredAuditEntry[]> {
    return (
      await this.all(sql`
        SELECT * FROM hub_id_audit WHERE account_id = ${accountId}::uuid ORDER BY at DESC LIMIT ${limit}
      `)
    ).map((r) => ({
      id: Number(r['id']),
      accountId: str(r['account_id']),
      actor: String(r['actor']),
      action: String(r['action']),
      details: (typeof r['details'] === 'string' ? JSON.parse(r['details']) : r['details']) as Record<string, unknown>,
      at: date(r['at']),
    }))
  }
}
