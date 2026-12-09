import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { deckById, validateDecks } from '../../src/modules/mafboard/shelter/decks.js'
import {
  aliveOf, applyHost, applyPlayer, createGame, joinPlayer, votingsLeftInRound,
  type HostCommand, type PlayerCommand, type Random,
} from '../../src/modules/mafboard/shelter/engine.js'
import { ShelterError, VOTING_PLAN, type ShelterGame } from '../../src/modules/mafboard/shelter/types.js'
import { hostView, playerView } from '../../src/modules/mafboard/shelter/views.js'

/** Предсказуемый генератор: одинаковая раздача в каждом прогоне. */
function seeded(seed = 7): Random {
  let state = seed
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648
    return state / 2147483648
  }
}

const NOW = 1_000_000
const random = seeded()

function lobby(count: number, deckId: 'standard' | 'adult' = 'standard'): ShelterGame {
  let game = createGame({ code: 'ABCDE', hostUserId: 'host-1', deckId, now: NOW, random })
  for (let i = 1; i <= count; i += 1) game = joinPlayer(game, { id: `p${i}`, name: `Игрок ${i}`, secretHash: `h${i}`, now: NOW })
  return game
}

const host = (game: ShelterGame, command: HostCommand) => applyHost(game, command, NOW, random)
const player = (game: ShelterGame, id: string, command: PlayerCommand) => applyPlayer(game, id, command, NOW)

function revealAll(game: ShelterGame): ShelterGame {
  return aliveOf(game).reduce((g, p) => {
    const kind = g.round === 1 ? 'PROF' : p.cards.find((c) => !c.revealed && c.kind !== 'SPECIAL')!.kind
    return player(g, p.id, { type: 'reveal', kind })
  }, game)
}

/** Все голосующие против одного — того, кого назвали. */
function voteOut(game: ShelterGame, targetId: string): ShelterGame {
  let g = host(game, { type: 'startVoting' })
  for (const voter of g.players.filter((p) => p.status === 'alive' || p.id === g.lastExiledId)) {
    const target = voter.id === targetId ? aliveOf(g).find((p) => p.id !== targetId)!.id : targetId
    g = player(g, voter.id, { type: 'vote', targetId: target })
  }
  g = host(g, { type: 'closeVoting' })
  return host(g, { type: 'exile', playerId: g.verdict!.leaders[0]! })
}

function expectError(fn: () => unknown, code: string): void {
  assert.throws(fn, (error: unknown) => error instanceof ShelterError && error.code === code)
}

describe('«Убежище»: колоды', () => {
  it('в обеих колодах есть все виды карт', () => {
    assert.deepEqual(validateDecks(), [])
  })

  it('таблица раундов изгоняет ⌈N/2⌉ и без голосования в 1-м раунде', () => {
    for (const [count, plan] of Object.entries(VOTING_PLAN)) {
      const n = Number(count)
      assert.equal(plan[0], 0)
      assert.equal(plan.reduce((a, b) => a + b, 0), Math.ceil(n / 2), `N=${n}`)
    }
  })
})

