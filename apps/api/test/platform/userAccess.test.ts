import { test } from 'node:test'
import assert from 'node:assert/strict'
import { defaultCatalog } from '../../src/modules/platform/mafboardCatalog.js'
import { accessOverrides, effectiveCatalog, normalizeAccess } from '../../src/modules/platform/userAccess.js'

test('без личного доступа — гость: платные игры скрыты, остальное как у всех', () => {
  const catalog = defaultCatalog()
  catalog.games.quiz.paid = true
  catalog.games.spy.enabled = false
  const seen = effectiveCatalog(catalog, null)
  assert.equal(seen.games.quiz.enabled, false)
  assert.equal(seen.games.spy.enabled, false)
  assert.equal(seen.games.alias.enabled, true)
})

test('личное решение сильнее общего: открыть, закрыть, режимы, Академия', () => {
  const catalog = defaultCatalog()
  catalog.games.quiz.paid = true
  catalog.games.spy.enabled = false
  catalog.games.boom.modes.adult = false
  const access = normalizeAccess({
    games: { quiz: { enabled: true }, spy: { enabled: true }, alias: { enabled: false }, boom: { modes: { adult: true } } },
    academy: { enabled: false },
  })
  const seen = effectiveCatalog(catalog, access)
  assert.equal(seen.games.quiz.enabled, true)
  assert.equal(seen.games.spy.enabled, true)
  assert.equal(seen.games.alias.enabled, false)
  assert.equal(seen.games.boom.modes.adult, true)
  assert.equal(seen.academy.enabled, false)
  assert.equal(accessOverrides(access), 5)
})

test('мусор и пустые записи не хранятся', () => {
  assert.deepEqual(normalizeAccess({ games: { boom: {}, tetris: { enabled: true } } }), { games: {}, academy: {} })
  assert.deepEqual(normalizeAccess('строка'), { games: {}, academy: {} })
  assert.deepEqual(normalizeAccess({ games: { alias: { modes: {} } }, academy: {} }), { games: {}, academy: {} })
})
