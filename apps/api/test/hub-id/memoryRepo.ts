import { randomUUID } from 'node:crypto'
import type { ClubState } from '../../src/modules/hub-id/can.js'
import type { Contour } from '../../src/modules/hub-id/catalog.js'
import {
  PhoneTakenError,
  TelegramTakenError,
  type Account,
  type AccountPatch,
  type AuditEntry,
  type LinkKind,
  type PlatformOwner,
  type StoredLink,
  type Session,
  type StoredAuditEntry,
  type StoredEntitlement,
  type StoredHubAccess,
  type LegacyPasskey,
  type StoredPasskey,
  type Ticket,
  type TicketPatch,
  type TicketStatus,
  type HubIdRepo,
} from '../../src/modules/hub-id/repo.js'

// Хранилище HUB ID в памяти — повторяет уникальность и условия PgHubIdRepo.

type StoredSession = Session & { refreshHash: string }
/** Наружу сессия уходит без хэша refresh — как toSession в PgHubIdRepo. */
const publicSession = ({ refreshHash: _hash, ...session }: StoredSession): Session => session

export class MemoryHubIdRepo implements HubIdRepo {
  accounts = new Map<string, Account>()
  tickets = new Map<string, Ticket>()
  sessions = new Map<string, StoredSession>()
  passkeys = new Map<string, StoredPasskey>()
  hubAccess: StoredHubAccess[] = []
  entitlements: StoredEntitlement[] = []
  clubs = new Map<string, ClubState>()
  auditLog: StoredAuditEntry[] = []
  links: StoredLink[] = []
  owners: PlatformOwner[] = []

  async accountById(id: string) {
    return this.accounts.get(id) ?? null
  }

  async accountByPhoneKey(phoneKey: string) {
    return [...this.accounts.values()].find((a) => a.phoneKey === phoneKey) ?? null
  }

  async accountByTgId(tgId: number) {
    return [...this.accounts.values()].find((a) => a.tgId === tgId) ?? null
  }

  async createAccount(input: Parameters<HubIdRepo['createAccount']>[0]) {
    if (await this.accountByPhoneKey(input.phoneKey)) throw new PhoneTakenError()
    if (input.tgId != null && (await this.accountByTgId(input.tgId))) throw new TelegramTakenError()
    const account: Account = {
      id: randomUUID(),
      phone: input.phone,
      phoneKey: input.phoneKey,
      displayName: input.displayName,
      passwordHash: input.passwordHash,
      tgId: input.tgId ?? null,
      tgUsername: input.tgUsername ?? null,
      status: input.status,
      phoneConfirmedAt: input.phoneConfirmedAt ?? null,
      consentAt: input.consentAt,
      homeClubId: input.homeClubId ?? null,
      createdAt: input.at,
      updatedAt: input.at,
    }
    this.accounts.set(account.id, account)
    return account
  }

