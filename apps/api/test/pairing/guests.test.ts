import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { GUEST_IDLE_MS, answerGuestTicket, guestQrUrl, guestTicket, startGuestTicket, tableGuests, type GuestStore } from '../../src/modules/tablet/guests.js'

function memoryStore(): GuestStore {
  const data = new Map<string, string>()
  return {
    get: async (k) => data.get(k) ?? null,
    set: async (k, v) => { data.set(k, v) },
    del: async (k) => { data.delete(k) },
  }
}

const space = { id: 'space-3', name: 'Кабинка 3' }
const kai = { profileId: 'p-kai', nickname: 'Kai', photoUrl: null }
const anya = { profileId: 'p-anya', nickname: 'Аня', photoUrl: null }

describe('Вход гостя на планшете кабинки', () => {
  it('QR → «Войти» в My HUB → гость за столом; билет одноразовый', async () => {
    const store = memoryStore()
    const now = 1_000_000
    const t = await startGuestTicket(store, 'club-1', space, now)
    assert.equal((await guestTicket(store, 'club-1', t.ticketId, now))?.spaceName, 'Кабинка 3')
    // Билет другого клуба не виден.
    assert.equal(await guestTicket(store, 'club-2', t.ticketId, now), null)
    const answered = await answerGuestTicket(store, 'club-1', t.ticketId, { approve: true, guest: kai }, now)
    assert.equal(answered?.status, 'approved')
    assert.equal(await answerGuestTicket(store, 'club-1', t.ticketId, { approve: true, guest: anya }, now), null)
    assert.deepEqual((await tableGuests(store, 'club-1', space.id, false, now)).map((g) => g.nickname), ['Kai'])
  })

  it('несколько гостей; «Это не я» никого не добавляет', async () => {
    const store = memoryStore()
    const now = 2_000_000
    for (const guest of [kai, anya, kai]) {
      const t = await startGuestTicket(store, 'c', space, now)
      await answerGuestTicket(store, 'c', t.ticketId, { approve: true, guest }, now)
    }
    const no = await startGuestTicket(store, 'c', space, now)
    assert.equal((await answerGuestTicket(store, 'c', no.ticketId, { approve: false }, now))?.status, 'rejected')
    assert.deepEqual((await tableGuests(store, 'c', space.id, false, now)).map((g) => g.nickname), ['Аня', 'Kai'])
  })

  it('закрыли чек — гости выходят; без чека 15 минут — тоже', async () => {
    const store = memoryStore()
    let now = 3_000_000
    const t = await startGuestTicket(store, 'c', space, now)
    await answerGuestTicket(store, 'c', t.ticketId, { approve: true, guest: kai }, now)
    now += GUEST_IDLE_MS * 3
    assert.equal((await tableGuests(store, 'c', space.id, true, now)).length, 1, 'чек открыт — гость сидит сколько угодно')
    assert.equal((await tableGuests(store, 'c', space.id, false, now + 1)).length, 0, 'чек закрыли — сразу выход')

    const t2 = await startGuestTicket(store, 'c', space, now)
    await answerGuestTicket(store, 'c', t2.ticketId, { approve: true, guest: anya }, now)
    assert.equal((await tableGuests(store, 'c', space.id, false, now + GUEST_IDLE_MS - 1)).length, 1)
    assert.equal((await tableGuests(store, 'c', space.id, false, now + GUEST_IDLE_MS + 1)).length, 0)
  })

  it('QR открывает My HUB и несёт адрес клуба', () => {
    assert.equal(guestQrUrl('https://kbr.mafhub.pro', 'abc_DEF-123'), 'titanresident://tablet-login?t=abc_DEF-123&h=kbr.mafhub.pro')
  })
})
