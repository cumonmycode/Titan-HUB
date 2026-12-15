import { test } from 'node:test'
import assert from 'node:assert/strict'
import { countCatalogChanges, defaultCatalog, normalizeCatalog, publicCatalog } from '../../src/modules/platform/mafboardCatalog.js'

test('пустые настройки — всё включено и бесплатно', () => {
  const catalog = defaultCatalog()
  assert.equal(catalog.games.alias.enabled, true)
  assert.equal(catalog.games.alias.paid, false)
  assert.equal(catalog.games.quiz.modes.adult, true)
  assert.equal(catalog.academy.tracks.city.lessons.length, 10)
})

test('незнакомые ключи отбрасываются, недостающее включается', () => {
  const catalog = normalizeCatalog({ games: { alias: { enabled: false }, ghost: { enabled: false } }, academy: { tracks: { sport: { lessons: [false] } } } })
  assert.equal(catalog.games.alias.enabled, false)
  assert.equal('ghost' in catalog.games, false)
  assert.deepEqual(catalog.academy.tracks.sport.lessons.slice(0, 2), [false, true])
})

test('приложению уходит только включённое', () => {
  const catalog = normalizeCatalog({ games: { boom: { enabled: false }, spy: { modes: { kids: false } } }, academy: { tracks: { city: { enabled: false }, sport: { lessons: [true, false] } } } })
  const out = publicCatalog(catalog, 7)
  assert.equal(out.revision, 7)
  assert.equal(out.games.some((g) => g.id === 'boom'), false)
  assert.deepEqual(out.games.find((g) => g.id === 'spy')?.modes, ['classic', 'teens', 'adult'])
  assert.deepEqual(out.academy.tracks.map((t) => t.id), ['sport'])
  assert.equal(out.academy.tracks[0]?.lessons.includes(2), false)
})

test('выключенная Академия не отдаёт направлений', () => {
  assert.deepEqual(publicCatalog(normalizeCatalog({ academy: { enabled: false } }), 1).academy.tracks, [])
})

test('считает число изменённых переключателей', () => {
  const after = normalizeCatalog({ games: { alias: { enabled: false, paid: true } }, academy: { enabled: false } })
  assert.equal(countCatalogChanges(defaultCatalog(), after), 3)
})
