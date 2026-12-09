import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { botIds, botsAct, demoSeatUrl, startDemo } from '../../src/modules/mafboard/shelter/demo.js'
import { applyHost, createGame, type Random } from '../../src/modules/mafboard/shelter/engine.js'
import { hostView } from '../../src/modules/mafboard/shelter/views.js'

function seeded(seed = 11): Random {
  let state = seed
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648
    return state / 2147483648
  }
}

const NOW = 2_000_000
const random = seeded()
const seat = { id: 'guestSeat01', secret: 'demo-secret-demo-secret-demo-secret' }

function demo() {
  return startDemo(createGame({ code: 'DEMOA', hostUserId: 'host-1', deckId: 'standard', now: NOW, random }), seat, NOW, random)
}

describe('«Убежище»: демо-игра', () => {
  it('сразу идёт первый раунд: гость и семь ботов с картами', () => {
    const game = demo()
    assert.equal(game.phase, 'reveal')
    assert.equal(game.players.length, 8)
    assert.equal(botIds(game).length, 7)
    assert.ok(game.players.every((p) => p.cards.length === game.players[0]!.cards.length && p.cards.length >= 6))
  })

  it('боты открывают профессию, гость ходит сам', () => {
    const game = botsAct(demo(), NOW, random)
    for (const p of game.players) {
      const prof = p.cards.find((c) => c.kind === 'PROF')!
      assert.equal(prof.revealed, p.id !== seat.id)
    }
  })

  it('в голосовании голосуют все боты, но не за себя', () => {
    let game = botsAct(demo(), NOW, random)
    game = applyHost(game, { type: 'nextRound' }, NOW, random)
    game = botsAct(game, NOW, random)
    game = applyHost(game, { type: 'startVoting' }, NOW, random)
    game = botsAct(game, NOW, random)
    const votes = game.voting!.votes
    assert.equal(Object.keys(votes).length, 7)
    for (const [voter, target] of Object.entries(votes)) assert.notEqual(voter, target)
    assert.equal(votes[seat.id], undefined)
  })

  it('ведущий получает ссылку игрока с секретом во фрагменте', () => {
    const game = demo()
    const url = demoSeatUrl(game)!
    assert.match(url, /\/u\/DEMOA#demo=guestSeat01\./)
    assert.equal(hostView(game, new Set()).demoUrl, url)
  })

  it('обычная игра — без ботов и без ссылки', () => {
    const game = createGame({ code: 'PLAIN', hostUserId: 'h', deckId: 'standard', now: NOW, random })
    assert.equal(botsAct(game, NOW, random), game)
    assert.equal(demoSeatUrl(game), null)
  })
})
