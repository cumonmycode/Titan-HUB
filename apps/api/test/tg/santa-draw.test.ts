import { test } from 'node:test'
import assert from 'node:assert/strict'
import { drawCycle, isSantaPhrase, nextDrawAt, nextNoon, MIN_PLAYERS } from '../../src/modules/tg/santa/draw.js'

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`)

test('каждый дарит ровно одному и получает ровно от одного, никто не дарит себе', () => {
  for (let n = MIN_PLAYERS; n <= 40; n++) {
    const pairs = drawCycle(ids(n))
    assert.equal(pairs.size, n)
    assert.equal(new Set(pairs.values()).size, n)
    for (const [from, to] of pairs) assert.notEqual(from, to)
  }
})

test('пары образуют один общий круг — никто не дарит друг другу взаимно', () => {
  for (let run = 0; run < 200; run++) {
    const pairs = drawCycle(ids(7))
    let at = 'p0'
    const seen = new Set<string>()
    while (!seen.has(at)) {
      seen.add(at)
      at = pairs.get(at)!
    }
    assert.equal(seen.size, 7)
  }
})

test('подопечный выпадает равновероятно', () => {
  const hits = new Map<string, number>()
  for (let run = 0; run < 6000; run++) {
    const to = drawCycle(ids(4)).get('p0')!
    hits.set(to, (hits.get(to) ?? 0) + 1)
  }
  for (const id of ['p1', 'p2', 'p3']) assert.ok(Math.abs(hits.get(id)! - 2000) < 250, `${id}: ${hits.get(id)}`)
})

test('меньше трёх или повторы — ошибка', () => {
  assert.throws(() => drawCycle(ids(2)))
  assert.throws(() => drawCycle(['a', 'a', 'b']))
})

test('фраза-активатор — только отдельным сообщением', () => {
  for (const t of ['Тайный санта', 'тайный санта!', '🎅 ТАЙНЫЙ САНТА 🎁', 'Тай, тайный санта', '  Тайный   Санта.']) assert.ok(isSantaPhrase(t), t)
  for (const t of ['кто будет в тайный санта?', 'санта', '', 'тайный санта отстой']) assert.ok(!isSantaPhrase(t), t)
})

test('жеребьёвка — 11 декабря в 12:00 по Москве', () => {
  assert.equal(nextDrawAt(new Date('2026-12-05T10:00:00Z')).toISOString(), '2026-12-11T09:00:00.000Z')
})

test('11-е уже прошло — через пять дней в полдень', () => {
  assert.equal(nextDrawAt(new Date('2026-12-12T10:00:00Z')).toISOString(), '2026-12-17T09:00:00.000Z')
})

test('продление записи — до полудня следующего дня по Москве', () => {
  assert.equal(nextNoon(new Date('2026-12-11T10:00:00Z'), 1).toISOString(), '2026-12-12T09:00:00.000Z')
  // 22:30 UTC — в Москве уже 12-е число.
  assert.equal(nextNoon(new Date('2026-12-11T22:30:00Z'), 1).toISOString(), '2026-12-13T09:00:00.000Z')
})
