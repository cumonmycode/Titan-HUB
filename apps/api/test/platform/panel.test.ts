import { beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { Hono } from 'hono'
import { createPanelRouter, mskDayStart } from '../../src/modules/superadmin/panel.router.js'
import { defaultCatalog } from '../../src/modules/platform/mafboardCatalog.js'
import { readPublicCatalog, resetPublicCatalogCache } from '../../src/modules/platform/catalogService.js'
import type { SuperadminEnv } from '../../src/modules/superadmin/superadmin-token.js'
import { MemoryRepo } from '../mafboard/helpers.js'
import { MemoryPlatformStore } from './memoryStore.js'
import type { HubPeopleGateway, HubPersonDetail } from '../../src/modules/platform/hubPeopleTypes.js'
import { readPersonalCatalog } from '../../src/modules/platform/userAccess.js'

let store: MemoryPlatformStore
let repo: MemoryRepo
let sent: Array<{ chatId: number; text: string }>
let app: Hono<SuperadminEnv>
let mafboardOn = true
const CLUB = '11111111-1111-4111-8111-111111111111'
const PERSON = '22222222-2222-4222-8222-222222222222'
let patches: unknown[] = []
/** Люди клубов без баз: один клиент, правки запоминаем. */
const hubPeople: HubPeopleGateway = {
  list: async (filter) => ({
    people: [{ clubId: CLUB, clubName: 'TITAN KBR', id: PERSON, nickname: 'Барон', fullName: null, role: 'client', phone: null, tgUsername: 'baron', photoUrl: null, balance: 0, bonusPoints: 0, isResident: false, registrationStatus: null, createdAt: '2026-01-01T00:00:00.000Z' }]
      .filter((p) => !filter.role || p.role === filter.role),
    clubs: [{ id: CLUB, name: 'TITAN KBR', available: true }],
    truncated: false,
  }),
  get: async (club, id) => (club === CLUB && id === PERSON ? person('client') : null),
  update: async (club, id, patch) => {
    patches.push(patch)
    if (club !== CLUB || id !== PERSON) return { ok: false, status: 404, message: 'Человек не найден' }
    return { ok: true, person: person(patch.role ?? 'client', patch.permissions ?? {}) }
  },
}
function person(role: HubPersonDetail['role'], set: Record<string, boolean> = {}): HubPersonDetail {
  return { clubId: CLUB, clubName: 'TITAN KBR', id: PERSON, nickname: 'Барон', fullName: null, role, phone: null, tgUsername: 'baron', photoUrl: null, balance: 0, bonusPoints: 0, isResident: false, registrationStatus: null, createdAt: '2026-01-01T00:00:00.000Z', permissions: set, permissionsSet: set, checks: 0, lastCheckAt: null }
}

beforeEach(() => {
  store = new MemoryPlatformStore()
  repo = new MemoryRepo()
  sent = []
  patches = []
  mafboardOn = true
  resetPublicCatalogCache()
  const messenger = {
    send: async (chatId: number, text: string) => { sent.push({ chatId, text }) },
    answerCallback: async () => {},
    username: async () => 'mafboard_bot',
    download: async () => null,
  }
  app = new Hono<SuperadminEnv>()
  app.use('*', async (c, next) => {
    c.set('superadmin', { sub: 'sa-1', login: 'kai', scope: 'superadmin' })
    await next()
  })
  app.route('/', createPanelRouter({
    store: () => store,
    mafboard: () => (mafboardOn ? { repo, messenger, now: () => new Date('2026-12-15T12:00:00Z') } : { error: 'выключен' }),
    hubIdCounts: async () => ({ accounts: 3, blocked: 1 }),
    hubPeople,
    now: () => new Date('2026-12-15T12:00:00Z'),
  }))
})

const json = (body: unknown) => ({ method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

test('панель отдаёт каталог по умолчанию с ревизией 0 и подписями игр', async () => {
  const res = await app.request('/panel/mafboard/catalog')
  assert.equal(res.status, 200)
  const body = await res.json() as { revision: number; catalog: { games: Record<string, { enabled: boolean }> }; meta: { games: unknown[] } }
  assert.equal(body.revision, 0)
  assert.equal(body.catalog.games['alias']?.enabled, true)
  assert.equal(body.meta.games.length, 8)
})

test('публикация меняет то, что видит приложение, и пишет журнал', async () => {
  const catalog = defaultCatalog()
  catalog.games.boom.enabled = false
  catalog.games.alias.modes.adult = false
  const res = await app.request('/panel/mafboard/catalog', json({ revision: 0, catalog }))
  assert.equal(res.status, 200)
  const body = await res.json() as { revision: number; changes: number }
  assert.equal(body.revision, 1)
  assert.equal(body.changes, 2)
  const pub = await readPublicCatalog(store)
  assert.equal(pub.games.some((g) => g.id === 'boom'), false)
  assert.deepEqual(pub.games.find((g) => g.id === 'alias')?.modes, ['classic', 'kids', 'teens'])
  assert.equal(store.log[0]?.action, 'catalog_published')
  assert.equal(store.log[0]?.actor, 'kai')
})

test('публикация поверх устаревшей ревизии — 409 со свежей версией', async () => {
  await app.request('/panel/mafboard/catalog', json({ revision: 0, catalog: defaultCatalog() }))
  const res = await app.request('/panel/mafboard/catalog', json({ revision: 0, catalog: defaultCatalog() }))
  assert.equal(res.status, 409)
  const body = await res.json() as { current: { revision: number } }
  assert.equal(body.current.revision, 1)
})

test('кривое тело каталога — 400', async () => {
  const res = await app.request('/panel/mafboard/catalog', json({ revision: 0, catalog: { games: 'нет' } }))
  assert.equal(res.status, 400)
})

test('заявка клуба MafBoard видна в «Заявках» и одобряется из панели', async () => {
  const user = await repo.upsertUserFromTelegram({ tgId: 77, tgUsername: 'ivan', tgFirstName: 'Иван', tgLastName: null, phone: null, termsVersion: null })
  const created = await repo.createClubApplication({ id: '11111111-1111-4111-8111-111111111111', userId: user.id, name: 'Клуб Север', city: 'Казань', status: 'pending', createdAt: new Date('2026-12-14T10:00:00Z'), decidedAt: null, clubId: null })
  assert.notEqual(created, 'pending_exists')

  const inbox = await (await app.request('/panel/inbox')).json() as { mafboard: { applications: Array<{ id: string; applicant: { name: string } }> } }
  assert.equal(inbox.mafboard.applications.length, 1)
  assert.equal(inbox.mafboard.applications[0]?.applicant.name, 'Иван')

  const decide = (decision: string) => app.request('/panel/inbox/mafboard/11111111-1111-4111-8111-111111111111', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ decision }) })
  const res = await decide('approve')
  assert.equal(res.status, 200)
  assert.equal(sent[0]?.chatId, 77)
  assert.equal(store.log[0]?.action, 'club_application_approved')
  assert.equal((await decide('approve')).status, 409)
  assert.equal((await decide('maybe')).status, 400)
})

