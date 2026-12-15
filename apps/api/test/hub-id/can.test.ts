import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { activeFeatures, can, entitlementActive, type CanSubject, type ClubState, type Entitlement } from '../../src/modules/hub-id/can.js'

const NOW = new Date('2026-12-14T12:00:00.000Z')
const DAY = 86_400_000
const CLUB = 'club-1'

const club = (over: Partial<ClubState> = {}): ClubState => ({
  id: CLUB,
  status: 'active',
  subscription: { status: 'active', paidUntil: new Date(NOW.getTime() + 30 * DAY) },
  modules: {},
  ...over,
})

const subject = (over: Partial<CanSubject> = {}): CanSubject => ({
  blocked: false,
  hubAccess: [{ clubId: CLUB, role: 'staff' }],
  entitlements: [],
  ...over,
})

const ent = (over: Partial<Entitlement> = {}): Entitlement => ({
  product: 'mafboard',
  feature: 'party_games',
  kind: 'subscription',
  endsAt: new Date(NOW.getTime() + DAY),
  revokedAt: null,
  ...over,
})

describe('can: доступ к HUB', () => {
  it('сотрудник с доступом в работающий клуб — пускаем', () => {
    assert.deepEqual(can(subject(), 'hub', { club: club(), now: NOW }), { ok: true })
  })

  it('без клуба, без доступа в этот клуб и заблокированный — отказ с причиной', () => {
    assert.deepEqual(can(subject(), 'hub', { club: null, now: NOW }), { ok: false, reason: 'no_club' })
    assert.deepEqual(can(subject({ hubAccess: [{ clubId: 'other', role: 'owner' }] }), 'hub', { club: club(), now: NOW }), { ok: false, reason: 'no_hub_access' })
    assert.deepEqual(can(subject({ blocked: true }), 'hub', { club: club(), now: NOW }), { ok: false, reason: 'blocked' })
  })

  it('клуб не активен — club_inactive; подписка кончилась после грейса — club_unpaid, а в грейс ещё работает', () => {
    assert.deepEqual(can(subject(), 'hub', { club: club({ status: 'suspended' }), now: NOW }), { ok: false, reason: 'club_inactive' })
    const inGrace = club({ subscription: { status: 'active', paidUntil: new Date(NOW.getTime() - 2 * DAY) } })
    assert.deepEqual(can(subject(), 'hub', { club: inGrace, now: NOW }), { ok: true })
    const expired = club({ subscription: { status: 'active', paidUntil: new Date(NOW.getTime() - 4 * DAY) } })
    assert.deepEqual(can(subject(), 'hub', { club: expired, now: NOW }), { ok: false, reason: 'club_unpaid' })
    assert.deepEqual(can(subject(), 'hub', { club: club({ subscription: null }), now: NOW }), { ok: false, reason: 'club_unpaid' })
  })
})

describe('can: функции клуба и права сотрудника', () => {
  it('обычная функция включена без записи и выключается явным false', () => {
    assert.deepEqual(can(subject(), 'hub.feature:pos', { club: club(), now: NOW }), { ok: true })
    assert.deepEqual(can(subject(), 'hub.feature:pos', { club: club({ modules: { pos: false } }), now: NOW }), { ok: false, reason: 'feature_off' })
  })

  it('платная функция (Tai) выключена, пока владелец её не включил', () => {
    assert.deepEqual(can(subject(), 'hub.feature:ai', { club: club(), now: NOW }), { ok: false, reason: 'feature_off' })
    assert.deepEqual(can(subject(), 'hub.feature:ai', { club: club({ modules: { ai: true } }), now: NOW }), { ok: true })
  })

  it('права: владелец клуба может всё, сотрудник — по своим правам и умолчаниям', () => {
    const owner = subject({ hubAccess: [{ clubId: CLUB, role: 'owner' }] })
    assert.deepEqual(can(owner, 'hub.perm:salary', { club: club(), now: NOW }), { ok: true })
    assert.deepEqual(can(subject(), 'hub.perm:salary', { club: club(), now: NOW }), { ok: false, reason: 'no_permission' })
    assert.deepEqual(can(subject(), 'hub.perm:menu', { club: club(), now: NOW }), { ok: true })
    assert.deepEqual(can(subject(), 'hub.perm:salary', { club: club(), staffPermissions: { salary: true }, now: NOW }), { ok: true })
    assert.deepEqual(can(subject(), 'hub.perm:menu', { club: club(), staffPermissions: { menu: false }, now: NOW }), { ok: false, reason: 'no_permission' })
  })

  it('неизвестные строки прав — отказ, а не молчаливое «можно»', () => {
    for (const p of ['hub.feature:nope', 'hub.feature', 'hub.other:x', 'mafboard:nope', 'something']) {
      assert.deepEqual(can(subject(), p, { club: club(), now: NOW }), { ok: false, reason: 'unknown_permission' }, p)
    }
  })
})

describe('can: платные разделы MafBoard и Studio', () => {
  it('без покупки — not_purchased, с действующей подпиской или навсегда — можно', () => {
    assert.deepEqual(can(subject(), 'mafboard:party_games', { now: NOW }), { ok: false, reason: 'not_purchased' })
    assert.deepEqual(can(subject({ entitlements: [ent()] }), 'mafboard:party_games', { now: NOW }), { ok: true })
    const lifetime = ent({ product: 'studio', feature: 'pro', kind: 'lifetime', endsAt: null })
    assert.deepEqual(can(subject({ entitlements: [lifetime] }), 'studio:pro', { now: NOW }), { ok: true })
  })

  it('истёкшая или отозванная покупка не действует; раздел другого продукта не подходит', () => {
    const expired = ent({ endsAt: new Date(NOW.getTime() - 1) })
    const revoked = ent({ revokedAt: new Date(NOW.getTime() - 1) })
    assert.equal(entitlementActive(expired, NOW), false)
    assert.equal(entitlementActive(revoked, NOW), false)
    assert.deepEqual(can(subject({ entitlements: [expired, revoked] }), 'mafboard:party_games', { now: NOW }), { ok: false, reason: 'not_purchased' })
    assert.deepEqual(can(subject({ entitlements: [ent()] }), 'mafboard:academy', { now: NOW }), { ok: false, reason: 'not_purchased' })
  })

  it('activeFeatures — без повторов, по алфавиту, только действующие', () => {
    const list = [ent({ feature: 'academy' }), ent(), ent(), ent({ feature: 'academy', endsAt: new Date(0) }), ent({ product: 'studio', feature: 'pro', kind: 'lifetime', endsAt: null })]
    assert.deepEqual(activeFeatures(list, NOW), ['mafboard:academy', 'mafboard:party_games', 'studio:pro'])
  })
})