  async updateAccount(id: string, patch: AccountPatch, at: Date) {
    const current = this.accounts.get(id)
    if (!current) throw new Error('нет аккаунта')
    if (patch.tgId != null) {
      const other = await this.accountByTgId(patch.tgId)
      if (other && other.id !== id) throw new TelegramTakenError()
    }
    const clean = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined))
    const next = { ...current, ...clean, updatedAt: at }
    this.accounts.set(id, next)
    return next
  }

  async searchAccounts(query: string, limit: number) {
    const q = query.trim().toLowerCase().replace(/^@/, '')
    const digits = q.replace(/\D/g, '')
    return [...this.accounts.values()]
      .filter((a) => !q || a.displayName?.toLowerCase().includes(q) || a.tgUsername?.toLowerCase().includes(q) || (digits.length >= 3 && a.phoneKey.includes(digits.slice(-10))))
      .slice(0, limit)
  }

  async createTicket(input: Parameters<HubIdRepo['createTicket']>[0]) {
    const ticket: Ticket = { ...input, id: randomUUID(), status: 'pending', tgId: null, confirmedAt: null, claimedAt: null }
    this.tickets.set(ticket.id, ticket)
    return ticket
  }

  async ticketById(id: string) {
    return this.tickets.get(id) ?? null
  }

  async ticketByCode(code: string) {
    return [...this.tickets.values()].find((t) => t.code === code) ?? null
  }

  async updateTicket(id: string, expected: TicketStatus, patch: TicketPatch) {
    const current = this.tickets.get(id)
    if (!current || current.status !== expected) return null
    const clean = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined))
    const next = { ...current, ...clean }
    this.tickets.set(id, next)
    return next
  }

  async bindTicketTelegram(id: string, tgId: number) {
    const current = this.tickets.get(id)
    if (!current || current.status !== 'pending' || (current.tgId !== null && current.tgId !== tgId)) return null
    const next = { ...current, tgId }
    this.tickets.set(id, next)
    return next
  }

  async pendingTicketForTelegram(tgId: number, contour: Contour, now: Date) {
    return (
      [...this.tickets.values()]
        .filter((t) => t.tgId === tgId && t.contour === contour && t.status === 'pending' && t.expiresAt > now)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0] ?? null
    )
  }

  async linksFor(accountId: string) {
    return this.links.filter((l) => l.accountId === accountId)
  }

  async linkByTarget(kind: LinkKind, clubId: string | null, externalId: string) {
    return this.links.find((l) => l.kind === kind && l.clubId === clubId && l.externalId === externalId) ?? null
  }

  async addLink(input: Parameters<HubIdRepo['addLink']>[0]) {
    if (await this.linkByTarget(input.kind, input.clubId, input.externalId)) return null
    const link: StoredLink = { ...input, id: randomUUID(), createdAt: input.consentAt }
    this.links.push(link)
    return link
  }

  async platformOwners() {
    return [...this.owners]
  }

  async bindPlatformOwner(accountId: string, superadminId: string, at: Date) {
    const existing = this.owners.find((o) => o.accountId === accountId)
    if (existing) return existing
    const owner: PlatformOwner = { accountId, superadminId, boundAt: at, lastLoginAt: null }
    this.owners.push(owner)
    return owner
  }

  async touchPlatformOwner(accountId: string, at: Date) {
    this.owners = this.owners.map((o) => (o.accountId === accountId ? { ...o, lastLoginAt: at } : o))
  }

  async createSession(input: Parameters<HubIdRepo['createSession']>[0]) {
    const session: StoredSession = { ...input, id: randomUUID(), lastUsedAt: input.createdAt, revokedAt: null }
    this.sessions.set(session.id, session)
    return publicSession(session)
  }

  async sessionById(id: string) {
    const s = this.sessions.get(id)
    return s ? publicSession(s) : null
  }

  async sessionByRefreshHash(hash: string) {
    const s = [...this.sessions.values()].find((x) => x.refreshHash === hash)
    return s ? publicSession(s) : null
  }

  async rotateRefresh(sessionId: string, oldHash: string, newHash: string, at: Date, expiresAt: Date) {
    const s = this.sessions.get(sessionId)
    if (!s || s.refreshHash !== oldHash || s.revokedAt) return false
    this.sessions.set(sessionId, { ...s, refreshHash: newHash, lastUsedAt: at, expiresAt })
    return true
  }

  async revokeSession(id: string, at: Date) {
    const s = this.sessions.get(id)
    if (s && !s.revokedAt) this.sessions.set(id, { ...s, revokedAt: at })
  }

  async revokeAllSessions(accountId: string, at: Date) {
    let n = 0
    for (const s of this.sessions.values()) {
      if (s.accountId === accountId && !s.revokedAt) {
        this.sessions.set(s.id, { ...s, revokedAt: at })
        n += 1
      }
    }
    return n
  }

  async liveSessions(accountId: string, now: Date) {
    return [...this.sessions.values()].filter((s) => s.accountId === accountId && !s.revokedAt && s.expiresAt > now).map(publicSession)
  }

  async addPasskey(input: Parameters<HubIdRepo['addPasskey']>[0]) {
    const passkey: StoredPasskey = { ...input, id: randomUUID(), lastUsedAt: null }
    this.passkeys.set(passkey.id, passkey)
    return passkey
  }

  async passkeysFor(accountId: string) {
    return [...this.passkeys.values()].filter((p) => p.accountId === accountId)
  }

  async passkeyByCredentialId(credentialId: string) {
    return [...this.passkeys.values()].find((p) => p.credentialId === credentialId) ?? null
  }

  /** Ключи панели владельца: superadminId → ключ (как superadmin_passkeys). */
  ownerPanelKeys: Array<Omit<LegacyPasskey, 'accountId'> & { superadminId: string }> = []

  async ownerPanelPasskey(credentialId: string): Promise<LegacyPasskey | null> {
    const key = this.ownerPanelKeys.find((k) => k.credentialId === credentialId)
    const owner = key ? this.owners.find((o) => o.superadminId === key.superadminId) : undefined
    if (!key || !owner) return null
    const { superadminId: _superadmin, ...rest } = key
    return { ...rest, accountId: owner.accountId }
  }

  async touchPasskey(id: string, counter: number, at: Date) {
    const p = this.passkeys.get(id)
    if (p) this.passkeys.set(id, { ...p, counter, lastUsedAt: at })
  }

  async deletePasskey(accountId: string, id: string) {
    const p = this.passkeys.get(id)
    if (!p || p.accountId !== accountId) return false
    this.passkeys.delete(id)
    return true
  }

  async hubAccessFor(accountId: string) {
    return this.hubAccess.filter((a) => a.accountId === accountId && !a.revokedAt)
  }

  async grantHubAccess(input: Parameters<HubIdRepo['grantHubAccess']>[0]) {
    this.hubAccess = this.hubAccess.map((a) =>
      a.accountId === input.accountId && a.clubId === input.clubId && !a.revokedAt ? { ...a, revokedAt: input.at } : a,
    )
    const access: StoredHubAccess = { id: randomUUID(), accountId: input.accountId, clubId: input.clubId, role: input.role, grantedBy: input.grantedBy, grantedAt: input.at, revokedAt: null }
    this.hubAccess.push(access)
    return access
  }

  async revokeHubAccess(accountId: string, clubId: string, at: Date) {
    let found = false
    this.hubAccess = this.hubAccess.map((a) => {
      if (a.accountId === accountId && a.clubId === clubId && !a.revokedAt) {
        found = true
        return { ...a, revokedAt: at }
      }
      return a
    })
    return found
  }

  async entitlementsFor(accountId: string) {
    return this.entitlements.filter((e) => e.accountId === accountId)
  }

  async grantEntitlement(input: Parameters<HubIdRepo['grantEntitlement']>[0]) {
    const e: StoredEntitlement = { ...input, id: randomUUID(), revokedAt: null, revokedBy: null }
    this.entitlements.push(e)
    return e
  }

  async revokeEntitlement(id: string, by: string, at: Date) {
    const e = this.entitlements.find((x) => x.id === id && !x.revokedAt)
    if (!e) return null
    const next = { ...e, revokedAt: at, revokedBy: by }
    this.entitlements = this.entitlements.map((x) => (x.id === id ? next : x))
    return next
  }

  async clubState(clubId: string) {
    return this.clubs.get(clubId) ?? null
  }

  async audit(entry: AuditEntry, at: Date) {
    this.auditLog.push({ id: this.auditLog.length + 1, accountId: entry.accountId, actor: entry.actor, action: entry.action, details: entry.details ?? {}, at })
  }

  async auditFor(accountId: string, limit: number) {
    return this.auditLog.filter((e) => e.accountId === accountId).reverse().slice(0, limit)
  }
}
