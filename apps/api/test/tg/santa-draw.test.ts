import { test } from 'node:test'
import assert from 'node:assert/strict'
import { changedSantas, drawCycle, dropFromPairs, isSantaPhrase, nextDrawAt, nextNoon, MIN_PLAYERS, reassign } from '../../src/modules/tg/santa/draw.js'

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

const valid = (pairs: Map<string, string>) => {
  assert.equal(new Set(pairs.values()).size, pairs.size)
  assert.deepEqual([...pairs.keys()].sort(), [...pairs.values()].sort())
  for (const [from, to] of pairs) assert.notEqual(from, to)
}

test('перестановка: нужный подопечный достаётся Санте, остальные пары остаются верными', () => {
  for (const n of [3, 4, 5, 8]) {
    for (let run = 0; run < 50; run++) {
      let pairs = drawCycle(ids(n))
      // Много перестановок подряд, в том числе через взаимные пары.
      for (let step = 0; step < 20; step++) {
        const santa = `p${(run + step) % n}`
        const to = `p${(run + step * 3 + 1) % n}`
        if (santa === to) continue
        const next = reassign(pairs, santa, to)
        assert.equal(next.get(santa), to)
        valid(next)
        pairs = next
      }
    }
  }
})

test('перестановка меняет не больше трёх пар', () => {
  const pairs = new Map([['a', 'b'], ['b', 'c'], ['c', 'd'], ['d', 'e'], ['e', 'a']])
  assert.deepEqual(changedSantas(pairs, reassign(pairs, 'a', 'd')), ['a', 'c'])
  assert.deepEqual(changedSantas(pairs, reassign(pairs, 'a', 'c')), ['a', 'b', 'c'])
  assert.deepEqual(changedSantas(pairs, reassign(pairs, 'a', 'b')), [])
})

test('дарить себе или постороннему нельзя', () => {
  const pairs = drawCycle(ids(4))
  assert.throws(() => reassign(pairs, 'p0', 'p0'))
  assert.throws(() => reassign(pairs, 'p0', 'x'))
  assert.throws(() => reassign(pairs, 'x', 'p0'))
})

test('выбывший: его Санта получает его подопечного, даже если они дарили друг другу', () => {
  const ring = new Map([['a', 'b'], ['b', 'c'], ['c', 'd'], ['d', 'a']])
  assert.deepEqual([...dropFromPairs(ring, 'b')], [['a', 'c'], ['c', 'd'], ['d', 'a']])
  const mutual = new Map([['a', 'b'], ['b', 'a'], ['c', 'd'], ['d', 'e'], ['e', 'c']])
  const left = dropFromPairs(mutual, 'b')
  assert.equal(left.size, 4)
  valid(left)
})