describe('«Убежище»: партия по правилам', () => {
  it('7 игроков: 5 раундов, 4 изгнания, в убежище трое', () => {
    let game = host(lobby(7), { type: 'start' })
    assert.equal(game.phase, 'reveal')
    assert.equal(game.seats, 3)
    assert.equal(game.shelterRevealed, 1)
    // Канон: 6 характеристик и особое условие.
    assert.deepEqual(game.players[0]!.cards.map((c) => c.kind), ['PROF', 'BIO', 'HEALTH', 'HOBBY', 'BAG', 'FACT', 'SPECIAL'])

    // Раунд 1: только профессия, голосования нет.
    expectError(() => player(game, 'p1', { type: 'reveal', kind: 'HOBBY' }), 'profession_first')
    game = revealAll(game)
    expectError(() => player(game, 'p1', { type: 'reveal', kind: 'HOBBY' }), 'quota')
    assert.equal(votingsLeftInRound(game), 0)

    for (let round = 2; round <= 5; round += 1) {
      game = host(game, { type: 'nextRound' })
      assert.equal(game.round, round)
      assert.equal(game.shelterRevealed, round)
      game = revealAll(game)
      assert.equal(votingsLeftInRound(game), 1, `раунд ${round}`)
      game = voteOut(game, aliveOf(game)[0]!.id)
    }
    assert.equal(game.phase, 'final')
    assert.equal(aliveOf(game).length, 3)
    // В финале открыты все характеристики, особое условие — по желанию.
    assert.ok(game.players.every((p) => p.cards.every((c) => c.revealed || c.kind === 'SPECIAL')))
  })

  it('16 игроков: голосования идут по таблице раундов', () => {
    let game = host(lobby(16), { type: 'start' })
    game = revealAll(game)
    for (let round = 2; round <= 5; round += 1) {
      game = revealAll(host(game, { type: 'nextRound' }))
      const left = votingsLeftInRound(game)
      assert.equal(left, VOTING_PLAN[16]![round - 1])
      for (let i = 0; i < left; i += 1) game = voteOut(game, aliveOf(game)[0]!.id)
    }
    assert.equal(game.phase, 'final')
    assert.equal(aliveOf(game).length, 8)
  })

  it('изгнанный не открывает карты, но последний изгнанный голосует', () => {
    let game = revealAll(host(lobby(7), { type: 'start' }))
    game = revealAll(host(game, { type: 'nextRound' }))
    game = voteOut(game, 'p1')
    const p1 = game.players.find((p) => p.id === 'p1')!
    assert.equal(p1.status, 'exiled')
    assert.equal(p1.cards.filter((c) => c.revealed).length, 2)
    assert.equal(game.lastExiledId, 'p1')

    game = host(game, { type: 'nextRound' })
    expectError(() => player(game, 'p1', { type: 'reveal', kind: 'HOBBY' }), 'exiled')
    game = revealAll(game)
    game = host(game, { type: 'startVoting' })
    game = player(game, 'p1', { type: 'vote', targetId: 'p2' })
    assert.equal(game.voting!.votes['p1'], 'p2')
    expectError(() => player(game, 'p3', { type: 'vote', targetId: 'p1' }), 'exiled')
    expectError(() => player(game, 'p3', { type: 'vote', targetId: 'p3' }), 'self_vote')
  })

  it('ничья: переголосование между лидерами, снова ничья — жребий', () => {
    let game = revealAll(host(lobby(8), { type: 'start' }))
    game = revealAll(host(game, { type: 'nextRound' }))
    game = host(game, { type: 'startVoting' })
    game = player(game, 'p1', { type: 'vote', targetId: 'p2' })
    game = player(game, 'p2', { type: 'vote', targetId: 'p1' })
    game = host(game, { type: 'closeVoting' })
    assert.deepEqual([...game.verdict!.leaders].sort(), ['p1', 'p2'])

    game = host(game, { type: 'revote' })
    assert.deepEqual([...game.voting!.candidates].sort(), ['p1', 'p2'])
    expectError(() => player(game, 'p3', { type: 'vote', targetId: 'p4' }), 'not_candidate')
    game = player(game, 'p3', { type: 'vote', targetId: 'p1' })
    game = player(game, 'p4', { type: 'vote', targetId: 'p2' })
    game = host(game, { type: 'closeVoting' })
    game = host(game, { type: 'lot' })
    const exiled = game.players.filter((p) => p.status === 'exiled').map((p) => p.id)
    assert.equal(exiled.length, 1)
    assert.ok(['p1', 'p2'].includes(exiled[0]!))
    assert.equal(game.votingsInRound, 1)
    assert.equal(votingsLeftInRound(game), 0)
  })

  it('особое условие игрок играет вне очереди, но срабатывает оно после ведущего', () => {
    let game = revealAll(host(lobby(6), { type: 'start' }))
    const index = deckById('standard').cards.SPECIAL.findIndex((c) => c.text === 'Убежищу +6 месяцев еды.')
    game = { ...game, players: game.players.map((p) => (p.id === 'p1' ? { ...p, cards: p.cards.map((c) => (c.kind === 'SPECIAL' ? { ...c, index } : c)) } : p)) }
    game = player(game, 'p1', { type: 'reveal', kind: 'SPECIAL' })
    assert.equal(game.requests.length, 1)
    assert.ok(!game.players[0]!.cards.find((c) => c.kind === 'SPECIAL')!.revealed)
    game = host(game, { type: 'approveSpecial', requestId: game.requests[0]!.id })
    assert.ok(game.players[0]!.cards.find((c) => c.kind === 'SPECIAL')!.revealed)
  })

  it('замена и обмен карт ведущим не повторяют сыгранные карты', () => {
    let game = host(lobby(6), { type: 'start' })
    const before = game.players[0]!.cards.find((c) => c.kind === 'BAG')!.index
    game = host(game, { type: 'replace', playerId: 'p1', kind: 'BAG' })
    const after = game.players[0]!.cards.find((c) => c.kind === 'BAG')!.index
    assert.notEqual(after, before)
    assert.equal(new Set(game.used.BAG).size, game.used.BAG!.length)

    const p2Bag = game.players[1]!.cards.find((c) => c.kind === 'BAG')!.index
    game = host(game, { type: 'swap', playerId: 'p1', otherId: 'p2', kind: 'BAG' })
    assert.equal(game.players[0]!.cards.find((c) => c.kind === 'BAG')!.index, p2Bag)
  })

  it('лобби: меньше 4 игроков не начать, имя не повторяется, после старта не войти', () => {
    expectError(() => host(lobby(3), { type: 'start' }), 'few_players')
    expectError(() => joinPlayer(lobby(4), { id: 'x', name: ' игрок  1 ', secretHash: 'h', now: NOW }), 'name_taken')
    const started = host(lobby(4), { type: 'start' })
    expectError(() => joinPlayer(started, { id: 'x', name: 'Новый', secretHash: 'h', now: NOW }), 'started')
  })

  it('исходная игра не меняется командами', () => {
    const game = lobby(5)
    const copy = structuredClone(game)
    host(game, { type: 'start' })
    assert.deepEqual(game, copy)
  })
})