test('обзор: цифры MafBoard и HUB ID, без MafBoard — null', async () => {
  let body = await (await app.request('/panel/overview')).json() as { mafboard: { users: number } | null; hubId: { accounts: number } }
  assert.equal(body.mafboard?.users, 0)
  assert.equal(body.hubId.accounts, 3)
  mafboardOn = false
  body = await (await app.request('/panel/overview')).json() as typeof body
  assert.equal(body.mafboard, null)
})

test('начало суток считается по Москве', () => {
  assert.equal(mskDayStart(new Date('2026-12-15T22:30:00Z')).toISOString(), '2026-12-15T21:00:00.000Z')
  assert.equal(mskDayStart(new Date('2026-12-15T12:00:00Z')).toISOString(), '2026-12-14T21:00:00.000Z')
})

const send = (method: string, body: unknown) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

test('люди клубов: список с фильтром роли и смена роли с журналом', async () => {
  const list = await app.request('/panel/hub/people?role=client&q=бар')
  assert.equal(list.status, 200)
  assert.equal(((await list.json()) as { people: unknown[] }).people.length, 1)
  const res = await app.request(`/panel/hub/people/${CLUB}/${PERSON}`, send('PATCH', { role: 'staff', permissions: { debtors: true } }))
  assert.equal(res.status, 200)
  const body = await res.json() as { person: { role: string }; permissions: Array<{ key: string }> }
  assert.equal(body.person.role, 'staff')
  assert.ok(body.permissions.some((p) => p.key === 'debtors'))
  assert.deepEqual(patches, [{ role: 'staff', permissions: { debtors: true } }])
  assert.equal(store.log[0]?.action, 'hub_person_changed')
})

