import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  PAIR_CODE_TTL_SEC,
  PAIR_MAX_WRONG,
  PairError,
  confirmPairing,
  lookupCode,
  pendingRequest,
  pollPairing,
  startPairing,
  type PairResult,
  type PairStore,
} from '../../src/modules/pairing/core.js'

/** Redis в памяти со временем, которое двигает тест. */
function memoryStore(clock: { now: number }): PairStore {
  const data = new Map<string, { value: string; until: number }>()
  const live = (key: string) => {
    const item = data.get(key)
    if (!item || item.until <= clock.now) {
      data.delete(key)
      return null
    }
    return item
  }
  return {
    get: async (key) => live(key)?.value ?? null,
    set: async (key, value, ttl) => { data.set(key, { value, until: clock.now + ttl * 1000 }) },
    setNew: async (key, value, ttl) => {
      if (live(key)) return false
      data.set(key, { value, until: clock.now + ttl * 1000 })
      return true
    },
    incr: async (key, ttl) => {
      const item = live(key)
      const n = Number(item?.value ?? 0) + 1
      data.set(key, { value: String(n), until: item?.until ?? clock.now + ttl * 1000 })
      return n
    },
    ttl: async (key) => {
      const item = live(key)
      return item ? Math.ceil((item.until - clock.now) / 1000) : -2
    },
    del: async (key) => { data.delete(key) },
  }
}

const who = { key: 'club-1:staff-1', name: 'Kai' }
const screenResult: PairResult = { kind: 'screen', host: 'https://kbr.mafhub.pro', secret: 's3cret', club: 'TITAN KBR', label: 'ТВ · меню · Общий зал' }

describe('Привязка экрана кодом', () => {
  it('код из 4 цифр → «Подтверждает Kai» → результат отдаётся экрану один раз', async () => {
    const clock = { now: Date.UTC(2026, 11, 15, 12) }
    const store = memoryStore(clock)
    const start = await startPairing(store, { deviceId: 'tv-1', model: 'KBR-TV-3', app: 'menu' }, clock.now)
    assert.match(start.code, /^\d{4}$/)
    assert.equal(Date.parse(start.expiresAt) - clock.now, PAIR_CODE_TTL_SEC * 1000)

    assert.deepEqual(await pollPairing(store, start.requestId, start.pollSecret, clock.now), { status: 'waiting' })
    const device = await lookupCode(store, `${start.code.slice(0, 2)} ${start.code.slice(2)}`, who, clock.now)
    assert.equal(device.model, 'KBR-TV-3')
    assert.deepEqual(await pollPairing(store, start.requestId, start.pollSecret, clock.now), { status: 'confirming', by: 'Kai' })

    await confirmPairing(store, start.code, screenResult, clock.now)
    // Чужой секрет опроса результата не получает.
    assert.deepEqual(await pollPairing(store, start.requestId, 'wrong-secret-0123456789', clock.now), { status: 'expired' })
    assert.deepEqual(await pollPairing(store, start.requestId, start.pollSecret, clock.now), { status: 'confirmed', result: screenResult })
    assert.deepEqual(await pollPairing(store, start.requestId, start.pollSecret, clock.now), { status: 'expired' })
    // Код одноразовый.
    assert.equal(await pendingRequest(store, start.code, clock.now), null)
  })

  it('код живёт 2 минуты', async () => {
    const clock = { now: 1_000_000 }
    const store = memoryStore(clock)
    const start = await startPairing(store, { deviceId: 'tv-1', app: 'launcher' }, clock.now)
    clock.now += PAIR_CODE_TTL_SEC * 1000 + 1
    assert.deepEqual(await pollPairing(store, start.requestId, start.pollSecret, clock.now), { status: 'expired' })
    await assert.rejects(confirmPairing(store, start.code, screenResult, clock.now), (e: PairError) => e.code === 'expired')
  })

  it('5 неверных кодов подряд — пауза, даже верный код не принимается', async () => {
    const clock = { now: 2_000_000 }
    const store = memoryStore(clock)
    const start = await startPairing(store, { deviceId: 'tv-1', app: 'menu' }, clock.now)
    const wrong = start.code === '0000' ? '1111' : '0000'
    for (let i = 1; i <= PAIR_MAX_WRONG; i++) {
      await assert.rejects(lookupCode(store, wrong, who, clock.now), (e: PairError) => e.code === 'not_found')
    }
    await assert.rejects(lookupCode(store, start.code, who, clock.now), (e: PairError) => e.code === 'locked' && (e.retryAfter ?? 0) > 0)
    // Другой сотрудник не заблокирован.
    const other = await lookupCode(store, start.code, { key: 'club-1:staff-2', name: 'Аня' }, clock.now)
    assert.equal(other.code, start.code)
  })

  it('коды разных экранов не совпадают', async () => {
    const clock = { now: 3_000_000 }
    const store = memoryStore(clock)
    const codes = new Set<string>()
    for (let i = 0; i < 200; i++) codes.add((await startPairing(store, { deviceId: `tv-${i}`, app: 'menu' }, clock.now)).code)
    assert.equal(codes.size, 200)
  })
})