describe('«Убежище»: что кому видно', () => {
  it('игрок видит свои закрытые карты, но не чужие', () => {
    let game = host(lobby(5, 'adult'), { type: 'start' })
    game = player(game, 'p2', { type: 'reveal', kind: 'PROF' })
    const view = playerView(game, 'p1', new Set(['p1']))
    const mine = view.players.find((p) => p.id === 'p1')!
    const other = view.players.find((p) => p.id === 'p2')!
    const third = view.players.find((p) => p.id === 'p3')!
    assert.ok(mine.cards.every((c) => c.text))
    assert.ok(other.cards.find((c) => c.kind === 'PROF')!.text)
    assert.ok(third.cards.every((c) => c.text === null))
    assert.equal(JSON.stringify(view).includes('secretHash'), false)
    assert.equal('catastropheHost' in view, false)
    assert.equal(view.me.mustProfession, true)
  })

  it('ведущий видит всё, включая голоса и текст катастрофы для чтения', () => {
    let game = revealAll(host(lobby(7), { type: 'start' }))
    game = revealAll(host(game, { type: 'nextRound' }))
    game = host(game, { type: 'startVoting' })
    game = player(game, 'p1', { type: 'vote', targetId: 'p2' })
    const view = hostView(game, new Set())
    assert.ok(view.catastropheHost.length > 20)
    assert.equal(view.votes['p1'], 'p2')
    assert.ok(view.players.every((p) => p.cards.every((c) => c.text)))
    const asPlayer = playerView(game, 'p3', new Set())
    assert.equal(JSON.stringify(asPlayer).includes('"p1":"p2"'), false)
    assert.equal(asPlayer.voting!.votedCount, 1)
  })
})

describe('«Убежище»: очередь выступлений', () => {
  it('речи по кругу: каждый раунд первым говорит следующий, таймер ставится сам', () => {
    let game = host(lobby(5), { type: 'start' })
    game = host(game, { type: 'startTurns', mode: 'speech' })
    assert.deepEqual(game.turn!.order, ['p1', 'p2', 'p3', 'p4', 'p5'])
    assert.equal(game.timer!.label, 'Речь: Игрок 1')
    assert.equal(game.timer!.endsAt, NOW + 60_000)
    assert.equal(hostView(game, new Set()).turn!.nextId, 'p2')

    for (let i = 0; i < 4; i += 1) game = host(game, { type: 'nextTurn' })
    assert.equal(game.timer!.label, 'Речь: Игрок 5')
    game = host(game, { type: 'nextTurn' })
    assert.equal(game.turn, null)
    assert.equal(game.timer, null)

    game = host(revealAll(game), { type: 'nextRound' })
    game = host(game, { type: 'startTurns', mode: 'speech' })
    assert.equal(game.turn!.order[0], 'p2')
  })

  it('изгнанных очередь пропускает, голосование и новый раунд её закрывают', () => {
    let game = revealAll(host(lobby(8), { type: 'start' }))
    game = revealAll(host(game, { type: 'nextRound' }))
    game = host(game, { type: 'startTurns', mode: 'speech' })
    game = host(game, { type: 'exile', playerId: 'p3' })
    assert.equal(game.turn, null)
    game = host(game, { type: 'nextRound' })
    game = host(game, { type: 'startTurns', mode: 'speech' })
    assert.equal(game.turn!.order.includes('p3'), false)
    game = host(game, { type: 'startVoting' })
    assert.equal(game.turn, null)
  })

  it('защита при ничьей: по 30 секунд каждому лидеру, без ничьей — нельзя', () => {
    let game = revealAll(host(lobby(8), { type: 'start' }))
    game = revealAll(host(game, { type: 'nextRound' }))
    expectError(() => host(game, { type: 'startTurns', mode: 'defence' }), 'wrong_phase')
    game = host(game, { type: 'startVoting' })
    game = player(game, 'p1', { type: 'vote', targetId: 'p2' })
    game = player(game, 'p2', { type: 'vote', targetId: 'p1' })
    game = host(game, { type: 'closeVoting' })
    game = host(game, { type: 'startTurns', mode: 'defence' })
    assert.equal(game.turn!.order.length, 2)
    assert.equal(game.timer!.endsAt, NOW + 30_000)
    assert.match(game.timer!.label, /^Защита: /)
    game = host(host(game, { type: 'nextTurn' }), { type: 'nextTurn' })
    assert.equal(game.turn, null)
    game = host(game, { type: 'revote' })
    assert.equal(game.phase, 'voting')
  })

  it('без очереди «следующий» — ошибка', () => {
    const game = host(lobby(4), { type: 'start' })
    expectError(() => host(game, { type: 'nextTurn' }), 'no_turns')
  })
})