test('люди клубов: пустая правка и роль «планшет» не принимаются', async () => {
  assert.equal((await app.request(`/panel/hub/people/${CLUB}/${PERSON}`, send('PATCH', {}))).status, 400)
  assert.equal((await app.request(`/panel/hub/people/${CLUB}/${PERSON}`, send('PATCH', { role: 'tablet' }))).status, 400)
})

async function mbUser(tgId: number, name: string) {
  return repo.upsertUserFromTelegram({ tgId, tgUsername: null, tgFirstName: name, tgLastName: null, phone: '+79160000000', termsVersion: '1' })
}

test('MafBoard: личный доступ открывает выключенную игру одному человеку', async () => {
  const catalog = defaultCatalog()
  catalog.games.boom.enabled = false
  catalog.games.quiz.paid = true
  await app.request('/panel/mafboard/catalog', json({ revision: 0, catalog }))
  const vip = await mbUser(501, 'Вип')
  const guest = await mbUser(502, 'Гость')

  const list = await app.request('/panel/mafboard/users')
  assert.equal(((await list.json()) as { users: unknown[] }).users.length, 2)

  const res = await app.request(`/panel/mafboard/users/${vip.id}/access`, json({
    revision: 0,
    access: { games: { boom: { enabled: true }, quiz: { enabled: true }, alias: { modes: { adult: false } } }, academy: {} },
  }))
  assert.equal(res.status, 200)
  const card = await res.json() as { revision: number; effective: { games: Array<{ id: string; modes: string[] }> } }
  assert.equal(card.revision, 1)
  const ids = card.effective.games.map((g) => g.id)
  assert.ok(ids.includes('boom') && ids.includes('quiz'))
  assert.ok(!card.effective.games.find((g) => g.id === 'alias')?.modes.includes('adult'))

  // У остальных — как в общем каталоге: «Бум!» выключен, платная «Викторина» скрыта.
  const other = await readPersonalCatalog(store, guest.id)
  assert.ok(!other.games.some((g) => g.id === 'boom' || g.id === 'quiz'))
  const anonymous = await readPublicCatalog(store)
  assert.ok(!anonymous.games.some((g) => g.id === 'quiz'))
  assert.equal(store.log[0]?.action, 'user_access_changed')

  // Старая ревизия — 409, ничего не затирается.
  const stale = await app.request(`/panel/mafboard/users/${vip.id}/access`, json({ revision: 0, access: { games: {}, academy: {} } }))
  assert.equal(stale.status, 409)
  const users = await (await app.request('/panel/mafboard/users')).json() as { users: Array<{ id: string; overrides: number }> }
  assert.equal(users.users.find((u) => u.id === vip.id)?.overrides, 3)
})

test('MafBoard: назначить судью клуба и снять; единственного владельца не снять', async () => {
  const judge = await mbUser(601, 'Судья')
  const owner = await mbUser(602, 'Владелец')
  const club = { id: '33333333-3333-4333-8333-333333333333', name: 'Север', city: 'Казань', gomafiaClubId: null, titan: null, titanLinkedBy: null }
  repo.clubs.set(club.id, club)

  const set = await app.request(`/panel/mafboard/users/${judge.id}/clubs`, send('POST', { clubId: club.id, role: 'judge' }))
  assert.equal(set.status, 200)
  assert.deepEqual(((await set.json()) as { user: { clubs: Array<{ role: string }> } }).user.clubs.map((c) => c.role), ['judge'])
  assert.equal(store.log[0]?.action, 'club_member_set')

  await app.request(`/panel/mafboard/users/${owner.id}/clubs`, send('POST', { clubId: club.id, role: 'owner' }))
  const blocked = await app.request(`/panel/mafboard/users/${owner.id}/clubs/${club.id}`, { method: 'DELETE' })
  assert.equal(blocked.status, 409)
  const removed = await app.request(`/panel/mafboard/users/${judge.id}/clubs/${club.id}`, { method: 'DELETE' })
  assert.equal(removed.status, 200)
  assert.deepEqual(((await removed.json()) as { user: { clubs: unknown[] } }).user.clubs, [])
})
